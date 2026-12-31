<template>
  <section class="backup-section" aria-labelledby="backup-title">
    <header class="backup-heading">
      <div>
        <h2 id="backup-title">备份文件</h2>
        <span>仅支持 .zx 文件。恢复或切换数据库会重启 Bot。</span>
      </div>
      <div class="backup-heading-actions">
        <el-button icon="el-icon-refresh" size="small" :loading="loading" @click="refresh">刷新</el-button>
        <el-button icon="el-icon-upload2" size="small" :disabled="recovering" :loading="uploading !== null" @click="$refs.upload.click()">上传备份</el-button>
        <el-button icon="el-icon-coin" size="small" :disabled="restoring || !launcherManaged" :title="launcherManaged ? '' : manualRestartHint" @click="switching = true">切换数据库</el-button>
        <el-button type="primary" icon="el-icon-download" size="small" :disabled="running || recovering" @click="openExport">导出备份</el-button>
        <input ref="upload" type="file" accept=".zx" hidden @change="upload">
      </div>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <div v-if="restoreOffline" class="backup-progress" role="status">
      <el-alert :title="restoreLookup.hint" type="warning" :closable="false" show-icon />
      <el-button v-if="restoreLookup.paused" size="small" icon="el-icon-refresh" @click="retryLookup">重新查询原任务</el-button>
    </div>
    <el-progress v-if="uploading !== null" class="backup-upload" :percentage="uploading" />
    <div v-if="restore.state !== 'idle'" :class="['backup-restore', `is-${restoreView.type}`]">
      <div role="status">
        <strong><i v-if="restoreWorking" class="el-icon-loading"></i> {{ restoreView.title }}</strong>
        <p v-if="restoreView.detail">{{ restoreView.detail }}</p>
        <p v-for="note in restoreNotes" :key="note.text" :class="`is-${note.type}`">{{ note.text }}</p>
      </div>
      <div v-if="restore.state === 'preparing' && restore.preparation" class="preparation-status">
        <p v-for="note in (restore.preparation.checks || {}).deferred || []" :key="note">切换时核验：{{ note }}</p>
      </div>
      <restore-recovery v-if="recovering && !restoreOffline" :key="restore.operation_id + ':' + restore.revision" :task="restore"
        @submitted="trackRestore" @refresh="refresh" />
      <restore-progress v-else-if="!recovering" :task="restore" :offline="restoreOffline" :busy="retrying || canceling || restoreOffline" :allow-supplement="launcherManaged === true"
        @resume="retryPreparation" @cancel="cancelRestore" @supplement="supplement" />
      <el-button v-if="!restoring" :disabled="retrying" size="mini" @click="dismiss">清除状态</el-button>
    </div>
    <div v-if="running" class="backup-progress" role="status">
      <span v-if="status.stage === 'files'">
        {{ status.table ? "正在打包数据库 · " + status.table : "正在打包文件" }}
        <template v-if="status.total"> · {{ formatBytes(status.done) }} / {{ formatBytes(status.total) }}</template>
      </span>
      <span v-else>正在导出数据库</span>
      <el-progress v-if="status.stage === 'files' && status.total" :percentage="percent" />
      <span v-else-if="status.table">正在导出 {{ status.table }}（{{ status.done }} 行）</span>
    </div>
    <el-alert v-if="status.state === 'failed'" :title="`导出失败：${status.error}`" type="error" :closable="false" show-icon />
    <el-alert v-if="status.state === 'done' && status.manifest && status.manifest.skipped_files.length" :title="`有 ${status.manifest.skipped_files.length} 个文件读取失败未打包`" type="warning" :closable="false" show-icon />
    <p v-if="!launcherManaged && !loading" class="backup-hint">{{ manualRestartHint }}</p>
    <div v-if="items.length" class="backup-filter">
      <el-input v-model="search" clearable size="small" prefix-icon="el-icon-search" label="搜索备份文件名" placeholder="搜索备份文件名" />
      <span role="status">{{ search.trim() ? "匹配 " + filteredItems.length + " 份" : "共 " + items.length + " 份" }}</span>
    </div>
    <p v-if="!items.length && !error" class="backup-empty">{{ loading ? "正在读取备份…" : "暂无备份，可上传 .zx 文件或导出当前数据。" }}</p>
    <p v-else-if="items.length && !filteredItems.length" class="backup-empty">没有匹配的备份 <el-button type="text" @click="search = ''">清除搜索</el-button></p>
    <article v-for="item in filteredItems" :key="item.name" class="backup-item">
      <div class="backup-name">
        <palette-icon name="box" :size="19" />
        <strong>{{ item.name }}</strong>
        <el-tag v-if="item.encrypted" size="mini" type="success">已加密</el-tag>
      </div>
      <span>{{ formatTime(item.created_at) }} · {{ formatBytes(item.size) }}</span>
      <div class="backup-item-actions">
        <el-button size="mini" icon="el-icon-refresh-left" :disabled="restoring || !launcherManaged" :title="launcherManaged ? '' : manualRestartHint" @click="restoreItem = item">恢复</el-button>
        <el-button size="mini" icon="el-icon-download" :disabled="recovering" :loading="downloading === item.name" @click="download(item)">下载</el-button>
        <el-button size="mini" icon="el-icon-delete" type="danger" plain :disabled="recovering" @click="remove(item)">删除</el-button>
      </div>
    </article>

    <el-dialog title="导出备份" :visible.sync="dialog" custom-class="backup-dialog" append-to-body width="min(600px, 94vw)" :close-on-click-modal="false">
      <p v-if="scanning" role="status"><i class="el-icon-loading"></i> 正在统计文件与依赖…</p>
      <template v-else-if="scan">
        <h3>备份内容</h3>
        <p class="backup-hint">数据库始终导出（仅含已加载插件的数据表）。</p>
        <el-checkbox-group v-model="categories" class="backup-categories">
          <el-checkbox v-for="(info, key) in scan.categories" :key="key" :label="key">
            {{ categoryLabels[key] }} <small>{{ info.files }} 个文件 · {{ formatBytes(info.bytes) }}</small>
          </el-checkbox>
        </el-checkbox-group>
        <template v-if="scan.directories && scan.directories.length">
          <h3>排除路径（可选）</h3>
          <el-select v-model="excludedPaths" multiple filterable placeholder="选择不导出的文件或目录" style="width: 100%">
            <el-option v-for="entry in scan.directories" :key="entry.path" :label="entry.path + ' · ' + formatBytes(entry.bytes)" :value="entry.path" />
          </el-select>
          <p class="backup-hint">排除的业务文件在恢复时需自行补充。</p>
        </template>
        <details v-if="scan.largest_files && scan.largest_files.length">
          <summary>最大的业务文件</summary>
          <p v-for="file in scan.largest_files.slice(0, 10)" :key="file.path" class="backup-hint">{{ file.path }} · {{ formatBytes(file.bytes) }}</p>
        </details>
        <template v-if="scan.dependencies.length">
          <h3>依赖（{{ scan.dependencies.length }}）</h3>
          <p class="backup-hint">默认记录以下全部依赖；恢复时优先安装原版本，不可用时降级或跳过提示。<template v-if="unsupportedCount">其中 {{ unsupportedCount }} 项需恢复后手动安装。</template></p>
          <p class="backup-dep-summary"><span v-for="group in dependencyGroups" :key="group.kind">{{ group.label }} {{ group.items.length }}</span></p>
          <el-checkbox v-model="advancedDeps">手动选择要记录的依赖</el-checkbox>
          <template v-if="advancedDeps">
            <div class="backup-deps-actions">
              <el-button size="mini" @click="extras = allExtras">全选</el-button>
              <el-button size="mini" @click="extras = []">清空</el-button>
              <small>已选 {{ extras.length }} / {{ scan.dependencies.length }}</small>
            </div>
            <section v-for="group in dependencyGroups" :key="group.kind" class="backup-dep-group">
              <h4>{{ group.label }}</h4>
              <el-checkbox-group v-model="extras" class="backup-deps">
                <el-checkbox v-for="item in group.items" :key="item.name" :label="item.name">
                  {{ item.name }}<small v-if="item.version"> {{ item.version }}</small>
                  <small v-if="item.kind === 'store' || item.kind === 'plugin'" class="backup-source">{{ item.sources.join("、") }}</small>
                  <small v-if="item.url" class="backup-source">直链安装：{{ item.url }}</small>
                  <small v-if="item.unsupported" class="backup-source is-unsupported">需手动安装：{{ item.unsupported }}</small>
                </el-checkbox>
              </el-checkbox-group>
            </section>
          </template>
        </template>
        <h3>加密</h3>
        <el-input v-model="password" type="password" show-password autocomplete="new-password" placeholder="留空则不加密" />
        <p v-if="!password && categories.includes('configuration')" class="backup-warning">未加密备份包含配置中的密钥、私钥和数据库连接信息，请妥善保管。</p>
      </template>
      <span slot="footer">
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :disabled="!scan || scanning" :loading="starting" @click="startExport">开始导出</el-button>
      </span>
    </el-dialog>
    <backup-restore-dialog :visible="Boolean(restoreItem)" :item="restoreItem" :labels="categoryLabels" @close="restoreItem = null" @uncertain="resumeSubmission" @submitted="restarted($event, '正在从备份恢复，完成后自动返回。')" />
    <backup-switch-dialog :visible="switching" @close="switching = false" @uncertain="resumeSubmission" @submitted="restarted($event, '正在切换数据库，完成后自动返回。')" />
  </section>
