<template>
  <main class="about-page">
    <template v-if="backupOnly">
      <header class="ops-heading backup-header">
        <h1><palette-icon name="box" :size="29" />备份与迁移</h1>
        <router-link v-if="menuAvailable('/database')" to="/database">数据库与缓存 <i class="el-icon-arrow-right" /></router-link>
      </header>
      <BackupPanel :launcher-managed="restartStatusKnown ? restartStatus.launcher_managed : null" />
    </template>
    <template v-else>
    <header class="about-heading">
      <div class="brand-block">
        <img src="/palette/maintenance.jpg" width="72" height="72" alt="" />
        <div>
          <h1>版本与重启</h1>
          <p v-if="restartStatusKnown" role="status">{{ restartStatus.launcher_managed ? "启动器托管" : "需手动重启" }}<template v-if="!restartStatus.pending_restart && !restartStatus.reconciliation_pending"> · 无待重启项</template></p>
        </div>
      </div>
      <div class="about-actions">
        <el-button icon="el-icon-refresh" :loading="checking" @click="checkUpdates(true)">检查更新</el-button>
        <el-badge :value="restartStatus.pending_count" :hidden="!restartStatus.pending_count">
          <el-button type="warning" plain icon="el-icon-refresh-right" :loading="restarting" :disabled="!restartStatus.launcher_managed || restarting" @click="restartWorker">重启真寻</el-button>
        </el-badge>
      </div>
    </header>

    <div v-if="restartStatusKnown && restartStatus.pending_restart" class="restart-notice">
      <div>
        <strong>有 {{ restartStatus.pending_count }} 项修改等待重启</strong>
        <p>{{ pendingReasonText }}</p>
        <ul v-if="restartStatus.pending_items && restartStatus.pending_items.length" class="pending-items">
          <li v-for="(item, index) in restartStatus.pending_items" :key="item.operation_id || `${item.source}-${index}`">
            <span>{{ pendingItemLabel(item) }}</span>
            <code v-if="item.store_key">{{ item.store_key }}</code>
          </li>
        </ul>
      </div>
      <span v-if="!restartStatus.launcher_managed">非 launcher 托管模式，请手动重启</span>
    </div>
    <div v-if="!restartStatusKnown" class="inline-alert warning">
      重启状态暂不可确认，页面保留上次已知状态。
      <el-button type="text" :loading="restartStatusLoading" @click="loadRestartStatus">重新检查</el-button>
    </div>
    <div v-if="restartStatusKnown && restartStatus.reconciliation_pending" class="inline-alert warning">正在确认生效结果，请勿重复提交应用；普通手动重启仍可使用。</div>
    <ul v-if="restartChanges.length" class="pending-items restart-changes" aria-live="polite">
      <li v-for="(item, index) in restartChanges" :key="item.change_id || item.operation_id || item.source + index">
        <strong>{{ pendingItemLabel(item) }}</strong>
        <span>{{ restartChangeText(item) }}</span>
        <code v-if="item.store_key">{{ item.store_key }}</code>
        <details v-else-if="item.source && item.source.startsWith('webui.update:')">
          <summary>任务编号</summary><code>{{ item.source.split(':')[1] }}</code>
        </details>
      </li>
    </ul>
    <div v-if="statusStale" class="inline-alert warning">更新任务状态暂不可确认，请重新检查。</div>

    <section class="update-section">
      <div class="zx-section-heading">
        <div><h2>版本更新</h2><p>{{ checkedAtLabel }}</p></div>
        <div class="update-options">
          <el-select v-model="options.channel" aria-label="更新通道" size="small" @change="checkUpdates(true)">
            <el-option label="开发版 main" value="main" />
            <el-option label="正式版 Release" value="release" />
          </el-select>
          <el-popover placement="bottom-end" width="300" popper-class="ops-update-popover" trigger="click" @show="loadResourcePolicy"
            :visible-arrow="false" :popper-options="{ gpuAcceleration: false, boundariesPadding: 8, modifiers: ['shift', 'offset', 'preventOverflow', 'applyStyle'] }">
            <div class="advanced-options">
              <label>更新方式</label>
              <el-radio-group v-model="options.method" size="mini">
                <el-radio-button label="download" :disabled="options.source === 'aliyun'">下载包</el-radio-button>
                <el-radio-button label="git">Git</el-radio-button>
              </el-radio-group>
              <label>更新源</label>
              <el-radio-group v-model="options.source" size="mini" @change="changeSource">
                <el-radio-button label="github">GitHub</el-radio-button>
                <el-radio-button label="aliyun">阿里云</el-radio-button>
              </el-radio-group>
              <p v-if="options.source === 'aliyun'">阿里云源仅支持 Git，下载包请切换至 GitHub。</p>
              <el-checkbox v-model="options.force">强制覆盖本地源码改动</el-checkbox>
              <p>更新前会先自动备份，再覆盖未提交代码。</p>
              <el-checkbox v-model="options.skip_dependency_sync">关闭依赖同步</el-checkbox>
              <p>更新本体时不执行依赖同步，若新增依赖需自行同步。</p>
              <el-checkbox
                name="disable-resource-updates"
                v-model="resourcePolicyDraft"
                :disabled="resourceUpdatesDisabled === null || savingResourcePolicy"
                @change="saveResourcePolicy"
              >关闭资源更新</el-checkbox>
              <p role="status">
                <template v-if="savingResourcePolicy">正在保存资源设置…</template>
                <template v-else-if="resourceUpdatesDisabled === null">{{ checking ? "正在读取设置…" : "未能读取设置，请检查本体版本或重试。" }}</template>
                <template v-else>使用第三方资源时勾选。设置在服务端立即生效，停止自动和手动资源更新，兼容性需自行维护。</template>
              </p>
            </div>
            <el-button slot="reference" size="small" icon="el-icon-setting">高级设置</el-button>
          </el-popover>
        </div>
      </div>

      <div v-if="updateError" class="inline-alert error" role="alert">{{ updateError }}</div>
      <div v-if="updateInfo && updateInfo.webui_startup_status && updateInfo.webui_startup_status.state && updateInfo.webui_startup_status.state !== 'completed'" class="inline-alert warning" aria-live="polite">
        WebUI 启动更新：{{ updateInfo.webui_startup_status.reason || '正在核对并准备页面资源，现有可用页面仍可使用。' }}
      </div>
      <div class="version-grid" v-loading="checking && !updateInfo">
        <article v-for="component in componentCards" :key="component.key" class="version-card">
          <div class="version-card-title">
            <palette-icon class="component-icon" :class="component.key" :name="component.icon" :size="29" />
            <div><h3>{{ component.name }}</h3></div>
            <el-tag size="mini" :type="versionTagType(component)">{{ versionTagLabel(component) }}</el-tag>
          </div>
          <dl>
            <div><dt>当前版本</dt><dd :title="component.currentVersion">{{ component.currentVersion }}</dd></div>
            <div><dt>远端版本</dt><dd :title="component.latestVersion">{{ component.latestVersion }}</dd></div>
          </dl>
          <div v-if="jobFor(component.key) && (!component.disabled || jobFor(component.key).state === 'recovery_required')" class="job-progress">
            <el-progress :percentage="jobFor(component.key).progress || 0" :status="jobProgressStatus(jobFor(component.key))" />
            <span>{{ jobStateLabel(jobFor(component.key)) }}</span>
            <span>{{ jobSourceLabel(jobFor(component.key)) }}</span>
            <span v-if="jobFor(component.key).skip_dependency_sync">已关闭依赖同步</span>
            <span v-if="jobFor(component.key).startup_resource">启动自动升级 · 备份后覆盖包内同名文件，保留额外文件</span>
            <span v-if="jobFor(component.key).next_retry_at">下次重试：{{ new Date(jobFor(component.key).next_retry_at).toLocaleString() }}</span>
            <span v-if="jobFor(component.key).backup_path" style="overflow-wrap:anywhere">恢复备份：{{ jobFor(component.key).backup_path }}</span>
            <el-button v-if="canDismissJob(jobFor(component.key))" type="text" size="small" @click="$delete(jobs, component.key)">收起结果</el-button>
          </div>
          <div v-if="component.disabled" class="compatibility-note">
            保留本地资源。如需更新，请在高级设置中取消勾选“关闭资源更新”。
          </div>
          <div v-else-if="component.blocked" class="compatibility-note blocked-note">
            {{ component.blockReason || "该版本存在已知兼容性问题，已禁止更新。" }}
          </div>
          <div v-else-if="component.known && component.key === 'webui' && !component.manifestAvailable" class="compatibility-note">
            未取得远端版本清单，暂不允许更新 WebUI。
          </div>
          <div v-else-if="component.known && component.key === 'webui' && !component.compatible" class="compatibility-note">
            远端 WebUI 与当前真寻 API 版本不兼容，已阻止更新。
          </div>
          <div class="version-actions">
            <span>{{ component.disabled ? "本地管理" : component.ref ? `来源 ${component.ref}` : "官方仓库" }}</span>
            <el-button v-if="component.disabled" size="small" disabled>资源更新已关闭</el-button>
            <span v-else-if="isPendingUpdate(component.key)" class="pending-actions">
              <el-button size="small" :loading="cancellingJobId === jobFor(component.key).job_id" :disabled="Boolean(applyingJobId || cancellingJobId)" @click="cancelUpdate(jobFor(component.key))">取消</el-button>
              <el-button type="primary" size="small" icon="el-icon-refresh-right" :loading="applyingJobId === jobFor(component.key).job_id" :disabled="Boolean(cancellingJobId || (applyingJobId && applyingJobId !== jobFor(component.key).job_id))" @click="applyUpdate(jobFor(component.key))">
                重启并应用
              </el-button>
            </span>
            <el-button v-else-if="isDownloading(component.key)" size="small" :loading="cancellingJobId === jobFor(component.key).job_id" :disabled="Boolean(cancellingJobId)" @click="cancelUpdate(jobFor(component.key))">取消下载</el-button>
            <el-button v-else :type="component.updateAvailable ? 'primary' : 'default'" size="small" :loading="startingKey === component.key || isUpdating(component.key)" :disabled="!canUpdate(component)" @click="startUpdate(component)">
              {{ updateButtonLabel(component) }}
            </el-button>
          </div>
        </article>
      </div>
    </section>

    <router-link to="/about?section=backup" class="backup-link">前往备份与迁移 →</router-link>
    <details class="project-notes"><summary>关于真寻 · 项目与反馈</summary>
    <section class="about-content">
      <article>
        <h2>项目介绍</h2>
        <a href="https://github.com/zhenxun-org/zhenxun_bot" target="_blank" rel="noopener noreferrer">查看真寻仓库 <i class="el-icon-top-right"></i></a>
      </article>
      <article>
        <h2>联系与反馈</h2>
        <div class="link-row">
          <a href="https://qm.qq.com/q/mRNtLSl6uc" target="_blank" rel="noopener noreferrer">交流社区</a>
          <a href="https://github.com/zhenxun-org/zhenxun_bot/issues" target="_blank" rel="noopener noreferrer">提交 Issue</a>
        </div>
      </article>
      <article>
        <h2>开源协议</h2>
        <a href="https://github.com/zhenxun-org/zhenxun_bot/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">AGPL-3.0 License <i class="el-icon-top-right"></i></a>
      </article>
    </section>
    </details>
    </template>
  </main>
