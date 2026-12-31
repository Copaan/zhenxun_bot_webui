<template>
  <div class="agent-console" @keydown.esc="panel = ''" @keydown.ctrl.enter="overlay && $event.preventDefault()">
    <div v-if="overlay" class="panel-mask" aria-hidden="true" @click="panel = ''"></div>
    <aside class="session-rail" :class="{ opened: panel === 'sessions' }" :role="overlay === 'sessions' ? 'dialog' : null" :aria-modal="overlay === 'sessions' ? 'true' : null" aria-label="会话列表" @keydown.tab="containFocus">
      <header><strong><palette-icon name="msg" /> 对话</strong><button ref="sessionsClose" class="rail-close" aria-label="关闭会话列表" @click="panel = ''"><palette-icon name="close" /></button></header>
      <button type="button" class="current-session" @click="panel = ''">
        <strong>{{ agent ? '共享 Agent' : '普通聊天' }}</strong>
        <small>{{ routeReady ? resolvedSession || '新对话' : historyError ? '会话待确认' : '正在确认会话' }}</small>
      </button>
      <button v-if="agent && resolvedScene" type="button" :disabled="!routeReady || recentLoading" @click="listRecent"><palette-icon name="clock" :size="17" /> {{ recentLoading ? '读取中…' : '查看同场景历史' }}</button>
      <template v-if="recentScene && recentScene === resolvedScene">
        <button v-for="entry in recent" :key="entry.session_id" type="button" @click="$emit('inspect', entry)">{{ entry.name || entry.session_id }}</button>
        <p v-if="!recent.length" class="muted">暂无其他对话</p>
      </template>
      <button type="button" :disabled="running" @click="$emit('sessions')"><palette-icon name="book" :size="17" /> 管理全部会话</button>
    </aside>
    <section class="conversation" :inert="overlay ? '' : null" @mousedown.left="keepComposerFocus">
      <div class="console-toolbar">
        <button ref="sessionsOpener" type="button" class="show-sessions" aria-label="会话列表" :aria-expanded="String(panel === 'sessions')" @click="panel = 'sessions'"><palette-icon name="msg" /></button>
        <el-switch :value="agent" aria-label="使用共享 Agent" active-text="共享 Agent" inactive-text="普通聊天" :disabled="historyLoading || running || changing || !!overlay" @change="toggleEntry" />
        <slot v-if="!stacked" name="controls" :running="running" />
        <button ref="detailsOpener" type="button" class="console-options" aria-label="会话与运行" :aria-expanded="String(panel === 'details')" @click="panel = panel === 'details' ? '' : 'details'">
          <palette-icon name="sys" :size="18" />{{ shortLabel }}<i class="el-icon-arrow-down" />
        </button>
      </div>
      <p v-if="agent && routeReady" class="shared-note">群回复可能引用共享上下文。</p>
      <el-alert v-if="historyError" :title="historyError" type="warning" :closable="false"><el-button type="text" @click="loadHistory">重新读取</el-button></el-alert>
      <div ref="log" class="console-log">
        <div v-if="!historyError && !history.length && !runs.length" class="console-welcome">
          <img src="/palette/assistant.jpg" alt="">
          <strong>{{ historyLoading ? '正在读取对话' : '从第一条消息开始' }}</strong>
          <span v-if="!agent">{{ personaName }}</span>
        </div>
        <div v-for="(item, index) in history" :key="`h${index}`" class="bubble" :class="item.role"><p>{{ item.text }}</p></div>
        <div v-for="run in runs" :key="run.key" class="run">
          <div class="bubble user"><p>{{ run.input }}</p></div>
          <template v-for="(block, index) in run.blocks">
            <div v-if="block.type === 'turn'" :key="index" class="bubble assistant">
              <p>{{ block.text }}</p>
            </div>
            <div v-else-if="block.type === 'tool'" :key="index" class="tool-card" :class="{ failed: toolStatus(block).type === 'danger' }">
              <div class="tool-head">
                <i :class="toolStatus(block).icon" aria-hidden="true"></i>
                <strong>{{ block.name }}</strong>
                <small class="muted" role="status">{{ toolStatus(block).label }}</small>
              </div>
              <details><summary>参数与结果</summary><pre v-if="block.arguments">{{ block.arguments }}</pre><pre v-if="block.done">{{ block.result }}</pre><small v-if="callReference(block)" class="muted">调用编号：{{ callReference(block) }}</small></details>
              <el-button v-if="block.parent_run_id && !block.done" type="text" size="mini" :disabled="stoppingChildren.includes(block.run_id)" @click="stopChild(block.run_id)">停止此子任务</el-button>
            </div>
          </template>
          <div v-if="run.question && !run.done" :class="['tool-card', 'question', { 'is-approval': run.question.kind === 'approval' }]"><p>{{ run.question.text }}</p>
            <div v-if="run.question.kind === 'approval'" class="approval-actions">
              <el-button size="small" type="primary" icon="el-icon-check" :loading="run.answering" :disabled="stopping" @click="answerQuestion(run, '允许')">允许本次</el-button>
              <el-button size="small" type="warning" plain icon="el-icon-finished" :disabled="stopping || run.answering" @click="answerQuestion(run, '全部允许')">本轮全部允许</el-button>
              <el-button size="small" icon="el-icon-close" :disabled="stopping || run.answering" @click="answerQuestion(run, '拒绝')">拒绝本次</el-button>
              <el-button size="small" type="danger" plain icon="el-icon-switch-button" :loading="stopping" :disabled="run.answering" @click="stop(run)">停止本轮</el-button>
              <small class="muted">5 分钟内未处理视为拒绝</small>
            </div><template v-else><el-input v-model="run.answer" type="textarea" :rows="2" maxlength="4000" placeholder="回答本轮问题；停止对话会取消等待" /><el-button size="small" :loading="run.answering" :disabled="!run.answer.trim()" @click="answerQuestion(run)">提交回答</el-button></template></div>
          <small v-if="!run.done" class="run-footer muted"><i class="el-icon-loading"></i> {{ run.question ? (run.question.kind === 'approval' ? '等待你的批准' : '等待你的回答') : run.retry ? (run.retry.state === 'waiting' ? '等待 ' + run.retry.delay_seconds + ' 秒后尝试 ' : '正在尝试 ') + (run.retry.scope === 'run' ? '本轮第 ' + run.retry.retry + '/' + run.retry.max_retries + ' 次重试' : run.retry.attempt + '/5') : '生成中' }}</small>
          <small v-else class="run-footer" :class="{ error: run.done.error }">{{ footerText(run.done) }}</small>
          <p v-if="run.done && run.done.agent_requested && run.done.agent_available === false" class="muted">Agent 工具未启用：{{ run.done.agent_unavailable_reason || "当前授权或人设没有可用工具" }}</p>
          <template v-if="run.done && (run.done.details || run.done.diagnostics)">
            <p v-for="line in runFeedback(run.done)" :key="line">{{ line }}</p>
            <p v-if="run.done.details && run.done.details.delivery && run.done.details.delivery.status && run.done.details.delivery.status !== 'sent'">投递：{{ deliveryDescription(run.done.details.delivery) }}</p>
          </template>
          <p v-if="run.done && run.done.details && run.done.details.preparation && run.done.details.preparation.status === 'unknown'" class="error">准备阶段未确认结束，请查看运行记录；不会自动重新执行。</p>
          <p v-if="run.done && run.done.diagnostics && run.done.diagnostics.tool_conflicts && run.done.diagnostics.tool_conflicts.length" class="error">已排除同名冲突工具：{{ run.done.diagnostics.tool_conflicts.join('、') }}</p>
        </div>
      </div>

      <div class="console-input">
        <el-input :key="draftKey" v-model="input" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" resize="none" maxlength="8000" :disabled="!routeReady || changing || (running && !resolvedSession)" :placeholder="hasDrafts && !input ? '输入消息（其他会话的草稿已暂存）' : '输入消息'" label="输入消息" title="Ctrl+Enter 发送" @keydown.native.ctrl.enter.prevent="send" />
        <div>
          <el-button v-if="running" size="small" type="danger" plain :loading="stopping" @click="stop()">停止</el-button>
          <el-button v-else type="primary" size="small" :disabled="!canSend" @click="send">发送</el-button>
        </div>
      </div>
    </section>
    <aside v-if="panel === 'details'" class="console-details" :role="overlay ? 'dialog' : null" :aria-modal="overlay ? 'true' : null" aria-label="会话与运行" @keydown.tab="containFocus">
      <header><strong>会话与运行</strong><button ref="detailsClose" type="button" aria-label="关闭会话与运行" @click="panel = ''"><palette-icon name="close" /></button></header>
      <slot v-if="stacked" name="controls" :running="running" />
      <el-select v-if="!agent" :value="personaId" size="small" placeholder="默认人设" clearable :disabled="running || historyLoading || changing" class="persona-select" @change="selectPersona">
        <el-option v-for="item in personas" :key="item.id" :label="item.name" :value="item.id" />
      </el-select>
      <div class="session-actions">
        <el-button v-if="executor === 'local'" :disabled="!routeReady || !resolvedSession" size="small" icon="el-icon-folder-opened" @click="openFiles">沙箱文件</el-button>
        <el-button size="small" icon="el-icon-brush" :disabled="running || changing || historyLoading" @click="clearView">清空本页</el-button>
        <el-button v-if="agent" size="small" icon="el-icon-plus" :disabled="running || changing || historyLoading || !resolvedScene || resolvedRevision == null || Boolean(historyError)" @click="newConversation">新建对话</el-button>
        <el-button size="small" type="danger" plain icon="el-icon-delete" :disabled="running || changing || historyLoading || !resolvedSession || Boolean(historyError)" @click="resetHistory">{{ agent ? '重置当前对话' : '重置会话' }}</el-button>
      </div>
      <dl class="console-route" aria-label="本轮控制台路由">
        <div><dt>执行器</dt><dd>{{ routeReady ? executorLabel : '待确认' }}</dd></div>
        <div><dt>目标会话</dt><dd>{{ routeReady ? (agent ? '全实例共享 Agent' : '普通控制台对话') : '待确认' }}</dd></div>
        <div><dt>回复位置</dt><dd>本控制台</dd></div>
      </dl>
      <p v-if="routeReady && agent && executor === 'dsh'" class="muted">工作目录、模型与权限由 DSH 管理。</p>
      <div v-if="runs.length" class="run-summary">
        <strong>最近运行</strong>
        <p>{{ lastRun.run_id }}</p>
        <p>{{ lastRun.done ? footerText(lastRun.done) : '进行中' }}</p>
        <p v-for="(tool, idx) in lastTools" :key="idx">{{ tool.name }} · {{ toolStatus(tool).label }}</p>
      </div>
    </aside>
    <el-drawer title="沙箱文件" :visible.sync="files.visible" size="min(560px, 92vw)" append-to-body>
      <div class="files">
        <div class="files-path">
          <el-button size="mini" icon="el-icon-top" aria-label="上级目录" :disabled="files.loading || files.path === '.'" @click="openDir(parentPath(files.path))" />
          <code>{{ files.path === "." ? "/workspace" : `/workspace/${files.path}` }}</code>
          <el-button size="mini" icon="el-icon-refresh" aria-label="刷新目录" :loading="files.loading" @click="openDir(files.path)" />
        </div>
        <p v-if="files.error" class="muted">{{ files.error }}</p>
        <el-table data-adaptive="" :cell-style="$tableLabel" v-else :data="files.items" size="small" :empty-text="files.loading ? '正在读取目录…' : '空目录'" @row-click="openEntry">
          <el-table-column label="名称" min-width="200"><template #default="{ row }"><button class="file-entry" type="button" @click.stop="openEntry(row)"><i :class="row.type === 'dir' ? 'el-icon-folder' : 'el-icon-document'"></i> {{ row.name }}</button></template></el-table-column>
          <el-table-column label="大小" width="90"><template #default="{ row }">{{ row.type === "dir" ? "" : formatBytes(row.size) }}</template></el-table-column>
          <el-table-column label="修改时间" width="160"><template #default="{ row }">{{ formatTime(row.mtime * 1000) }}</template></el-table-column>
        </el-table>
        <p v-if="files.reading" role="status" class="muted">正在读取文件…</p>
        <div v-if="files.preview" ref="preview" class="preview">
          <div class="files-path"><code>{{ files.preview.path }}</code><span class="spacer"></span><el-button size="mini" icon="el-icon-download" @click="download(files.preview.path)">下载</el-button></div>
          <p v-if="files.preview.binary" class="muted">二进制文件（{{ formatBytes(files.preview.size) }}），请下载查看。</p>
          <pre v-else>{{ files.preview.text }}</pre>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script>
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { apiErrorDetail } from "@/utils/api-error"
import { getBaseUrl } from "@/utils/api"
import { getAuthToken, hasValidAuthToken, decodeJwtPayload } from "@/utils/auth-token"
import { cyclePanelFocus } from "@/utils/panel-focus"
import { replyName } from "@/utils/reply-status"
import { callReference, closePendingTools, mergeToolEvent, toolStatus } from "@/utils/tool-status"
import { deliveryDescription, finishConsoleStream, runFeedback } from "@/utils/run-feedback"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"

