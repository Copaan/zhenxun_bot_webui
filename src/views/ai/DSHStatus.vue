<template>
  <section class="dsh-status">
    <header class="dsh-title">
      <h1>DSH 执行器</h1>
      <el-button size="small" icon="el-icon-refresh" aria-label="刷新连接状态" :loading="loading" :disabled="configSaving || Boolean(busy) || choice.busy" @click="refreshAll"><span>刷新</span></el-button>
    </header>
    <DSHConnection ref="connection" :disabled="Boolean(busy) || choice.busy" @configure="$emit('configure')" @executor="runner = $event" @saving="configurationBusy" @saved="configurationSaved" @sdk-updated="load">
      <template #default="{ transport, dirty, installed }">
        <div :class="['dsh-overview', 'is-' + tone]" aria-live="polite">
          <div class="overview-main">
            <span class="overview-dot" />
            <strong><template v-if="status"><span class="transport-label">{{ transportLabel }} · </span></template>{{ statusLabel }}</strong>
            <el-dropdown v-if="status && sdk" trigger="click" @command="hostCommand"><el-button size="small" :disabled="statusStale || configSaving || Boolean(busy)">宿主操作 <i class="el-icon-arrow-down el-icon--right" /></el-button><el-dropdown-menu slot="dropdown"><el-dropdown-item command="agent" icon="el-icon-video-play" :disabled="statusStale || configSaving || Boolean(busy)">启动共享 Agent</el-dropdown-item><el-dropdown-item v-if="status.legacy_stop_available" command="stop-legacy" icon="el-icon-warning-outline">强制停止旧宿主</el-dropdown-item><el-dropdown-item v-else command="stop" icon="el-icon-switch-button" :disabled="statusStale || configSaving || Boolean(busy) || !status.connected || status.project_owned === false">{{ status.project_owned === false ? "此宿主不归本项目管理" : "停止 SDK 宿主" }}</el-dropdown-item></el-dropdown-menu></el-dropdown>
          </div>
          <div v-if="status && status.connected" class="overview-chips">
            <span class="ready-chip" :class="{ 'is-ready': chatReady }"><i :class="chatReady ? 'el-icon-check' : 'el-icon-minus'" />普通聊天 · {{ capability(reply.chat) }}</span>
            <span class="ready-chip" :class="{ 'is-ready': nativeReady }"><i :class="nativeReady ? 'el-icon-check' : 'el-icon-minus'" />共享 Agent · {{ capability(reply.agent) }}</span>
            <span v-if="sdk" class="ready-chip extra" :class="{ 'is-ready': status.permission === 'full' ? fullReady : sandboxReady }"><i :class="status.permission === 'full' ? 'el-icon-unlock' : 'el-icon-lock'" />{{ permissionLabel }}</span>
          </div>
          <p v-if="sdk && !statusStale" class="overview-note">
            <template v-if="installed">托管已安装 v{{ installed }} · </template>
            {{ runtimeSummary }}
          </p>
          <template v-if="sdk && !statusStale && status.connected">
            <p class="overview-note">宿主连接不代表模型可用。测试使用执行端的默认模型，已有会话的实际模型请查看运行记录。</p>
            <div v-for="(route, mode) in status.model_routes" :key="mode" class="probe-route">
              <div class="probe-heading">
                <strong>{{ mode === 'chat' ? '普通聊天' : '共享 Agent' }} · {{ route.model || '模型未知' }}</strong>
                <el-button size="small" plain type="primary" :loading="busy === 'probe-' + mode"
                  :disabled="!route.revision || dirty || loading || configSaving || Boolean(busy) || choice.busy || transport !== 'sdk'"
                  @click="probeModel(mode, route)">测试模型</el-button>
              </div>
              <p class="muted">{{ [route.provider, route.host, '凭据代次 ' + route.generation].filter(Boolean).join(' · ') }}</p>
              <p v-if="!route.revision" class="draft-tip">未确认运行线路与配置一致，请重新配置并连接。</p>
              <p v-else-if="busy === 'probe-' + mode" class="muted">正在检查流式响应与工具回传，模型测试最多等待 90 秒…</p>
              <template v-else>
                <p :class="!route.probe ? 'muted' : route.probe.stage === 'done' ? 'probe-pass' : 'draft-tip'">{{ modelProbeSummary(route.probe) }}</p>
                <p v-if="route.probe" class="muted">上次测试 {{ new Date(route.probe.checked_at * 1000).toLocaleString() }} · 尝试次数：{{ route.probe.requests }} · {{ (route.probe.elapsed_ms / 1000).toFixed(1) }} 秒</p>
              </template>
            </div>
          </template>
          <p v-if="status && transport && transport !== status.transport" class="draft-tip">以上是{{ transportLabel }}状态；{{ dirty ? '编辑中的连接尚未验证。' : '所选配置与运行状态不一致。' }}</p>
          <p v-else-if="dirty && status" class="draft-tip">状态来自已保存的配置，草稿尚未验证。</p>
          <p v-if="!statusStale && status && (!status.connected || status.mapping_trusted === false)" class="overview-note">{{ status.reason }}</p>
          <p v-else-if="!statusStale && reply.reason && reply.reason !== statusLabel && reply.reason_code !== 'signed_out' && status.login_state !== 'signed-out'" class="overview-note">{{ reply.reason }}</p>
          <p v-if="profile && profile.state === 'blocked'" class="overview-note">{{ profile.reason }}</p>
          <p v-else-if="profile && profile.state === 'needs_config'" class="overview-note">请点「配置并连接」更新{{ (profile.needs || []).map(key => key === 'chat' ? '普通聊天预设' : '共享 Agent 转发组件').join('、') }}。</p>
          <p v-else-if="profile && profile.state === 'current' && !profile.loaded && !chatReady" class="overview-note">配置已写入，尚未确认桌面加载。请刷新或在任务结束后重开桌面。</p>
          <details v-if="status && (status.last_check || profile || status.version || !sdk)" class="diagnostics">
            <summary>连接详情</summary>
            <p v-if="status.version">{{ sdk ? status.version : '桌面版本 ' + status.version }}</p>
            <template v-if="!sdk">
              <p>Agent 转发组件：{{ readiness(status.native_ready) }} · 标准预设：{{ readiness(status.standard_ready) }}</p>
              <p v-if="status.chat_compaction_declared === true">普通聊天预设已声明原生压缩，实际缩减见运行记录。</p>
              <p v-if="status.chat_preset_issue">{{ status.chat_preset_issue }}</p>
              <p v-if="profile && profile.loaded">桌面已加载当前接入配置。</p>
              <template v-if="profile && profile.executable">
                <p>程序：<code>{{ profile.executable }}</code></p>
                <p v-if="profile.path">配置：<code>{{ profile.path }}</code></p>
                <p v-if="profile.backup">备份：<code>{{ profile.backup }}</code></p>
              </template>
            </template>
            <p v-if="status.last_check">最近执行器连接检查{{ checkTime }}：{{ checkLabel }}</p>
          </details>
        </div>
        <el-alert v-if="status && status.restart_required" :title="status.restart_reason" type="warning" :closable="false" show-icon />
        <el-alert v-if="sdk && status.connected && status.permission !== 'full' && status.sandbox?.available === false" title="SDK 命令沙箱不可用，命令需逐条申请越权执行" type="warning" :closable="false" show-icon>
          <details class="alert-text"><summary>安装方法</summary>{{ status.sandbox.detail }}。在 Bot 主机安装 bubblewrap：Debian / Ubuntu 用 <code>apt install bubblewrap</code>，CentOS / RHEL / Fedora 用 <code>dnf install bubblewrap</code>。容器还需允许创建用户命名空间。安装后刷新即可。高级设置的完全权限只适用于共享 Agent。</details>
        </el-alert>
        <el-alert v-if="sdk && status.permission_pending" title="共享 Agent 空闲后，下次运行时应用新权限。" type="info" :closable="false" show-icon />
        <el-alert v-if="infoNotice" :title="infoNotice" type="info" :closable="false" show-icon />
        <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      </template>
    </DSHConnection>
    <section v-if="status" class="dsh-card bindings">
      <div class="card-heading">
        <h2><palette-icon name="book" /> 会话绑定</h2>
        <span class="muted">{{ transportLabel }}<template v-if="bindings.length"> · {{ bindings.length }} 个</template></span>
      </div>
      <div class="binding-actions">
        <el-button size="small" icon="el-icon-s-operation" @click="$emit('manage')">会话管理</el-button>
        <el-button size="small" icon="el-icon-link" :loading="choice.loading" :disabled="!canSelect || loading || configSaving || Boolean(busy) || choice.busy" @click="openChoice">接入已有远端会话</el-button>
      </div>
      <div v-if="!bindings.length" class="empty-bindings">
        <img src="/palette/records.svg" alt="">
        <span>{{ status.mapping_trusted === false ? '会话绑定读取失败，请刷新重试。' : selectionReason || '暂无绑定，首次对话时自动建立。' }}</span>
      </div>
      <p v-else-if="selectionReason" class="muted">{{ selectionReason }}</p>
      <div v-if="bindings.length > bindingSize" class="binding-tools">
        <el-input v-model="bindingQuery" size="small" placeholder="会话、群号或 ID" aria-label="搜索会话绑定" prefix-icon="el-icon-search" clearable />
        <nav v-if="bindingPages > 1" aria-label="会话绑定分页">
          <el-button size="small" icon="el-icon-arrow-left" aria-label="上一页绑定" :disabled="bindingPage <= 1" @click="bindingPage--" />
          <span class="muted" aria-live="polite">{{ bindingPage }} / {{ bindingPages }}</span>
          <el-button size="small" icon="el-icon-arrow-right" aria-label="下一页绑定" :disabled="bindingPage >= bindingPages" @click="bindingPage++" />
        </nav>
      </div>
      <p v-if="bindings.length && !visibleBindings.length" class="empty-bindings">没有匹配的会话</p>
      <article v-for="row in visibleBindings" :key="row.local_id" class="binding">
        <div class="binding-title">
          <strong><i :class="ownerIcon(row)" /> {{ owner(row) }}</strong>
          <el-tag v-if="row.current" size="mini" type="success" effect="plain">当前</el-tag>
          <el-tag v-if="row.archived" size="mini" type="info">已归档</el-tag>
          <el-tag v-if="row.inherited" size="mini" type="info">已接入</el-tag>
        </div>
        <p>{{ row.shared ? '共享 Agent' : '普通聊天' }}<template v-if="row.name"> · {{ row.name }}</template><template v-if="sdk && row.shared"> · {{ permission(row) }}</template></p>
        <p class="muted">远端：<code v-if="row.created">{{ row.remote_id }}</code><template v-else>首次运行时建立</template></p>
        <p v-if="row.continuity && !statusStale && !row.inflight && !['previous_unknown', 'missing', 'filtered', 'yielded'].includes(row.reason_code)" class="muted">{{ row.continuity }}</p>
        <div class="run-state" :class="{ 'is-running': row.local_running }">
          <span>{{ statusStale ? '状态待确认' : row.stop_state_label || '状态待确认' }}</span>
          <el-button v-if="allows(row, 'recover')" size="mini" type="primary" plain :disabled="statusStale || Boolean(busy) || configSaving || loading" @click="sessionAction(row, 'recover')">从可见历史恢复</el-button>
          <el-button v-if="row.inflight && row.inflight.run_id" size="mini" type="warning" plain :disabled="!allows(row, 'stop') || statusStale || Boolean(busy) || configSaving || loading" @click="sessionAction(row, 'stop')">停止当前轮次</el-button>
        </div>
      </article>
      <el-collapse class="dsh-notes"><el-collapse-item><span slot="title" class="notes-title"><i class="el-icon-info" />能力与操作说明</span><ul><li>图片由 DSH 识别。聊天工具按当前用户和人设授权；普通群聊与私聊不开放宿主工具。</li><li>共享 Agent 的工具与后台任务由 DSH 管理；停止当前轮次不代表后台任务全部结束。</li><li>重置仅清空真寻短期记录并解除绑定，远端历史保留在 {{ sdk ? 'DSH 独立 SDK' : 'DSH 桌面端' }}。</li><li>模型临时错误最多尝试 5 次；不会自动重发用户输入或补发未知结果。</li></ul></el-collapse-item></el-collapse>
    </section>
    <el-dialog title="接入已有远端会话" :visible.sync="choice.visible" width="min(680px, 94vw)" append-to-body>
      <p class="muted">接入后作为共享 Agent 新对话，保留原历史与配置（旧对话保留在「会话」页）。</p><p class="session-risk">全体超管与控制台共享此 Agent。切换后不会合并原生待办或工具状态，群回复可能引用其他入口上下文。</p>
      <el-alert v-if="choice.listError" :title="choice.listError" type="warning" :closable="false" show-icon />
      <el-select v-model="choice.selected" filterable @change="loadDetail" clearable :placeholder="sdk ? '搜索 SDK 会话' : '搜索桌面会话'" style="width: 100%" :disabled="configSaving || choice.busy || choice.loading || Boolean(choice.listError)"><el-option v-for="item in choice.items" :key="item.remote_id" :value="item.remote_id" :disabled="item.running || item.remote_id === choice.current" :label="(item.remote_id === choice.current ? '[当前] ' : item.archived ? '[已归档] ' : '') + item.title + ' · ' + item.preset" /></el-select>
      <div v-if="selectedSession" class="dsh-selection"><p v-if="choice.detailError">{{ choice.detailError }}</p><template v-else><p>下轮模型：{{ selectedSession.model?.model || '未记录' }} · 思考：{{ selectedSession.model?.reasoningEffort || '未记录' }}</p><p>上次实际模型：{{ selectedSession.last_used_model?.model || '未记录' }}</p><p>预设：{{ selectedSession.preset }} · {{ selectedSession.plan == null ? '模式未记录' : selectedSession.plan.pending || selectedSession.plan.active ? '计划模式' : '执行模式' }} · 工作目录：{{ selectedSession.cwd || '未记录' }}</p></template></div>
      <span slot="footer"><el-button :disabled="configSaving || choice.busy" @click="choice.visible = false">取消</el-button><el-button type="primary" :loading="choice.busy" :disabled="configSaving || choice.loading || !canSelect || !allows(choice, 'select') || !selectedSession || selectedSession.remote_id === choice.current || Boolean(choice.detailError) || choice.detailLoading" @click="chooseSession(choice.selected)">接入所选会话</el-button></span>
    </el-dialog>
  </section>