</template>

<script>
import { restartChangeText } from "@/store/restart-status"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { hasDirtyState } from "@/utils/dirty-state"
import { reasonText } from "@/utils/plugin-operation"
import { requestRestartWithRecovery } from "@/utils/restart-flow"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import BackupPanel from "./BackupPanel.vue"

const COMPONENT_META = {
  bot: { name: "真寻", icon: "bot" },
  resource: { name: "RES 资源", icon: "box" },
  webui: { name: "WebUI", icon: "tv" },
}

/**
 * 版本显示文本，读取不到的版本统一显示为“未知”
 * @param {string} value 后端返回的版本
 * @returns {string}
 */
function versionText(value) {
  return typeof value === "string" && value.trim() && value.trim() !== "unknown" ? value.trim() : "未知"
}

const RESTART_REASON_LABELS = {
  plugin_change_requires_restart: "插件变更",
  plugin_restart_required: "插件变更",
  dependent_requires_restart: "依赖插件变更",
  import_time_config_consumer_requires_restart: "插件启动期配置",
  manual_dependencies_changed: "手动依赖变更",
  ai_runtime_restart_required: "AI 运行配置",
}

const ENVIRONMENT_KEY_LABELS = { DB_URL: "数据库连接", HOST: "监听地址", PORT: "监听端口", DRIVER: "驱动", EXT_PATH: "扩展插件目录" }

