<template>
  <section class="history" v-loading="busy">
    <header><div><h2>聊天记录管理</h2><p>仅管理本机存储的平台消息，不影响 AI 对话、长期记忆和 DSH 会话。</p></div><el-button @click="refresh">刷新状态</el-button></header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template v-if="state">
      <h3>保留策略</h3>
      <p>记录{{ state.recording ? "已开启" : "未开启" }} · {{ state.timezone }}。0 表示永久保留。保存后在定时维护时生效，不立即删除。</p>
      <el-form inline label-position="top">
        <el-form-item label="完整消息保留天数"><el-input-number v-model="policy.rows" :min="0" :max="36500" /></el-form-item>
        <el-form-item label="结构化消息段保留天数"><el-input-number v-model="policy.segments" :min="0" :max="36500" /></el-form-item>
        <el-form-item label="策略操作"><el-button @click="save">保存策略</el-button></el-form-item>
      </el-form>
      <h3>查询和清理范围</h3>
      <p>先选日期，再查询或预览。两者使用相同的范围，预览不会删除记录。</p>
      <el-form inline label-position="top">
        <el-form-item label="记录范围"><el-select v-model="form.scope"><el-option v-for="(v,k) in scopes" :key="k" :label="v" :value="k" /></el-select></el-form-item>
        <template v-if="form.scope !== 'all'">
          <el-form-item label="旧版记录"><el-checkbox v-model="form.legacy">仅未标记平台</el-checkbox></el-form-item>
          <el-form-item v-if="!form.legacy" label="记录平台"><el-input v-model.trim="form.platform" placeholder="使用列表中的平台值，如 qq" /></el-form-item>
          <el-form-item label="存储 Bot ID"><el-input v-model.trim="form.bot" placeholder="使用列表中的存储 ID" /></el-form-item>
        </template>
        <el-form-item v-if="single" :label="form.scope === 'group' ? '群 ID' : '私聊用户 ID'"><el-input v-model.trim="form.target" /></el-form-item>
        <el-form-item label="发送方"><el-select v-model="form.sender"><el-option label="全部" value="all" /><el-option label="成员" value="user" /><el-option label="Bot" value="bot" /></el-select></el-form-item>
        <el-form-item label="日期条件"><el-select v-model="form.range"><el-option label="指定日期之前（不含当日）" value="before" /><el-option label="日期区间（含首尾两天）" value="period" /></el-select></el-form-item>
        <el-form-item label="选择日期">
          <el-date-picker v-if="form.range === 'before'" key="before" v-model="form.before" type="date" value-format="yyyy-MM-dd" placeholder="选择截止日期" />
          <el-date-picker v-else key="period" v-model="form.period" type="daterange" value-format="yyyy-MM-dd" start-placeholder="开始日期" end-placeholder="结束日期" />
        </el-form-item>
      </el-form>
      <el-button :disabled="!dateFilter" @click="browse(false)">查询最近记录</el-button>
      <el-table v-if="searched" :data="rows" size="mini" empty-text="此范围内没有记录">
        <el-table-column prop="create_time" label="时间" min-width="175" /><el-table-column prop="platform" label="平台" /><el-table-column prop="bot_id" label="存储 Bot ID" /><el-table-column prop="group_id" label="群 ID" /><el-table-column prop="user_id" label="用户 ID" /><el-table-column prop="message_id" label="平台消息 ID" />
        <el-table-column v-if="single" prop="plain_text" label="正文摘要" min-width="220" />
      </el-table>
      <el-button v-if="more" @click="browse(true)">查看更早记录</el-button>
      <h3>手动清理</h3>
      <p>清除消息段会影响图片等内容的还原；删除整行会减少发言排行和累计数，插件无法再读取相应正文。删除不等于立即释放磁盘空间。</p>
      <el-radio-group v-model="form.action"><el-radio label="segments">仅清消息段</el-radio><el-radio label="rows">删除整行</el-radio></el-radio-group>
      <el-button :disabled="!dateFilter" @click="preview">预览影响</el-button>
      <div v-if="ticket" class="confirmation"><strong>{{ summary }}</strong><el-button type="danger" :disabled="!ticket.matched" @click="execute">确认清理</el-button></div>
      <h3>最近维护</h3>
      <el-table :data="state.jobs" size="mini" empty-text="尚无运行记录">
        <el-table-column label="来源"><template slot-scope="{row}">{{ row.slot === "auto" ? "定时" : "手动" }} · {{ row.operator }}</template></el-table-column>
        <el-table-column label="状态"><template slot-scope="{row}">{{ labels[row.status] || row.status }}</template></el-table-column>
        <el-table-column prop="updated" label="最近更新" min-width="175" /><el-table-column prop="last_success" label="最近成功" min-width="175" /><el-table-column prop="scanned" label="处理候选" /><el-table-column prop="cleared" label="已清段" /><el-table-column prop="deleted" label="已删行" />
        <el-table-column label="操作"><template slot-scope="{row}"><el-button v-if="row.slot === 'manual' && row.status === 'running'" type="text" @click="stop(row.run_id)">停止后续批次</el-button></template></el-table-column>
      </el-table>
    </template>
  </section>
