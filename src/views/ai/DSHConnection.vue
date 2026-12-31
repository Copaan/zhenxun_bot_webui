<template>
  <section class="dsh-connection" aria-label="DSH 连接配置">
    <div v-if="loaded" class="executor-row dsh-card">
      <strong><palette-icon name="msg" />当前回复</strong>
      <el-select v-if="compact" size="small" :value="uncertain ? '' : activeExecutor" :placeholder="executorLabel" aria-label="全局回复执行器" :disabled="switchDisabled" @change="switchExecutor">
        <el-option v-for="option in executors" :key="option.value" :value="option.value" :label="option.label" :disabled="option.value !== 'local' && !canVerify" />
      </el-select>
      <el-radio-group v-else :value="uncertain ? '' : activeExecutor" size="small" aria-label="全局回复执行器" :disabled="switchDisabled" @input="switchExecutor">
        <el-radio-button v-for="option in executors" :key="option.value" :label="option.value" :disabled="option.value !== 'local' && !canVerify">{{ option.label }}</el-radio-button>
      </el-radio-group>
      <small v-if="runnerNotice" class="field-warning" role="status">{{ runnerNotice }}</small>
    </div>
    <el-form v-if="loaded" class="dsh-card connection-form" :class="{ 'advanced-open': advanced }" label-position="top" size="small" :disabled="formDisabled" @submit.native.prevent="save">
      <div class="connection-heading">
        <h2>连接配置</h2>
        <div class="transport-options" role="group" aria-label="正在配置的连接">
          <button v-for="item in transports" :key="item.value" type="button" class="transport-option" :aria-pressed="String(draft.transport === item.value)" :disabled="formDisabled" @click="draft.transport = item.value">
            {{ item.label }}
          </button>
        </div>
      </div>
      <slot :transport="draft.transport" :dirty="dirty" :installed="sdkInfo && sdkInfo.version" />
      <button v-if="sdkSummary" type="button" class="advanced-toggle sdk-summary" :aria-expanded="String(advanced)" @click="advanced = !advanced">
        <i class="el-icon-setting" /><span>SDK 更新与模型设置</span>
        <small :title="sdkSummary">{{ sdkSummary }}</small>
        <i :class="advanced ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" />
      </button>
      <div v-if="draft.transport === 'sdk'" class="sdk-settings">
        <div :class="['sdk-install', 'is-' + installTone]" aria-live="polite">
          <span class="install-icon"><i :class="installIcon" /></span>
          <div class="install-body">
            <div class="install-title">
              <strong>{{ installLabel }}</strong>
              <el-tag v-if="sdkInfo && sdkInfo.version" size="mini" effect="plain">v{{ sdkInfo.version }}</el-tag>
            </div>
            <p>{{ sdkInfo && sdkInfo.message || '正在读取安装状态…' }}</p>
            <p v-if="sdkInfo && sdkInfo.installed && !managedSdk">当前选择的是自定义程序或 PATH，更新托管 SDK 不会覆盖它。</p>
            <p v-if="sdkChecked && sdkInfo && sdkInfo.installed && !sdkInfo.active && !sdkInfo.update_available">已检查，暂无适用的更新。</p>
          </div>
          <div class="install-actions">
            <el-button v-if="sdkInfo && sdkInfo.active" :loading="sdkBusy" @click="cancelInstall">取消安装</el-button>
            <template v-else-if="sdkInfo">
              <el-button v-if="sdkInfo.installed && !managedSdk" type="text" @click="useManaged">使用托管版</el-button>
              <el-button v-if="sdkInfo.installed && sdkInfo.update_available !== undefined" :loading="sdkLoading" :disabled="sdkBusy || installUncertain" @click="loadSDK(true)">检查更新</el-button>
              <el-button v-if="sdkInfo.installed" :disabled="!canInstall" @click="install(true)">修复安装</el-button>
              <el-button v-if="sdkInfo.previous_version" :disabled="!canInstall" @click="install(false, true)">切回 v{{ sdkInfo.previous_version }}</el-button>
              <el-button v-if="!sdkInfo.installed || sdkInfo.update_available" type="primary" :disabled="!canInstall" @click="install(false)">
                {{ !sdkInfo.installed ? '安装 SDK' : sdkInfo.previous_version === sdkInfo.target_version ? '重新下载' : '更新至' }} v{{ sdkInfo.target_version }}
              </el-button>
            </template>
          </div>
          <el-steps v-if="installStep >= 0" :active="installStep" finish-status="success" process-status="finish" simple class="install-steps"><el-step title="检查" /><el-step title="准备环境" /><el-step title="安装" /><el-step title="验证" /></el-steps>
        </div>
        <el-collapse v-if="sdkInfo && (sdkInfo.detail || sdkInfo.cleanup_pending || sdkInfo.retained_environments)" class="install-details"><el-collapse-item title="安装详情"><p v-if="sdkInfo.cleanup_pending">{{ sdkInfo.cleanup_detail || '临时文件或安装进程清理尚未完成，请核对后再操作。' }}</p><p v-if="sdkInfo.retained_environments">保留了 {{ sdkInfo.retained_environments }} 个仍被引用或无法安全删除的旧环境，下次修复安装时会重新核对。</p><pre v-if="sdkInfo.detail" class="install-detail">{{ sdkInfo.detail }}</pre></el-collapse-item></el-collapse>
        <div class="connection-fields">
          <el-form-item label="模型服务商"><el-select v-model="draft.sdk_provider" filterable placeholder="选择已保存的服务商" @change="providerChanged"><el-option v-if="providers.length === 1" label="自动选择唯一服务商" value="" /><el-option v-for="provider in providers" :key="provider.name" :label="provider.name" :value="provider.name" /></el-select><small v-if="!providers.length && !sdkLoading" class="field-warning">尚无可用的模型服务商（需配置密钥并启用模型）。</small></el-form-item>
          <el-form-item label="新会话模型"><el-select v-model="draft.sdk_model" filterable :disabled="!selectedProvider" placeholder="选择模型"><el-option label="使用服务商默认模型" value="" /><el-option v-for="model in models" :key="model" :label="model" :value="model" /></el-select></el-form-item>
        </div>
        <div class="field-foot"><small>支持官方 DeepSeek 及自定义兼容接口。</small><el-button v-if="menuAvailable('/ai')" type="text" icon="el-icon-setting" @click="openAIConfiguration">管理服务商与模型</el-button></div>
        <template v-if="draft.sdk_new_on_switch !== undefined">
          <label class="route-choice">
            <input v-model="draft.sdk_new_on_switch" type="checkbox" name="sdk_new_on_switch" :disabled="formDisabled" aria-describedby="sdk-route-hint">
            切换服务商或接口地址后另开会话
          </label>
          <small id="sdk-route-hint" role="status">{{ draft.sdk_new_on_switch
            ? '下次使用时另开 SDK 会话，不向新线路补入旧对话。来源未知时也会隔离，原存档保留；原生待办与工具状态不会迁移。'
            : '继续使用原会话，历史上下文可能发送到新服务商或新地址。只换密钥不会另开会话。' }}</small>
        </template>
        <small v-else class="field-warning">切换服务商后，历史上下文可能发给新服务商。更新本体后可选择另开会话。</small>
      </div>
      <el-form-item v-else class="install-path" label="桌面安装位置（可选）">
        <el-input v-model.trim="draft.desktop_install" placeholder="自动发现或填写安装目录" clearable />
      </el-form-item>
      <button type="button" class="advanced-toggle" :aria-expanded="String(advanced)" @click="advanced = !advanced"><i class="el-icon-setting" /><span><span v-if="draft.transport === 'desktop'" class="path-prefix">安装位置与</span>高级设置</span><i :class="advanced ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" /></button>
      <div v-show="advanced" class="connection-advanced">
        <div v-if="draft.transport === 'desktop'" class="connection-fields"><el-form-item label="桌面地址"><el-input v-model.trim="draft.desktop_url" placeholder="留空自动发现" clearable /><small>仅支持 Bot 所在机器上的本机回环地址。</small></el-form-item><el-form-item label="桌面数据目录"><el-input v-model.trim="draft.home" placeholder="留空跟随运行中的桌面" clearable /><small>是桌面实际使用的 DSH home，不是安装目录或 profiles/desktop。</small></el-form-item></div>
        <template v-else>
          <el-form-item label="SDK 程序位置"><el-switch v-model="customSdk" active-text="使用自定义 SDK" @change="customChanged" /><el-input v-if="customSdk" v-model.trim="draft.sdk_bin" placeholder="程序完整路径，或 PATH 中的 dsh" /><code v-else class="path-value">{{ managedSdk ? sdkInfo.path : draft.sdk_bin || '安装完成后自动填写' }}</code></el-form-item>
          <div class="connection-fields"><el-form-item label="SDK 数据目录"><el-input v-model.trim="draft.sdk_home" placeholder="留空使用真寻专用目录" clearable /><small>不要与桌面端共用。</small></el-form-item><el-form-item label="新会话思考等级"><el-input v-model.trim="draft.sdk_thinking" placeholder="留空使用 SDK 默认值" clearable /></el-form-item></div>
        </template>
        <el-form-item label="Agent 权限" class="permission-item"><div class="permission-options" role="radiogroup" aria-label="Agent 权限"><button v-for="item in permissions" :key="item.value" type="button" role="radio" :aria-checked="String(draft.permission === item.value)" :class="['permission-option', { 'is-active': draft.permission === item.value }]" :disabled="formDisabled" @click="draft.permission = item.value"><i :class="item.icon" /><span><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span></button></div><small v-if="draft.permission === 'full'" class="field-warning">{{ draft.transport === 'desktop' ? '命令直接以 DSH 桌面进程的系统权限运行，且不再请求批准。' : '命令直接以 Bot 进程的系统权限运行，且不再请求批准。' }}</small><small>真寻创建的 Agent 会话在下一轮开始前同步为此权限；接入的已有远端会话保持原权限。</small></el-form-item><div class="connection-fields"><el-form-item v-if="draft.transport === 'desktop'" label="需要时自动重启桌面"><el-switch v-model="draft.auto_restart" /><small>仅在桌面空闲时重启，10 分钟内最多一次。</small></el-form-item></div>
        <p class="muted">连接不改变 AI 总开关和各入口 Agent 开关。<template v-if="draft.transport === 'sdk'">仅修改默认模型不会覆盖已有会话中仍可用的模型。</template></p>
      </div>
      <div v-if="error || sdkError || notice" class="connection-result" aria-live="polite"><el-alert v-if="error || sdkError" :title="error || sdkError" type="error" :closable="false" show-icon /><el-alert v-else :title="notice" :type="noticeWarning ? 'warning' : 'success'" :closable="false" show-icon /></div>
      <div class="connection-actions action-bar">
        <span v-if="dirty" class="draft-label"><i class="el-icon-edit-outline" />未保存</span>
        <el-button v-if="serverSnapshot" type="text" @click="acceptServer">采用服务器配置</el-button>
        <el-button :disabled="saving || disabled || !available" @click="$emit('configure')">聊天设置</el-button>
        <el-button type="primary" :icon="dirty ? 'el-icon-check' : 'el-icon-connection'" :loading="saving" :disabled="connectDisabled" native-type="submit">{{ connectLabel }}</el-button>
      </div>
      <small class="save-hint"><template v-if="draft.transport === 'desktop'">自动备份并写入桌面配置。<template v-if="draft.auto_restart">必要时重启空闲桌面。</template></template>{{ saveHint }}</small>
    </el-form>
    <div v-else class="dsh-card">
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <p v-else class="muted loading-text"><i class="el-icon-loading" /> 正在读取连接配置…</p>
      <slot :transport="null" :dirty="false" />
    </div>
  </section>