const FALLBACK_REASON_LABELS = {
  resource_file_locked: "资源文件被占用，热更新未完成",
  resource_render_drain_timeout: "资源仍在渲染中，热更新未完成",
}

const UPDATE_ERROR_LABELS = {
  working_tree_dirty: "无法确认本地源码与上次更新一致，请先用 git status 核对工作区。",
  update_package_changed: "下载后的更新包或本地 Git 版本发生变化，未应用更新。请重新检查更新。",
  health_check_failed_rolled_back: "新版本启动后健康检查未通过，已自动回滚到更新前的版本",
  health_check_failed_rollback_failed: "新版本启动后健康检查未通过，且自动回滚失败，请从 data/update/backups 中的备份手动恢复",
  update_interrupted: "更新任务被中断（进程已重启或退出），请重新发起更新",
  update_in_progress: "已有更新任务正在进行",
  pending_update_exists: "已有等待重启应用的更新，请先重启应用",
  update_not_pending: "没有等待应用的更新",
  release_not_found: "未找到对应的正式版发布",
  release_blocked: "该正式版不比当前版本新或无法比较版本号，已禁止更新",
  git_transport_failed: "连接 Git 仓库失败，请检查网络或切换更新源",
  update_origin_unverified: "未能核对或修正本地 origin，已停止更新。请检查 Git 配置及写入权限",
  update_source_older: "所选源的代码版本低于本地，已停止更新。请换源或等待镜像同步",
  official_git_clone_failed: "拉取官方仓库失败",
  archive_path_escape: "更新包包含非法路径，已拒绝",
  archive_root_invalid: "更新包目录结构无效",
  staged_package_incomplete: "更新包内容不完整",
  webui_manifest_invalid: "WebUI 版本清单无效",
  webui_api_incompatible: "WebUI 与当前真寻 API 版本不兼容",
  webui_assets_incomplete: "WebUI 文件不完整",
  webui_target_mismatch: "下载的 WebUI 与本次检查的发布版本不一致",
  webui_publish_superseded: "页面已被另一项更新替换，将重新核对发布版本",
  webui_check_superseded: "启动检查已由新的启动接管",
  webui_refresh_failed: "页面已发布，刷新待重试，无需重启 Bot",
  dependency_tool_unavailable: "找不到 uv，无法同步依赖",
  dependency_lock_stale: "更新包的 uv.lock 与 pyproject.toml 不一致，请更换更新源或等待修订版",
  dependency_lock_unverified: "更新包未通过 uv.lock 校验，未替换本体。请检查 uv 版本或更换更新源",
  dependency_python: "当前 Python 版本不满足更新包要求，请检查运行环境",
  dependency_proxy: "请检查依赖下载代理设置",
  dependency_timeout: "依赖处理超时，请检查网络后重试",
  dependency_network: "无法连接依赖源，请检查网络或代理",
  dependency_tls: "无法验证依赖源证书",
  dependency_disk_full: "磁盘空间不足",
  dependency_index_auth: "依赖源拒绝访问",
  dependency_proxy_auth: "依赖代理认证失败",
  dependency_source_required: "当前平台缺少可安装的依赖包",
  dependency_conflict: "依赖版本冲突",
  dependency_resolver_configuration: "请检查 uv 版本及安装参数",
  dependency_sync_failed: "依赖同步失败",
  project_root_mismatch: "更新包与当前项目目录不一致",
  staged_path_invalid: "待应用的更新包路径无效",
  pending_component_invalid: "待应用的更新组件无效",
  backup_path_invalid: "更新备份路径无效",
  invalid_job_id: "更新任务编号无效",
  job_not_found: "未找到更新任务",
  job_unreadable: "更新任务记录无法读取",
  resource_install_state_invalid: "资源安装记录损坏",
  resource_git_baseline_unavailable: "无法读取资源目录的 Git 基线",
  resource_link_forbidden: "资源包包含符号链接，已拒绝",
  resource_entry_limit: "资源包文件数量超出限制",
  resource_special_file_forbidden: "资源包包含特殊文件，已拒绝",
  resource_path_conflict: "资源路径冲突",
  resource_font_missing: "资源包缺少字体文件",
  resource_theme_missing: "资源包缺少主题文件",
  resource_version_incompatible: "资源版本与当前真寻不兼容",
  resource_metadata_invalid: "资源元数据无效",
  resource_overwrite_confirmation_required: "本地资源有改动，需要确认覆盖",
  resource_target_changed: "资源文件在更新期间被修改",
  resource_candidate_changed: "待安装的资源文件在更新期间被修改",
  resource_rollback_blocked: "资源回滚被阻止",
  resource_archive_limit: "资源包大小超出限制",
  resource_archive_path_invalid: "资源包包含非法路径",
  resource_archive_root_invalid: "资源包目录结构无效",
}

/**
 * 待重启原因的显示文本，任务编号等内部标识不直接显示
 * @param {string} reason 后端返回的待重启原因
 * @returns {string}
 */
function restartReasonLabel(reason) {
  const value = String(reason || "")
  if (value.startsWith("update:")) return "版本更新"
  if (value.startsWith("environment:")) {
    const key = value.slice("environment:".length)
    return ENVIRONMENT_KEY_LABELS[key] || `环境配置 ${key}`
  }
  if (RESTART_REASON_LABELS[value]) return RESTART_REASON_LABELS[value]
  const text = reasonText(value)
  return text !== value ? text.replace(/。$/, "") : "其他待重启修改"
}

/**
 * 更新失败原因的显示文本，未收录的错误码原样显示
 * @param {string} error 后端返回的错误码，可能带“:”或“: ”分隔的详情
 * @returns {string}
 */
function updateErrorText(error) {
  if (!error) return "未知错误"
  const value = String(error)
  const index = value.indexOf(":")
  const code = index >= 0 ? value.slice(0, index) : value
  const detail = index >= 0 ? value.slice(index + 1).trim() : ""
  const label = UPDATE_ERROR_LABELS[code]
  if (!label) return reasonText(value)
  return detail ? `${label}（${detail}）` : label
}

const UPDATE_OPTIONS_KEY = "zhenxun_update_options"

/**
 * 读取上次选择的更新渠道、方式和来源
 * @returns {{channel: string, method: string, source: string}}
 */