</template>

<script>
import { isAuthenticationExpired } from "@/utils/auth-session"
import axios from "axios"
import { getBaseUrl } from "@/utils/api"
import { apiErrorDetail } from "@/utils/api-error"
import { uploadBackupInChunks } from "@/utils/chunk-upload"
import { reasonLabels, reasonText } from "@/utils/plugin-operation"
import { startRestartRecovery } from "@/utils/restart-recovery"
import { formatBytes } from "@/utils/utils"
import RestoreProgress from "@/components/system/RestoreProgress.vue"
import RestoreRecovery from "./RestoreRecovery.vue"
import { newOperationId } from "@/utils/plugin-operation"
import { isBusinessNetworkFrozen } from "@/utils/restart-network"
import { canCancelRestore, migrationPhase, needsRestoreHandoff, restoreLookupLimit, restoreLookupStatus, readRestoreTask, restoreRunningStates, uncertainSubmission, restoreRetryPayload, restorePreparationLabels, restoreStateLabels, restoreDatabasePhase } from "@/utils/migrationRestore"
import BackupRestoreDialog from "./BackupRestoreDialog.vue"
import BackupSwitchDialog from "./BackupSwitchDialog.vue"

const DEPENDENCY_KINDS = {
  nonebot_plugin: "NoneBot 商店插件",
  manual: "手动依赖",
  store: "真寻商店插件依赖",
  plugin: "插件声明的依赖",
  venv: "虚拟环境第三方包",
  layer: "依赖层其他包",
}