</template>

<script>
import { saveSimpleConfig } from "@/components/config/simple-config"
import { apiErrorDetail } from "@/utils/api-error"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { notifyRestartStatusChanged } from "@/utils/apply-result"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import { clearDirtyState, setDirtyState } from "@/utils/dirty-state"
import { replyName } from "@/utils/reply-status"

const BOOL_KEYS = ['auto_restart', 'sdk_new_on_switch']
const KEYS = ['transport', 'desktop_install', 'desktop_url', 'home', 'sdk_bin', 'sdk_home', 'sdk_provider', 'sdk_model', 'sdk_thinking', 'permission', ...BOOL_KEYS]
const QUIET = { suppressErrorToast: true }
const copy = value => JSON.parse(JSON.stringify(value))
export default {
  name: 'DSHConnection',
  inject: { menuAvailable: { default: () => () => true } },
  props: { disabled: Boolean },
  data: () => ({
    runner: '', runningTransport: '', enabled: null, canVerify: false, runnerMessage: '',
    loaded: false, loading: false, saving: false, disposed: false, seq: 0, available: false, ownerToken: '',
    revision: '', baseline: '', draft: {}, serverSnapshot: null, advanced: false, compact: false,
    error: '', notice: '', noticeWarning: false, uncertain: false,
    customSdk: false, sdkInfo: null, sdkLoading: false, sdkBusy: false, sdkError: '', sdkSeq: 0, installUncertain: false, sdkChecked: false,
  }),
  computed: {
    activeExecutor() { return this.runner === 'dsh' ? this.runningTransport : this.runner },
    managedSdk() {
      return this.sdkInfo?.installed && this.isManaged(this.draft.sdk_bin)
    },
    canInstall() { return this.sdkInfo?.can_install && !this.sdkLoading && !this.sdkBusy && !this.installUncertain },
    executorLabel() { return this.uncertain ? "待确认" : replyName({ executor: this.runner, transport: this.activeExecutor }) },
    executors() { return [{ value: 'local', label: '内置 Agent' }, ...this.transports.map(item => ({ ...item, label: 'DSH ' + item.label }))] },
    connectDisabled() { return this.formDisabled || this.sdkBusy || this.sdkLoading || this.uncertain || Boolean(this.serverSnapshot) },
    switchDisabled() { return this.connectDisabled || !this.runner },
    runnerNotice() {
      if (this.runnerMessage) return this.runnerMessage
      if (!this.activeExecutor || this.uncertain) return '执行器状态未确认，请刷新。'
      if (this.runner === 'dsh' && !this.dirty && this.changingTransport) return '运行中的执行器与已保存配置不同，请检查待生效设置。'
      if (!this.canVerify) return '当前后端不支持切换前验证，请先更新真寻本体。'
      if (this.enabled === false) return 'AI 总开关已关闭，可在「快速开始」开启。'
      return ''
    },
    changingTransport() { return this.runner === 'dsh' && this.activeExecutor !== this.draft.transport },
    connectLabel() {
      if (this.dirty && this.changingTransport) return this.draft.transport === 'desktop' ? '连接并切到桌面' : '连接并切到 SDK'
      return this.draft.transport === 'desktop' ? '配置并连接' : this.dirty ? '保存并连接' : '连接'
    },
    saveHint() {
      if (this.runner === 'local') return '连接后仍由内置 Agent 回复。'
      return this.dirty && this.changingTransport ? '切换后新消息使用所选连接。' : ''
    },
    dirty() { return this.loaded && JSON.stringify(this.draft) !== this.baseline },
    formDisabled() { return this.disabled || this.saving || this.loading || !this.available },
    transports: () => [{ value: 'desktop', label: '桌面端' }, { value: 'sdk', label: '独立 SDK' }],
    permissions: () => [
      { value: 'sandbox', label: '沙箱', icon: 'el-icon-lock', description: '命令在沙箱内运行，越权操作需超管批准，可回复“全部允许”放行本轮。' },
      { value: 'full', label: '完全权限', icon: 'el-icon-unlock', description: '不使用沙箱，所有操作直接执行，不再询问。' },
    ],
    installStep() { return this.sdkInfo?.active ? ({ checking: 0, creating: 1, installing: 2, verifying: 3 })[this.sdkInfo.phase] ?? -1 : -1 },
    installTone() { const info = this.sdkInfo; if (!info) return 'idle'; if (info.active) return 'active'; if (['failed', 'interrupted', 'unavailable'].includes(info.phase)) return 'danger'; return info.installed ? 'success' : 'idle' },
    installIcon() { return { active: 'el-icon-loading', danger: 'el-icon-warning-outline', success: 'el-icon-circle-check', idle: 'el-icon-download' }[this.installTone] },
    providers() { return this.sdkInfo?.providers || [] },
    selectedProvider() { return this.providers.find(item => item.name === this.draft.sdk_provider) || (!this.draft.sdk_provider && this.providers.length === 1 ? this.providers[0] : null) },
    models() { return this.selectedProvider?.models || [] },
    sdkSummary() {
      if (this.draft.transport !== 'sdk' || this.installTone !== 'success' || this.sdkBusy || this.sdkError || this.sdkInfo.cleanup_pending || this.sdkInfo.update_available ||
          !this.draft.sdk_bin || !this.models.length || (this.draft.sdk_model && !this.models.includes(this.draft.sdk_model))) return ''
      return this.selectedProvider.name + ' / ' + (this.draft.sdk_model || '默认模型')
    },
    installLabel() { if (!this.sdkInfo) return 'SDK 安装'; return ({ checking: '正在检查环境', creating: '正在准备环境', installing: '正在安装', verifying: '正在验证', stopping: '正在停止安装', failed: '安装失败', cancelled: '安装已取消', interrupted: '安装已中断', unavailable: '状态暂不可确认' })[this.sdkInfo.phase] || (this.sdkInfo.installed ? 'SDK 已安装' : 'SDK 未安装') },
  },
  watch: {
    dirty(value) { setDirtyState('dsh-connection', value) },
    'draft.transport'(value, previous) {
      if (previous && value !== previous) { this.error = ''; this.notice = ''; this.noticeWarning = false }
      if (value === 'sdk') this.loadSDK()
      else { this.sdkSeq++; this.sdkLoading = false; this.sdkError = ''; this.stopPoll() }
    },
  },
  mounted() {
    this.layoutObserver = new ResizeObserver(([{ contentRect }]) => {
      this.compact = contentRect.width < 360 || contentRect.height <= 415
    })
    this.layoutObserver.observe(this.$el.closest('.app-main') || this.$root.$el)
    this.resume()
    document.addEventListener('visibilitychange', this.visibility)
    window.addEventListener('zhenxun-auth-expired', this.expire)
    this.unlisten = onBusinessNetworkChange(frozen => { if (frozen) this.invalidate(); else this.resume() })
  },
  beforeDestroy() {
    this.layoutObserver?.disconnect()
    this.disposed = true; this.invalidate(); clearDirtyState('dsh-connection')
    document.removeEventListener('visibilitychange', this.visibility)
    window.removeEventListener('zhenxun-auth-expired', this.expire)
    this.unlisten?.()
  },
  methods: {
    invalidate() { this.seq++; this.sdkSeq++; this.loading = false; this.sdkLoading = false; this.available = false; this.stopPoll() },
    expire() { this.invalidate(); this.loaded = false; this.runner = ''; this.runningTransport = ''; this.draft = {}; this.baseline = ''; this.revision = ''; this.ownerToken = ''; this.uncertain = false; this.sdkInfo = null; this.serverSnapshot = null; clearDirtyState('dsh-connection') },
    visibility() { if (document.hidden) this.invalidate(); else this.resume() },
    resume() {
      if (this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (this.ownerToken && this.ownerToken !== getAuthToken()) this.expire()
      this.available = true
      if (!this.saving) { this.load(true); if (this.draft.transport === 'sdk') this.loadSDK() }
    },
    guard() {
      const seq = ++this.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      return () => !this.disposed && !document.hidden && seq === this.seq && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken() && !isBusinessNetworkFrozen()
    },
    async refresh() {
      if (!this.readable() || this.loading || this.saving || this.sdkBusy) return
      this.available = true; this.runnerMessage = ''; await this.load(true); if (this.draft.transport === 'sdk') await this.loadSDK()
    },
    async load(preserve = false) {
      if (this.disposed || document.hidden || this.loading || this.saving || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const current = this.guard(); this.loading = true
      try {
        const [response, switchState] = await Promise.all([
          this.getRequest(this.$root.prefix + '/plugin/get_plugin', { module: 'ai_chat' }, QUIET),
          this.getRequest(this.$root.prefix + '/ai/chat/switch', null, QUIET).catch(() => null),
        ])
        if (!current()) return
        this.runner = switchState?.suc && ['local','dsh'].includes(switchState.data?.executor) ? switchState.data.executor : ''
        this.enabled = switchState?.data?.enabled
        this.canVerify = switchState?.data?.verify_dsh_before_save === true
        if (!response.suc || response.warning) throw new Error(response.warning || response.info)
        const group = (response.data.config_groups || []).find(item => item.module === 'ai_chat')
        const field = group?.fields.find(item => item.key === 'DSH')
        if (!field || !field.default_value || !response.data.config_revision) throw new Error('当前后端没有可编辑的 DSH 配置，请检查 AI 聊天插件是否已加载。')
        const original = field.value == null ? {} : field.value
        if (typeof original !== 'object' || Array.isArray(original)) throw new Error('DSH 配置格式异常，请先在「聊天设置」中修正。')
        const effective = { desktop_install: '', auto_restart: true, ...field.default_value, ...original }
        if (effective.transport === 'sdk') {
          for (const [old, key] of [['bin', 'sdk_bin'], ['api_provider', 'sdk_provider'], ['model', 'sdk_model'], ['reasoning_effort', 'sdk_thinking']]) {
            if (Object.prototype.hasOwnProperty.call(original, old) && !Object.prototype.hasOwnProperty.call(original, key)) effective[key] = original[old]
          }
        }
        const snapshot = { draft: Object.fromEntries(KEYS.map(key => [key, effective[key]])), revision: response.data.config_revision }
        // 新后端返回实际运行的传输；旧后端才按已保存的连接推断。
        const transport = switchState?.data?.reply ? switchState.data.reply.transport : effective.transport
        this.runningTransport = ['desktop', 'sdk'].includes(transport) ? transport : ''
        this.$emit('executor', this.activeExecutor)
        if (preserve && this.dirty && JSON.stringify(snapshot.draft) !== JSON.stringify(this.draft)) {
          const conflict = JSON.stringify(snapshot.draft) !== this.baseline
          this.serverSnapshot = conflict ? snapshot : null
          if (!conflict) { this.revision = snapshot.revision; this.uncertain = false }
          this.noticeWarning = conflict
          this.notice = conflict ? '服务器上的连接配置已变化；草稿已保留，未覆盖。' : '已刷新状态，未保存草稿已保留。'
        }
        else { this.applyConfig(snapshot); this.error = ''; this.notice = ''; this.noticeWarning = false }
        this.available = true
      } catch (error) { if (current()) { this.runner = ''; this.$emit('executor', ''); this.uncertain = true; this.error = apiErrorDetail(error, '读取 DSH 配置失败，请重试。') } }
      finally { if (current()) this.loading = false }
    },
    async switchExecutor(next) {
      if (!['local', 'desktop', 'sdk'].includes(next) || next === this.activeExecutor || (next !== 'local' && !this.canVerify) || this.switchDisabled || !this.readable() || this.ownerToken !== getAuthToken()) return
      const targetRunner = next === 'local' ? 'local' : 'dsh'
      if (next !== 'local') {
        if (this.draft.transport !== next) this.draft.transport = next
        if (next === 'sdk' && !this.sdkInfo) await this.loadSDK()
        if (this.draft.transport !== next || this.switchDisabled || !this.readable() || this.ownerToken !== getAuthToken()) return
        try { this.validate() } catch (error) { this.error = error.message; return }
      }
      const current = this.guard()
      const needsDshSave = next !== 'local' && this.dirty
      const value = needsDshSave ? this.connectionValue() : null
      this.saving = true; this.runnerMessage = ''; this.error = ''; this.notice = ''; this.noticeWarning = false; this.$emit('saving', true)
      let failure = ''
      try {
        const response = await saveSimpleConfig(this, this.revision, { ai_chat: { AGENT_RUNNER: targetRunner, ...(needsDshSave ? { DSH: value } : {}) } }, targetRunner === 'dsh')
        if (current() && (response.data?.apply_mode === 'failed' || response.data?.restart_required)) failure = response.info || '配置未生效。'
      } catch (error) { failure = apiErrorDetail(error, '切换结果未确认，请刷新核对。') }
      finally {
        this.saving = false
        if (current()) {
          this.runner = ''
          await this.load(true)
          if (this.readable() && this.ownerToken === getAuthToken()) {
            this.runnerMessage = failure || (this.activeExecutor === next ? '' : '未确认切换生效，请刷新核对。')
            if (!failure && this.activeExecutor === next) this.$emit('saved')
          }
        } else if (this.readable()) this.resume()
        this.$emit('saving', false)
      }
    },
    async openAIConfiguration() {
      if (!this.readable() || this.saving || this.disabled) return
      const provider = this.draft.sdk_provider || this.selectedProvider?.name || ''
      try { await this.$router.push({ path: '/ai', query: { section: 'providers', ...(provider ? { provider } : {}) } }) }
      catch (error) { if (!['NavigationAborted', 'NavigationCancelled', 'NavigationDuplicated'].includes(error?.name)) this.error = apiErrorDetail(error, '无法打开 AI 配置，请重试。') }
    },
    readable() { return !this.disposed && !document.hidden && !isBusinessNetworkFrozen() && hasValidAuthToken() },
    stopPoll() { clearTimeout(this.sdkTimer); this.sdkTimer = null },
    sdkGuard() { const seq = ++this.sdkSeq, epoch = businessNetworkEpoch(), token = getAuthToken(); return () => this.readable() && seq === this.sdkSeq && epoch === businessNetworkEpoch() && token === getAuthToken() },
    applyConfig(snapshot) {
      this.draft = copy(snapshot.draft); this.baseline = JSON.stringify(this.draft); this.revision = snapshot.revision; this.ownerToken = getAuthToken(); this.loaded = true; this.uncertain = false; this.serverSnapshot = null
      this.customSdk = Boolean(this.draft.sdk_bin && this.draft.sdk_bin !== 'dsh' && !this.isManaged(this.draft.sdk_bin)); clearDirtyState('dsh-connection')
    },
    isManaged(path) { return Boolean(path && (path === this.sdkInfo?.path || path === this.sdkInfo?.managed_reference)) },
    acceptServer() { if (!this.readable() || this.saving || !this.serverSnapshot) return; this.applyConfig(this.serverSnapshot); this.error = ''; this.notice = '已采用服务器配置。' },
    async loadSDK(checkUpdate = false, attemptedId = null, failure = '') {
      if (!this.readable() || this.sdkLoading || this.sdkBusy || this.draft.transport !== 'sdk') return
      this.stopPoll(); const current = this.sdkGuard(); this.sdkLoading = true
      try {
        const installing = Boolean(this.sdkInfo?.active)
        const previousPath = this.sdkInfo?.path
        const response = await this.getRequest(this.$root.prefix + '/ai/dsh/sdk', checkUpdate ? { check_update: true } : null, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.sdkInfo = response.data; this.installUncertain = false
        this.sdkError = attemptedId && attemptedId !== this.sdkInfo.operation_id ? failure : ''
        this.sdkChecked = checkUpdate
        if (this.managedSdk) this.customSdk = false
        if (previousPath && previousPath !== this.sdkInfo.path && this.sdkInfo.installed) {
          if (this.draft.sdk_bin === previousPath && !this.managedSdk) this.useManaged()
          this.$emit('sdk-updated')
        }
        if (this.sdkInfo.installed && !this.customSdk && (!this.draft.sdk_bin || (installing && !previousPath && this.sdkInfo.phase === 'ready' && this.draft.sdk_bin === 'dsh'))) this.useManaged()
        if (this.sdkInfo.active) this.sdkTimer = setTimeout(() => this.loadSDK(), 2500)
      } catch (error) { if (current()) { this.sdkChecked = false; this.sdkError = apiErrorDetail(error, checkUpdate ? '检查更新失败，请稍后重试。' : '安装结果暂不可确认，请刷新；不会重复安装。') } }
      finally { if (current()) this.sdkLoading = false }
    },
    useManaged() { if (!this.readable() || !this.loaded || !this.sdkInfo?.installed) return; this.customSdk = false; this.draft.sdk_bin = this.sdkInfo.path },
    customChanged(value) { if (!value) this.useManaged() },
    providerChanged() { if (!this.models.includes(this.draft.sdk_model)) this.draft.sdk_model = '' },
    async install(repair, rollback = false) {
      if (!this.readable() || this.formDisabled || !this.canInstall) return
      const bytes = new Uint8Array(16); window.crypto.getRandomValues(bytes); const id = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
      const payload = { operation_id: id, expected_operation: this.sdkInfo.operation_id || null }
      if (rollback) {
        const version = this.sdkInfo.previous_version
        if (!version) return
        const current = this.sdkGuard()
        try {
          await this.$confirm(
            '将重新验证保留的环境，空闲后下次连接生效。若版本不兼容，会保留原会话并暂停该会话的执行。自定义程序不受影响。',
            '切回托管 SDK v' + version + '？',
            { type: 'warning', confirmButtonText: '确认切回', cancelButtonText: '取消', closeOnClickModal: false }
          )
        } catch (_) { return }
        if (!current() || this.formDisabled || !this.canInstall) return
        payload.rollback = true
        payload.target_version = version
      } else if (this.sdkInfo.update_available !== undefined) payload.target_version = repair ? this.sdkInfo.version : this.sdkInfo.target_version
      await this.installAction('install', payload)
    },
    async cancelInstall() { if (!this.readable() || this.sdkBusy || !this.sdkInfo?.active) return; await this.installAction('cancel', { operation_id: this.sdkInfo.operation_id }) },
    async installAction(action, payload) {
      const current = this.sdkGuard(); this.stopPoll(); this.sdkBusy = true; this.sdkError = ''; this.installUncertain = true
      let failure = ''
      try {
        const response = await this.postRequest(this.$root.prefix + '/ai/dsh/sdk/' + action, payload, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.sdkInfo = { ...this.sdkInfo, ...response.data }; this.installUncertain = false
      } catch (error) {
        failure = apiErrorDetail(error, '安装结果暂不可确认，请刷新后查询。')
      } finally {
        this.sdkBusy = false
        if (current()) await this.loadSDK(false, payload.operation_id, failure)
      }
    },
    validate() {
      if (!['desktop', 'sdk'].includes(this.draft.transport)) throw new Error('请选择桌面端或 SDK。')
      if (KEYS.filter(key => !BOOL_KEYS.includes(key)).some(key => typeof this.draft[key] !== 'string')) throw new Error('连接地址、路径、服务商、模型和思考等级必须是文本。')
      if (!['sandbox', 'full'].includes(this.draft.permission)) throw new Error('请选择 Agent 权限。')
      if (BOOL_KEYS.some(key => key in this.draft && typeof this.draft[key] !== 'boolean')) throw new Error('开关选项必须为布尔值。')
      if (this.draft.transport === 'sdk') {
        if (!this.draft.sdk_bin?.trim()) throw new Error('请先安装 SDK，或在高级设置填写自定义程序位置（也可填写 PATH 中的 dsh）。')
        if (!this.selectedProvider || !this.models.length) throw new Error('请选择已配置密钥和启用模型的服务商。')
        if (this.draft.sdk_model && !this.models.includes(this.draft.sdk_model)) throw new Error('所选模型已不可用，请重新选择。')
        if (this.draft.sdk_thinking && !/^[A-Za-z0-9_-]{1,32}$/.test(this.draft.sdk_thinking)) throw new Error('新会话思考等级只能是字母、数字、下划线或连字符。')
      }
      if (this.draft.transport === 'desktop' && this.draft.desktop_url) {
        let url
        try { url = new URL(this.draft.desktop_url) } catch (_) { throw new Error('桌面地址格式不正确。') }
        if (!/^http:\/\/(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]):[1-9]\d{0,4}\/?$/.test(this.draft.desktop_url) || url.username || url.password || url.search || url.hash) throw new Error('桌面地址必须是带端口的本机回环 HTTP 地址，不要填写凭据、路径、查询参数或外部服务器。')
      }
    },
    connectionValue() { return copy(this.draft) },
    async save() {
      if (this.connectDisabled || !this.loaded || !this.readable() || this.ownerToken !== getAuthToken()) return
      if (!this.canVerify) { this.error = '当前后端不支持连接预检，请先更新真寻本体。'; return }
      try { this.validate() } catch (error) { this.error = error.message; return }
      const current = this.guard(), value = this.connectionValue(), snapshot = copy(this.draft), changed = this.dirty
      this.saving = true; this.error = ''; this.notice = ''; this.noticeWarning = false; this.$emit('saving', true)
      try {
        const previous = JSON.parse(this.baseline)
        if (changed && value.transport === 'sdk' && previous.transport === 'sdk' &&
            (previous.sdk_provider !== value.sdk_provider || previous.sdk_new_on_switch !== value.sdk_new_on_switch)) {
          const impact = value.sdk_new_on_switch
            ? '来源变化或无法确认时，下次使用将另开 SDK 会话，不迁移旧历史、原生待办或工具状态。'
            : '续接时可能把原对话历史发给新的服务商或接口地址。'
          try {
            await this.$confirm(impact + '此设置也会影响全实例共享 Agent。', '确认 SDK 历史流向', { type: 'warning', confirmButtonText: '保存并连接', cancelButtonText: '取消' })
          } catch (_) { return }
          if (!current() || JSON.stringify(snapshot) !== JSON.stringify(this.draft)) return
        }
        const result = await saveSimpleConfig(this, this.revision, changed ? { ai_chat: { DSH: value } } : {}, true)
        if (!current()) { if (this.ownerToken === getAuthToken()) this.uncertain = true; return }
        const check = result.data?.dsh_check
        if (!result.data?.revision || (!check?.verified && !check?.pending_desktop_reload)) throw new Error('未收到配置与双向连接的确认，请刷新核对。')
        this.baseline = JSON.stringify(snapshot); this.revision = result.data.revision
        if (changed && this.runner === 'dsh' && !result.data.restart_required && result.data.apply_mode !== 'failed') {
          this.runningTransport = snapshot.transport
          this.$emit('executor', this.activeExecutor)
        }
        this.uncertain = false; this.serverSnapshot = null; setDirtyState('dsh-connection', this.dirty)
        if (result.data.restart_required || result.data.apply_mode === 'failed') {
          this.noticeWarning = true
          this.notice = result.info || '尚未确认运行中配置，请刷新。'
        } else if (check.pending_desktop_reload) {
          this.noticeWarning = true
          this.notice = check.reason || '配置与桌面补丁已保存，请重启 DSH 桌面端后再点击「配置并连接」。'
        } else {
          this.noticeWarning = check.agent === false
          this.notice = (check.desktop_restarted ? '已自动重启 DSH 桌面以加载接入组件。' : '') + (check.agent ? '普通聊天与共享 Agent 的双向连接均已验证。' : check.agent === false ? '普通聊天的双向连接已验证；' + ((check.warnings || []).join('；') || '共享 Agent 未通过核验。') : '普通聊天的双向连接已验证；当前没有入口开启共享 Agent（/agent on），未检查 Agent 连接。')
        }
        if (changed) notifyRestartStatusChanged()
        this.$emit('saved')
      } catch (error) {
        if (current()) { this.error = apiErrorDetail(error, '连接结果未确认，请刷新核对。'); this.uncertain = !error.response || error.response.status >= 500 }
      } finally { this.saving = false; this.$emit('saving', false) }
    },
  },
}
</script>

<style scoped>

.dsh-connection { display:contents; }
.executor-row { grid-column:1 / -1; display:flex; flex-wrap:wrap; align-items:center; gap:10px; justify-content:space-between; }
.executor-row strong { display:flex; gap:8px; align-items:center; font-size:16px; }
.executor-row .el-select { width:150px; }
.executor-row small { flex-basis:100%; margin:0; }
.executor-row ::v-deep .el-radio-group,.transport-options { display:grid; background:var(--bg-color); padding:3px; border-radius:13px; gap:3px; grid-template-columns:repeat(3,minmax(0,1fr)); }
.executor-row ::v-deep .el-radio-button__inner, .transport-option { min-height:44px; display:grid; width:100%; place-items:center; padding:5px 1.15em; line-height:1.3; font-size:14px; border:none; border-radius:10px; box-shadow:none; background:transparent; color:var(--text-color); }
.executor-row ::v-deep .is-active .el-radio-button__inner { background:var(--palette-stamp); color:var(--palette-on-stamp); font-weight:600; }
.executor-row ::v-deep .is-disabled .el-radio-button__inner,.transport-option:disabled { opacity:.6; }
.connection-form { min-width:0; container:wire / inline-size; }
.connection-heading { display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between; margin-bottom:14px; }
.connection-heading h2 { font-size:17px; margin:0; }
.transport-options { grid-template-columns:repeat(2,minmax(0,1fr)); }
.transport-option { font-size:13px; white-space:nowrap; }
.transport-option[aria-pressed=true] { color:var(--primary-color); background:var(--palette-paper); font-weight:650; box-shadow:0 1px 5px #302e4a12; }
.transport-option:hover:not(:disabled) { color:var(--primary-color); }
.advanced-toggle { display:flex; align-items:center; gap:8px; width:100%; border:1px solid var(--border-color-light); border-radius:11px; padding:6px 12px; min-height:44px; font-size:14px; }
.advanced-toggle i:last-child { margin-left:auto; }
.advanced-toggle:hover { background:var(--bg-color); }
.sdk-summary { display:none; }
.connection-form:not(.advanced-open) .sdk-summary:has(+ .sdk-settings:focus-within) { display:none; }
.sdk-summary span { flex:none; }
.sdk-summary small { min-width:0; margin:0; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.path-prefix { display:none; }
.save-hint { text-align:right; margin:10px 0 0; }
.save-hint:empty { display:none; }
.sdk-install { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px 14px; padding: 14px 16px; margin-bottom: 18px; border: 1px solid var(--border-color); border-left-width: 3px; border-radius: 10px; background: var(--bg-color-secondary); }
.sdk-install.is-success { border-left-color: var(--success-color); }
.sdk-install.is-active { border-left-color: var(--primary-color); }
.sdk-install.is-danger { border-left-color: var(--danger-color); }
.install-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--bg-color); color: var(--text-color-secondary); font-size: 20px; }
.is-success .install-icon { color: var(--success-color); }
.is-active .install-icon { color: var(--primary-color); }
.is-danger .install-icon { color: var(--danger-color); }
.install-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.install-title strong { font-size: 14px; }
.install-body p { margin: 4px 0 0; color: var(--text-color-secondary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.install-steps { grid-column: 1 / -1; padding: 8px 12px; background: var(--bg-color); }
.install-details { margin: -8px 0 18px; }
.connection-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 20px; }
.connection-fields .el-select { width: 100%; }
.field-foot { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin: -6px 0 6px; }
.field-foot small { margin: 0; }
.field-foot .el-button { flex: none; padding: 0; }
.route-choice { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; font-size: 14px; cursor: pointer; }
.route-choice input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--primary-color); }
.route-choice + small { margin: 0 0 12px; }
.install-actions, .connection-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.install-actions .el-button, .connection-actions .el-button { margin: 0; }
.install-actions { justify-content:flex-end; max-width:380px; }
.install-actions .el-button { min-height:44px; }
@container wire (max-width:760px) {
  .sdk-install { grid-template-columns:auto minmax(0,1fr); }
  .install-actions { grid-column:1 / -1; max-width:none; }
}
.muted, small { color: var(--text-color-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
small { display: block; margin-top: 5px; }
.field-warning { color: var(--warning-color); }
.path-value { display: block; margin-top: 8px; padding: 7px 10px; border-radius: 6px; background: var(--bg-color); color: var(--text-color-secondary); font-size: 12px; overflow-wrap: anywhere; }
.connection-advanced { margin-top: 14px; }
.connection-advanced .el-input { margin-top: 8px; }
.connection-result { margin-top: 14px; }
.connection-result .el-alert { margin: 0; }
.connection-actions { justify-content: flex-end; margin-top: 16px; }
.draft-label { display: inline-flex; align-items: center; gap: 4px; margin-right: auto; color: var(--warning-color); font-size: 12px; }
.install-detail { margin: 6px 0 0; padding: 8px 10px; border-radius: 6px; background: var(--bg-color); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 220px; overflow: auto; font-size: 12px; }
.loading-text { padding: 12px 0; }
@container wire (max-width: 490px) {
  .connection-fields { grid-template-columns: minmax(0, 1fr); }
  .sdk-install { padding: 12px; }
  .field-foot { flex-direction: column; gap: 4px; }
  .connection-actions .el-button { flex: 1 1 auto; }
  .draft-label { width: 100%; }
}
.permission-item { margin-bottom: 14px; }
.permission-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 10px; width: 100%; }
.permission-option { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-color); color: var(--text-color); font: inherit; text-align: left; cursor: pointer; transition: border-color .2s, box-shadow .2s; }
.permission-option:hover:not(:disabled) { border-color: var(--primary-color); }
.permission-option.is-active { border-color: var(--primary-color); box-shadow: 0 0 0 1px var(--primary-color) inset; }
.permission-option:disabled { cursor: not-allowed; opacity: .6; }
.permission-option i { margin-top: 2px; font-size: 16px; color: var(--primary-color); }
.permission-option span { display: flex; flex-direction: column; gap: 2px; line-height: 1.5; }
.permission-option small { color: var(--text-color-secondary); font-size: 12px; }

@container wire (max-width:510px) {
  .sdk-summary { display:flex; }
  .sdk-summary ~ .advanced-toggle,.connection-form:not(.advanced-open) .sdk-summary + .sdk-settings:not(:focus-within) { display:none; }
  .advanced-open .sdk-summary { margin-bottom:12px; }
}
@container wire (max-width:490px) {
  .transport-option { padding-inline:10px; }
  .connection-heading h2 { font-size:15px; }
  .save-hint { text-align:center; }
  .sdk-install .install-body { min-width:0; }
  .install-steps { flex-wrap:wrap; }
}
@container wire (max-width:280px) {
  .transport-option { padding-inline:5px; }
  .connection-heading { gap:4px; }
  .connection-actions .el-button { padding-inline:7px; }
}
@container workspace (max-width:655px) {
  .executor-row ::v-deep .el-radio-group { width:100%; }
  .executor-row ::v-deep .el-radio-button__inner { padding-inline:2px; white-space:normal; font-size:13px; }
}
@container workspace (max-height:810px) {
  .sdk-summary { display:flex; }
  .sdk-summary ~ .advanced-toggle,.connection-form:not(.advanced-open) .sdk-summary + .sdk-settings:not(:focus-within) { display:none; }
  .advanced-open .sdk-summary { margin-bottom:12px; }
}
@container workspace (max-width:359px) or (max-height:600px) {
  .connection-form:not(.advanced-open) .install-path:not(:focus-within) { display:none; }
  .connection-heading { margin-bottom:7px; }
  .path-prefix { display:inline; }
  .connection-actions { margin-top:8px; }
  .executor-row strong { font-size:14px; }
  .save-hint { margin-top:5px; }
}
@container workspace (max-height:415px) and (min-width:460px) {
  .executor-row.dsh-card { grid-column:2; grid-row:1; background:transparent !important; border:0 !important; box-shadow:none !important; padding:0; gap:6px; justify-content:flex-end; }
  .executor-row strong .palette-icon { display:none; }
  .executor-row .el-select { width:137px; }
  .executor-row small { text-align:right; }
  .connection-form:not(.advanced-open) .advanced-toggle { width:auto; float:left; padding-inline:8px; margin-right:8px; }
  .sdk-summary small { display:none; }
  .advanced-toggle i:first-child { display:none; }
  .connection-actions { margin-top:4px; }
  .save-hint { clear:both; }
}
</style>
