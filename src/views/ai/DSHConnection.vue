<template>
  <section class="dsh-connection" aria-label="DSH 连接配置">
    <div v-if="loaded" class="executor-row">
      <strong>当前回复：{{ executorLabel }}</strong>
      <el-radio-group :value="activeExecutor" size="small" aria-label="全局回复执行器" :disabled="formDisabled || sdkBusy || !runner || uncertain || Boolean(serverSnapshot)" @input="switchExecutor">
        <el-radio-button label="local">内置 Agent</el-radio-button>
        <el-radio-button label="desktop" :disabled="!dshSelectable">DSH 桌面端</el-radio-button>
        <el-radio-button label="sdk" :disabled="!dshSelectable">DSH 独立 SDK</el-radio-button>
      </el-radio-group>
      <small role="status">{{ runnerMessage || (!runner ? '执行器状态未确认，请刷新。' : !dshSelectable && runner !== 'dsh' ? '当前后端不支持切换前验证，请先更新真寻本体。' : '切到 DSH 前会验证连接，不影响各入口 Agent 开关。') }}</small>
    </div>
    <el-form v-if="loaded" label-position="top" size="small" :disabled="formDisabled" @submit.native.prevent="save">
      <strong class="editing-label">正在配置：{{ draft.transport === 'sdk' ? 'DSH 独立 SDK' : 'DSH 桌面端' }}</strong>
      <div class="transport-options" role="radiogroup" aria-label="连接方式">
        <button v-for="item in transports" :key="item.value" type="button" role="radio" :aria-checked="String(draft.transport === item.value)" :class="['transport-option', { 'is-active': draft.transport === item.value }]" :disabled="formDisabled" @click="draft.transport = item.value">
          <i :class="['option-icon', item.icon]" /><span class="option-text"><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span><i v-if="draft.transport === item.value" class="el-icon-success option-check" />
        </button>
      </div>
      <template v-if="draft.transport === 'sdk'">
        <div :class="['sdk-install', 'is-' + installTone]" aria-live="polite">
          <span class="install-icon"><i :class="installIcon" /></span>
          <div class="install-body"><div class="install-title"><strong>{{ installLabel }}</strong><el-tag v-if="sdkInfo && sdkInfo.version" size="mini" effect="plain">v{{ sdkInfo.version }}</el-tag></div><p>{{ sdkInfo && sdkInfo.message || '正在读取安装状态…' }}</p></div>
          <div class="install-actions"><el-button v-if="sdkInfo && sdkInfo.installed && draft.sdk_bin !== sdkInfo.path" type="text" @click="useManaged">使用已安装版本</el-button><el-button v-if="sdkInfo && sdkInfo.active" :loading="sdkBusy" @click="cancelInstall">取消安装</el-button><el-button v-else :type="sdkInfo && !sdkInfo.installed ? 'primary' : 'default'" :plain="Boolean(sdkInfo && !sdkInfo.installed)" :loading="sdkBusy || sdkLoading" :disabled="!sdkInfo || !sdkInfo.can_install || installUncertain" @click="install">{{ sdkInfo && sdkInfo.installed ? '修复安装' : '安装 SDK' }}</el-button></div>
          <el-steps v-if="installStep >= 0" :active="installStep" finish-status="success" process-status="finish" simple class="install-steps"><el-step title="检查" /><el-step title="准备环境" /><el-step title="安装" /><el-step title="验证" /></el-steps>
        </div>
        <el-collapse v-if="sdkInfo && (sdkInfo.detail || sdkInfo.cleanup_pending || sdkInfo.retained_environments)" class="install-details"><el-collapse-item title="安装详情"><p v-if="sdkInfo.cleanup_pending">{{ sdkInfo.cleanup_detail || '临时文件或安装进程清理尚未完成，请核对后再操作。' }}</p><p v-if="sdkInfo.retained_environments">保留了 {{ sdkInfo.retained_environments }} 个仍被引用或无法安全删除的旧环境，下次修复安装时会重新核对。</p><pre v-if="sdkInfo.detail" class="install-detail">{{ sdkInfo.detail }}</pre></el-collapse-item></el-collapse>
        <div class="connection-fields">
          <el-form-item label="模型服务商"><el-select v-model="draft.sdk_provider" filterable placeholder="选择已保存的服务商" @change="providerChanged"><el-option v-if="providers.length === 1" label="自动选择唯一服务商" value="" /><el-option v-for="provider in providers" :key="provider.name" :label="provider.name" :value="provider.name" /></el-select><small v-if="!providers.length && !sdkLoading" class="field-warning">尚无可用的模型服务商（需配置密钥并启用模型）。</small></el-form-item>
          <el-form-item label="新会话模型"><el-select v-model="draft.sdk_model" filterable :disabled="!selectedProvider" placeholder="选择模型"><el-option label="使用服务商默认模型" value="" /><el-option v-for="model in models" :key="model" :label="model" :value="model" /></el-select></el-form-item>
        </div>
        <div class="field-foot"><small>支持官方 DeepSeek 及自定义兼容接口。</small><el-button v-if="menuAvailable('/ai')" type="text" icon="el-icon-setting" @click="openAIConfiguration">管理服务商与模型</el-button></div>
      </template>
      <el-form-item v-else label="桌面安装位置（可选）">
        <el-input v-model.trim="draft.desktop_install" placeholder="自动发现，或填写 Bot 主机上的安装目录 / DeepSeek Harness.exe" clearable />
        <small>请先启动 DSH 桌面端；连接时自动备份并写入接入配置，不会开启共享 Agent。</small>
      </el-form-item>
      <el-collapse v-model="advanced" class="connection-advanced"><el-collapse-item name="settings"><span slot="title" class="advanced-title"><i class="el-icon-s-tools" />高级设置</span>
        <div v-if="draft.transport === 'desktop'" class="connection-fields"><el-form-item label="桌面地址"><el-input v-model.trim="draft.desktop_url" placeholder="留空自动发现" clearable /><small>仅支持 Bot 所在机器上的本机回环地址。</small></el-form-item><el-form-item label="桌面数据目录"><el-input v-model.trim="draft.home" placeholder="留空跟随运行中的桌面" clearable /><small>是桌面实际使用的 DSH home，不是安装目录或 profiles/desktop。</small></el-form-item></div>
        <template v-else>
          <el-form-item label="SDK 程序位置"><el-switch v-model="customSdk" active-text="使用自定义 SDK" @change="customChanged" /><el-input v-if="customSdk" v-model.trim="draft.sdk_bin" placeholder="程序完整路径，或 PATH 中的 dsh" /><code v-else class="path-value">{{ draft.sdk_bin || (sdkInfo && sdkInfo.path || '安装完成后自动填写') }}</code></el-form-item>
          <div class="connection-fields"><el-form-item label="SDK 数据目录"><el-input v-model.trim="draft.sdk_home" placeholder="留空使用真寻专用目录" clearable /><small>不要与桌面端共用。</small></el-form-item><el-form-item label="新会话思考等级"><el-input v-model.trim="draft.sdk_thinking" placeholder="留空使用 SDK 默认值" clearable /></el-form-item></div>
        </template>
        <el-form-item label="Agent 权限" class="permission-item"><div class="permission-options" role="radiogroup" aria-label="Agent 权限"><button v-for="item in permissions" :key="item.value" type="button" role="radio" :aria-checked="String(draft.permission === item.value)" :class="['permission-option', { 'is-active': draft.permission === item.value }]" :disabled="formDisabled" @click="draft.permission = item.value"><i :class="item.icon" /><span><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span></button></div><small v-if="draft.permission === 'full'" class="field-warning">{{ draft.transport === 'desktop' ? '命令直接以 DSH 桌面进程的系统权限运行，且不再请求批准。' : '命令直接以 Bot 进程的系统权限运行，且不再请求批准。' }}</small><small>真寻创建的 Agent 会话在下一轮开始前同步为此权限；接入的已有远端会话保持原权限。</small></el-form-item><div class="connection-fields"><el-form-item v-if="draft.transport === 'desktop'" label="需要时自动重启桌面"><el-switch v-model="draft.auto_restart" /><small>仅在桌面空闲时重启，10 分钟内最多一次。</small></el-form-item></div>
        <p class="muted">连接不会启用 AI 或切换执行器，不改变已有远端会话的模型与模式。<template v-if="draft.transport === 'sdk'">SDK 独立安装，不影响 Bot 或桌面依赖。</template></p>
      </el-collapse-item></el-collapse>
      <div v-if="error || sdkError || notice" class="connection-result" aria-live="polite"><el-alert v-if="error || sdkError" :title="error || sdkError" type="error" :closable="false" show-icon /><el-alert v-else :title="notice" :type="noticeWarning ? 'warning' : 'success'" :closable="false" show-icon /></div>
      <div class="connection-actions"><span v-if="dirty" class="draft-label"><i class="el-icon-edit-outline" />有未保存修改</span><el-button v-if="serverSnapshot" type="text" @click="acceptServer">采用服务器配置</el-button><el-button :disabled="saving || disabled || !available" @click="$emit('configure')">聊天设置</el-button><el-button type="primary" :icon="dirty ? 'el-icon-check' : 'el-icon-connection'" :loading="saving" :disabled="disabled || loading || sdkBusy || !available || uncertain || Boolean(serverSnapshot)" native-type="submit">{{ draft.transport === 'desktop' ? '配置并连接' : dirty ? '保存并连接' : '连接' }}</el-button></div>
    </el-form><el-alert v-else-if="error" :title="error" type="error" :closable="false" show-icon /><p v-else class="muted loading-text"><i class="el-icon-loading" /> 正在读取连接配置…</p>
  </section>