export default {
  name: "BackupPanel",
  components: { RestoreProgress, RestoreRecovery, BackupRestoreDialog, BackupSwitchDialog },
  props: { launcherManaged: { type: Boolean, default: null } },
  data() {
    return {
      loading: false,
      error: "",
      items: [], search: "",
      status: { state: "idle" },
      timer: null,
      dialog: false,
      scanning: false,
      scan: null,
      categories: [],
      extras: [],
      excludedPaths: [],
      advancedDeps: false,
      password: "",
      starting: false,
      downloading: "",
      uploading: null,
      restore: { state: "idle" },
      restoreTimer: null,
      canceling: false, retrying: false, restoreOffline: false, restoreMisses: 0,
      restoreItem: null,
      switching: false,
      categoryLabels: { configuration: "配置", data: "插件数据", plugins: "插件代码", resources: "资源文件" },
    }
  },
  computed: {
    restoreLookup() { return restoreLookupStatus(this.restoreMisses) },
    filteredItems() {
      const keyword = this.search.trim().toLowerCase()
      return keyword ? this.items.filter(item => item.name.toLowerCase().includes(keyword)) : this.items
    },
    manualRestartHint() {
      return this.launcherManaged == null
        ? "暂未确认自动重启状态，恢复和切换数据库暂不可用。"
        : "恢复和切换数据库需要由启动器托管 Bot。"
    },
    running() { return this.status.state === "running" },
    percent() { return Math.min(100, Math.floor((this.status.done / this.status.total) * 100)) },
    recovering() { return this.restore.state === "recovery_required" },
    restoring() { return this.restoreOffline || restoreRunningStates.includes(this.restore.state) },
    allExtras() {
      return (this.scan?.dependencies || []).map(item => item.name)
    },
    unsupportedCount() {
      return (this.scan?.dependencies || []).filter(item => item.unsupported).length
    },
    dependencyGroups() {
      const items = this.scan?.dependencies || []
      return Object.entries(DEPENDENCY_KINDS)
        .map(([kind, label]) => ({ kind, label, items: items.filter(item => item.kind === kind) }))
        .filter(group => group.items.length)
    },
    restoreNotes() {
      const report = this.restore.dependencies || {}
      const layer = report.layer || {}
      const notes = []
      if (this.restore.recovery_archive) notes.push({ type: "info", text: "冲突配置已另存，请妥善保管：" + this.restore.recovery_archive })
      if (this.restore.historical_result) notes.push({ type: "warning", text: "这是历史记录，不代表已通过当前版本的迁移验证。" })
      if (this.restore.cleanup_error) notes.push({ type: "warning", text: "已确认的结果保持不变，临时材料待清理：" + this.restore.cleanup_error })
      const rollbackLabels = { target_database: "目标数据库", original_instance: "原实例启动", dependencies: "依赖层", files: "文件", orm: "插件 ORM" }
      const rollbackStates = { confirmed: "已确认", pending: "等待核验", unconfirmed: "结果未确认", not_applicable: "无需回退" }
      Object.entries(this.restore.rollback_components || {}).forEach(([name, state]) => {
        notes.push({ type: state === "unconfirmed" ? "warning" : "info", text: (rollbackLabels[name] || name) + "：" + (rollbackStates[state] || state) })
      })
      if (this.restore.report?.preserved_tables?.length) notes.push({ type: "info", text: "已保留目标独有表：" + this.restore.report.preserved_tables.join("、") })
      if (layer.state === "failed") {
        notes.push({ type: "error", text: `插件依赖层安装失败，商店插件与恢复的依赖都未生效：${reasonText(layer.error_code)}${layer.detail ? `（${layer.detail}）` : ""}。请在插件商店查看依赖事务后处理。` })
      } else if (layer.state === "pending") {
        notes.push({ type: "info", text: this.restore.state === "preparing" ? "依赖候选尚未生效，原实例仍使用当前依赖；准备通过后自动切换。" : "插件依赖正在应用或等待启动验证。" })
      } else if (layer.warnings?.length) {
        notes.push({ type: "warning", text: `插件依赖已安装，但有以下问题未解决：${layer.warnings.join("；")}` })
      }
      const implied = Object.entries(report.implied || {})
      if (implied.length) {
        notes.push({ type: "info", text: `以下依赖作为其他依赖的子依赖处理，按当前平台决定是否安装：${implied.map(([name, owner]) => `${name}（${owner}）`).join("、")}` })
      }
      if (report.source_graph_unconfirmed) notes.push({ type: "info", text: "源平台依赖关系未完整确认，实际恢复以目标平台解析结果为准。" })
      const results = this.restore.report?.changes || this.restore.report?.table_results || {}
      Object.entries(results).forEach(([name, result]) => {
        if (result && typeof result === "object" && ["inserted", "updated", "skipped", "preserved", "retained"].some(key => key in result)) {
          notes.push({ type: "info", text: name + "：新增 " + (result.inserted || 0) + "，更新 " + (result.updated || 0) + "，保留 " + (result.retained || result.preserved || result.skipped || 0) })
        }
      })
      return notes
    },
    restoreError() {
      const restore = this.restore
      if (!restore.error_code || !reasonLabels[restore.error_code]) return restore.error
      return `依赖无法安装：${reasonLabels[restore.error_code]}${restore.error_detail ? `（${restore.error_detail}）` : ""}`
    },
    restoreWorking() {
      if (this.restoreOffline) return false
      if (this.recovering) return Boolean(this.restore.recovery_pending)
      if (!this.restoring || ["awaiting_orm", "recovery_required"].includes(this.restore.state)) return false
      return this.restore.state !== "preparing" || !["waiting_decision", "blocked", "interrupted", "waiting_confirmation", "waiting_credentials", "cleanup_pending"].includes(this.restore.preparation?.phase)
    },
    restoreView() {
      const restore = this.restore
      const databasePhase = restoreDatabasePhase(restore)
      if (databasePhase) return { type: "info", title: databasePhase, detail: "请等待当前阶段完成，不要重复提交。" }
      const action = restore.kind === "switch" ? "切换数据库" : restore.supplement_of ? "补充恢复" : "恢复"
      const incomplete = this.restoreNotes.some(note => note.type !== "info")
      const preparation = restore.preparation || {}
      return {
        preparing: { type: preparation.error || preparation.confirmation_required ? "warning" : "info", title: restorePreparationLabels[preparation.phase] || "正在在线准备", detail: preparation.issue ? "" : preparation.error || (preparation.confirmation_required ? "请核对调整后的恢复范围。" : "原实例继续运行；候选通过后自动短暂停机切换，无需手动重启。") },
        awaiting_orm: { type: "warning", title: "等待控制台处理插件数据库", detail: restore.error },
        snapshot_ready: { type: "info", title: "最终快照已保存", detail: "等待旧进程退出后应用" },
        applying: { type: "info", title: "正在应用依赖和文件" },
        verifying: { type: "info", title: "数据已导入，正在验证新进程", detail: "验证完成前业务入口保持关闭，回滚材料仍保留" },
        committing: { type: "info", title: "验证通过，正在结算提交", detail: "中断后继续结算，不会重复导入" },
        rollback_verifying: { type: "warning", title: "正在验证回滚后的原实例" },
        rollback_target: { type: "warning", title: "正在回退目标数据库", detail: "仅撤销本任务变化，保留原有表和无关数据" },
        recovery_required: restore.recovery_pending
          ? { type: "info", title: "已提交回滚，等待重启核验", detail: "连接可能短暂中断，页面将自动续查。请勿重复提交。" }
          : { type: "error", title: "迁移结果待核验", detail: "业务已暂停。请保留原备份和任务目录，先检查回滚条件。" },
        done_partial: { type: "warning", title: restore.supplement_of ? "本轮补充完成，仍有未恢复项" : "已完成经确认的部分恢复",
          detail: restore.remaining?.length ? `来自 ${restore.name} · ${restore.remaining.length} 项可再次预检，请保留原备份。` : "未恢复内容见明细" },
        canceled: { type: "info", title: "任务已取消" },
        pending: { type: "info", title: migrationPhase(restore), detail: "候选已准备，正在停写排空并保存最终快照" },
        importing: { type: "info", title: `正在${action}：导入数据` },
        failed_import: { type: "warning", title: "导入失败，正在回滚", detail: restore.error },
        rollback_import: { type: "warning", title: "导入失败，正在回滚", detail: restore.error },
        done: { type: incomplete ? "warning" : "success", title: incomplete ? `${action}完成，但有部分内容未生效` : `${action}完成`, detail: restore.kind === "switch" ? "已通过新数据库的启动验证" : `来自 ${restore.name}` },
        failed: { type: "error", title: `${action}未执行`, detail: `${this.restoreError}。没有做任何改动。` },
        rolled_back: { type: "warning", title: `${action}失败，已回滚到之前的状态`, detail: restore.error },
        rollback_failed: { type: "error", title: `${action}失败，回滚也失败了`, detail: `导入错误：${restore.error}；回滚错误：${restore.rollback_error}。请检查数据库后手动处理。` },
      }[restore.state] || { type: "info", title: restoreStateLabels[restore.state] || restore.state }
    },
  },
  mounted() { this.requestGeneration = 0; window.addEventListener("zhenxun-auth-expired", this.stopReads); document.addEventListener("visibilitychange", this.visibilityChanged); this.refresh() },
  beforeDestroy() { this.requestGeneration += 1; this.disposed = true; window.removeEventListener("zhenxun-auth-expired", this.stopReads); document.removeEventListener("visibilitychange", this.visibilityChanged); clearTimeout(this.timer); clearTimeout(this.restoreTimer) },
  methods: {
    retryLookup() { this.restoreMisses = 0; return this.refresh() },
    stopReads() {
      this.requestGeneration += 1
      clearTimeout(this.timer); clearTimeout(this.restoreTimer)
      this.loading = false
    },
    visibilityChanged() {
      this.requestGeneration += 1
      clearTimeout(this.timer); clearTimeout(this.restoreTimer)
      if (!document.hidden && !this.disposed) this.refresh()
    },
    formatBytes,
    api(path) { return `${this.$root.prefix}/backup${path}` },
    formatTime(value) { return new Date(value).toLocaleString() },
    async refresh() {
      if (this.disposed || document.hidden || isAuthenticationExpired() || isBusinessNetworkFrozen()) return
      const generation = ++this.requestGeneration
      clearTimeout(this.restoreTimer)
      this.loading = true; this.error = ""
      let taskRead = false
      const id = sessionStorage.getItem("zhenxun_restore_operation")
      try {
        if (id && id !== this.restore.operation_id) this.restoreOffline = true
        const restore = await readRestoreTask(this, false, id)
        if (this.disposed || generation !== this.requestGeneration || id !== sessionStorage.getItem("zhenxun_restore_operation")) return
        taskRead = true
        this.trackRestore(restore)
        if (isBusinessNetworkFrozen()) return
        const [list, status] = await Promise.all([
          this.getRequest(this.api("/list")),
          this.getRequest(this.api("/export")),
        ])
        if (this.disposed || generation !== this.requestGeneration) return
        if (!list?.suc) throw new Error(list?.info)
        this.items = list.data
        this.track(status?.data)
      } catch (error) {
        if (!this.disposed && generation === this.requestGeneration) {
          if (isBusinessNetworkFrozen()) return
          if (!taskRead && id && ![401, 403].includes(error.response?.status)) {
            if (id === sessionStorage.getItem("zhenxun_restore_operation")) this.waitForRestore(id)
          } else {
            if (!taskRead && id) this.restoreMisses = restoreLookupLimit
            this.error = apiErrorDetail(error, taskRead ? "备份列表读取失败" : "迁移状态读取失败")
          }
        }
      }
      finally { if (!this.disposed && generation === this.requestGeneration) this.loading = false }
    },
    track(status) {
      if (this.disposed || document.hidden || isAuthenticationExpired() || isBusinessNetworkFrozen()) return
      const generation = this.requestGeneration
      const wasRunning = this.running
      this.status = status || { state: "idle" }
      clearTimeout(this.timer)
      if (this.running) {
        this.timer = setTimeout(async () => {
          const response = await this.getRequest(this.api("/export"), {}, { suppressErrorToast: true }).catch(() => null)
          if (!this.disposed && generation === this.requestGeneration && !isAuthenticationExpired()) this.track(response?.data || this.status)
        }, 1000)
      } else if (wasRunning) {
        if (this.status.state === "done") this.$message.success("备份导出完成")
        this.refresh()
      }
    },
    resumeSubmission(operationId) {
      this.restoreItem = null
      this.switching = false
      sessionStorage.setItem("zhenxun_restore_operation", operationId)
      this.restoreOffline = true
      this.retryLookup()
    },
    waitForRestore(id, missing = false) {
      this.restoreOffline = true
      if (id !== this.restore.operation_id) this.restore = { state: "idle", operation_id: id }
      if (missing || this.restoreMisses || this.restore.state === "idle") this.restoreMisses++
      clearTimeout(this.restoreTimer)
      if (!this.restoreLookup.paused) this.pollRestore()
    },
    trackRestore(restore) {
      if (this.disposed || document.hidden || isAuthenticationExpired() || isBusinessNetworkFrozen()) return
      if (restore?.unconfirmed) return this.waitForRestore(restore.operation_id, true)
      if (restore?.operation_id && restore.operation_id === this.restore.operation_id && restore.revision < this.restore.revision) return this.pollRestore()
      this.restoreMisses = 0
      this.restoreOffline = false
      this.restore = restore || { state: "idle" }
      clearTimeout(this.restoreTimer)
      if (!this.restoring) {
        sessionStorage.removeItem("zhenxun_restore_operation")
        return
      }
      if (restore.operation_id) sessionStorage.setItem("zhenxun_restore_operation", restore.operation_id)
      if (this.recovering && !restore.recovery_pending) return
      if (needsRestoreHandoff(restore) && sessionStorage.getItem("zhenxun_restore_handoff") !== restore.operation_id) {
        this.handoff(restore.restart_info, "正在自动切换，完成后返回迁移结果。")
        return
      }
      this.pollRestore()
    },
    pollRestore() {
      const generation = this.requestGeneration
      const id = this.restore.operation_id
      clearTimeout(this.restoreTimer)
      this.restoreTimer = setTimeout(async () => {
        const task = await readRestoreTask(this, false, id).catch(error => {
          if ([401, 403].includes(error.response?.status)) return { denied: true }
          return null
        })
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired() || isBusinessNetworkFrozen()) return
        if (this.restore.operation_id !== id || (id && sessionStorage.getItem("zhenxun_restore_operation") !== id)) return
        if (task?.denied) {
          this.restoreMisses = restoreLookupLimit
          this.restoreOffline = true
          this.error = "无权读取迁移状态，请重新登录后刷新。"
          return
        }
        if (!task) return this.waitForRestore(id)
        if (this.restore.recovery_pending) this.error = ""
        this.trackRestore(task)
      }, this.restoreOffline && !this.restoreMisses ? 5000 : 2000)
    },
    supplement(indices) {
      if (!this.launcherManaged || this.restoring || !indices?.length) return
      return this.submitPreparation("/supplement", {
        parent: this.restore.operation_id, operation_id: newOperationId(), indices,
      }, this.restore.password_required)
    },
    retryPreparation(decision, indices) {
      if (this.restore.cancel_requested || !this.restore.preparation?.retryable) return
      return this.submitPreparation("/restore", restoreRetryPayload(this.restore, decision, indices), this.restore.preparation.password_required)
    },
    async submitPreparation(path, payload, passwordRequired) {
      if (this.restoreOffline || this.retrying || this.canceling || isAuthenticationExpired()) return
      const generation = this.requestGeneration
      this.error = ""
      this.retrying = true
      try {
        let password
        if (passwordRequired) {
          try {
            const answer = await this.$prompt("请输入原备份包密码", "补充解密密码", { inputType: "password", inputValidator: value => !!value || "请输入密码" })
            password = answer.value
          } catch { return }
        }
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        sessionStorage.setItem("zhenxun_restore_operation", payload.operation_id)
        const response = await this.postRequest(this.api(path), {
          ...payload, password,
        }, { suppressErrorToast: true })
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        if (!response?.suc) throw new Error(response?.info || "准备未能继续")
        sessionStorage.removeItem("zhenxun_restore_handoff")
        this.trackRestore(response.data.restore)
      } catch (error) {
        if (this.disposed || generation !== this.requestGeneration) return
        if (uncertainSubmission(error)) this.resumeSubmission(payload.operation_id)
        else {
          if (path === "/supplement") sessionStorage.removeItem("zhenxun_restore_operation")
          this.error = error.message || "重试失败，请查询原任务"
        }
      } finally { this.retrying = false }
    },
    async cancelRestore() {
      if (this.restoreOffline || this.canceling || !canCancelRestore(this.restore) || isAuthenticationExpired()) return
      const generation = this.requestGeneration
      this.canceling = true
      try {
        const response = await this.deleteRequest(this.api(`/restore?operation_id=${encodeURIComponent(this.restore.operation_id)}`))
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        if (!response?.suc) throw new Error(response?.info || "取消请求未接受")
        this.trackRestore({ ...this.restore, cancel_requested: true })
      } catch (error) {
        if (!this.disposed && generation === this.requestGeneration) this.error = error.message || "取消请求失败，可重试查询原任务"
      } finally { this.canceling = false }
    },
    async dismiss() {
      if (this.restore.remaining?.length) {
        try {
          await this.$confirm("清除后将无法从这份清单继续补充恢复，原备份文件会保留。", "清除恢复状态？", { type: "warning", confirmButtonText: "清除状态" })
        } catch { return }
      }
      const response = await this.deleteRequest(this.api("/restore"))
      if (response?.suc) { this.restore = { state: "idle" }; sessionStorage.removeItem("zhenxun_restore_operation") }
      else this.$message.error(response?.info || "清除失败")
    },
    restarted(data, message) {
      this.restoreItem = null; this.switching = false
      this.trackRestore(data.restore)
      if (!isBusinessNetworkFrozen() && this.restoring) this.handoff(data, message)
    },
    handoff(data, message) {
      if (!data.boot_id) return
      sessionStorage.setItem("zhenxun_restore_handoff", this.restore.operation_id)
      clearTimeout(this.restoreTimer)
      if (data.restored_access?.username) message += "恢复后请使用备份中的管理员账号登录。"
      startRestartRecovery({
        operationId: this.restore.operation_id,
        migrationKind: this.restore.supplement_of ? "supplement" : this.restore.kind,
        restoring: this.restore.kind === "restore",
        bootId: data.boot_id,
        accessUrls: data.access_urls,
        accessTargets: data.access_targets,
        preferredUrl: data.preferred_url,
        returnRoute: this.$route.fullPath,
        message,
      })
    },
    async upload(event) {
      const file = event.target.files[0]
      event.target.value = ""
      if (!file) return
      this.uploading = 0
      try {
        const name = await uploadBackupInChunks(this.api(""), file, {
          onProgress: (loaded, total) => { this.uploading = total ? Math.min(100, Math.round(loaded / total * 100)) : 0 },
        })
        this.$message.success(`已上传 ${name}`)
        this.refresh()
      } catch (error) { if (!axios.isCancel(error)) this.$message.error(apiErrorDetail(error, "上传失败")) }
      finally { this.uploading = null }
    },
    async openExport() {
      const generation = this.requestGeneration
      this.dialog = true; this.scanning = true; this.scan = null; this.password = ""; this.extras = []; this.excludedPaths = []; this.advancedDeps = false
      try {
        const response = await this.getRequest(this.api("/scan"))
        if (!response?.suc) throw new Error(response?.info)
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        this.scan = response.data
        this.categories = [...response.data.default_categories]
        this.extras = this.allExtras
      } catch (error) {
        this.dialog = false
        this.error = error.message || "导出预览失败"
      } finally { if (!this.disposed && generation === this.requestGeneration) this.scanning = false }
    },
    async startExport() {
      if (this.starting || isAuthenticationExpired()) return
      this.starting = true
      try {
        const response = await this.postRequest(this.api("/export"), {
          categories: this.categories, extras: this.advancedDeps ? this.extras : null, password: this.password || null, excluded_paths: this.excludedPaths,
        })
        if (!response?.suc) throw new Error(response?.info)
        this.dialog = false; this.password = ""
        this.track(response.data)
      } catch (error) { this.$message.error(error.message || "导出失败") }
      finally { this.starting = false }
    },
    async download(item) {
      this.downloading = item.name
      try {
        const name = encodeURIComponent(item.name)
        const response = await this.postRequest(this.api(`/download/${name}`))
        if (!response?.suc) { this.$message.error(response?.info || "下载失败"); return }
        const link = document.createElement("a")
        link.href = `${getBaseUrl()}${this.api(`/file/${encodeURIComponent(response.data)}/${name}`)}`
        link.download = item.name
        link.click()
      } finally { this.downloading = "" }
    },
    async remove(item) {
      try { await this.$confirm(`删除 ${item.name}？`, "删除备份", { type: "warning" }) } catch { return }
      const response = await this.deleteRequest(this.api(`/${encodeURIComponent(item.name)}`))
      if (response?.suc) this.refresh()
      else this.$message.error(response?.info || "删除失败")
    },
  },
}
</script>