</template>

<script>
import { capability, dshReply, replyName } from "@/utils/reply-status"
import DSHConnection from "./DSHConnection.vue"
import { modelProbeSummary } from "@/utils/run-feedback"
import { apiErrorDetail } from "@/utils/api-error"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"

const QUIET = { suppressErrorToast: true }
export default {
  name: "DSHStatus",
  components: { DSHConnection },
  data: () => ({
    bindingQuery: "", bindingPage: 1, bindingSize: 4,
    runner: "", status: null, statusStale: false, configSaving: false, infoNotice: "", error: "", loading: false, busy: "", seq: 0, disposed: false, choice: { visible: false, loading: false, busy: false, seq: 0, items: [], selected: null, revision: 0, current: null, allowed_actions: [], listError: '', detailError: '', detailLoading: false, detailSeq: 0 } }),
  computed: {
    bindings() { return this.status?.sessions || [] },
    matchedBindings() {
      const query = this.bindingQuery.trim().toLowerCase()
      const priority = row => row.local_running ? 0 : row.current ? 1 : row.archived ? 3 : 2
      return this.bindings.filter(row => !query || [
        this.owner(row), row.name, row.local_id, row.remote_id, row.identity?.bot_id,
      ].some(value => String(value || "").toLowerCase().includes(query)))
        .sort((a, b) => priority(a) - priority(b))
    },
    bindingPages() { return Math.max(1, Math.ceil(this.matchedBindings.length / this.bindingSize)) },
    visibleBindings() {
      const start = (this.bindingPage - 1) * this.bindingSize
      return this.matchedBindings.slice(start, start + this.bindingSize)
    },
    profile() { return this.status?.desktop_profile },
    sdk() { return this.status?.transport === "sdk" },
    runtimeSummary() {
      if (!this.status?.connected) return '运行版本待确认'
      const versions = this.status.running_versions
      if (!versions) return '运行版本未知'
      return Object.entries(versions).map(([mode, version]) =>
        (mode === 'chat' ? '普通聊天' : '共享 Agent') + (version ? ' 运行中 v' + version : ' 运行中（版本未知）')
      ).join(' · ') || '执行端尚未启动'
    },
    transportLabel() { return replyName({ executor: "dsh", transport: this.status?.transport }) },
    reply() { return this.statusStale ? {} : dshReply(this.status) },
    nativeReady() { return this.reply.agent === "ready" },
    chatReady() { return this.reply.chat === "ready" },
    sandboxReady() { return !this.statusStale && this.status?.sandbox?.available === true },
    fullReady() { return this.nativeReady && this.status?.worker_permission === "full" },
    permissionLabel() {
      if (this.statusStale) return "权限待确认"
      if (this.status?.permission === "full") return this.fullReady ? "完全权限" : "完全权限待生效"
      if (this.status?.sandbox?.available == null) return "SDK 沙箱未验证"
      if (!this.sandboxReady) return "沙箱不可用"
      return this.status.sandbox.runner ? "沙箱 · " + this.status.sandbox.runner : "沙箱"
    },
    tone() {
      if (this.chatReady) return "success"
      return !this.statusStale && this.status?.connected ? "warning" : "idle"
    },
    statusLabel() {
      if (this.statusStale) return "状态待确认"
      if (!this.status) return this.loading ? "正在检查…" : "状态未读取"
      if (this.status.mapping_trusted === false) return "绑定读取失败"
      if (!this.status.connected) return "未连接"
      if (this.reply.reason_code === "signed_out" || this.status.login_state === "signed-out") return "已连接，桌面未登录"
      if (this.status.handoff_phase === "waiting") return "等待任务收尾"
      if (this.status.handoff_phase === "automatic") return "下次运行自动更新宿主"
      if (this.status.restart_required) return "请先重启旧宿主"
      return this.sdk ? "宿主已连接" : "已连通"
    },
    selectionReason() {
      if (this.statusStale || !this.runner) return "请先刷新执行器状态。"
      if (this.runner === "local") return "当前使用内置回复，切换到 DSH 后可接入会话。"
      if (this.status && (this.status.transport !== this.runner || (this.status.executor && this.status.executor !== "dsh"))) return "执行器已变化，请刷新。"
      if (this.status?.can_select === false) return this.status.selection_reason || "当前不能接入，请刷新连接。"
      if (!this.status?.connected) return "请先连接宿主。"
      if (this.status?.can_select !== true && !this.nativeReady) return this.sdk ? "请在宿主操作中启动共享 Agent。" : "请先检查桌面登录、预设和转发组件。"
      return ""
    },
    canSelect() { return !this.selectionReason },
    checkTime() {
      const time = this.status?.last_check?.checked_at
      return time ? "（" + new Date(time * 1000).toLocaleString() + "）" : ""
    },
    checkLabel() {
      const check = this.status.last_check
      if (!check.verified) return (check.reason || "未完成") + (check.stage ? "（" + check.stage + " / " + (check.method || "-") + "）" : "")
      return check.agent ? "普通聊天、共享 Agent 均通过" : check.agent === false ? "普通聊天通过，共享 Agent 未通过" : "普通聊天通过，未检查共享 Agent"
    },
    selectedSession() { return this.choice.items.find(item => item.remote_id === this.choice.selected) },
  },
  watch: {
    bindingQuery() { this.bindingPage = 1 },
    bindingPages(pages) { this.bindingPage = Math.min(this.bindingPage, pages) },
    "status.transport"() { this.bindingQuery = ""; this.bindingPage = 1 },
    "bindings.length"(n) { if (n <= this.bindingSize) this.bindingQuery = "" },
  },
  mounted() {
    this.load()
    document.addEventListener("visibilitychange", this.visibility)
    window.addEventListener("zhenxun-auth-expired", this.invalidate)
    this.unlisten = onBusinessNetworkChange((frozen) => { if (frozen) this.invalidate(); else this.load() })
  },
  beforeDestroy() {
    this.disposed = true; this.invalidate()
    document.removeEventListener("visibilitychange", this.visibility)
    window.removeEventListener("zhenxun-auth-expired", this.invalidate)
    this.unlisten?.()
  },
  methods: {
    modelProbeSummary,
    async probeModel(mode, route) {
      const seq = this.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      const current = () => !this.disposed && !this.statusStale && !this.configSaving && !document.hidden &&
        this.seq === seq && this.status?.model_routes?.[mode] === route &&
        epoch === businessNetworkEpoch() && !isBusinessNetworkFrozen() && token === getAuthToken() && hasValidAuthToken()
      if (!current() || !route.revision || this.busy || this.loading) return
      try {
        const target = [mode === "chat" ? "普通聊天" : "共享 Agent", route.provider, route.host, route.model].filter(Boolean).join(" · ")
        await this.$confirm(`${target}。最多发起两次模型请求，可能产生费用。只使用合成测试内容和随机校验码，不读取聊天历史或执行真实工具。`,
          "测试运行中的模型", { confirmButtonText: "确认测试", cancelButtonText: "取消" })
      } catch (_) { return }
      if (!current() || this.busy || this.$refs.connection?.dirty) return
      this.busy = 'probe-' + mode
      this.error = ''
      try {
        const response = await this.postRequest(this.url('/dsh/sdk/probe'), {
          mode, revision: route.revision, confirmed_paid_request: true,
        }, { ...QUIET, timeout: 120000 })
        if (!current()) return
        if (!response.suc || response.data?.revision !== route.revision) throw new Error('未确认测试结果，请刷新。')
        this.$set(route, 'probe', response.data)
      } catch (error) {
        if (current()) {
          this.$delete(route, 'probe')
          this.error = apiErrorDetail(error, '测试结果未确认，请刷新核对，未自动重试。')
        }
      } finally { this.busy = '' }
    },
    configurationBusy(value) { this.configSaving = value; if (value) { this.invalidate() } else if (this.statusStale) this.$nextTick(() => { if (this.statusStale && !this.configSaving) this.load() }) },
    configurationSaved() { this.error = ''; this.infoNotice = '配置已保存，正在重新确认执行器状态；当前显示上次结果。' },
    async refreshAll() { if (this.configSaving || this.busy || this.choice.busy) return; this.invalidate(); await Promise.all([this.$refs.connection?.refresh(), this.load()]) },
    hostCommand(action) { if (action === 'agent') this.hostAction('start', 'agent'); else if (['stop', 'stop-legacy'].includes(action)) this.hostAction(action) },
    async sessionAction(row, action) {
      if (this.statusStale || this.configSaving || this.busy || this.choice.busy || this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      this.invalidate()
      const epoch = businessNetworkEpoch(), token = getAuthToken(), seq = this.seq
      const current = () => !this.disposed && !document.hidden && seq === this.seq && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()
      this.busy = row.local_id
      try {
        const recover = action === 'recover'
        if (recover) {
          const reason = row.reason_code === 'yielded' ? '上轮插话已让位，草稿不会补发。' : ''
          try { await this.$confirm(reason + '保留本地对话和旧远端存档。下次提问将新建远端，仅补入可恢复的可见消息，不迁移原生待办或重发上次请求。', '从可见历史恢复', { type: 'warning', confirmButtonText: '确认恢复', cancelButtonText: '取消' }) } catch (_) { return }
          if (!current() || this.configSaving) return
        }
        const payload = recover ? { remote_id: row.remote_id, expected_revision: row.recovery_revision } : { remote_id: row.remote_id, expected_revision: row.revision, run_id: row.inflight.run_id }
        const response = await this.postRequest(this.url('/dsh/session/' + action), payload, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        if (recover) { this.$message.success(response.info); return }
        const confirmed = ['confirmed', 'foreground_confirmed', 'foreground_idle', 'target_removed', 'not_submitted'].includes(response.data?.state) && response.data?.local_done !== false
        if (confirmed) this.$message.success(response.info || '已确认本轮前台请求停止。')
        else this.$message.warning([response.info || '停止结果待核验。', response.data?.reason].filter(Boolean).join(' '))
      } catch (error) { if (current()) this.$message.warning(apiErrorDetail(error, '操作结果待核验，请刷新；不会重新执行输入。')) }
      finally { try { if (current()) await this.load() } finally { this.busy = '' } }
    },
    async hostAction(action, mode = 'chat') {
      if (this.statusStale || this.configSaving || this.busy || this.choice.busy || this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (action === 'stop-legacy') {
        try { await this.$confirm('此操作会中断旧宿主的聊天和共享 Agent。外部操作无法撤销；旧任务不会重放。下次使用时自动启动新宿主。', '强制停止旧宿主', { type: 'warning', confirmButtonText: '确认强制停止' }) } catch (_) { return }
      } else if (action === 'stop') {
        try { await this.$confirm('停止独立 SDK 宿主会关闭其全部会话及后台能力；不影响 DSH 桌面。请先确认原生后台工作。', '停止 SDK 宿主', { type: 'warning' }) } catch (_) { return }
      }
      if (this.statusStale || this.configSaving || this.busy || this.choice.busy || this.disposed || !hasValidAuthToken()) return
      const epoch = businessNetworkEpoch(), token = getAuthToken()
      this.busy = 'host'
      try {
        const response = await this.postRequest(this.url('/dsh/host/' + action), { mode, ...(action !== 'start' ? { expected_boot: this.status.host_boot } : {}) }, QUIET)
        if (this.statusStale || this.configSaving || this.disposed || document.hidden || !hasValidAuthToken() || epoch !== businessNetworkEpoch() || token !== getAuthToken()) return
        if (!response.suc) throw new Error(response.info)
        if (action === 'stop' && !response.data?.stopped) this.$message.warning(response.info || '宿主停止结果待核验。')
        else this.$message.success(response.info || '宿主操作已完成。')
        await this.load()
      } catch (error) { if (!this.disposed && !document.hidden && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()) this.$message.error(apiErrorDetail(error, '宿主操作未确认，请刷新状态。')) }
      finally { this.busy = '' }
    },
    invalidate() { this.seq++; this.loading = false; this.statusStale = true; this.choice.seq++; this.choice.loading = false; this.choice.visible = false },
    visibility() { if (document.hidden) this.invalidate(); else this.load() },
    url(path) { return this.$root.prefix + '/ai' + path },
    ownerIcon(row) { const who = row.identity || {}; return who.platform === 'webui' ? 'el-icon-monitor' : who.group_id ? 'el-icon-s-custom' : 'el-icon-user' },
    owner(row) {
      if (row.shared) return "实例共享 Agent"
      const who = row.identity || {}
      if (who.platform === 'webui') return 'WebUI · ' + String(who.user_id || '').replace(/^webui:/, '')
      return (who.platform || '未知平台') + ' · ' + (who.group_id ? '群 ' + who.group_id : who.user_id || '历史记录')
    },
    capability,
    readiness(ready) { return this.statusStale || typeof ready !== "boolean" ? "待确认" : ready ? "已就绪" : "未就绪" },
    permission(row) {
      if (row.permission === "full" || row.remote_permission === "danger-full-access") return "完全权限"
      if (row.permission === "sandbox" || row.remote_permission === "workspace-write") return "沙箱"
      return row.inherited ? "按原会话" : "待确认"
    },
    allows(row, action) { return Array.isArray(row.allowed_actions) && row.allowed_actions.includes(action) },
    async openChoice() {
      if (!this.canSelect || this.loading || this.busy || this.configSaving || this.disposed || this.choice.loading || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const seq = ++this.choice.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      const current = () => !this.disposed && !document.hidden && seq === this.choice.seq && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()
      this.choice.loading = true
      try {
        const response = await this.getRequest(this.url('/dsh/sessions'), null, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        const data = response.data
        if (data.connection_revision !== this.status.connection_revision) throw new Error('连接已变化，请刷新后再接入。')
        Object.assign(this.choice, { allowed_actions: data.allowed_actions || [], items: data.items, selected: null, current: data.current_id, listError: data.list_error || (!this.allows(data, 'select') ? data.reason || '当前会话暂不能切换，请刷新状态。' : ''), revision: data.revision, visible: true })
        this.loadDetail()
      } catch (error) { if (current()) { this.$message.error(apiErrorDetail(error, '无法读取当前后端会话')) } }
      finally { if (current()) this.choice.loading = false }
    },
    async loadDetail() {
      const item = this.selectedSession, seq = ++this.choice.detailSeq
      this.choice.detailError = ''; this.choice.detailLoading = false
      if (!item || !this.sdk || item.detail_readable === true || !this.choice.visible) return
      const gen = this.choice.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      const current = () => !this.disposed && this.choice.visible && gen === this.choice.seq && seq === this.choice.detailSeq && this.selectedSession === item && token === getAuthToken() && epoch === businessNetworkEpoch() && hasValidAuthToken() && !document.hidden
      this.choice.detailLoading = true
      try {
        const response = await this.getRequest(this.url('/dsh/sessions'), { detail_id: item.remote_id }, QUIET)
        if (!current()) return
        if (!response.suc || response.data.remote_id !== item.remote_id || response.data.connection_revision !== this.status.connection_revision) throw new Error()
        Object.assign(item, response.data)
      } catch (error) { if (current()) this.choice.detailError = apiErrorDetail(error, '该会话详情暂不可读，可选择其他会话') }
      finally { if (current()) this.choice.detailLoading = false }
    },
    async chooseSession(remoteId) {
      if (!this.canSelect || !this.allows(this.choice, 'select') || this.configSaving || this.busy || this.choice.busy || this.choice.loading || !this.selectedSession || this.choice.detailLoading || this.choice.detailError || this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const seq = ++this.choice.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      this.choice.busy = true
      try {
        const response = await this.postRequest(this.url('/dsh/session'), {
          remote_id: remoteId, expected_revision: this.choice.revision,
          connection_revision: this.status.connection_revision,
          expected_remote_revision: this.selectedSession.revision != null ? String(this.selectedSession.revision) : null,
        }, QUIET)
        if (this.statusStale || this.configSaving || this.disposed || seq !== this.choice.seq || token !== getAuthToken() || epoch !== businessNetworkEpoch()) return
        if (!response.suc) throw new Error(response.info)
        this.choice.visible = false; this.$message.success(response.info); await this.load()
      } catch (error) { if (!this.disposed && !document.hidden && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()) this.$message.error(apiErrorDetail(error, '接入未确认，请刷新列表，不要重复提交')) }
      finally { this.choice.busy = false }
    },
    async load() {
      if (this.configSaving || this.disposed || document.hidden || this.loading || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const seq = ++this.seq, epoch = businessNetworkEpoch(), token = getAuthToken()
      const current = () => !this.disposed && !document.hidden && seq === this.seq && epoch === businessNetworkEpoch() && token === getAuthToken() && hasValidAuthToken()
      this.loading = true
      try {
        const response = await this.getRequest(this.url('/dsh/status'), null, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        if (!['sdk', 'desktop'].includes(response.data?.transport) || typeof response.data?.connected !== 'boolean') throw new Error('连接状态缺失。')
        this.status = response.data; this.statusStale = false; this.error = ''; this.infoNotice = ''
      } catch (error) { if (current()) { this.statusStale = true; this.infoNotice = ''; this.error = apiErrorDetail(error, '执行器状态暂不可确认，请刷新。') } }
      finally { if (current()) this.loading = false }
    },
  },
}
</script>

<style scoped>
.dsh-status {
  --dsh-gap:clamp(14px,1.5cqi,24px);
  display:grid; grid-template-columns:minmax(0,1.38fr) minmax(0,1fr);
  gap:var(--dsh-gap); align-items:start; max-width:1720px; margin-inline:auto;
  overflow-wrap:anywhere;
}
.dsh-title { grid-column:1/-1; display:flex; gap:10px; align-items:center; justify-content:space-between; }
.dsh-title h1,.card-heading h2 { margin:0; }
.dsh-status .el-alert { margin:0 0 12px; }
.muted,.overview-note,.diagnostics,.alert-text { color:var(--text-color-secondary); font-size:13px; }
.dsh-overview { padding:14px; border-radius:14px; background:color-mix(in srgb,var(--lilac) 11%,var(--palette-paper)); margin-bottom:15px; }
.overview-dot { flex:none; width:8px; height:8px; border-radius:50%; background:var(--text-color-disabled); }
.is-success .overview-dot { background:var(--success-color); }
.is-warning .overview-dot { background:var(--warning-color); }
.overview-main { display:flex; align-items:center; gap:8px; min-width:0; font-size:14px; }
.overview-main strong { margin-right:auto; }
.overview-chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
.ready-chip { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border:1px solid var(--border-color-light); border-radius:9px; background:var(--palette-paper); color:var(--text-color-secondary); font-size:13px; line-height:21px; }
.ready-chip.is-ready { color:var(--success-color); }
.ready-chip i { font-weight:bold; }
.overview-note,.diagnostics,.draft-tip { margin:9px 0 0; }
.probe-route { flex-basis:100%; padding:10px 12px; margin-top:10px; background:var(--palette-paper); border-radius:10px; font-size:13px; }
.probe-heading { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:6px; }
.probe-heading strong { min-width:0; flex:1 1 150px; }
.probe-route p { margin:4px 0 0; }
.probe-pass { color:var(--success-color); }
.diagnostics summary,.alert-text summary { cursor:pointer; line-height:1.8; }
.diagnostics p,.binding p { margin:4px 0; }
.draft-tip,.session-risk { color:var(--warning-color); font-size:13px; }
.card-heading,.card-heading h2,.binding-title,.binding-actions,.run-state { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.card-heading h2 { --wash:var(--sky); margin-right:auto; font-size:17px; }
.binding-actions { margin-block:14px; }
.binding-actions .el-button { margin:0; }
.binding-tools,.binding-tools nav { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
.binding-tools { margin:10px 0; }
.binding-tools .el-input { flex:1 1 184px; }
.binding-tools nav { margin-left:auto; }
.binding-tools .el-button { margin:0; padding-inline:10px; }
@media (pointer:coarse), (max-width:699px) {
  .binding-tools .el-button { min-width:44px; }
}
.empty-bindings { display:grid; justify-items:center; gap:12px; text-align:center; padding:34px 0; border-top:1px solid var(--border-color-light); font-size:14px; color:var(--text-color-secondary); }
.empty-bindings img { width:64px; }
.binding { border-top:1px solid var(--border-color-light); padding-block:10px; font-size:14px; }
.binding-title strong { margin-right:auto; }
.binding code { user-select:all; }
.run-state { color:var(--text-color-secondary); font-size:13px; justify-content:space-between; }
.run-state.is-running { color:var(--primary-color); font-weight:600; }
.dsh-notes { margin-top:8px; }
.notes-title { display:inline-flex; align-items:center; gap:6px; color:var(--text-color-secondary); }
.dsh-notes ul { margin:0; padding-left:20px; color:var(--text-color-secondary); font-size:13px; line-height:1.8; }
.dsh-status p { line-height:1.6; }
.dsh-selection { margin-top:12px; padding:12px; border-radius:10px; background:var(--bg-color); font-size:13px; overflow-wrap:anywhere; }
.dsh-selection p { margin:2px 0; }
@container workspace (max-width:924px) {
  .dsh-status { grid-template-columns:minmax(0,1fr); }
}
@container workspace (max-width:650px) {
  .dsh-status { --dsh-gap:12px; }
  .dsh-overview { padding:11px; margin-bottom:12px; }
  .overview-chips { gap:5px; }
  .ready-chip { font-size:12px; padding-inline:6px; }
  .binding-actions .el-button { flex:1 1 auto; }
}
@container workspace (max-height:680px) or (max-width:359px) {
  .dsh-status { --dsh-gap:9px; }
  .dsh-overview { margin-bottom:7px; padding:9px; }
  .diagnostics { margin-top:4px; }
  .overview-chips { margin-top:6px; }
}
@container wire (max-width:300px) {
  .overview-main strong { font-size:13px; }
  .ready-chip { gap:2px; padding-inline:4px; }
  .overview-main .el-button { padding-inline:8px; }
}
@container workspace (max-height:415px) and (min-width:460px) {
  .dsh-status { grid-template-columns:auto minmax(0,1fr); --dsh-gap:6px; align-items:center; }
  .dsh-title { grid-column:1; grid-row:1; }
  .dsh-title .el-button span { display:none; }
  .dsh-title .el-button { width:44px; padding-inline:0; }
  .bindings,.dsh-status ::v-deep .connection-form { grid-column:1/-1; }
  .dsh-overview { display:flex; flex-wrap:wrap; align-items:center; padding:7px; gap:6px 10px; }
  .transport-label { display:none; }
  .overview-chips,.diagnostics { margin:0; }
  .diagnostics[open] { flex-basis:100%; }
}
</style>