const QUIET = { suppressErrorToast: true }
const operator = () => decodeJwtPayload(getAuthToken())?.sub
const filePanel = (visible = false) => ({ visible, path: ".", items: [], error: "", loading: false, preview: null, reading: null })

// 普通控制台没有场景修订号；共享 Agent 首次发送前可以没有会话 ID。
function validTarget(target) {
  if (!target || !['local', 'dsh'].includes(target.executor)) return false
  if (target.transport != null && (target.executor !== "dsh" || !["sdk", "desktop"].includes(target.transport))) return false
  const hasId = typeof target.session_id === 'string' && target.session_id.trim().length > 0
  if (target.agent === false) return hasId
  return target.agent === true && typeof target.scene_id === 'string' && target.scene_id.trim().length > 0 &&
    Number.isInteger(target.revision) && target.revision >= 0 && (hasId || target.session_id === null)
}
const ERRORS = { 404: "人设不存在，请刷新页面。", 409: "上一轮对话还在进行，请先停止或等待完成。" }
const ERROR_CODES = {
  ai_disabled: "内置 AI 已全局关闭，请先开启全局开关后再试聊。",
  persona_disabled: "所选人设已停用，请重新选择。",
  console_busy: "上一轮对话还在进行，请先停止或等待完成。",
}