<style scoped>
::v-deep .backup-dialog .el-dialog__body { padding-top: 4px; }
.backup-section { container:backup / inline-size; padding:clamp(14px,2cqi,28px); color:var(--text-color); }
.backup-heading { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; border-bottom:1px solid var(--border-color-light); padding-bottom:18px; margin-bottom:6px; }
.backup-heading h2 { display:flex; align-items:center; gap:8px; font-size:17px; font-weight:700; margin:0 0 6px; }
.backup-heading h2::before { content:""; width:9px; height:9px; border-radius:3px; background:var(--sky); transform:rotate(45deg); }
.backup-filter { display:flex; flex-wrap:wrap; align-items:center; gap:8px 14px; margin:14px 0 0; padding:10px 12px; border-radius:14px; background:var(--ops-tint); }
.backup-filter .el-input { flex:1 1 164px; max-width:340px; }
.backup-filter span { color:var(--info-color); font-size:13px; font-weight:600; }
.backup-name strong { min-width:0; }
.backup-heading > div:first-child > span, .backup-empty, .backup-hint, .backup-item > span, small { color:var(--text-color-secondary); font-size:13px; }
.backup-empty { text-align:center; padding:32px 0; }
.backup-section > .backup-hint { margin:12px 0; color:var(--warning-color); }
.backup-section > .el-alert, .backup-progress, .backup-upload { margin-bottom: 12px; }
.backup-heading-actions, .backup-item-actions { display:flex; flex-wrap:wrap; gap:8px; }
.backup-heading-actions .el-button, .backup-item-actions .el-button { margin-left:0; }
.backup-restore { display: grid; grid-template-columns:minmax(0,1fr); justify-items:stretch; gap: 12px; --restore-ink: var(--info-color); border-left: 3px solid var(--restore-ink); background: color-mix(in srgb, var(--restore-ink) 8%, var(--palette-paper)); padding: 10px 14px; margin-bottom: 12px; font-size: 14px; }
.backup-restore p { margin: 4px 0 0; font-size: 13px; color: var(--text-color-secondary); overflow-wrap: anywhere; }
.backup-restore.is-success { --restore-ink:var(--success-color); }
.backup-restore.is-warning { --restore-ink:var(--warning-color); }
.backup-restore.is-error { --restore-ink:var(--danger-color); }
.backup-restore p.is-warning { color: var(--warning-color); }
.backup-restore p.is-error { color: var(--danger-color); }
.backup-source.is-unsupported { color: var(--warning-color); }
.backup-progress { display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
.backup-item { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px 12px; align-items:center; padding:16px 0; font-size:14px; }
.backup-item + .backup-item { border-top:1px solid var(--border-color-light); }
.backup-item:last-of-type { padding-bottom:2px; }
.backup-name { display:flex; gap:8px; align-items:center; overflow-wrap:anywhere; --wash:var(--gold); }
.backup-name .el-tag { flex:none; }
.backup-item > span { padding-left:27px; }
.backup-item-actions { grid-row: 1 / span 2; grid-column: 2; }
.backup-dialog h3 { font-size: 15px; margin: 18px 0 6px; }
.backup-hint { margin: 0 0 10px; line-height: 1.6; }
.backup-categories, .backup-deps { display: flex; flex-direction: column; gap: 8px; }
.backup-categories .el-checkbox, .backup-deps .el-checkbox { display: flex; align-items: flex-start; margin-right: 0; white-space: normal; }
.backup-deps ::v-deep .el-checkbox__input { margin-top: 2px; }
.backup-deps { max-height: 260px; overflow-y: auto; padding-right: 6px; }
.backup-deps-actions { display: flex; align-items: center; gap: 8px; margin: 8px 0; }
.backup-deps-actions .el-button { margin-left: 0; }
.backup-dep-summary { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 8px; color: var(--text-color-secondary); font-size: 13px; }
.backup-dep-group h4 { font-size: 13px; margin: 12px 0 6px; color: var(--text-color); }
.backup-source { display: block; overflow-wrap: anywhere; }
.backup-warning { color: var(--warning-color); font-size: 13px; margin-top: 8px; }
@container backup (max-width:620px) {
  .backup-heading-actions { display:grid; width:100%; grid-template-columns:repeat(2,minmax(0,1fr)); }

  .backup-restore > div { width: 100%; min-width: 0; }
  .backup-item { grid-template-columns:minmax(0,1fr); }
  .backup-item-actions { grid-row:auto; grid-column:1; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); margin-top:6px; }
  .backup-item-actions .el-button, .backup-heading-actions .el-button { padding-inline:4px; min-width:0; min-height:44px; }
}
</style>