</template>
<script>
export default {
  name: "HistoryMaintenance",
  data: () => ({
    state: null, busy: false, error: "", ticket: null, rows: [], more: false, searched: false,
    policy: { rows: 0, segments: 30 },
    form: { scope: "all", legacy: false, bot: "", platform: "", target: "", sender: "all", range: "before", before: null, period: [], action: "segments" },
    scopes: { all: "全库", bot: "单 Bot", groups: "该 Bot 全部群聊", privates: "该 Bot 全部私聊", group: "单群", private: "单私聊" },
    labels: { running: "运行中", interrupted: "已中断", completed: "已完成", failed: "失败", budget: "达到时间预算，仍需检查", db_pressure: "数据库繁忙，已暂停" }
  }),
  computed: {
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
    summary() {
      if (!this.ticket) return ""
      const s = this.ticket.selection
      return [this.scopes[s.scope], s.legacy_platform ? "仅旧版未标记平台" : s.platform, s.bot, s.target, { all: "所有发送方", bot: "Bot 发言", user: "成员发言" }[s.sender], s.before ? s.before + " 之前（不含）" : s.start + " 至 " + s.end, this.ticket.timezone, (s.action === "rows" ? "删除整行：" : "清除消息段：") + (this.ticket.at_least ? "至少 " : "") + this.ticket.matched + " 条"].filter(Boolean).join(" · ")
    }
  },
  watch: { form: { deep: true, handler() { this.ticket = null; this.rows = []; this.more = false; this.searched = false } } },
  mounted() { this.refresh() },
  methods: {
    async api(method, path, body) {
      const r = await this[method + "Request"](this.$root.prefix + "/database/history/" + path, body)
      if (!r || !r.suc) throw new Error(r?.info || "操作失败")
      return r.data
    },
    async run(fn) {
      if (this.busy) return
      this.busy = true; this.error = ""
      try { await fn() } catch (e) { this.error = e.response?.data?.detail?.message || (typeof e.response?.data?.detail === "string" && e.response.data.detail) || e.message || "操作未确认，请刷新" } finally { this.busy = false }
    },
    async load() { this.state = await this.api("get", "status"); this.policy = { ...this.state.policy } },
    refresh() { return this.run(this.load) },
    save() { return this.run(async () => { await this.api("put", "policy", this.policy); await this.load(); this.$message.success("已保存；不会立即清理") }) },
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
    browse(next) { return this.run(async () => {
      const s = this.selection()
      if (next) { const last = this.rows[this.rows.length-1]; Object.assign(s,{ cursor_time: last.create_time, cursor_id: last.id }) }
      const r = await this.api("post","browse",s); this.rows = next ? this.rows.concat(r.items) : r.items; this.more = r.more; this.searched = true
    }) },
    preview() { return this.run(async () => { this.ticket = null; this.ticket = await this.api("post","preview",{ ...this.selection(),action:this.form.action }) }) },
    execute() { return this.run(async () => {
      const t = this.ticket
      try { await this.$confirm(this.summary + "。已提交的批次不可撤销。", "确认清理聊天记录", { type:"warning", confirmButtonText:"执行清理" }) } catch (_) { return }
      if (!t || this.ticket !== t || this._isDestroyed) return
      this.ticket = null
      await this.api("post","execute",{token:t.token,confirm_all:t.selection.scope === "all" && t.selection.action === "rows"})
      this.rows=[]; this.more=false; this.searched=false; await this.load(); this.$message.success("已接纳清理任务，可刷新查看进度")
    }) },
    stop(id) { return this.run(async () => { await this.api("post","stop/"+id,{}); await this.load() }) }
  }
}
</script>
<style scoped>
.history { padding: 18px; border: 1px solid var(--border-color,#dce3eb); border-radius: 8px; }
.history header,.confirmation { display:flex; gap:12px; align-items:center; justify-content:space-between; flex-wrap:wrap; }
.history h3 { margin-top:24px; } .history p { color:#606a78; line-height:1.6; }
.confirmation { padding:12px; background:#fff5e6; margin-top:12px; }
</style>