</template>

<script>
import { saveSimpleConfig } from "@/components/config/simple-config"
import { apiErrorDetail } from "@/utils/api-error"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { notifyRestartStatusChanged } from "@/utils/apply-result"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import { clearDirtyState, setDirtyState } from "@/utils/dirty-state"

const BOOL_KEYS = ['auto_restart']
const KEYS = ['transport', 'desktop_install', 'desktop_url', 'home', 'sdk_bin', 'sdk_home', 'sdk_provider', 'sdk_model', 'sdk_thinking', 'permission', ...BOOL_KEYS]
const QUIET = { suppressErrorToast: true }
const copy = value => JSON.parse(JSON.stringify(value))
export default {
  name: 'DSHConnection',
  inject: { menuAvailable: { default: () => () => true } },
  props: { disabled: Boolean },
  data: () => ({ runner: '', canVerify: false, runnerMessage: '', loaded: false, loading: false, saving: false, disposed: false, seq: 0, available: false, ownerToken: '', revision: '', original: {}, baseline: '', draft: {}, error: '', notice: '', noticeWarning: false, uncertain: false, advanced: [], customSdk: false, serverSnapshot: null, sdkInfo: null, sdkLoading: false, sdkBusy: false, sdkError: '', sdkSeq: 0, installUncertain: false }),
  computed: {
    activeExecutor() { if (!this.runner) return ''; if (this.runner === 'local') return 'local'; const saved = this.baseline ? JSON.parse(this.baseline).transport : this.draft.transport; return saved === 'sdk' ? 'sdk' : 'desktop' },
    executorLabel() {
      const names = { local: "内置 Agent", desktop: "DSH 桌面端", sdk: "DSH 独立 SDK" }
      return !this.uncertain && names[this.activeExecutor] || "待确认"
    },
    dshSelectable() { return this.canVerify },
    dirty() { return this.loaded && JSON.stringify(this.draft) !== this.baseline },
    formDisabled() { return this.disabled || this.saving || this.loading || !this.available },
    transports: () => [
      { value: 'desktop', label: '桌面端', icon: 'el-icon-monitor', description: '连接 Bot 所在机器上已登录的 DSH 桌面，默认自动发现。' },
      { value: 'sdk', label: '独立 SDK', icon: 'el-icon-box', description: '在独立目录运行 SDK，复用已配置的模型服务商。' },
    ],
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
    this.resume()
    document.addEventListener('visibilitychange', this.visibility)
    window.addEventListener('zhenxun-auth-expired', this.expire)
    this.unlisten = onBusinessNetworkChange(frozen => { if (frozen) this.invalidate(); else this.resume() })
  },
  beforeDestroy() {
    this.disposed = true; this.invalidate(); clearDirtyState('dsh-connection')
    document.removeEventListener('visibilitychange', this.visibility)
    window.removeEventListener('zhenxun-auth-expired', this.expire)
    this.unlisten?.()
  },
  methods: {
    invalidate() { this.seq++; this.sdkSeq++; this.loading = false; this.sdkLoading = false; this.available = false; this.stopPoll() },
    expire() { this.invalidate(); this.loaded = false; this.original = {}; this.draft = {}; this.baseline = ''; this.revision = ''; this.ownerToken = ''; this.uncertain = false; this.sdkInfo = null; this.serverSnapshot = null; clearDirtyState('dsh-connection') },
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
        this.canVerify = switchState?.data?.verify_dsh_before_save === true
        this.$emit('executor', this.runner)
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
        const snapshot = { original, draft: Object.fromEntries(KEYS.map(key => [key, effective[key]])), revision: response.data.config_revision }
        if (preserve && this.dirty && JSON.stringify(snapshot.draft) !== JSON.stringify(this.draft)) { this.serverSnapshot = snapshot; this.noticeWarning = false; this.notice = '已刷新状态，未保存草稿已保留。' }
        else { this.applyConfig(snapshot); this.error = ''; this.notice = ''; this.noticeWarning = false }
        this.available = true
      } catch (error) { if (current()) { this.runner = ''; this.error = apiErrorDetail(error, '读取 DSH 配置失败，请重试。') } }
      finally { if (current()) this.loading = false }
    },
    async switchExecutor(next) {
      if (!['local', 'desktop', 'sdk'].includes(next) || !this.runner || next === this.activeExecutor || (next !== 'local' && !this.dshSelectable) || this.formDisabled || this.sdkBusy || this.uncertain || this.serverSnapshot || !this.readable() || this.ownerToken !== getAuthToken()) return
      const targetRunner = next === 'local' ? 'local' : 'dsh'
      if (next !== 'local') {
        if (this.draft.transport !== next) this.draft.transport = next
        if (next === 'sdk' && !this.sdkInfo) await this.loadSDK()
        try { this.validate() } catch (error) { this.error = error.message; return }
      }
      const current = this.guard()
      const needsDshSave = next !== 'local' && this.dirty
      const value = needsDshSave ? this.connectionValue() : null
      this.saving = true; this.runnerMessage = ''; this.error = ''; this.notice = ''; this.noticeWarning = false; this.$emit('saving', true)
      let failure = ''
      try {
        const response = await saveSimpleConfig(this, this.revision, { ai_chat: { AGENT_RUNNER: targetRunner, ...(needsDshSave ? { DSH: value } : {}) } }, targetRunner === 'dsh')
        if (current() && response.data?.apply_mode === 'failed') failure = response.info || '配置未生效。'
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
      this.original = copy(snapshot.original); this.draft = copy(snapshot.draft); this.baseline = JSON.stringify(this.draft); this.revision = snapshot.revision; this.ownerToken = getAuthToken(); this.loaded = true; this.uncertain = false; this.serverSnapshot = null
      this.customSdk = Boolean(this.draft.sdk_bin && this.draft.sdk_bin !== 'dsh' && this.draft.sdk_bin !== this.sdkInfo?.path); clearDirtyState('dsh-connection')
    },
    acceptServer() { if (!this.readable() || this.saving || !this.serverSnapshot) return; this.applyConfig(this.serverSnapshot); this.error = ''; this.notice = '已采用服务器配置。' },
    async loadSDK() {
      if (!this.readable() || this.sdkLoading || this.sdkBusy || this.draft.transport !== 'sdk') return
      this.stopPoll(); const current = this.sdkGuard(); this.sdkLoading = true
      try {
        const installing = Boolean(this.sdkInfo?.active)
        const response = await this.getRequest(this.$root.prefix + '/ai/dsh/sdk', null, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.sdkInfo = response.data; this.sdkError = ''; this.installUncertain = false
        if (this.draft.sdk_bin === this.sdkInfo.path) this.customSdk = false
        if (this.sdkInfo.installed && !this.customSdk && (!this.draft.sdk_bin || (installing && !this.sdkInfo.active && this.draft.sdk_bin === 'dsh'))) this.useManaged()
        if (this.sdkInfo.active) this.sdkTimer = setTimeout(() => this.loadSDK(), 2500)
      } catch (error) { if (current()) this.sdkError = apiErrorDetail(error, '安装结果暂不可确认，请刷新；不会重复安装。') }
      finally { if (current()) this.sdkLoading = false }
    },
    useManaged() { if (!this.readable() || !this.loaded || !this.sdkInfo?.installed) return; this.customSdk = false; this.draft.sdk_bin = this.sdkInfo.path },
    customChanged(value) { if (!value) this.useManaged() },
    providerChanged() { if (!this.models.includes(this.draft.sdk_model)) this.draft.sdk_model = '' },
    async install() {
      if (!this.readable() || this.disabled || this.saving || this.sdkBusy || this.installUncertain || !this.sdkInfo?.can_install) return
      const bytes = new Uint8Array(16); window.crypto.getRandomValues(bytes); const id = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
      await this.installAction('install', { operation_id: id, expected_operation: this.sdkInfo.operation_id || null })
    },
    async cancelInstall() { if (!this.readable() || this.sdkBusy || !this.sdkInfo?.active) return; await this.installAction('cancel', { operation_id: this.sdkInfo.operation_id }) },
    async installAction(action, payload) {
      const current = this.sdkGuard(); this.stopPoll(); this.sdkBusy = true; this.sdkError = ''; this.installUncertain = true
      try {
        const response = await this.postRequest(this.$root.prefix + '/ai/dsh/sdk/' + action, payload, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.sdkInfo = { ...this.sdkInfo, ...response.data }; this.installUncertain = false
      } catch (error) { if (current()) this.sdkError = apiErrorDetail(error, '安装结果暂不可确认，请刷新后查询。') }
      finally { this.sdkBusy = false; if (current()) await this.loadSDK() }
    },
    validate() {
      if (!['desktop', 'sdk'].includes(this.draft.transport)) throw new Error('请选择桌面端或 SDK。')
      if (KEYS.filter(key => !BOOL_KEYS.includes(key)).some(key => typeof this.draft[key] !== 'string')) throw new Error('连接地址、路径、服务商、模型和思考等级必须是文本。')
      if (!['sandbox', 'full'].includes(this.draft.permission)) throw new Error('请选择 Agent 权限。')
      if (BOOL_KEYS.some(key => typeof this.draft[key] !== 'boolean')) throw new Error('开关选项必须为布尔值。')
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
      if (this.disabled || this.saving || this.loading || this.sdkBusy || !this.loaded || this.uncertain || this.serverSnapshot || !this.readable() || this.ownerToken !== getAuthToken()) return
      if (!this.canVerify) { this.error = '当前后端不支持连接预检，请先更新真寻本体。'; return }
      try { this.validate() } catch (error) { this.error = error.message; return }
      const current = this.guard(), value = this.connectionValue(), snapshot = copy(this.draft), changed = this.dirty
      this.saving = true; this.error = ''; this.notice = ''; this.noticeWarning = false; this.$emit('saving', true)
      try {
        const result = await saveSimpleConfig(this, this.revision, changed ? { ai_chat: { DSH: value } } : {}, true)
        if (!current()) { if (this.ownerToken === getAuthToken()) this.uncertain = true; return }
        const check = result.data?.dsh_check
        if (!result.data?.revision || (!check?.verified && !check?.pending_desktop_reload)) throw new Error('未收到配置与双向连接的确认，请刷新核对。')
        this.original = value; this.baseline = JSON.stringify(snapshot); this.revision = result.data.revision
        this.uncertain = false; this.serverSnapshot = null; setDirtyState('dsh-connection', this.dirty)
        if (check.pending_desktop_reload) {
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
.executor-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid var(--border-color-light); }
.executor-row small { color: var(--text-color-secondary); }
.editing-label { display:block; margin-bottom:10px; }
.dsh-connection { min-width: 0; }
.transport-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
.transport-option { position: relative; display: flex; align-items: center; gap: 12px; padding: 14px 36px 14px 16px; border: 1px solid var(--border-color); border-radius: 10px; background: var(--bg-color-secondary); color: var(--text-color); text-align: left; font: inherit; cursor: pointer; transition: border-color .15s, background-color .15s, box-shadow .15s; }
.transport-option:hover:not(:disabled) { border-color: var(--primary-color); }
.transport-option:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
.transport-option.is-active { border-color: var(--primary-color); background: var(--bg-color-hover); box-shadow: 0 0 0 1px var(--primary-color) inset; }
.transport-option:disabled { cursor: not-allowed; opacity: .6; }
.option-icon { flex: none; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 9px; background: var(--bg-color); color: var(--primary-color); font-size: 20px; }
.option-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.option-text strong { font-size: 14px; }
.option-text small { margin: 0; }
.option-check { position: absolute; top: 10px; right: 10px; color: var(--primary-color); font-size: 16px; }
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
.install-actions, .connection-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.install-actions .el-button, .connection-actions .el-button { margin: 0; }
.muted, small { color: var(--text-color-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
small { display: block; margin-top: 5px; }
.field-warning { color: var(--warning-color); }
.path-value { display: block; margin-top: 8px; padding: 7px 10px; border-radius: 6px; background: var(--bg-color); color: var(--text-color-secondary); font-size: 12px; overflow-wrap: anywhere; }
.connection-advanced { margin-top: 14px; }
.connection-advanced .el-input { margin-top: 8px; }
.advanced-title { display: inline-flex; align-items: center; gap: 6px; font-weight: 500; }
.connection-result { margin-top: 14px; }
.connection-result .el-alert { margin: 0; }
.connection-actions { justify-content: flex-end; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border-color-light); }
.draft-label { display: inline-flex; align-items: center; gap: 4px; margin-right: auto; color: var(--warning-color); font-size: 12px; }
.install-detail { margin: 6px 0 0; padding: 8px 10px; border-radius: 6px; background: var(--bg-color); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 220px; overflow: auto; font-size: 12px; }
.loading-text { padding: 12px 0; }
@container workspace (max-width: 760px) {
  .transport-options, .connection-fields { grid-template-columns: minmax(0, 1fr); }
  .sdk-install { grid-template-columns: auto minmax(0, 1fr); padding: 12px; }
  .install-actions { grid-column: 1 / -1; justify-content: flex-end; }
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
@container workspace (max-width: 540px) {
  .executor-row ::v-deep .el-radio-group { display:grid; width:100%; grid-template-columns:repeat(3,minmax(0,1fr)); }
  .executor-row ::v-deep .el-radio-button__inner { display:grid; place-items:center; width:100%; white-space:normal; height:52px; line-height:1.3; padding:4px; }
  .transport-option { overflow-wrap:anywhere; }
}
</style>
