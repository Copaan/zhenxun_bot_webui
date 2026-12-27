<template>
  <section class="history" :aria-busy="String(busy)">
    <header class="zx-section-heading">
      <h2>记录范围</h2>
      <span v-if="state" class="recording">
        <el-tag size="small" :type="state.recording ? 'success' : 'info'">{{ state.recording ? "正在记录" : "已停止记录" }}</el-tag>
        {{ state.timezone }}
      </span>
      <el-button size="small" icon="el-icon-refresh" :disabled="busy" @click="refresh">刷新</el-button>
    </header>
    <el-alert v-if="error && !errorArea" :title="error" type="error" :closable="false" />
    <template v-if="state">
      <el-form class="history-filters" label-position="top" size="small" :disabled="busy">
        <el-form-item label="会话范围"><el-select v-model="form.scope"><el-option v-for="(v,k) in scopes" :key="k" :label="v" :value="k" /></el-select></el-form-item>
        <template v-if="form.scope !== 'all'">
          <el-form-item label="旧版记录"><el-checkbox v-model="form.legacy">仅未标记平台</el-checkbox></el-form-item>
          <el-form-item v-if="!form.legacy" label="记录平台"><el-input v-model.trim="form.platform" placeholder="使用列表中的平台值，如 qq" /></el-form-item>
          <el-form-item label="存储 Bot ID"><el-input v-model.trim="form.bot" placeholder="使用列表中的存储 ID" /></el-form-item>
        </template>
        <el-form-item v-if="single" :label="form.scope === 'group' ? '群 ID' : '私聊用户 ID'"><el-input v-model.trim="form.target" /></el-form-item>
        <el-form-item label="发送方"><el-select v-model="form.sender"><el-option label="全部" value="all" /><el-option label="成员" value="user" /><el-option label="Bot" value="bot" /></el-select></el-form-item>
        <el-form-item class="range-mode" label="日期条件"><el-select v-model="form.range"><el-option label="指定日期之前（不含当日）" value="before" /><el-option label="日期区间（含首尾两天）" value="period" /></el-select></el-form-item>
        <el-form-item class="date-field" label="选择日期">
          <el-date-picker v-if="form.range === 'before'" key="before" v-model="form.before" type="date" value-format="yyyy-MM-dd" placeholder="选择截止日期" />
          <el-date-picker v-else key="period" v-model="form.period" type="daterange" popper-class="history-range-calendar" value-format="yyyy-MM-dd" start-placeholder="开始日期" end-placeholder="结束日期" />
        </el-form-item>
      </el-form>
      <div class="history-actions">
        <el-button type="primary" size="small" :disabled="busy || !canQuery" icon="el-icon-search" @click="browse()">查询记录</el-button>
        <el-button size="small" :disabled="busy || cleanupBlocked" :aria-expanded="String(panel === 'manual')" @click="toggle('manual')">手动清理 <i class="el-icon-arrow-down" /></el-button>
        <el-button size="small" :disabled="busy" :aria-expanded="String(panel === 'policy')" @click="toggle('policy')">保留策略 <i class="el-icon-arrow-down" /></el-button>
        <el-button v-if="state.sqlite" size="small" icon="el-icon-first-aid-kit" :loading="checking" :disabled="busy || cleaning" @click="checkIntegrity">
          {{ checking ? "正在检查 SQLite" : "检查数据库完整性" }}
        </el-button>
      </div>
      <div v-if="state.sqlite" class="integrity">
        <p role="status" :class="{ warning: state.sqlite.damaged || state.sqlite.state === 'inconclusive' }">
          SQLite {{ state.sqlite.version }} · {{ integrityNote }}
          <span v-if="state.sqlite.updated">（{{ timestamp(state.sqlite.updated) }}）</span>
        </p>
        <p v-if="state.sqlite.damaged" role="alert" class="damage">已暂停清理。请停机保留数据库及配套日志文件，核对可靠备份。修复后重新检查，通过才恢复维护。</p>
        <details v-if="state.sqlite.wal_risk">
          <summary>当前 SQLite 版本有 WAL 并发风险</summary>
          <p>多连接同时写入或执行检查点时，极少数情况下可能损坏数据库。这不是损坏诊断。建议将 Python 使用的 SQLite 更新至 3.51.3 或含官方修复的版本。</p>
        </details>
      </div>
      <el-alert v-if="progressNote" :title="progressNote" type="warning" :closable="false" />
      <el-alert v-if="error && errorArea === 'browse'" :title="error" type="error" :closable="false" />
      <section v-if="panel === 'manual'" class="cleanup-zone">
        <h3>手动清理</h3>
        <el-radio-group v-model="form.action" :disabled="busy" aria-label="清理方式">
          <el-radio label="segments">清除消息段</el-radio>
          <el-radio label="rows">删除整行记录</el-radio>
        </el-radio-group>
        <p v-if="form.action === 'segments'">清除图片等结构化内容，保留正文。</p>
        <p v-else class="cleanup-warning">删除整行会减少发言排行和累计数，插件无法再读取相应正文，且不会立即释放磁盘空间。</p>
        <el-button :disabled="busy || !canQuery || cleanupBlocked" @click="preview">预览影响</el-button>
        <el-alert v-if="error && errorArea === 'cleanup'" :title="error" type="error" :closable="false" />
        <div v-if="ticket" class="confirmation">
          <strong>{{ summary }}</strong>
          <el-button type="danger" :disabled="busy || !ticket.matched || cleanupBlocked" @click="execute">{{ cleanupLabel }}</el-button>
        </div>
      </section>
      <section v-else-if="panel === 'policy'" class="history-policy">
        <h3>保留策略</h3>
        <p>0 表示永久保留。保存后在定时维护时生效，不立即删除。</p>
        <el-form inline label-position="top" :disabled="busy">
          <el-form-item label="完整消息保留天数"><el-input-number v-model="policy.rows" :min="0" :max="36500" /></el-form-item>
          <el-form-item label="结构化消息段保留天数"><el-input-number v-model="policy.segments" :min="0" :max="36500" /></el-form-item>
          <el-form-item><el-button type="primary" :disabled="!policyDirty" @click="save">保存策略</el-button></el-form-item>
          <span role="status">{{ policyNote }}</span>
          <el-alert v-if="error && errorArea === 'policy'" :title="error" type="error" :closable="false" />
        </el-form>
      </section>
      <section v-if="state.jobs.length" class="history-jobs">
        <h3>最近维护</h3>
        <div v-for="job in state.jobs" :key="job.slot" class="job-row">
          <strong>{{ job.slot === "auto" ? "定时" : "手动" }} · {{ job.operator }}</strong>
          <span role="status" :class="{ damage: ['failed', 'sqlite_corrupt', 'unconfirmed'].includes(job.status) }">{{ labels[job.status] || job.status }}</span>
          <span>候选 {{ job.scanned }} · 已清段 {{ job.cleared }} · 已删行 {{ job.deleted }}</span>
          <span>最近更新 {{ timestamp(job.updated) }} · 最近成功 {{ timestamp(job.last_success) }}</span>
          <el-button v-if="job.slot === 'manual' && job.status === 'running'" :disabled="busy" type="text" @click="stop(job.run_id)">停止后续批次</el-button>
        </div>
      </section>
      <section v-if="searched" ref="results" class="history-results" aria-label="查询结果">
        <header>
          <h3>查询结果</h3>
          <span aria-live="polite">第 {{ cursors.length + 1 }} 页 · {{ rows.length }} 条</span>
          <nav v-if="more || cursors.length" aria-label="聊天记录翻页">
            <el-button v-if="cursors.length > 1" size="small" :disabled="busy" @click="browse()">首页</el-button>
            <el-button size="small" :disabled="!cursors.length || busy" @click="browse(cursors.slice(0,-1))">上一页</el-button>
            <el-button size="small" :disabled="!more || busy" @click="nextPage">下一页</el-button>
          </nav>
        </header>
        <el-alert v-if="error && errorArea === 'browse-more'" :title="error" type="error" :closable="false" />
        <p v-if="!rows.length" class="history-empty"><img :src="recordsIcon" alt="">此页没有记录</p>
        <div v-else class="result-grid">
          <div class="result-row headings"><span>记录时间</span><span>平台 · 存储 Bot ID</span><span>群 ID</span><span>用户 ID</span><span>平台消息 ID</span></div>
          <article v-for="row in rows" :key="row.id" class="result-row">
            <time :datetime="row.create_time">{{ timestamp(row.create_time) }}</time>
            <span>{{ row.platform || "未标记" }} · {{ row.bot_id || "—" }}</span>
            <span><em>群 ID </em>{{ row.group_id || "私聊" }}</span>
            <span><em>用户 ID </em>{{ row.user_id }}{{ row.is_bot ? " · Bot" : "" }}</span>
            <span><em>消息 ID </em>{{ row.message_id || "—" }}</span>
            <p v-if="single && row.plain_text">{{ row.plain_text }}</p>
          </article>
        </div>
      </section>
    </template>
  </section>
