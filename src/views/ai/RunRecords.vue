<template>
  <section class="zx-panel run-workspace" :class="{ inspecting: selectedId }">
    <div class="zx-section-heading">
      <h2 v-if="!loaded">记录列表</h2>
      <h2 v-else>{{ pages.length ? '第 ' + (pages.length + 1) + ' 页 · ' : '最近 ' }}{{ rows.length }} 条</h2>
      <div class="heading-actions">
        <el-button class="toggle-filters" size="small" icon="el-icon-s-operation" :aria-label="expanded ? '收起筛选' : '筛选'" :aria-expanded="String(expanded)" @click="expanded = !expanded">{{ expanded ? '收起' : filterCount ? '筛选 ' + filterCount : '筛选' }}</el-button>
        <el-button size="small" icon="el-icon-refresh" aria-label="刷新" :loading="loading" @click="refresh">刷新</el-button>
      </div>
      <div class="filters" :class="{ expanded }">
        <el-select v-if="paginated" v-model="query.days" aria-label="记录日期" size="small" @change="filter">
          <el-option label="全部日期" :value="0" /><el-option label="今天" :value="1" />
          <el-option label="近 7 天" :value="7" /><el-option label="近 30 天" :value="30" />
        </el-select>
        <el-select v-model="query.source" aria-label="运行来源" size="small" clearable placeholder="全部来源" @change="filter">
          <el-option label="聊天" value="qq" /><el-option label="控制台" value="webui" />
          <el-option v-for="(label, value) in proactiveSources" :key="value" :label="label" :value="value" />
        </el-select>
        <el-select v-model="query.status" aria-label="运行状态" size="small" clearable placeholder="全部状态" @change="filter">
          <el-option v-for="(label, value) in statusNames" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button v-if="filterCount" size="small" type="text" @click="resetFilters">重置</el-button>
      </div>
    </div>
    <div v-if="listError" class="notice" role="alert">{{ listError }} <el-button type="text" @click="refresh">重试</el-button></div>
    <div class="run-split">
      <div ref="list" class="run-list" tabindex="-1" :aria-busy="String(loading)">
        <p v-if="!rows.length && !listError" class="muted no-runs"><img src="/palette/records.svg" alt="">{{ loading ? '正在读取…' : filterCount ? '没有匹配的记录' : '暂无运行记录' }}</p>
        <div v-if="rows.length" class="run-row headings"><span>时间</span><span>来源</span><span>状态</span><span>输入</span><span class="model">模型</span><span class="elapsed">耗时</span><span class="tokens">Tokens</span></div>
        <button v-for="item in rows" :key="item.run_id" type="button" class="run-row" :data-run-id="item.run_id" :aria-pressed="selectedId === item.run_id" @click="selectRun(item)">
          <span class="run-meta">
            <time>{{ formatTime(item.created_at) }}</time>
            <span class="source">{{ runSource(item) }}<small v-if="proactiveSources[item.source]"> · {{ proactiveSources[item.source] }}</small></span>
          </span>
          <el-tag size="small" :type="statusTypes[item.status]">{{ runStatusLabel(item) }}</el-tag>
          <strong class="ellipsis">{{ item.input || '无文本输入' }}</strong>
          <span class="model ellipsis">{{ item.model || '—' }}</span>
          <span class="elapsed">{{ elapsed(item) }}</span><span class="tokens" :title="item.tokens == null ? '' : item.tokens.toLocaleString()">{{ item.tokens == null ? "—" : item.tokens.toLocaleString() }}</span>
        </button>
      </div>
      <aside v-if="selectedId" :key="selectedId" class="call-detail" aria-label="运行详情" @keydown.esc.stop="closeRun()">
        <header>
          <strong><palette-icon name="log" />运行详情</strong>
          <button type="button" :title="copied ? '已复制' : '复制详情'" :aria-label="copied ? '已复制运行详情' : '复制运行详情'" :aria-disabled="String(!row)" @click="row && copyDetail()"><palette-icon :name="copied ? 'check' : 'copy'" :size="18" /></button>
          <button type="button" title="刷新详情" aria-label="刷新详情" :aria-disabled="String(detailLoading)" @click="!detailLoading && loadDetail()"><palette-icon name="refresh" :size="18" /></button>
          <button ref="close" type="button" title="关闭详情" aria-label="关闭详情" @click="closeRun()"><palette-icon name="close" /></button>
        </header>
        <p v-if="detailError" role="alert" class="error-text">{{ detailError }}</p>
        <p v-if="!row && detailLoading" role="status">正在加载…</p>
        <template v-if="row">
          <div class="snapshot">
            <el-tag size="small" :type="statusTypes[row.status]">{{ runStatusLabel(row) }}</el-tag>
            <span>耗时 <b>{{ elapsed(row) }}</b></span>
            <span>用量 <b>{{ row.tokens == null ? "—" : row.tokens.toLocaleString() }}</b> tokens</span>
            <span>工具 <b>{{ row.tools == null ? "—" : row.tools }}</b> 次</span>
            <span>{{ cacheSummary(row.details) }}</span>
          </div>
          <div class="run-context">
            <time>{{ formatTime(row.created_at) }}</time>
            <span>{{ runSource(row) }} {{ proactiveSources[row.source] }} · {{ row.user_id }} {{ row.persona }}</span>
            <b v-if="row.model">{{ row.model }}</b>
          </div>
          <strong>输入</strong><pre>{{ row.input || "无文本输入" }}</pre>
          <strong>输出</strong><pre>{{ row.output || "无" }}</pre>
          <template v-if="row.error"><strong>运行说明</strong><pre class="error-text">{{ row.error }}</pre></template>
          <strong v-if="row.details.delivery">回复与投递</strong>
          <template v-if="row.details && row.details.delivery">
            <p v-if="row.details.delivery.reply_kind">回复：{{ row.details.delivery.reply_issue === 'silent_marker' ? '模型选择沉默' : replyKinds[row.details.delivery.reply_kind] || row.details.delivery.reply_kind }}</p>
            <p v-if="['unknown', 'desktop_continues'].includes(row.details.external_stop_guarantee)" class="error-text">外部执行器是否已停止尚未确认；真寻已结束本地等待，但远端任务可能仍在运行。</p>
            <p>投递：{{ deliveryLabel(row.details.delivery) }}<span v-if="row.details.delivery.uncertain">（结果未知，不自动补发）</span></p>
            <pre v-if="row.details.delivery.text">确认送达内容：{{ row.details.delivery.text }}</pre>
            <p v-for="(line, index) in receiptLines(row.details.delivery)" :key="'receipt-' + index" :class="{ 'error-text': line.problem }">{{ line.text }}</p>
            <template v-if="stickerReport">
              <p>表情{{ stickerReport.only ? '（仅斗图）' : '' }}：候选 {{ stickerReport.candidates }} 张 · 搜索 {{ stickerReport.found }} 张 · 已送达 {{ (stickerReport.sent || []).length }} 张</p>
              <p v-for="(issue, index) in stickerReport.issues" :key="'sticker-' + index" class="error-text">表情 #{{ issue.id }}：{{ issue.reason }}</p>
            </template>
            <p v-if="deliveryError" class="error-text">{{ deliveryError }}</p>
            <p v-if="row.details.delivery.deduplicated">已避免重复发送 {{ row.details.delivery.deduplicated }} 个片段。</p>
            <p v-if="row.details.delivery.reused_operations">复用了 {{ row.details.delivery.reused_operations }} 次已完成操作，没有再次执行。</p>
            <p v-if="row.details.delivery.permission_reason" class="error-text">权限检查：{{ row.details.delivery.permission_reason }}</p>
            <p v-if="row.details.delivery.operation_uncertain" class="error-text">外部操作结果待核查，不自动重试。</p>
            <p v-if="row.details.delivery.tool_conflicts && row.details.delivery.tool_conflicts.length" class="error-text">同名工具冲突：{{ row.details.delivery.tool_conflicts.join('、') }}</p>
            <p v-if="hasReceipts(row.details.delivery)" class="muted">平台确认仅表示请求已被接受，不表示对方已阅读。</p>
          </template>
          <template v-if="row.details.dsh">
            <p v-if="row.details.dsh.compaction">原生压缩：{{ compactionLabel(row.details.dsh.compaction) }}</p>
            <p v-if="row.details.dsh.pruned_results">原生工具结果裁剪：已替换 {{ row.details.dsh.pruned_results }} 条</p>
            <p v-if="row.details.dsh.pressure" class="muted">会话开始前的记录：<span v-if="row.details.dsh.pressure.pressureTokens != null">上次输入 {{ row.details.dsh.pressure.pressureTokens }} tokens；</span><span v-if="row.details.dsh.pressure.projectedTokens != null">预计输入 {{ row.details.dsh.pressure.projectedTokens }} tokens；</span><span v-if="row.details.dsh.pressure.contextWindow">窗口 {{ row.details.dsh.pressure.contextWindow }} tokens</span></p>
            <p v-if="row.details.dsh.recovered === 'context_overflow'">上一轮上下文已满，本次已自动换用新的远端会话。</p>
          </template>
          <p v-if="row.details.dsh && row.details.dsh.model_error" class="error-text">模型请求失败：{{ row.details.dsh.model_error.code || '原因未报告' }}<span v-if="row.details.dsh.model_error.window"> · 上下文窗口 {{ row.details.dsh.model_error.window }}</span><span v-if="row.details.dsh.model_error.input"> · 单次输入 {{ row.details.dsh.model_error.input }}</span><span v-if="row.details.dsh.model_error.output"> · 预留输出 {{ row.details.dsh.model_error.output }}</span></p>
          <details class="preparation">
            <summary>本轮准备与注入</summary>
            <p>准备：{{ preparationLabel(row.details) }}</p>
            <p v-if="row.details && row.details.configuration">执行器：{{ runnerNames[row.details.configuration.executor] || row.details.configuration.executor }} · 人设：{{ row.persona || '内置默认' }} · 模型：{{ row.details.configuration.model || '未记录' }}</p>
            <p v-else class="muted">配置快照：未记录</p>
            <p v-for="(line, index) in toolLines(row.details)" :key="'tool-summary-' + index">{{ line }}</p>
            <template v-if="row.details.injections">
              <p v-for="(source, index) in row.details.injections.sources || []" :key="`injection-${index}`" class="muted">{{ injectionSource(source.source) }} · {{ source.role }} · {{ source.count }} 项 / {{ source.characters }} 字符 · {{ source.temporary ? '仅本轮请求' : '随回复保存' }}</p>
            </template>
            <p v-else class="muted">注入摘要：未记录</p>
            <p v-if="row.details && row.details.background">背景：已使用 {{ row.details.background.confirmed }} / {{ row.details.background.read }} 段<span v-if="row.details.background.reason"> · {{ backgroundReason(row.details.background.reason) }}</span><span v-if="row.details.background.truncated"> · 背景消息过多，只使用了部分</span></p>
            <p v-else class="muted">背景确认：未记录或本轮未使用</p>
          </details>
          <strong>工具调用</strong>
          <p v-if="!toolCalls.length" class="muted">本次没有调用工具。</p>
          <div v-for="call in toolCalls" :key="call.id" class="run-call">
            <div>
              <strong>{{ call.tool }}</strong>
              <el-tag size="mini" :type="decisionTypes[call.decision]">{{ decisionNames[call.decision] || call.decision }}</el-tag>
              <small v-if="call.approver" class="muted">{{ call.approver }}</small>
              <el-tag v-if="hasOutcome(call)" size="mini" :type="toolStatus(call).type">{{ toolStatus(call).label }}</el-tag>
              <small v-if="call.duration != null" class="muted">{{ call.duration }}ms</small>
            </div>
            <small v-if="callReference(call)" class="muted">调用编号：{{ callReference(call) }}</small>
            <pre v-if="call.arguments">{{ call.arguments }}</pre><pre v-if="call.result">{{ call.result }}</pre>
          </div>
          <details class="identifiers"><summary>运行标识</summary><p>{{ row.run_id }}</p><p v-if="row.session_id">会话：{{ row.session_id }}</p></details>
        </template>
      </aside>
    </div>
    <footer v-if="pages.length || nextCursor || newRows">
      <el-button v-if="pages.length || newRows" type="text" size="small" @click="latest">{{ newRows ? '有新记录' : '回到最新' }}</el-button>
      <el-button v-if="pages.length" size="small" icon="el-icon-arrow-left" :disabled="loading" @click="loadPage(pages.slice(0, -1))">上一页</el-button>
      <el-button v-if="nextCursor" size="small" :disabled="loading" @click="loadPage(pages.concat(nextCursor))">下一页 <i class="el-icon-arrow-right" /></el-button>
    </footer>
  </section>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"