function loadUpdateOptions() {
  const defaults = { channel: "main", method: "git", source: "aliyun" }
  try {
    const saved = JSON.parse(localStorage.getItem(UPDATE_OPTIONS_KEY) || "{}")
    const options = {
      channel: ["main", "release"].includes(saved.channel) ? saved.channel : defaults.channel,
      source: ["github", "aliyun"].includes(saved.source) ? saved.source : defaults.source,
      method: ["git", "download"].includes(saved.method) ? saved.method : defaults.method,
    }
    if (options.source === "aliyun") options.method = "git"
    return options
  } catch (error) {
    return defaults
  }
}

export default {
  name: "AboutPage",
  components: { BackupPanel },
  inject: { menuAvailable: { default: () => () => false } },
  data() {
    return {
      backupOnly: this.$route.query.section === "backup", checking: false, updateInfo: null, updateError: "", startingKey: "",
      options: { ...loadUpdateOptions(), force: false, skip_dependency_sync: false },
      resourceUpdatesDisabled: null, resourcePolicyDraft: false, savingResourcePolicy: false,
      jobs: {}, updateReadSequence: 0, updateController: null, pollController: null, pollTimer: null, pollSequence: 0, restarting: false, applyingJobId: "", cancellingJobId: "", destroyed: false, statusStale: false, statusLoadedAt: 0, unsubscribeNetwork: null,
    }
  },
  computed: {
    restartStatus() { return this.$store.state.restartStatus.snapshot },
    restartStatusKnown() { return this.$store.state.restartStatus.known },
    restartStatusLoading() { return this.$store.state.restartStatus.loading },
    restartChanges() { return (this.restartStatus.change_items || []).filter(item => !["restart_pending", "applied", "rolled_back"].includes(item.state)) },
    checkedAtLabel() {
      if (this.checking) return "正在检查远端版本…"
      if (this.updateError) return "检查失败"
      if (!this.updateInfo) return "尚未检查远端版本"
      const at = Date.parse(this.updateInfo.checked_at)
      return Number.isFinite(at) ? `检查时间 ${new Date(at).toLocaleString()}` : "未取得检查时间"
    },
    componentCards() {
      const components = (this.updateInfo && this.updateInfo.components) || {}
      return ["bot", "resource", "webui"].map((key) => {
        const item = components[key] || {}
        const currentVersion = versionText(item.current_version)
        const disabled = key === "resource" && this.resourceUpdatesDisabled === true
        const latestVersion = disabled ? "不检查" : versionText(item.latest_version)
        const known = !this.updateError && typeof item.comparable === "boolean" && typeof item.update_available === "boolean"
        // WebUI 允许后端用发布修订或提交号比较，不用展示版本号自行推断更新。
        const pair = (a, b) => versionText(a) !== "未知" && versionText(b) !== "未知"
        const comparable = known && item.comparable && (pair(currentVersion, latestVersion) || (key === "webui" &&
          (pair(item.current_revision, item.latest_revision) || pair(item.current_commit, item.latest_commit))))
        return {
          key, ...COMPONENT_META[key], currentVersion, latestVersion, known, comparable,
          disabled, updateAvailable: !disabled && comparable && item.update_available, blocked: item.blocked === true,
          blockReason: item.block_reason, manifestAvailable: item.manifest_available === true,
          compatible: item.compatible === true, ref: item.ref,
        }
      })
    },
    pendingReasonText() {
      const labels = [...new Set((this.restartStatus.pending_reasons || []).map(restartReasonLabel))]
      return labels.join("、") || "启动期配置已经保存"
    },
  },
  watch: {
    options: {
      deep: true,
      handler({ channel, method, source }) {
        try { localStorage.setItem(UPDATE_OPTIONS_KEY, JSON.stringify({ channel, method, source })) } catch (error) { /* 浏览器禁用存储时不记忆选择 */ }
      },
    },
  },
  mounted() {
    if (this.backupOnly) { this.loadRestartStatus(); return }
    const activeJobId = sessionStorage.getItem("zhenxun_update_job_id")
    if (activeJobId) this.pollJob(activeJobId, true)
    this.loadRestartStatus()
    this.onVisibility = () => {
      if (document.hidden) {
        this.pauseJobPoll()
        this.$store.dispatch("restartStatus/pause")
      } else this.resumeUpdateReads()
    }
    this.onAuthExpired = () => {
      this.pauseUpdateReads()
      this.updateInfo = null
      this.resourceUpdatesDisabled = null
      this.resourcePolicyDraft = false
      this.statusLoadedAt = 0
      this.$store.dispatch("restartStatus/invalidate")
    }
    this.unsubscribeNetwork = onBusinessNetworkChange((frozen) => {
      if (frozen) this.onAuthExpired()
      else if (!document.hidden) this.resumeUpdateReads()
    })
    document.addEventListener("visibilitychange", this.onVisibility)
    window.addEventListener("zhenxun-auth-expired", this.onAuthExpired)
    this.checkUpdates(false)
  },
  beforeDestroy() {
    this.destroyed = true
    this.pauseUpdateReads()
    this.unsubscribeNetwork?.()
    document.removeEventListener("visibilitychange", this.onVisibility)
    window.removeEventListener("zhenxun-auth-expired", this.onAuthExpired)
  },
  methods: {
    pauseUpdateReads() {
      this.updateReadSequence += 1
      this.updateController?.abort()
      this.updateController = null
      this.checking = false
      this.pauseJobPoll()
    },
    /** 页面转入后台时只停止任务轮询，进行中的版本检查继续完成 */
    pauseJobPoll() {
      this.pollSequence += 1
      this.pollController?.abort()
      this.pollController = null
      window.clearTimeout(this.pollTimer)
      this.pollTimer = null
    },
    /** 页面回到前台或网络恢复后续接读取，版本信息在一分钟内读过时不重复检查 */
    resumeUpdateReads() {
      this.loadRestartStatus()
      if (!this.updateController && Date.now() - this.statusLoadedAt > 60000) this.checkUpdates(false)
      const activeJobId = sessionStorage.getItem("zhenxun_update_job_id")
      if (activeJobId) this.pollJob(activeJobId, true)
    },
    pendingItemLabel(item) {
      const actions = { install: "安装插件", update: "更新插件", uninstall: "卸载插件" }
      const sources = { "webui.environment": "环境配置", "webui.protocol": "机器人接入", "webui.config": "系统配置", "webui.ai": "AI 配置", "webui.nonebot-store": "插件依赖", "runtime.plugins": "插件变更" }
      if (item.source?.startsWith("webui.update:")) return (COMPONENT_META[item.component]?.name || "版本") + "更新"
      return actions[item.action] || sources[item.source] || "系统变更"
    },
    changeSource(source) {
      if (source === "aliyun") this.options.method = "git"
      this.checkUpdates(false)
    },
    setResourcePolicy(disabled) {
      this.resourceUpdatesDisabled = typeof disabled === "boolean" ? disabled : null
      this.resourcePolicyDraft = disabled === true
    },
    async loadResourcePolicy() {
      if (this.resourceUpdatesDisabled !== null || this.savingResourcePolicy) return
      const token = getAuthToken()
      try {
        const response = await this.getRequest(`${this.$root.prefix}/system/update/resource-policy`, {}, { suppressErrorToast: true })
        if (response?.suc && !this.destroyed && token === getAuthToken() && this.resourceUpdatesDisabled === null) {
          this.setResourcePolicy(response.data?.resource_updates_disabled)
        }
      } catch { /* 版本检查也会带回设置；两者都失败时保持禁用。 */ }
    },
    async saveResourcePolicy(disabled) {
      if (this.savingResourcePolicy) return
      const token = getAuthToken()
      const current = () => !this.destroyed && token === getAuthToken() && !isBusinessNetworkFrozen()
      this.savingResourcePolicy = true
      try {
        if (!disabled) {
          await this.$confirm("下次启动时，若本地资源缺失或不符合本体要求，真寻会自动下载官方资源并覆盖同名文件。请先备份第三方资源。", "恢复资源更新？", { type: "warning", confirmButtonText: "恢复更新", cancelButtonText: "保持关闭" })
        }
        if (!current()) return
        const response = await this.postRequest(`${this.$root.prefix}/system/update/resource-policy`, { disabled }, { suppressErrorToast: true })
        if (!current()) return
        if (!response?.suc || response.data?.resource_updates_disabled !== disabled) throw new Error(response?.info || "资源设置保存失败。")
        this.setResourcePolicy(disabled)
        if (disabled && this.jobs.resource?.startup_resource && this.jobs.resource.state !== "recovery_required") this.$delete(this.jobs, "resource")
        this.$message.success(disabled ? "已关闭资源更新，保留本地资源。" : "已恢复资源更新，下次启动时自动检查。")
        this.checkUpdates(false)
      } catch (error) {
        if (!current()) return
        this.resourcePolicyDraft = this.resourceUpdatesDisabled === true
        if (error === "cancel" || error === "close") return
        this.$message.error(error.response?.data?.detail || error.message || "资源设置保存失败，请重新检查。")
        this.checkUpdates(false)
      } finally { this.savingResourcePolicy = false }
    },
    async checkUpdates(refresh) {
      if (this.destroyed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      this.updateController?.abort()
      const controller = new AbortController()
      this.updateController = controller
      const options = { signal: controller.signal, suppressErrorToast: true }
      const sequence = ++this.updateReadSequence
      const epoch = businessNetworkEpoch()
      const token = getAuthToken()
      const current = () => sequence === this.updateReadSequence && !this.destroyed && !isBusinessNetworkFrozen() && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()
      this.checking = true; this.updateError = ""
      this.updateInfo = null
      this.statusLoadedAt = 0
      const query = { channel: this.options.channel, source: this.options.source }
      try {
        const response = refresh
          ? await this.postRequest(`${this.$root.prefix}/system/update/check`, query, options)
          : await this.getRequest(`${this.$root.prefix}/system/update/status`, query, options)
        if (!current()) return
        if (response?.suc !== true || !response.data) throw new Error(response?.info || "版本信息获取失败。")
        const { channel, source } = response.data
        if ((channel && channel !== query.channel) || (source && source !== query.source)) throw new Error("更新源或通道已变化，请重新检查。")
        this.updateInfo = response.data
        if (!this.savingResourcePolicy) this.setResourcePolicy(response.data.resource_updates_disabled)
        this.statusLoadedAt = Date.now()
        if (response.data.errors && response.data.errors.length) this.updateError = "官方版本服务暂时不可用，请稍后重试。"
        const pendingId = response.data.pending_job?.job_id
        if (pendingId) {
          // 返回前台时也跟踪服务器正在处理的任务，不再恢复上一次的浏览器记录。
          sessionStorage.setItem("zhenxun_update_job_id", pendingId)
          this.pollJob(pendingId, true)
        }
        const automatic = response.data.resource_startup_job
        const currentResource = this.jobs.resource
        const activeJobId = sessionStorage.getItem("zhenxun_update_job_id")
        if (this.statusStale && activeJobId && !response.data.pending_job) this.pollJob(activeJobId, true)
        if (automatic && (!this.resourceUpdatesDisabled || automatic.state === "recovery_required") && !this.destroyed && (!currentResource || !currentResource.created_at || currentResource.created_at <= automatic.created_at)) {
          this.$set(this.jobs, "resource", automatic)
          if (!response.data.pending_job && (!activeJobId || activeJobId === automatic.job_id || (currentResource?.startup_resource && activeJobId === currentResource.job_id)) && (automatic.next_retry_at || !["completed", "failed", "cancelled", "recovery_required"].includes(automatic.state) || (automatic.state === "completed" && !automatic.runtime_ready))) {
            sessionStorage.setItem("zhenxun_update_job_id", automatic.job_id)
            this.pollJob(automatic.job_id)
          }
        }
      } catch (error) { if (current()) this.updateError = error.response?.data?.detail || error.message || "版本信息获取失败。" }
      finally { if (sequence === this.updateReadSequence) { this.checking = false; this.updateController = null } }
    },
    jobFor(component) { return this.jobs[component] },
    canDismissJob(job) {
      return job.state === "failed" && !job.next_retry_at && job.apply_mode !== "recovery_required"
    },
    versionTagType(component) {
      if (component.disabled) return "info"
      if (this.isPendingUpdate(component.key)) return "warning"
      if (this.updateError) return "danger"
      if (component.blocked) return "danger"
      if (component.updateAvailable) return "warning"
      return component.comparable ? "success" : "info"
    },
    versionTagLabel(component) {
      if (component.disabled) return "已关闭"
      if (this.isPendingUpdate(component.key)) return "待重启"
      if (this.checking) return "检查中"
      if (this.updateError) return "检查失败"
      if (!this.updateInfo) return "未检查"
      if (component.blocked) return "已屏蔽"
      if (component.updateAvailable) return "可更新"
      return component.comparable ? "已是最新" : "版本未知"
    },
    isPendingUpdate(component) { return this.jobFor(component)?.state === "pending_restart" },
    isDownloading(component) { return ["queued", "preparing"].includes(this.jobFor(component)?.state) },
    isUpdating(component) { const job = this.jobFor(component); return Boolean(job && !["completed", "failed", "cancelled", "recovery_required"].includes(job.state)) },
    updateButtonLabel(component) { if (!component.updateAvailable) return "重新安装"; return component.key === "resource" ? "更新资源" : component.key === "webui" ? "更新并刷新" : "下载更新" },
    canUpdate(component) {
      if (component.disabled || (component.key === "resource" && this.savingResourcePolicy)) return false
      if (!component.known || this.checking || this.startingKey || this.statusStale || component.latestVersion === "未知") return false
      if (this.jobFor(component.key)?.state === "recovery_required" || component.blocked || this.isUpdating(component.key)) return false
      return component.key !== "webui" || (component.manifestAvailable && component.compatible)
    },
    jobProgressStatus(job) { if (["failed", "recovery_required"].includes(job.state)) return "exception"; if (job.apply_mode === "webui_refresh_pending") return "warning"; if (job.state === "completed") return "success"; return undefined },
    jobStateLabel(job) {
      if (job.apply_mode === "recovery_required") return "自动恢复未完成，请核对更新备份：" + updateErrorText(job.error)
      if (job.state === "failed" && job.rollback_confirmed && job.error !== "health_check_failed_rolled_back") return "更新失败，已回滚：" + updateErrorText(job.error)
      if (job.apply_mode === "webui_refresh_pending") return "页面已发布，刷新待重试，无需重启 Bot"
      if (job.retry_resolved) return "后续操作已使资源就绪，本次失败记录保留"
      if (job.state === "recovery_required") return "资源恢复结果待核验，已暂停自动覆盖，请保留备份并处理"
      if (job.startup_resource && job.state === "completed" && !job.runtime_ready) return "资源已应用，等待渲染组件恢复"
      if (job.startup_resource && job.state === "failed" && job.next_retry_at) return "本轮更新失败，等待自动重试：" + updateErrorText(job.error)
      const labels = { queued: "等待执行", preparing: "正在下载并校验", staged: "更新包已就绪", pending_restart: job.fallback_reason ? `${FALLBACK_REASON_LABELS[job.fallback_reason] || "资源热更新未完成"}，等待重启应用` : job.restart_available ? "已下载，等待确认重启应用" : "已下载，等待手动重启应用", restart_requested: "正在重启并应用", applying: job.component === "resource" ? "正在热更新资源" : "正在应用更新", verifying: "正在验证新版本", completed: job.apply_mode === "hot_reloaded" ? "资源已热更新" : "更新完成", cancelled: "已取消，暂存的更新文件已删除", failed: `更新失败：${updateErrorText(job.error)}` }
      return labels[job.state] || job.state
    },
    jobSourceLabel(job) {
      if (!job) return ""
      const attempts = job.attempted_sources || []
      const source = job.effective_source || attempts[attempts.length - 1] || job.source
      const label = source === "aliyun" ? "阿里云" : "GitHub"
      if (!job.effective_source) return attempts.length ? `已尝试：${attempts.map(item => item === "aliyun" ? "阿里云" : "GitHub").join(" → ")}` : `更新源：${label}`
      return attempts.length > 1 ? `阿里云传输失败，实际来源：${label}` : `实际来源：${label}`
    },
    async startUpdate(component) {
      if (!this.canUpdate(component)) return
      const { source, channel, method } = this.options
      const force = component.key === "bot" && this.options.force
      const skipDependencySync = component.key === "bot" && this.options.skip_dependency_sync
      let warning = force ? "强制更新会覆盖官方管理范围内的本地源码改动。系统会先创建备份，是否继续？" : `将从官方仓库更新${component.name}，是否继续？`
      if (skipDependencySync) warning = `${warning} 本次更新将关闭依赖同步。`
      try { await this.$confirm(warning, "确认更新", { type: force || skipDependencySync ? "warning" : "info", confirmButtonText: "继续更新" }) } catch (error) { return }
      if (this.destroyed || !this.componentCards.includes(component) || !this.canUpdate(component)) return
      try {
        this.startingKey = component.key
        const response = await this.postRequest(`${this.$root.prefix}/system/update/jobs`, { component: component.key, channel, method, source, force, skip_dependency_sync: skipDependencySync })
        if (!response || !response.suc) throw new Error(response && response.info)
        this.$set(this.jobs, component.key, response.data)
        sessionStorage.setItem("zhenxun_update_job_id", response.data.job_id)
        this.pollJob(response.data.job_id)
      } catch (error) { this.$message.error(error.response?.data?.detail || error.message || "更新任务创建失败。") }
      finally { this.startingKey = "" }
    },
    restartChangeText,
    loadRestartStatus(event) {
      return this.$store.dispatch("restartStatus/refresh", {
        request: options => this.getRequest(this.$root.prefix + "/system/restart/status", {}, options),
        alive: () => !this.destroyed,
        force: event?.type === "click",
      })
    },
    async restartWorker() {
      if (!this.restartStatus.launcher_managed || this.restarting) return
      this.restarting = true
      const warning = hasDirtyState() ? "当前页面有尚未保存的修改，重启后会丢失。是否继续？" : "重启会短暂断开所有 Bot 和 WebUI 连接，是否继续？"
      try { await this.$confirm(warning, "确认重启", { type: "warning", confirmButtonText: "确认重启" }) } catch (error) { this.restarting = false; return }
      if (this.destroyed) { this.restarting = false; return }
      try { await requestRestartWithRecovery(this, { request: () => this.postRequest(`${this.$root.prefix}/system/restart`, {}), recovery: { policy: "preserve", returnRoute: "/about", message: "正在等待 launcher 启动新的真寻进程。" } }) }
      catch (error) { this.$message.error(error.response?.data?.detail || error.message || "重启请求失败。") }
      finally { this.restarting = false }
    },
    async applyUpdate(job) {
      if (!job?.job_id || this.applyingJobId) return
      this.applyingJobId = job.job_id
      try {
        await requestRestartWithRecovery(this, {
          request: () => this.postRequest(`${this.$root.prefix}/system/update/jobs/${job.job_id}/apply`, {}),
          recovery: { policy: "preserve", returnRoute: "/about", message: "正在重启并应用已校验的更新。" },
        })
      } catch (error) {
        this.$message.error(error.response?.data?.detail || error.message || "更新应用请求失败。")
      } finally {
        if (this.applyingJobId === job.job_id) this.applyingJobId = ""
      }
    },
    /**
     * 取消等待重启应用的更新，删除暂存文件并撤销待重启标记
     * @param {object} job 更新任务
     */
    async cancelUpdate(job) {
      if (!job?.job_id || this.cancellingJobId || this.applyingJobId) return
      const downloading = ["queued", "preparing"].includes(job.state)
      const notice = downloading ? "将停止下载并删除已下载的文件。" : "将删除已下载的更新文件，之后重启不会再应用这次更新。"
      try { await this.$confirm(notice, "取消更新", { type: "warning", confirmButtonText: downloading ? "取消下载" : "取消更新", cancelButtonText: "保留" }) } catch (error) { return }
      this.cancellingJobId = job.job_id
      try {
        const response = await this.postRequest(`${this.$root.prefix}/system/update/jobs/${job.job_id}/cancel`, {})
        if (!response || !response.suc) throw new Error(response && response.info)
        this.pollSequence += 1
        if (this.pollTimer) window.clearTimeout(this.pollTimer)
        this.pollTimer = null
        this.$set(this.jobs, response.data.component, response.data)
        sessionStorage.removeItem("zhenxun_update_job_id")
        this.$message.success(response.info || "已取消待应用的更新。")
        window.dispatchEvent(new Event("zhenxun-restart-status-changed"))
      } catch (error) { this.$message.error(error.response?.data?.detail || error.message || "取消更新失败。") }
      finally { this.cancellingJobId = "" }
    },
    /**
     * 更新包就绪后提示重启，launcher 托管时可直接重启应用
     * @param {object} job 等待重启应用的更新任务
     */
    async promptRestart(job) {
      if (!this.restartStatusKnown || this.restartStatus.reconciliation_pending || this.destroyed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const name = COMPONENT_META[job.component]?.name || "组件"
      if (!job.restart_available) {
        this.$alert(`${name}更新已下载并校验，需要手动重启真寻后才能生效。`, "需要重启", { type: "warning", confirmButtonText: "知道了" }).catch(() => {})
        return
      }
      try { await this.$confirm(`${name}更新已下载并校验，需要重启真寻后才能生效。是否立即重启应用？`, "需要重启", { type: "warning", confirmButtonText: "立即重启", cancelButtonText: "稍后" }) } catch (error) { return }
      if (this.jobFor(job.component)?.job_id === job.job_id && this.isPendingUpdate(job.component)) this.applyUpdate(job)
    },
    /** WebUI 文件更新后提示刷新页面 */
    async promptRefresh() {
      try { await this.$confirm("WebUI 已更新，刷新页面后生效。是否立即刷新？", "需要刷新", { type: "success", confirmButtonText: "立即刷新", cancelButtonText: "稍后" }) } catch (error) { return }
      window.location.reload()
    },
    pollJob(jobId, immediate = false, retryCount = 0) {
      if (this.destroyed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (this.pollTimer) window.clearTimeout(this.pollTimer)
      this.pollController?.abort()
      const controller = new AbortController()
      this.pollController = controller
      const sequence = ++this.pollSequence
      const epoch = businessNetworkEpoch()
      const token = getAuthToken()
      const current = () => !this.destroyed && sequence === this.pollSequence && !document.hidden && !isBusinessNetworkFrozen() && hasValidAuthToken() && token === getAuthToken() && epoch === businessNetworkEpoch()
      this.pollTimer = window.setTimeout(async () => {
        if (!current()) return
        try {
          const response = await this.getRequest(`${this.$root.prefix}/system/update/jobs/${jobId}`, {}, { signal: controller.signal, suppressErrorToast: true })
          if (!response?.suc || response.data?.job_id !== jobId) throw new Error(response?.info || "更新记录不匹配")
          const job = response.data
          if (!current()) return
          this.statusStale = false
          if (job.retry_paused) {
            sessionStorage.removeItem("zhenxun_update_job_id")
            this.$delete(this.jobs, "resource")
            return
          }
          if (job.retry_job_id) {
            sessionStorage.setItem("zhenxun_update_job_id", job.retry_job_id)
            this.pollJob(job.retry_job_id)
            return
          }
          const previousJob = this.jobs[job.component]
          const previousState = previousJob?.job_id === jobId ? previousJob.state : null
          this.$set(this.jobs, job.component, job)
          if (job.startup_resource && job.state !== "recovery_required" && (job.next_retry_at || (job.state === "completed" && !job.runtime_ready))) this.pollJob(jobId, false, 0)
          else if (!["completed", "failed", "pending_restart", "cancelled", "recovery_required"].includes(job.state)) this.pollJob(jobId, false, 0)
          else if (job.state === "pending_restart") { await this.loadRestartStatus(); if (current() && previousState && previousState !== "pending_restart") this.promptRestart(job) }
          else if (job.state === "completed") {
            sessionStorage.removeItem("zhenxun_update_job_id")
            if (job.apply_mode === "webui_refresh_pending") this.$message.warning("页面已发布，刷新待重试，无需重启 Bot。")
            else if (job.apply_mode === "webui_refresh") this.promptRefresh()
            else this.$message.success(job.apply_mode === "hot_reloaded" ? "资源已热更新，无需重启。" : `${COMPONENT_META[job.component].name}更新完成。`)
            await this.checkUpdates(true); if (current()) await this.loadRestartStatus()
          }
          else {
            sessionStorage.removeItem("zhenxun_update_job_id")
            if (job.state !== "cancelled" && (previousState || !immediate)) this.$message.error(this.jobStateLabel(job))
            await this.loadRestartStatus()
          }
        } catch (error) {
          if (!current()) return
          if (error.response?.status === 404 && error.response.data?.detail === "更新任务不存在。" &&
              this.updateInfo && this.updateInfo.pending_job?.job_id !== jobId &&
              sessionStorage.getItem("zhenxun_update_job_id") === jobId) {
            sessionStorage.removeItem("zhenxun_update_job_id")
            this.statusStale = false
            await this.loadRestartStatus()
            return
          }
          if (retryCount < 3) this.pollJob(jobId, false, retryCount + 1)
          else this.statusStale = true
        } finally {
          if (sequence === this.pollSequence) this.pollController = null
        }
      }, immediate ? 0 : 1500)
    },
  },
}
</script>

<style lang="scss" scoped>
.backup-header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-bottom:clamp(14px,1.5cqi,22px); }
.backup-header a { display:inline-flex; align-items:center; gap:4px; color:var(--primary-color); font-size:14px; min-height:44px; }
.restart-changes li { flex-wrap: wrap; overflow-wrap: anywhere; border-radius:12px; padding:10px 14px; background:color-mix(in srgb,var(--gold) 14%,var(--palette-paper)); }
.restart-changes li > span { font-size:13px; }
.restart-changes summary { cursor:pointer; color:var(--text-color-secondary); }
.restart-changes code { white-space: normal; overflow-wrap: anywhere; }
.about-page { min-height: 100%; padding: clamp(12px,2cqi,32px); color: var(--text-color); }
.about-heading {
  display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap;
  padding:clamp(14px,1.8cqi,24px); border-radius:var(--palette-radius);
  background:linear-gradient(110deg,var(--ops-selected),var(--palette-paper) 80%);
}
.about-actions { display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
.restart-notice { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-top:14px; padding:14px 16px; border-radius:12px; border-left:4px solid var(--warning-color); background:color-mix(in srgb,var(--gold) 15%,var(--palette-paper)); overflow-wrap:anywhere; }
.restart-notice > div { min-width:0; }
.restart-notice strong, .restart-notice p { margin: 0; }.restart-notice p, .restart-notice > span { margin-top: 4px; color: var(--text-color-secondary); font-size: 12px; }
.restart-required-note { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding: 7px 10px; border-radius: 4px; background: rgba(230,162,60,.12); color: var(--warning-color); font-size: 12px; }
.pending-items { display: grid; gap: 4px; margin: 9px 0 0; padding: 0; list-style: none; }.pending-items li { display: flex; min-width: 0; align-items: baseline; gap: 8px; font-size: 12px; }.pending-items code { overflow-wrap: anywhere; color: var(--text-color-secondary); }
.brand-block { display:flex; align-items:center; gap:16px; min-width:0; }
.brand-block img { border-radius:50%; object-fit:cover; border:3px solid var(--palette-paper); }
.brand-block p { margin:4px 0 0; color:var(--text-color-secondary); font-size:14px; }
h1 { margin:0; }
.update-section { margin-top:24px; }
.zx-section-heading { flex-wrap:wrap; align-items:center; }
.update-options { display:flex; gap:8px; align-items:center; }
.update-options .el-select { width:160px; }
.advanced-options { display: flex; flex-direction: column; gap: 10px; }.advanced-options label { color: var(--text-color-secondary); font-size: 12px; }.advanced-options p { margin: 0; color: var(--text-color-secondary); font-size: 12px; line-height: 1.5; }
.advanced-options .el-checkbox { display:flex; align-items:center; min-height:44px; margin:-6px 0; }
.inline-alert { margin-top:14px; padding:12px; border-radius:12px; font-size:14px; overflow-wrap:anywhere; }
.inline-alert.error { color:var(--danger-color); background:color-mix(in srgb,var(--danger-color) 8%,var(--palette-paper)); }
.inline-alert.warning { color:var(--warning-color); background:color-mix(in srgb,var(--gold) 15%,var(--palette-paper)); }
.version-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,296px),1fr)); gap:16px; margin-top:16px; }
.version-card { display:flex; min-width:0; flex-direction:column; padding:clamp(14px,1.6cqi,22px); border:1px solid var(--border-color-light); overflow-wrap:anywhere; }
.version-card-title { display:flex; align-items:center; flex-wrap:wrap; gap:10px; }
.version-card-title h3 { margin:0; font-size:17px; font-weight:700; }
.version-card-title .el-tag { margin-left:auto; }
.component-icon.resource { --wash:var(--mint); }
.component-icon.webui { --wash:var(--rose); }
dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:20px 0; }
dt { color:var(--text-color-secondary); font-size:13px; }
dd { margin:5px 0 0; font:600 15px/1.5 var(--font-mono,monospace); }
.job-progress { margin: 0 0 14px; }.job-progress > span, .compatibility-note { display: block; margin-top: 6px; color: var(--text-color-secondary); font-size: 12px; line-height: 1.5; }.compatibility-note { margin: 0 0 14px; color: var(--warning-color); }
.blocked-note { color: var(--danger-color, #e05260); }
.version-actions,.pending-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.version-actions { margin-top:auto; border-top:1px solid var(--border-color-light); padding-top:14px; justify-content:space-between; }
.version-actions > span:not(.pending-actions) { color:var(--text-color-secondary); font-size:13px; }
.pending-actions .el-button { margin:0; }
.about-content { display: grid; grid-template-columns: 1.1fr 1fr 1fr; gap: 28px; padding: 30px 0; }.about-content article { min-width: 0; }.about-content p { color: var(--text-color-secondary); line-height: 1.75; }.about-content a { color: var(--primary-color); text-decoration: none; }.link-row { display: flex; flex-wrap: wrap; gap: 16px; }
footer { padding-top: 18px; border-top: 1px solid var(--border-color-light); color: var(--text-color-secondary); text-align: center; font-size: 13px; }
.backup-link { display: inline-flex; align-items: center; margin-top: 18px; color: var(--primary-color); font-weight: 500; text-decoration: none; }
.backup-link:hover { text-decoration: underline; }
.project-notes { margin:20px 0; }.project-notes summary { cursor:pointer; color:var(--text-color-secondary); padding:12px 0; }
@container workspace (max-width:760px) {
  .about-content { grid-template-columns:1fr; gap:14px; }
  .brand-block { gap:12px; }
  .brand-block img { width:54px; height:54px; }
  .about-actions { justify-content:space-between; }
  .about-actions .el-button { padding-inline:10px; }
  .pending-items li { flex-wrap:wrap; }
}
@container workspace (max-width:540px) {
  .update-options,.about-actions { width:100%; }
  .update-options .el-select { flex:1; min-width:0; }
  .update-options .el-button { padding-inline:8px; }
}
</style>