</template>
<script>
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { paletteAsset } from "@/utils/workspaces"
const retryDelays = [2000, 4000, 8000, 16000, 30000]
export default {
  name: "HistoryMaintenance",
  data: () => ({
    recordsIcon: paletteAsset("records.svg"), panel: "", cursors: [], pollFailures: 0,
    policyNote: "", errorArea: "", state: null, busy: false, error: "", ticket: null, rows: [], more: false, searched: false,
    policy: { rows: 0, segments: 30 },
    form: { scope: "all", legacy: false, bot: "", platform: "", target: "", sender: "all", range: "before", before: null, period: [], action: "segments" },
    scopes: { all: "全库", bot: "单 Bot", groups: "该 Bot 全部群聊", privates: "该 Bot 全部私聊", group: "单群", private: "单私聊" },
    labels: {
      running: "运行中", interrupted: "已中断", completed: "已完成",
      failed: "失败，请查看本体日志", sqlite_corrupt: "因 SQLite 完整性异常中止",
      locked: "数据库锁等待失败，请稍后重试", unconfirmed: "状态写入失败，请核对已提交数量",
      budget: "达到时间预算，仍需检查", db_pressure: "数据库繁忙，已暂停"
    }
  }),
  computed: {
    checking() { return this.state?.sqlite?.state === "checking" },
    cleaning() { return this.state?.jobs.some(job => job.status === "running") },
    cleanupBlocked() { return this.checking || this.cleaning || this.state?.sqlite?.damaged || this.pollFailures > 0 },
    progressNote() {
      if (!this.pollFailures) return ""
      const reason = this.state.jobs_error || "进度暂不可读，任务可能仍在运行。"
      const next = this.pollFailures <= retryDelays.length ? "正在自动重试。" : "请手动刷新确认。"
      return reason + (this.state.jobs.length ? "下方为上次读取的记录。" : "") + next
    },
    integrityNote() {
      const notes = {
        checking: "正在只读检查整个数据库，可离开后返回",
        ok: "上次完整性检查通过",
        corrupt: "文件或索引疑似损坏",
        inconclusive: "未能确认完整性，请在数据库空闲时重试"
      }
      return notes[this.state.sqlite.state] || "按需只读检查整个数据库，大库建议在空闲时执行"
    },
    policyDirty() {
      return Boolean(this.state) && (this.policy.rows !== this.state.policy.rows || this.policy.segments !== this.state.policy.segments)
    },
    canQuery() {
      const { scope, platform, legacy, bot, target } = this.form
      return Boolean(this.dateFilter && (scope === "all" || (bot && (legacy || platform) && (!this.single || target))))
    },
    queryKey() {
      const { scope, legacy, bot, platform, target, sender, range } = this.form
      return JSON.stringify([scope, legacy, bot, platform, target, sender, range, this.dateFilter])
    },
    single() { return ["group", "private"].includes(this.form.scope) },
    dateFilter() {
      const { range, before, period } = this.form
      if (range === "before" && before) return { before }
      if (range === "period" && period?.length === 2) {
        const [start, end] = period
        if (start && end && start <= end) return { start, end }
      }
      return null
    },
    cleanupLabel() { return this.ticket?.selection.action === "rows" ? "删除整行记录" : "清除消息段" },
    summary() {
      if (!this.ticket) return ""
      const s = this.ticket.selection
      return [this.scopes[s.scope], s.legacy_platform ? "仅旧版未标记平台" : s.platform, s.bot, s.target, { all: "所有发送方", bot: "Bot 发言", user: "成员发言" }[s.sender], s.before ? s.before + " 之前（不含）" : s.start + " 至 " + s.end, this.ticket.timezone, (s.action === "rows" ? "删除整行：" : "清除消息段：") + (this.ticket.at_least ? "至少 " : "") + this.ticket.matched + " 条"].filter(Boolean).join(" · ")
    }
  },
  beforeDestroy() { clearTimeout(this.pollTimer); clearDirtyState("history-policy") },
  watch: {
    policyDirty(dirty) {
      setDirtyState("history-policy", dirty)
      if (dirty) this.policyNote = ""
    },
    queryKey() {
      this.ticket = null
      this.resetRows()
      if (this.errorArea !== "policy") this.error = ""
    },
    "form.action"() { this.ticket = null },
  },
  mounted() { this.refresh() },
  methods: {
    async api(method, path, body) {
      const r = await this[method + "Request"](this.$root.prefix + "/database/history/" + path, body)
      if (!r || !r.suc) throw new Error(r?.info || "操作失败")
      return r.data
    },
    async run(fn, area = "") {
      if (this.busy) return
      this.busy = true; this.error = ""; this.errorArea = area
      try { await fn() } catch (e) {
        const detail = e.response?.data?.detail
        this.error = detail?.message || (typeof detail === "string" && detail) || e.message || "操作未确认，请刷新"
        if (area && [409, 503].includes(e.response?.status)) {
          this.ticket = null
          try { await this.load() } catch (_) { /* 保留本次操作的失败原因 */ }
        }
      } finally { this.busy = false }
    },
    timestamp(value) { return value ? String(value).replace("T", " ").replace(/\.\d+(?=Z|[+-]|$)/, "") : "—" },
    toggle(panel) {
      this.panel = this.panel === panel ? "" : panel
      this.ticket = null
    },
    retryStatus() {
      this.ticket = null
      const delay = retryDelays[this.pollFailures++]
      if (delay) this.pollTimer = setTimeout(this.pollStatus, delay)
    },
    async load() {
      clearTimeout(this.pollTimer)
      const request = this.latestStatus = {}
      let state
      try {
        state = await this.api("get", "status")
      } catch (e) {
        if (this._isDestroyed || this.latestStatus !== request) return
        if (!this.state || [401, 403].includes(e.response?.status)) throw e
        return this.retryStatus()
      }
      if (this._isDestroyed || this.latestStatus !== request) return
      if (!this.policyDirty) this.policy = { ...state.policy }
      if (state.jobs_error) state.jobs = this.state?.jobs || []
      this.state = state
      if (state.jobs_error) return this.retryStatus()
      this.pollFailures = 0
      if (this.cleanupBlocked) this.ticket = null
      if (this.checking || this.cleaning) this.pollTimer = setTimeout(this.pollStatus, 2000)
    },
    async pollStatus() {
      if (this._isDestroyed) return
      if (this.busy) {
        this.pollTimer = setTimeout(this.pollStatus, 2000)
        return
      }
      try { await this.load() } catch (_) {
        this.errorArea = ""
        this.error = "进度更新失败，任务可能仍在运行，请刷新确认"
      }
    },
    checkIntegrity() { return this.run(async () => {
      this.ticket = null
      await this.api("post", "integrity", {})
      await this.load()
    }) },
    refresh() { return this.run(async () => { this.pollFailures = 0; await this.load() }) },
    save() { return this.run(async () => {
      this.policyNote = ""
      const saved = await this.api("put", "policy", { ...this.policy })
      this.state.policy = saved
      this.policyNote = "已保存；不会立即清理"
    }, "policy") },
    resetRows() {
      this.rows = []
      this.cursors = []
      this.more = false
      this.searched = false
    },
    selection() {
      if (!this.dateFilter) throw new Error("请先选择截止日期或完整的起止日期")
      const f = this.form; const s = { scope: f.scope, sender: f.sender, ...this.dateFilter }
      if (f.scope !== "all") {
        s.bot = f.bot
        if (f.legacy) s.legacy_platform = true
        else s.platform = f.platform
      }
      if (this.single) s.target = f.target
      return s
    },
    nextPage() {
      if (!this.more || !this.rows.length) return
      const last = this.rows[this.rows.length - 1]
      return this.browse([...this.cursors, { cursor_time: last.create_time, cursor_id: last.id }])
    },
    browse(cursors = []) { return this.run(async () => {
      const key = this.queryKey
      const query = { ...this.selection(), ...cursors[cursors.length - 1] }
      const result = await this.api("post", "browse", query)
      if (key !== this.queryKey || this._isDestroyed) return
      this.cursors = cursors
      this.rows = result.items
      this.more = result.more
      this.searched = true
      this.$nextTick(() => this.$refs.results?.scrollIntoView({ block: "start" }))
    }, this.searched ? "browse-more" : "browse") },
    preview() { return this.run(async () => {
      this.ticket = null
      const key = this.queryKey, action = this.form.action
      const ticket = await this.api("post", "preview", { ...this.selection(), action })
      if (this.panel === "manual" && key === this.queryKey && action === this.form.action) this.ticket = ticket
    }, "cleanup") },
    execute() { return this.run(async () => {
      const t = this.ticket
      try { await this.$confirm(`${this.summary}。已提交的批次不可撤销。`, this.cleanupLabel, { type:"warning", confirmButtonText:this.cleanupLabel, cancelButtonText:"取消" }) } catch (_) { return }
      if (!t || this.ticket !== t || this._isDestroyed) return
      this.ticket = null
      await this.api("post","execute",{token:t.token,confirm_all:t.selection.scope === "all" && t.selection.action === "rows"})
      this.resetRows()
      this.$message.info("已接纳清理任务，进度见最近维护")
      await this.load()
    }, "cleanup") },
    stop(id) { return this.run(async () => { await this.api("post","stop/"+id,{}); await this.load() }) }
  }
}
</script>
<style scoped>
.history { container:history / inline-size; padding:clamp(12px,1.5cqi,22px); }
.history header,.history-actions,.confirmation,.history-results nav { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.history header .recording,.history p,.job-row { color:var(--text-color-secondary); font-size:13px; line-height:1.6; }
.history header > :last-child:not(span),.confirmation .el-button { margin-left:auto; }
.history h2,.history h3 { font-size:16px; font-weight:650; margin:0; }
.history .recording { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.history > header { justify-content:flex-start; }
.history-actions .el-button,.history-results nav .el-button { margin:0; }
.history-actions [aria-expanded="true"] { background:var(--ops-selected); color:var(--info-color); border-color:currentColor; }
.history-actions [aria-expanded="true"] i { transform:rotate(180deg); }
.history .el-alert { margin-top:8px; }
.integrity { margin-top:10px; overflow-wrap:anywhere; }
.integrity p { margin:4px 0; }
.integrity summary { cursor:pointer; font-size:13px; padding-block:6px; }
.integrity summary,.integrity .warning { color:var(--warning-color); }
.history .damage { color:var(--danger-color); font-weight:600; }
.history-filters { display:grid; grid-template-columns:repeat(auto-fill,minmax(168px,1fr)); gap:10px 12px; margin:12px 0 16px; }
.history-filters .date-field,.history-filters .range-mode { grid-column:span 2; }
.history-filters ::v-deep .el-form-item { margin:0; min-width:0; }
.history-filters ::v-deep .el-form-item__label { padding-bottom:2px; line-height:22px; }
.history-filters ::v-deep .el-select,.history-filters ::v-deep .el-date-editor { width:100%; }
.history ::v-deep :is(.el-date-editor,.el-form-item,.el-form-item__content,.el-input-number) { max-width:100%; box-sizing:border-box; }
.history-policy,.cleanup-zone,.history-jobs,.history-results { margin-top:16px; padding-top:14px; border-top:1px solid var(--border-color-light); }
.history-policy,.cleanup-zone { padding:16px; border-radius:14px; border:0; background:var(--ops-tint); overflow-wrap:anywhere; }
.cleanup-zone { background:color-mix(in srgb,var(--gold) 14%,var(--palette-paper)); }
.cleanup-zone h3,.history-policy h3 { margin-bottom:10px; }
.history-policy ::v-deep .el-form-item { margin-bottom:0; vertical-align:bottom; }
.cleanup-zone .el-radio-group { display:flex; flex-wrap:wrap; gap:6px; }
.cleanup-zone .el-radio { display:flex; align-items:center; margin:0; padding:8px 12px; border:1px solid var(--border-color); border-radius:11px; }
.cleanup-zone .el-radio:is(:focus-visible,:hover) { border-color:var(--primary-color); }
.cleanup-zone .el-radio.is-checked { background:var(--palette-tint); border-color:var(--primary-color); }
.cleanup-zone p { margin:8px 0; }
.cleanup-zone p.cleanup-warning { color:var(--warning-color); }
.confirmation { padding:12px; border-radius:12px; background:var(--bg-color-hover); margin-top:12px; overflow-wrap:anywhere; }
.job-row { display:flex; flex-wrap:wrap; align-items:center; gap:2px 14px; margin-top:8px; }
.job-row strong { color:var(--text-color); }
.history-results { padding-top:0; }
.history-results header { padding:10px 0; position:sticky; top:0; z-index:1; background:var(--palette-paper); }
.history-empty { display:flex; gap:8px; align-items:center; }
.history-empty img { width:36px; }
.result-row {
  display:grid; grid-template-columns:1.22fr 1.25fr .85fr .95fr 1fr;
  gap:5px 14px; padding:11px 12px; font-size:13px; overflow-wrap:anywhere;
  font-variant-numeric:tabular-nums; border-bottom:1px solid var(--border-color-light);
}
.result-row.headings { font-weight:600; border-radius:10px; background:var(--ops-tint); color:var(--info-color); }
.result-row em { display:none; }
.result-row p { margin:0; grid-column:1/-1; white-space:pre-wrap; color:var(--text-color); }
@container history (max-width:1080px) {
  .history-filters { grid-template-columns:repeat(4,minmax(0,1fr)); }
}
@container history (max-width:860px) {
  .result-row { grid-template-columns:1fr 1fr; padding-inline:0; }
  .result-row time { font-weight:650; }
  .result-row.headings { display:none; }
  .result-row em { display:inline; font-style:normal; color:var(--text-color-secondary); }
}
@container history (max-width:615px) {
  .history-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .history-filters :is(.range-mode,.date-field) { grid-column:1/-1; }
  .result-row { grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px 8px; }
  .result-row time { grid-column:1/-1; }
  .history-results header > nav { flex:1 0 100%; }
  .history-policy ::v-deep .el-form-item { display:block; margin:6px 0; }
  .history-actions .el-button { flex:1 0 auto; }
}
@container history (max-width:340px) {
  .history > header { display:grid; grid-template-columns:1fr auto; gap:2px 8px; }
  .history > header .recording { grid-column:1; }
  .history > header .el-button { grid-column:2; grid-row:1/3; }
  .history-actions { gap:5px; }
  .history-actions .el-button,.history-results nav .el-button { padding-inline:6px; }
}
@media(pointer:coarse),(max-width:699px) {
  .cleanup-zone .el-radio,.history-actions .el-button { min-height:44px; }
  .integrity summary { line-height:24px; padding-block:10px; }
}
@media(max-height:440px) { .history-results header { position:static; } }
</style>