import { callReference, historyCalls, toolStatus } from "@/utils/tool-status"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"

const LIVE = ["queued", "running", "delivering", "settling", "stopping"]
const QUIET = { suppressErrorToast: true }
export default {
  name: "RunRecords",
  data() {
    return {
      query: { source: "", status: "", days: 0 },
      rows: [], pages: [], nextCursor: null, paginated: false, newRows: false,
      expanded: false, loaded: false, loading: false, listError: "",
      selectedId: null, row: null, detailLoading: false, detailError: "", copied: false,
      listSeq: 0, detailSeq: 0, polling: false,
      decisionNames: { local: "本地工具", bridge: "DSH 桥接", auto: "自动放行", approved: "已批准", rejected: "已拒绝", timeout: "超时", dsh: "DSH 执行" }, decisionTypes: { local: "info", bridge: "info", auto: "info", approved: "success", rejected: "danger", timeout: "warning", dsh: "info" },
      deliveryNames: { sent: "全部送达", partial: "部分送达", failed: "未送达", unknown: "结果未知", skipped: "已跳过发送", pending: "尚未结算" },
      replyKinds: { answer: "生成了回答", tool_reply: "工具已代答", silent: "主动未发言", failure: "没有有效回答", skipped: "已跳过" },
      statusNames: { completed: "执行完成", queued: "排队中", running: "执行中", delivering: "投递中", settling: "收尾中", stopping: "停止中", interrupted: "已中断", cancelled: "已取消", timeout: "已超时", exhausted: "预算耗尽", skipped: "已跳过", ok: "完成", silent: "未发言", partial: "部分送达", failed: "未完成", unknown: "结果待核验", error: "出错", stopped: "已停止" },
      statusTypes: { completed: "success", queued: "info", running: "info", delivering: "info", settling: "info", stopping: "info", interrupted: "warning", cancelled: "info", timeout: "warning", exhausted: "warning", skipped: "info", ok: "success", silent: "info", partial: "warning", failed: "danger", unknown: "warning", error: "danger", stopped: "info" },
      proactiveSources: { interject: "插话", task: "任务", listen: "接话判断", steal: "偷表情", memory: "记忆整理" },
      runnerNames: { local: "内置 Agent", dsh: "DeepSeek Harness" },
    }
  },
  computed: {
    toolCalls() { return historyCalls(this.row) },
    stickerReport() { return this.row?.details?.delivery?.stickers },
    deliveryError() {
      const reason = this.row?.details?.delivery?.error
      return this.stickerReport?.issues?.some(issue => issue.reason === reason) ? "" : reason
    },
    filterCount() { return Object.values(this.query).filter(Boolean).length },
    url() { return this.$root.prefix + "/ai/chat/agent" },
  },
  mounted() {
    this.loadPage([])
    this.timer = setInterval(this.poll, 5000)
    this.unsubscribe = onBusinessNetworkChange(frozen => frozen ? this.invalidate() : this.refresh())
    document.addEventListener("visibilitychange", this.visibility)
    window.addEventListener("zhenxun-auth-expired", this.invalidate)
    window.addEventListener("zhenxun-auth-token-changed", this.changeOperator)
  },
  beforeDestroy() {
    clearInterval(this.timer)
    clearTimeout(this.copiedTimer)
    this.unsubscribe?.()
    this.invalidate()
    document.removeEventListener("visibilitychange", this.visibility)
    window.removeEventListener("zhenxun-auth-expired", this.invalidate)
    window.removeEventListener("zhenxun-auth-token-changed", this.changeOperator)
  },
  methods: {
    callReference,
    toolStatus,
    hasOutcome(call) { return !["rejected", "timeout"].includes(call.decision) },
    cacheSummary(details) {
      const read = details.reported_cache_read_tokens
      const input = details.reported_cache_input_tokens
      if (read == null) return "输入缓存：未上报"
      const count = read.toLocaleString()
      if (!(input > 0 && input >= read)) return `缓存命中：${count} tokens`
      return `输入缓存命中：${(100 * read / input).toFixed(1)}%（已上报 ${count} / ${input.toLocaleString()} tokens）`
    },
    hasReceipts(delivery) {
      return delivery.receipts?.length || delivery.interactions?.length
    },
    receiptLines(delivery) {
      const lines = []
      const kinds = { text: "文字", image: "图片", voice: "语音", reference: "合并转发" }
      const accepted = (delivery.receipts || []).filter(item => item.accepted)
      if (accepted.length) {
        const parts = accepted.map(item => {
          if (item.sticker_id != null) return "表情"
          if (item.knowledge_chunk_id != null) return "知识库图片"
          return kinds[item.kind] || "消息"
        })
        lines.push({ text: `平台已接受 ${parts.length} 条：${parts.join(" → ")}` })
      }
      for (const item of delivery.interactions || []) {
        const label = item.action === "poke" ? "戳一戳" : "互动"
        const status = { accepted: "平台已接受", failed: "失败" }[item.status] || "结果待核验，不自动重试"
        lines.push({ text: `${label}：${status}`, problem: item.status !== "accepted" })
      }
      for (const item of delivery.media_issues || []) {
        lines.push({ text: `${item.media || "媒体"}未确认送达：${item.reason || "原因未记录"}`, problem: true })
      }
      if (delivery.reply_completion?.closed) lines.push({ text: "工具已完成答复，不再追加正文。" })
      if (delivery.silent_correction) lines.push({ text: "已尝试纠正本轮意外静默。" })
      return lines
    },
    toolLines({ injections, dsh }) {
      const lines = []
      const list = names => names?.join("、") || "无"
      if (dsh) {
        const mode = { chat: "普通聊天", agent: "Agent", native: "原生 Agent" }[dsh.mode]
        const transport = { desktop: "桌面端", sdk: "独立 SDK" }[dsh.transport]
        if (transport || mode) lines.push(["DSH", transport, mode].filter(Boolean).join(" · "))
        // 旧记录的 injections.tools 是拟注册清单，不能当作确认结果。
        if (dsh.bridge_registered) {
          const registered = Object.keys(dsh.bridge_registered)
          const enabled = injections?.tools || registered
          const tools = registered.filter(name => enabled.includes(name))
          lines.push(`确认可用的真寻工具：${list(tools)}`)
          const disabled = registered.filter(name => !enabled.includes(name))
          if (disabled.length) lines.push(`已注册但未启用：${list(disabled)}`)
          const missing = (dsh.bridge_offered || []).filter(name => !registered.includes(name))
          if (missing.length) lines.push(`未确认注册：${list(missing)}`)
          const search = { native: "执行端原生（仅摘要）", api: "真寻搜索服务", off: "未启用" }[dsh.search_source]
          lines.push(`联网搜索：${search || "未记录"}`)
        } else if (dsh.bridge_offered || injections) {
          lines.push("真寻工具：未收到注册确认")
          lines.push(`拟提供工具：${list(dsh.bridge_offered || injections.tools)}`)
        }
        if (dsh.model_tools) lines.push(`最近一次模型请求的工具：${list(dsh.model_tools)}`)
      } else if (injections) {
        lines.push(`初始可用工具：${list(injections.tools)}`)
      }
      for (const [key, title] of [["system", dsh ? "桥接说明" : "系统提示"], ["reminders", "本轮资料"], ["dynamic", "运行期提醒"]]) {
        const part = injections?.[key]
        if (part) lines.push(`${title}：${part.count ?? "—"} 项 / ${part.characters ?? "—"} 字符`)
      }
      return lines
    },
    deliveryLabel(delivery) {
      if (delivery.status === "failed") {
        if (delivery.uncertain) return this.deliveryNames.unknown
        if (delivery.attempted === true) return "发送失败"
        if (delivery.operation_uncertain) return "结果待核验"
        if (delivery.attempted === false) return "未尝试发送"
      }
      return this.deliveryNames[delivery.status] || delivery.status
    },
    runStatusLabel(row) {
      const delivery = row.details?.delivery
      if (row.status === "error" && delivery?.reply_issue === "silent_marker") return "模型未作答"
      if (row.status === "failed" && delivery?.status === "failed") return this.deliveryLabel(delivery)
      return this.statusNames[row.status] || row.status
    },
    compactionLabel({ attempts, last, reduced }) {
      const labels = { started: '未收到结束记录', replaced: '已替换，未收到结束记录', reduced: '已缩小', not_smaller: '摘要没有缩小上下文', failed: '失败', unconfirmed: '已结束，缩减未核实' }
      return `${attempts} 次，确认缩小 ${reduced} 次；最近一次：${labels[last] || '未知'}`
    },
    preparationLabel(details) {
      const prep = details && details.preparation
      return prep ? ({ running: '准备中', completed: '已完成', cancelled: '已取消', failed: '准备失败', unknown: '未确认结束' }[prep.status] || '待核验') : '未记录'
    },
    injectionSource(source) {
      return { persona_and_capabilities: '人设与能力约束', filtered_tool_instructions: '最终工具说明', current_input_with_background: '当前问题与群背景', follow_up_with_background: '追加问题与群背景', _time_prompt: '本轮时间', _background_prompt: '任务临时背景', MemoryToolkit: '长期记忆', KnowledgeToolkit: '知识库', SkillToolkit: '技能', StickerToolkit: '表情候选' }[source] || source
    },
    backgroundReason(reason) {
      return { no_effective_delivery: '回复未送达，背景消息留待下次使用', stale_revision: '会话已重置，旧结果未写回', history_unconfirmed: '输入保存未确认，背景消息留待下次使用' }[reason] || '结果待核验'
    },
    runSource(row) {
      if (row.source === "webui") return "控制台"
      return row.group_id ? "群 " + row.group_id : row.source === "qq" ? "私聊" : row.user_id || "系统"
    },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
    elapsed(item) { return item.duration == null ? "—" : (item.duration / 1000).toFixed(1) + " s" },
    invalidate() {
      this.listSeq++; this.detailSeq++
      this.loading = this.polling = this.detailLoading = false
    },
    changeOperator() {
      this.invalidate()
      this.closeRun(false)
      this.rows = []; this.pages = []; this.nextCursor = null; this.newRows = false
      this.listError = ""; this.loaded = false
      if (!document.hidden && hasValidAuthToken() && !isBusinessNetworkFrozen()) this.loadPage([])
    },
    current(key) {
      const epoch = businessNetworkEpoch(), token = getAuthToken(), seq = ++this[key]
      return () => seq === this[key] && epoch === businessNetworkEpoch() && token === getAuthToken()
    },
    visibility() {
      if (document.hidden || isBusinessNetworkFrozen()) return
      this.poll()
    },
    refresh() {
      this.loadPage(this.pages)
      if (this.selectedId) this.loadDetail()
    },
    resetFilters() {
      this.query = { source: "", status: "", days: 0 }
      this.filter()
    },
    filter() {
      this.closeRun(false)
      this.pages = []; this.rows = []; this.nextCursor = null; this.newRows = false
      this.loadPage([])
    },
    latest() { this.loadPage([]) },
    poll() {
      if (document.hidden || !hasValidAuthToken() || isBusinessNetworkFrozen() || this.polling || this.loading || this.detailLoading) return
      if (this.row && LIVE.includes(this.row.status)) return this.loadDetail()
      if (!this.pages.length && !this.newRows) this.loadPage([], true)
    },
    async loadPage(pages, quiet = false) {
      if (!hasValidAuthToken() || isBusinessNetworkFrozen()) return
      const current = this.current("listSeq")
      this.loading = !quiet
      this.polling = quiet
      try {
        const params = { view: "runs", limit: 50 }
        for (const [key, value] of Object.entries(this.query)) if (value) params[key] = value
        if (pages.length) params.before_id = pages[pages.length - 1]
        const { data, suc, info } = await this.getRequest(this.url, params, QUIET)
        if (!current()) return
        if (!suc || !Array.isArray(data?.runs)) throw new Error(info || "记录格式错误")
        const list = this.$refs.list
        this.listError = ""
        // 阅读中保持列表锚点；详情仅由独立的运行标识驱动。
        if (quiet && list.scrollTop > 0 && data.runs.length && data.runs[0].run_id !== this.rows[0]?.run_id) {
          this.newRows = true
          return
        }
        this.loaded = true
        this.paginated = Object.prototype.hasOwnProperty.call(data, "next_cursor")
        this.nextCursor = data.next_cursor || null
        this.pages = pages
        this.rows = data.runs
        this.newRows = false
        if (!quiet) list.scrollTop = 0
      } catch (error) {
        if (current()) this.listError = apiErrorDetail(error, "记录读取失败，请重试。")
      } finally {
        if (current()) this.loading = this.polling = false
      }
    },
    closeRun(restoreFocus = true) {
      if (!this.selectedId) return
      const id = this.selectedId
      this.selectedId = null; this.row = null; this.detailSeq++
      this.detailLoading = false; this.copied = false
      clearTimeout(this.copiedTimer)
      if (!restoreFocus) return
      this.$nextTick(() => {
        const list = this.$refs.list
        if (!list || this.selectedId) return
        const button = Array.from(list.querySelectorAll("[data-run-id]")).find(el => el.dataset.runId === id)
        ;(button || list).focus({ preventScroll: true })
        button?.scrollIntoView({ block: "nearest" })
      })
    },
    selectRun(item) {
      this.selectedId = item.run_id
      this.row = null; this.detailError = ""; this.copied = false
      clearTimeout(this.copiedTimer)
      this.loadDetail()
      this.$nextTick(() => this.$refs.close?.focus({ preventScroll: true }))
    },
    formatRunDetailText(row) {
      const lines = []
      const details = row.details || {}
      lines.push(`状态：${this.runStatusLabel(row)} | 耗时：${this.elapsed(row)} | 用量：${row.tokens ?? "—"} tokens | 工具：${row.tools ?? "—"} 次`, this.cacheSummary(details))
      const meta = [this.formatTime(row.created_at), this.runSource(row), [row.user_id, row.persona].filter(Boolean).join(" ")].filter(Boolean)
      if (meta.length) lines.push(meta.join(" · "))
      if (row.model) lines.push(`模型：${row.model}`)
      lines.push("", "【输入】", row.input || "无")
      lines.push("", "【输出】", row.output || "无")
      if (row.error) lines.push("", "【运行说明】", row.error)
      if (details.delivery) {
        const delivery = details.delivery
        const dLines = []
        if (delivery.reply_kind) {
          dLines.push(`回复：${delivery.reply_issue === "silent_marker" ? "模型选择沉默" : this.replyKinds[delivery.reply_kind] || delivery.reply_kind}`)
        }
        dLines.push(`投递：${this.deliveryLabel(delivery)}${delivery.uncertain ? "（结果未知，不自动补发）" : ""}`)
        if (delivery.text) dLines.push(`确认送达内容：\n${delivery.text}`)
        dLines.push(...this.receiptLines(delivery).map(line => line.text))
        if (this.deliveryError) dLines.push(`投递错误：${this.deliveryError}`)
        if (delivery.permission_reason) dLines.push(`权限检查：${delivery.permission_reason}`)
        if (dLines.length) lines.push("", "【投递】", ...dLines)
      }
      const prepLines = [`准备：${this.preparationLabel(details)}`]
      if (details.configuration) {
        prepLines.push(`执行器：${this.runnerNames[details.configuration.executor] || details.configuration.executor} · 人设：${row.persona || "内置默认"} · 模型：${details.configuration.model || "未记录"}`)
      }
      prepLines.push(...this.toolLines(details))
      if (details.background) {
        prepLines.push(`背景：已使用 ${details.background.confirmed} / ${details.background.read} 段${details.background.reason ? " · " + this.backgroundReason(details.background.reason) : ""}`)
      }
      lines.push("", "【本轮准备与注入】", ...prepLines)
      const calls = historyCalls(row)
      if (calls.length) {
        lines.push("", "【工具调用】")
        for (const call of calls) {
          const head = [call.tool, this.decisionNames[call.decision] || call.decision]
          if (this.hasOutcome(call)) head.push(toolStatus(call).label)
          if (call.duration != null) head.push(`${call.duration}ms`)
          if (callReference(call)) head.push(`调用编号：${callReference(call)}`)
          lines.push(`- ${head.join(" | ")}`)
          if (call.arguments) lines.push(`  参数：${call.arguments}`)
          if (call.result) lines.push(`  结果：${call.result}`)
        }
      }
      lines.push("", `运行标识：${row.run_id}`)
      if (row.session_id) lines.push(`会话标识：${row.session_id}`)
      return lines.join("\n")
    },
    async copyDetail() {
      if (!this.row) return
      const text = this.formatRunDetailText(this.row)
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text)
        } else {
          throw new Error("fallback")
        }
      } catch (error) {
        try {
          const input = document.createElement("textarea")
          input.value = text
          input.setAttribute("readonly", "")
          input.style.position = "fixed"
          input.style.opacity = "0"
          document.body.appendChild(input)
          input.select()
          const ok = document.execCommand("copy")
          input.remove()
          if (!ok) throw new Error("execCommand failed")
        } catch (fallbackError) {
          this.$message.error("复制失败，请手动选择内容复制")
          return
        }
      }
      this.copied = true
      clearTimeout(this.copiedTimer)
      this.copiedTimer = setTimeout(() => { this.copied = false }, 1800)
      this.$message.success("运行详情已复制")
    },
    async loadDetail() {
      const id = this.selectedId
      if (!id || !hasValidAuthToken() || isBusinessNetworkFrozen()) return
      const current = this.current("detailSeq")
      this.detailLoading = true
      try {
        const { data, suc, info } = await this.getRequest(this.url + "/runs/" + encodeURIComponent(id), null, QUIET)
        if (!current()) return
        if (!suc || data?.run_id !== id || !Array.isArray(data.calls)) throw new Error(info || "无法确认运行详情")
        this.row = { ...data, details: data.details || {} }
        const entry = this.rows.find(item => item.run_id === id)
        if (entry) {
          for (const field of ["status", "model", "duration", "tokens", "tools"]) entry[field] = data[field]
        }
        this.detailError = ""
      } catch (error) {
        if (!current()) return
        if (error.response?.status === 404) {
          this.row = null
          this.detailError = "记录已清理或不存在。"
        } else {
          this.detailError = apiErrorDetail(error, "详情读取失败，请重试。") + (this.row ? " 以下为上次结果。" : "")
        }
      } finally {
        if (current()) this.detailLoading = false
      }
    },
  },
}
</script>