export default {
  name: "AgentConsole",
  props: {
    personas: { type: Array, default: () => [] },
    initialPersona: { type: Number, default: null },
    aiEnabled: { type: Boolean, default: true },
  },
  data() {
    return {
      panel: '', stacked: false, recent: [], recentScene: '', recentLoading: false,
      personaId: this.initialPersona, agent: false, changing: false, drafts: {}, owner: operator(),
      history: [], runs: [], running: false, stopping: false, controller: null,
      files: filePanel(),
      requestSeq: 0, disposed: false, stoppingChildren: [],
      resolvedSession: null, resolvedRevision: null, resolvedScene: null, executor: '', transport: '', historySeq: 0, historyLoading: false, historyError: '',
    }
  },
  computed: {
    personaName() { return this.personas.find(p => p.id === this.personaId)?.name || '默认人设' },
    lastRun() { return this.runs[this.runs.length - 1] },
    lastTools() { return this.lastRun?.blocks.filter(item => item.type === 'tool') || [] },
    routeReady() { return Boolean(this.executor && !this.historyLoading && !this.historyError) },
    executorLabel() { return replyName(this) },
    shortLabel() {
      if (!this.routeReady) return "待确认"
      if (!this.stacked) return this.executorLabel
      return this.executor === "local" ? "内置" : ({ desktop:"桌面端", sdk:"SDK" }[this.transport] || "DSH")
    },
    overlay() { return this.stacked ? this.panel : '' },
    draftKey() {
      const context = this.agent ? ['agent', this.resolvedScene] : ['chat', this.personaId]
      return JSON.stringify([this.owner, this.executor, this.transport, ...context, this.resolvedSession ?? this.resolvedRevision])
    },
    input: {
      get() { return this.drafts[this.draftKey] || '' },
      set(value) {
        if (value) this.$set(this.drafts, this.draftKey, value)
        else this.$delete(this.drafts, this.draftKey)
      },
    },
    hasDrafts() { return Object.values(this.drafts).some(value => value.trim()) },
    canSend() {
      return this.aiEnabled && this.routeReady && !this.changing && !this.overlay && !this.files.visible &&
        !this.running && Boolean(this.input.trim())
    },
  },
  watch: {
    running(value) { setDirtyState("console-stream", value) },
    hasDrafts(value) { setDirtyState("console-draft", value) },
    overlay(next, previous) {
      this.$nextTick(() => {
        if (this.disposed || next !== this.overlay) return
        if (next) this.$refs[next + 'Close']?.focus()
        else if (previous && !this.panel) this.$refs[previous + 'Opener']?.focus()
      })
    },
    initialPersona(value) { if (!this.running && !this.agent) this.selectPersona(value) },
  },
  mounted() {
    this.readLayout()
    this.layoutObserver = new ResizeObserver(this.readLayout)
    this.layoutObserver.observe(this.$el)
    this.loadHistory()
    window.addEventListener('zhenxun-auth-token-changed', this.changeOperator)
    window.addEventListener("zhenxun-auth-expired", this.interrupt)
    window.addEventListener("offline", this.interrupt)
    document.addEventListener('visibilitychange', this.historyVisibility)
    this.removeNetworkListener = onBusinessNetworkChange((frozen) => { this.historySeq++; this.historyLoading = false; if (frozen) this.interrupt(); else if (!this.running) this.loadHistory() })
  },
  beforeDestroy() {
    this.layoutObserver?.disconnect()
    window.removeEventListener('zhenxun-auth-token-changed', this.changeOperator)
    clearDirtyState("console-stream"); clearDirtyState("console-draft")
    this.disposed = true; this.interrupt()
    window.removeEventListener("zhenxun-auth-expired", this.interrupt)
    window.removeEventListener("offline", this.interrupt)
    document.removeEventListener('visibilitychange', this.historyVisibility)
    this.removeNetworkListener?.()
  },
  methods: {
    deliveryDescription,
    runFeedback,
    callReference,
    toolStatus,
    keepComposerFocus(event) {
      // 保持输入焦点，避免软键盘收起时按钮在 click 前移位。
      if (event.target.closest("button") && event.currentTarget.querySelector("textarea:focus")) event.preventDefault()
    },
    readLayout() {
      this.stacked = Boolean(this.$refs.sessionsOpener?.getClientRects().length)
      if (!this.stacked && this.panel === 'sessions') this.panel = ''
    },
    containFocus(event) {
      if (this.overlay) cyclePanelFocus(event)
    },
    changeOperator() {
      const next = operator()
      if (next === this.owner) {
        if (this.historyLoading) this.loadHistory()
        return
      }
      this.interrupt()
      this.owner = next
      this.drafts = {}
      this.clearTarget()
      if (next) this.loadHistory()
    },
    clearTarget() {
      this.files = filePanel()
      this.clearView()
      this.historyError = ''
      this.recent = []
      this.executor = ''
      this.transport = ''
      this.resolvedScene = this.resolvedSession = this.resolvedRevision = null
    },
    async listRecent() {
      const scene = this.resolvedScene, seq = this.historySeq
      if (!this.agent || !this.routeReady || !scene || this.recentLoading || isBusinessNetworkFrozen()) return
      this.recentLoading = true
      try {
        const result = await this.getRequest(this.url('/chat/sessions'), { keyword: scene.slice(0, 64), page: 1, page_size: 20 }, QUIET)
        if (this.disposed || seq !== this.historySeq) return
        if (!result.suc) throw new Error(result.info)
        this.recentScene = scene
        this.recent = result.data.items.filter(item => item.scene_id === scene && item.session_id !== this.resolvedSession)
      } catch (error) {
        if (!this.disposed && seq === this.historySeq) this.$message.error(apiErrorDetail(error, '会话读取失败'))
      } finally { this.recentLoading = false }
    },
    historyVisibility() {
      if (document.hidden) { this.historySeq++; this.historyLoading = false }
      else if (this.running) this._refreshAfterRun = true
      else if (!this.changing) this.loadHistory()
    },
    selectPersona(id) {
      if ((id || null) === this.personaId) return
      this.personaId = id || null
      this.clearTarget()
      this.loadHistory()
    },
    url(path) { return `${this.$root.prefix}/ai${path}` },
    async toggleEntry(agent) {
      if (this.running || this.changing || this.historyLoading || this.overlay || this.files.visible) return
      this.changing = true
      try {
        const response = await this.putRequest(this.url('/console/entry'), { agent }, QUIET)
        if (!response.suc) throw new Error(response.info)
      } catch (error) { this.$message.error(apiErrorDetail(error, '入口设置未确认。')) }
      finally { this.changing = false; this.loadHistory() }
    },
    async loadHistory() {
      if (this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const seq = ++this.historySeq, epoch = businessNetworkEpoch(), credential = getAuthToken()
      const current = () => !this.disposed && !document.hidden && seq === this.historySeq && epoch === businessNetworkEpoch() && credential === getAuthToken() && hasValidAuthToken()
      this.recentScene = ''
      this.recentLoading = false
      this.historyLoading = true
      try {
        const target = await this.getRequest(this.url('/console/session'), { persona_id: this.personaId }, QUIET)
        if (!current()) return
        if (!target.suc) throw new Error(target.info)
        if (!validTarget(target.data)) throw new Error('控制台会话信息不完整，请重新读取。')
        if (this.resolvedSession !== target.data.session_id || this.executor !== target.data.executor || this.agent !== target.data.agent || this.transport !== (target.data.transport || "")) {
          this.history = []
          this.files = filePanel()
        }
        this.runs = []
        this.agent = target.data.agent
        this.transport = target.data.transport || ""
        this.resolvedSession = target.data.session_id; this.resolvedRevision = target.data.revision; this.resolvedScene = target.data.scene_id; this.executor = target.data.executor
        if (!this.resolvedSession) { this.history = []; this.historyError = ''; return }
        const response = await this.getRequest(this.url("/chat/sessions/messages"), { session_id: this.resolvedSession }, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.history = response.data.messages.filter((item) => ["user", "assistant"].includes(item.role) && item.text).map((item) => ({ role: item.role, text: item.text }))
        this.historyError = ''; this.scroll()
      } catch (error) {
        if (current()) {
          this.historyError = apiErrorDetail(error, '会话暂不可确认，请重新读取。')
        }
      }
      finally { if (current()) this.historyLoading = false }
    },
    clearView() {
      ++this.historySeq; this.historyLoading = false; this.history = []; this.runs = []
    },
    async resetHistory() {
      if (!this.resolvedSession || this.running || this.historyLoading || this.changing || this.historyError) return
      const session = this.resolvedSession, revision = this.resolvedRevision, seq = this.historySeq
      const token = getAuthToken(), epoch = businessNetworkEpoch()
      const current = () => !this.disposed && seq === this.historySeq && session === this.resolvedSession && !this.running && hasValidAuthToken() && token === getAuthToken() && epoch === businessNetworkEpoch() && !isBusinessNetworkFrozen()
      if (this.agent && revision == null) { await this.loadHistory(); return }
      this.changing = true
      try {
        const target = this.agent ? '全实例共享 Agent 的当前对话' : '当前控制台会话'
        const remote = this.executor === 'dsh' ? 'DSH 远端会话解除关联，远端历史保留，原生待办和工具状态不会自动恢复。' : ''
        await this.$confirm(`重置${target}？短期记录清空，长期记忆保留；运行中时不能重置。${remote}`, '确认重置', { type: 'warning', confirmButtonText: '确认重置' })
        if (!current()) return
        const response = this.agent
          ? await this.postRequest(this.url('/chat/sessions'), { scene_id: this.resolvedScene, session_id: session, expected_revision: revision, action: 'reset' }, QUIET)
          : await this.deleteRequest(this.url('/chat/sessions?' + new URLSearchParams({ session_id: session })), null, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.$message.success(response.info || '会话已重置。'); await this.loadHistory()
      } catch (error) {
        if (error !== 'cancel' && error !== 'close' && current()) { this.$message.error(apiErrorDetail(error, "重置未确认，请重新读取。")); await this.loadHistory() }
      } finally { this.changing = false }
    },
    /**
     * 为共享 Agent 新建对话并设为当前对话
     */
    async newConversation() {
      if (!this.agent || !this.resolvedScene || this.resolvedRevision == null || this.running || this.historyLoading || this.changing || this.historyError) return
      const scene = this.resolvedScene, revision = this.resolvedRevision, seq = this.historySeq
      const token = getAuthToken(), epoch = businessNetworkEpoch()
      const current = () => !this.disposed && seq === this.historySeq && scene === this.resolvedScene && !this.running && hasValidAuthToken() && token === getAuthToken() && epoch === businessNetworkEpoch() && !isBusinessNetworkFrozen()
      this.changing = true
      try {
        const { value } = await this.$prompt('全实例将切到新对话。保留旧对话和长期记忆，不迁移原生待办和工具状态。请输入名称。', '新建对话', { inputValue: '新对话', inputValidator: text => Boolean(text && text.trim() && text.trim().length <= 80) || '名称为 1～80 个字符' })
        if (!current()) return
        const response = await this.postRequest(this.url('/chat/sessions'), { scene_id: scene, session_id: null, expected_revision: revision, action: 'new', name: value.trim() }, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        this.$message.success(response.info); await this.loadHistory()
      } catch (error) {
        if (error !== 'cancel' && error !== 'close' && current()) { this.$message.error(apiErrorDetail(error, '新建未确认，请重新读取。')); await this.loadHistory() }
      } finally { this.changing = false }
    },
    /**
     * 发送消息并读取服务端推送的流式事件
     */
    async send(event) {
      if (!this.canSend || event?.isComposing || document.hidden || this.owner !== operator()) return
      const message = this.input.trim()
      const draftKey = this.draftKey
      if (this.disposed || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const seq = ++this.requestSeq, epoch = businessNetworkEpoch(), credential = getAuthToken()
      const current = () => !this.disposed && seq === this.requestSeq && epoch === businessNetworkEpoch() && credential === getAuthToken() && hasValidAuthToken()
      const run = { key: Date.now(), run_id: null, input: message, blocks: [], done: null, question: null, answer: '', answering: false }
      this.runs.push(run); this.input = ""; this.running = true
      this.controller = new AbortController()
      try {
        const response = await fetch(`${getBaseUrl()}${this.url("/console/run")}`, {
          method: "POST",
          headers: { Authorization: credential, "Content-Type": "application/json" },
          body: JSON.stringify({
            message, persona_id: this.agent ? null : this.personaId, agent: this.agent, revision: this.resolvedRevision,
            session_id: this.resolvedSession, executor: this.executor, transport: this.transport || undefined,
          }),
          signal: this.controller.signal,
        })
        if (!response.ok) {
          let detail = null
          try { detail = (await response.json())?.detail } catch (_) { detail = null }
          const code = typeof detail === "object" ? detail?.code : null
          const message = (typeof detail === "object" ? detail?.message : typeof detail === "string" ? detail : "") || ERROR_CODES[code] || ERRORS[response.status] || `请求失败（${response.status}）`
          throw new Error(message)
        }
        if (!current()) return
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ""
        for (;;) {
          const { value, done } = await reader.read()
          if (!current()) return
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const chunks = buffer.split("\n\n")
          buffer = chunks.pop()
          chunks.forEach((chunk) => chunk.split("\n").filter((line) => line.startsWith("data: ")).forEach((line) => this.apply(run, JSON.parse(line.slice(6)))))
        }
        if (current() && !run.done) run.done = { error: "连接已断开，本地等待已结束；外部操作结果请查看运行记录。", outcome: "interrupted" }
      } catch (error) {
        if (current() && !run.done && error.name !== "AbortError") run.done = { error: error.message || "对话失败。" }
      } finally {
        finishConsoleStream(run)
        closePendingTools(run.blocks)
        if (seq === this.requestSeq) {
          this.running = false; this.controller = null
          const rejected = run.done?.stale_session === true && !run.run_id
          if (rejected && !this.drafts[draftKey]) this.$set(this.drafts, draftKey, message)
          if (rejected || this._refreshAfterRun) this.loadHistory()
          this._refreshAfterRun = false
        }
      }
    },
    /**
     * 把一条流式事件合并到本次对话的显示块
     * @param {object} run 本次对话
     * @param {object} item 事件
     */
    apply(run, item) {
      if (this.disposed) return
      if (item.type === "accepted") {
        run.run_id = item.run_id
        if (item.session_id) this.resolvedSession = item.session_id
        if (item.revision !== undefined) this.resolvedRevision = item.revision
        if (item.executor) this.executor = item.executor
        if (item.transport) this.transport = item.transport
      } else if (item.type === "question") {
        this.panel = ''
        run.question = { id: item.question_id, text: item.question, kind: item.kind || 'text' }; run.answer = ''
      } else if (item.type === "retry") {
        this.$set(run, 'retry', item)
      } else if (item.type === "settled") {
        if (item.session_id) this.resolvedSession = item.session_id
        if (item.revision !== undefined) this.resolvedRevision = item.revision
        if (run.done && run.run_id === item.run_id) run.done = { ...run.done, outcome: item.outcome, phase: item.phase, details: item.details }
      } else if (item.type === "tool_start" || item.type === "tool_end") {
        this.$set(run, 'retry', null)
        mergeToolEvent(run.blocks, item)
      } else if (item.type === "done") {
        run.question = null
        if (item.output) run.blocks.push({ type: "turn", text: item.output })
        run.done = item
        closePendingTools(run.blocks)
        if (!item.error && !item.stopped) this.$emit("done", { ...item, executor: this.executor, transport: this.transport })
      }
      this.scroll()
    },
    async answerQuestion(run, value) {
      const answer = value || run.answer
      if (!answer.trim() || this.stopping || run.answering || !run.question || run.done || this.disposed || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      const id = run.question.id, epoch = businessNetworkEpoch(), token = getAuthToken()
      run.answering = true
      try {
        const response = await this.postRequest(this.url('/console/answer'), { run_id: run.run_id, question_id: id, answer }, QUIET)
        if (this.disposed || token !== getAuthToken() || epoch !== businessNetworkEpoch()) return
        if (!response.suc) throw new Error(response.info)
        if (run.question && run.question.id === id) run.question = null
      } catch (error) { if (!this.disposed && token === getAuthToken()) this.$message.error(apiErrorDetail(error, '回答未提交，本轮可能已结束。')) }
      finally { run.answering = false }
    },
    async stop(run = this.runs[this.runs.length - 1]) {
      if (this.stopping || !this.running || run?.done || run !== this.runs[this.runs.length - 1] || this.disposed || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (!run?.run_id) { this.interrupt(); return }
      const epoch = businessNetworkEpoch(), token = getAuthToken()
      const current = () => !this.disposed && token === getAuthToken() && hasValidAuthToken() && epoch === businessNetworkEpoch() && run === this.runs[this.runs.length - 1]
      this.stopping = true
      try {
        const result = await this.postRequest(this.url("/console/stop"), { persona_id: this.agent ? null : this.personaId, run_id: run.run_id }, QUIET)
        if (!current()) return
        if (!result.suc) throw new Error(result.info)
        this.$message.info(result.info || "已请求停止本轮。")
      } catch (error) { if (current()) this.$message.error(apiErrorDetail(error, "停止结果待确认。")) }
      finally { this.stopping = false }
    },
    interrupt() {
      ++this.requestSeq
      this._refreshAfterRun = false
      this.controller?.abort(); this.controller = null; this.running = false
      const run = this.runs[this.runs.length - 1]
      finishConsoleStream(run)
      if (run && !run.done) {
        closePendingTools(run.blocks)
        run.done = { error: "连接已结束，本地等待已停止，不会自动续跑。", outcome: "interrupted" }
      }
    },
    async stopChild(runId) {
      if (!runId || this.disposed || this.stoppingChildren.includes(runId)) return
      this.stoppingChildren.push(runId)
      try {
        await this.postRequest(this.url("/console/stop"), { persona_id: this.agent ? null : this.personaId, run_id: runId }, QUIET)
      } catch (error) { this.$message.error(apiErrorDetail(error, "子任务停止未确认。")) }
      finally { this.stoppingChildren = this.stoppingChildren.filter((id) => id !== runId) }
    },
    footerText(done) {
      if (done.phase === "unconfirmed") return "结算结果未确认，请查看运行记录。"
      if (done.phase && done.phase !== "finished") return "正在收尾"
      if (done.details && ["cancelled", "interrupted", "timeout"].includes(done.outcome)) {
        return done.error || `${(done.duration / 1000).toFixed(1)} 秒 · ${done.tokens} tokens`
      }
      const states = { interrupted: "已中断", cancelled: "已取消", failed: "失败", timeout: "已超时", exhausted: "预算耗尽", unknown: "结果待核验", skipped: "已跳过" }
      if (done.error) return `${states[done.outcome] || "出错"}：${done.error}`
      if (states[done.outcome]) return states[done.outcome]
      const parts = [`${(done.duration / 1000).toFixed(1)} 秒`, `${done.tokens} tokens`]
      if (done.stopped) parts.unshift("已停止")
      return parts.join(" · ")
    },
    scroll() { this.$nextTick(() => { const log = this.$refs.log; if (log) log.scrollTop = log.scrollHeight }) },
    openFiles() {
      if (!this.routeReady || !this.resolvedSession || this.executor !== "local") return
      this.files = filePanel(true)
      this.openDir(".")
    },
    /**
     * 列出当前会话沙箱中的目录
     * @param {string} path 相对工作目录的路径
     */
    async openDir(path) {
      const files = this.files
      if (files.loading || !files.visible) return
      files.loading = true; files.error = ""
      files.reading = files.preview = null
      files.items = []
      try {
        const response = await this.getRequest(this.url("/sandbox/files"), { key: this.resolvedSession, path }, QUIET)
        if (!response.suc) throw new Error(response.info)
        files.path = path; files.items = response.data.items
      } catch (error) {
        files.error = error.response?.status === 404 ? "该会话还没有运行中的沙箱，Agent 首次执行代码时会自动创建。" : apiErrorDetail(error, "无法读取目录。")
      } finally { files.loading = false }
    },
    joinPath(name) { return this.files.path === "." ? name : `${this.files.path}/${name}` },
    parentPath(path) { const index = path.lastIndexOf("/"); return index > 0 ? path.slice(0, index) : "." },
    async openEntry(row) {
      const files = this.files
      if (!files.visible || files.loading || files.reading?.row === row) return
      if (row.type === "dir") { this.openDir(this.joinPath(row.name)); return }
      const request = { row }
      files.reading = request; files.preview = null
      const current = () => !this.disposed && files === this.files && files.visible && files.reading === request
      try {
        const response = await this.getRequest(this.url("/sandbox/file"), { key: this.resolvedSession, path: this.joinPath(row.name) }, QUIET)
        if (!current()) return
        if (!response.suc) throw new Error(response.info)
        files.preview = response.data
        this.$nextTick(() => this.$refs.preview?.scrollIntoView({ block: "nearest" }))
      } catch (error) {
        if (current()) this.$message.error(apiErrorDetail(error, "无法读取文件。"))
      } finally { if (files.reading === request) files.reading = null }
    },
    async download(path) {
      try {
        const query = new URLSearchParams({ key: this.resolvedSession, path, download: "true" })
        const response = await fetch(`${getBaseUrl()}${this.url(`/sandbox/file?${query}`)}`, { headers: { Authorization: getAuthToken() } })
        if (!response.ok) throw new Error(`下载失败（${response.status}）`)
        const link = document.createElement("a")
        link.href = URL.createObjectURL(await response.blob())
        link.download = path.split("/").pop()
        link.click(); URL.revokeObjectURL(link.href)
      } catch (error) { this.$message.error(error.message) }
    },
    formatBytes(value) {
      const size = Number(value) || 0
      if (size >= 1024 ** 2) return `${(size / 1024 ** 2).toFixed(1)} MB`
      return size >= 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`
    },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
  },
}
</script>

<style scoped>
.agent-console { display:flex; width:100%; max-width:1840px; margin-inline:auto; min-width:0; position:relative; gap:14px; container:chat / size; }
.panel-mask { position:absolute; inset:0; z-index:2; background:rgb(30 26 52 / 22%); border-radius:18px; }
.session-rail, .conversation, .console-details { background:var(--palette-paper); border-radius:18px; border:1px solid var(--border-color-light); min-width:0; }
.session-rail,.console-details { width:clamp(200px,17%,310px); padding:14px; overflow:auto; overflow-wrap:anywhere; }
.console-details { width:clamp(264px,22%,370px); }
.agent-console header,.console-toolbar { display:flex; justify-content:space-between; gap:8px; align-items:center; }
.agent-console header { margin-bottom:12px; position:sticky; top:-14px; z-index:1; background:var(--palette-paper); }
.agent-console button:not(.el-button) { min-height:44px; min-width:44px; border-radius:11px; padding:8px; }
.agent-console button:not(.el-button):hover { background:var(--bg-color-hover); }
.session-rail > button { width:100%; text-align:left; font-size:14px; overflow-wrap:anywhere; }
.current-session { display:grid; gap:8px; background:var(--palette-tint); color:var(--primary-color); }
.current-session small { color:var(--text-color-secondary); font-size:12px; }
.muted, .shared-note { color:var(--text-color-secondary); font-size:12px; }
.shared-note { padding:6px 14px 0; }
.conversation { display:flex; flex:1; flex-direction:column; overflow:clip; }
.conversation > .el-alert { flex:none; max-height:36%; overflow:auto; }
.console-toolbar { padding:6px 14px; border-bottom:1px solid var(--border-color-light); flex-wrap:wrap; }
.console-options { display:flex; align-items:center; gap:6px; font-size:13px; }
.show-sessions,.rail-close { display:none; }
.session-actions { display:flex; gap:8px; flex-wrap:wrap; margin-block:12px; }
.session-actions .el-button { margin:0; }
.console-route { border-radius:10px; display:grid; gap:8px; }
.run-summary { font-size:13px; margin-top:12px; border-top:1px solid var(--border-color); padding-top:12px; }
.console-log { min-height:0; flex:1; display:flex; flex-direction:column; gap:14px; padding:18px max(18px, (100% - 70rem) / 2); overflow-y:auto; overscroll-behavior:contain; }
.console-log > * { flex-shrink:0; }
.console-welcome { margin:auto; color:var(--text-color-secondary); text-align:center; font-size:13px; }
.console-welcome strong { display:block; margin:12px 0 3px; color:var(--text-color); font-size:18px; }
.console-welcome img { margin:auto; width:116px; height:106px; border-radius:42% 54% 49% 44%; object-fit:cover; }
.run { display: flex; flex-direction: column; gap: 8px; }
.bubble { max-width:min(86%,46rem); padding:10px 15px; border-radius:16px 16px 16px 4px; align-self:flex-start; background: var(--bg-color-hover); }
.bubble.user { align-self:flex-end; background:var(--palette-bubble); color:var(--text-color); border-radius:16px 16px 4px 16px; }
.bubble p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.tool-card { max-width: 85%; padding: 8px 12px; border: 1px solid var(--border-color); border-radius: 8px; font-size: 13px; overflow-wrap:anywhere; }
.tool-card.failed { border-color: var(--el-color-danger, #f56c6c); }
.tool-head { display: flex; align-items: center; gap: 6px; flex-wrap:wrap; overflow-wrap:anywhere; }
.tool-card details summary { margin-top: 4px; color: var(--text-color-secondary); font-size: 12px; cursor: pointer; }
.tool-card pre, .preview pre { margin: 6px 0 0; padding: 6px 8px; border-radius: 6px; background: var(--bg-color-hover); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 240px; overflow-y: auto; }
.run-footer { color: var(--text-color-secondary); font-size: 11px; }
.run-footer.error { color: var(--el-color-danger, #f56c6c); }
.run > p { margin: 0; font-size: 12px; line-height: 1.6; }
.run > p.error { color: var(--el-color-danger, #f56c6c); }
.question p { margin: 0 0 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.question .el-button { margin-top: 8px; }
.question.is-approval { border-color: var(--warning-color); }
.approval-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
.approval-actions .el-button { margin: 0; }
.console-input { flex:none; display:flex; align-items:flex-end; gap:10px; margin:10px max(14px, (100% - 70rem) / 2) 14px; padding:8px; border:1px solid var(--border-color); border-radius:16px; }
.console-input:focus-within { border-color:var(--primary-color); box-shadow:0 0 0 3px var(--palette-tint); }
.console-input ::v-deep .el-textarea__inner { border:none !important; outline:none; padding:8px; min-height:44px !important; max-height:18dvh; box-shadow:none; transition:none; }
.console-input ::v-deep .el-textarea__inner:placeholder-shown { height:44px !important; }
@container chat (max-width:1050px) {
  .console-details ::v-deep .console-controls { margin-bottom:12px; }
  .session-rail { display:none; }
  .show-sessions,.rail-close { display:block; }
  .session-rail.opened,.console-details { display:block; position:absolute; inset:0 auto 0 0; width:min(320px,100%); z-index:3; box-shadow:var(--card-shadow); }
  .console-details { inset:0 0 0 auto; }
}
@container chat (max-width:550px) {
  .console-toolbar { padding:2px 6px; gap:1px; }
  .console-toolbar ::v-deep .el-switch__label span { font-size:12px; }
  .console-toolbar ::v-deep .el-switch__label { margin-inline:4px; }
  .console-toolbar .console-options { font-size:12px; gap:3px; padding-inline:3px; }
  .console-input { margin-inline:7px; padding:5px; gap:4px; }
  .console-log { padding:12px; }
  .console-details,.session-rail.opened { width:100%; }
}
@container chat (max-width:355px) {
  .console-options .palette-icon { display:none; }
  .console-toolbar { padding-inline:2px; }
}
@container chat (min-width:1500px) {
  .console-log { font-size:17px; }
  .console-welcome img { width:160px; height:146px; }
}
@container chat (max-height:410px) {
  .console-welcome img { display:none; }
  .console-input { margin-block:4px; padding:4px; }
  .console-input ::v-deep .el-textarea__inner { max-height:max(44px,26cqh); overflow:auto; }
  .console-log { padding:6px; gap:8px; }
  .console-toolbar { padding-block:0; }
}
@container chat (max-height:210px) {
  .conversation { overflow-y:auto; overscroll-behavior:contain; }
  .console-log { min-height:44px; }
  .shared-note { margin:0; padding-top:0; }
  .console-input { flex:none; position:sticky; bottom:0; background:var(--palette-paper); padding:2px; margin-block:2px; }
}
.files { padding: 0 16px 16px; }
.files-path { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.files-path code { overflow-wrap: anywhere; }
.files .el-table { cursor: pointer; }
.file-entry { text-align:left; color:var(--primary-color); overflow-wrap:anywhere; }
@media (pointer:coarse),(max-width:820px) { .file-entry { min-height:44px; } }
.preview { margin-top: 14px; }
.preview pre { max-height: 50vh; }
</style>