<style scoped>
.run-workspace { display:flex; flex-direction:column; width:100%; container:runs / inline-size; margin:0; min-height:0; }
.zx-section-heading { display:flex; flex-direction:row; flex-wrap:wrap; justify-content:flex-start; align-items:center; gap:8px; padding-bottom:12px; }
.zx-section-heading h2 { margin-right:auto; }
.heading-actions,.filters,footer { display:flex; align-items:center; gap:8px; }
.heading-actions { order:2; }
.toggle-filters { display:none; }
.filters .el-select { width:126px; }
.filters .el-button { min-width:44px; color:var(--palette-violet-ink); }
.heading-actions .el-button + .el-button { margin:0; }
footer { justify-content:flex-end; padding-top:8px; flex-wrap:wrap; }
footer .el-button { margin:0; }
footer .el-button--text { margin-right:auto; }
.run-split { display:flex; flex:1; position:relative; min-height:0; gap:18px; }
.run-list { flex:1; min-width:0; container:records / inline-size; overflow:auto; overscroll-behavior:contain; scroll-padding-top:44px; }
.run-row { display:grid; width:100%; align-items:center; gap:16px; grid-template-columns:minmax(148px,.76fr) minmax(112px,.7fr) 96px minmax(0,2fr) minmax(96px,.76fr) 8ch 13ch; text-align:left; border-top:1px solid var(--border-color-light); padding:14px 12px; font-size:clamp(14px,1.03cqi,18px); overflow-wrap:anywhere; }
.run-row strong { font-weight:550; }
.ellipsis,.source { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.run-meta { display:contents; }
.run-row time,.headings,.model,.muted,.identifiers { color:var(--text-color-secondary); }
.elapsed,.tokens { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.tokens { overflow:hidden; text-overflow:ellipsis; }
.run-row .el-tag { justify-self:start; height:auto; white-space:normal; }
.run-row[aria-pressed=true],button.run-row:hover { background:var(--ai-paper); }
.run-row[aria-pressed=true] { box-shadow:inset 4px 0 var(--palette-violet-ink); background:var(--ai-selection); }
.headings { position:sticky; top:0; z-index:1; padding-block:10px; border:0; border-radius:12px; color:var(--palette-violet-ink); background:var(--ai-paper); font-weight:650; }
.no-runs { display:grid; gap:12px; justify-items:center; padding:42px 0; }
.no-runs img { width:66px; }
.call-detail { width:clamp(350px,32%,680px); min-width:0; overflow:auto; overscroll-behavior:contain; background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:16px; padding:0 1.3em 1.6em; font-size:clamp(14px,1.06cqi,18px); line-height:1.65; overflow-wrap:anywhere; animation:slide-in .16s ease-out; }
.call-detail header { position:sticky; top:0; z-index:2; background:var(--palette-paper); display:flex; align-items:center; padding:8px 0; font-size:1.15em; }
.call-detail header strong { margin-right:auto; display:flex; align-items:center; gap:8px; }
.call-detail header button { width:44px; height:44px; display:grid; place-items:center; }
.call-detail header button[aria-disabled=true] { opacity:.6; cursor:progress; }
.call-detail > strong,.preparation summary { display:block; margin-top:16px; font-weight:700; color:var(--palette-violet-ink); }
.preparation summary { display:list-item; cursor:pointer; line-height:44px; border-block:1px solid var(--border-color-light); }
.run-context { display:grid; gap:2px; color:var(--text-color-secondary); font-size:.94em; }
.run-context b { color:var(--text-color); }
.call-detail p { margin:6px 0; }
.call-detail pre { margin:6px 0 12px; background:var(--bg-color); border-radius:12px; padding:12px; white-space:pre-wrap; overflow-wrap:anywhere; font-size:.94em; }
.snapshot { display:flex; gap:8px 14px; flex-wrap:wrap; align-items:center; background:var(--ai-paper); border-radius:14px; margin-bottom:16px; padding:12px; font-size:.93em; }
.run-call { padding:8px 0; border-top:1px dashed var(--border-color); }
.run-call > div { display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px; }
.error-text,.notice { color:var(--danger-color); }
.identifiers { margin-top:18px; }
.identifiers summary { cursor:pointer; }
@keyframes slide-in { from { transform:translateX(18px); opacity:0; } }
@container records (max-width:999px) {
  .run-row {grid-template-columns:145px 116px 76px minmax(0,1fr) 8ch 13ch; gap:10px; padding-inline:10px;}
  .model {display:none;}
}
@container records (max-width:680px) {
  .run-row {grid-template-columns:minmax(0,1fr) auto; gap:4px 8px; padding:12px 6px;}
  .headings,.elapsed,.tokens {display:none;}
  .run-row strong {grid-row:1;grid-column:1;}
  .run-meta { grid-row:2; grid-column:1; display:flex; flex-wrap:wrap; gap:2px 10px; font-size:12px; color:var(--text-color-secondary); }
  .run-meta .source { order:-1; }
  .run-row .el-tag {grid-row:1 / 3;grid-column:2;max-width:95px;}
}
@container runs (max-width:960px) {
  .inspecting .run-split { gap:10px; }
  .call-detail { width:50%; padding-inline:13px; }
}
@container runs (max-width:812px) {
  .toggle-filters { display:block; }
  .filters { order:3; display:none; width:100%; gap:6px; flex-wrap:wrap; }
  .filters.expanded { display:flex; }
  .filters .el-select { flex:1 1 102px; min-width:0; }
  .heading-actions { gap:4px; }
}
@container runs (max-width:686px) {
  .inspecting .run-list { visibility:hidden; }
  .inspecting :is(.zx-section-heading,footer,.notice) { display:none; }
  .call-detail { position:absolute; inset:0; width:100%; padding:0 0 12px; border:0; border-radius:0; }
  .call-detail header { padding-block:0; }
}
@container runs (max-width:326px) {
  .zx-section-heading h2 { font-size:14px; }
  .heading-actions .el-button,footer .el-button { padding-inline:7px; }
}
@container workspace (max-height:445px) {
  .zx-section-heading { padding-bottom:4px; }
  .run-row { padding-block:8px; }
  .call-detail header { padding-block:0; }
  footer { padding-top:3px; }
}
</style>
