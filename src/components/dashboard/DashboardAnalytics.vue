<template>
  <div class="analytics-wrap">
    <section class="summary-card trend-panel">
      <header>
        <h2><palette-icon name="chart" />消息与调用趋势</h2>
        <span class="muted">全部机器人</span>
      </header>
      <div v-if="error" class="feedback is-error">
        <span>{{ error }}</span><el-button type="text" @click="load">重试</el-button>
      </div>
      <template v-else-if="loaded && trendRows.length">
        <div class="panel-title">
          <strong>{{ current.date }}</strong>
          <span><i class="legend chat" />消息 {{ current.chat }}<i class="legend call" />调用 {{ current.call }}</span>
        </div>
        <div class="trend-bars" :style="{ '--days': trendRows.length }" @pointermove="pointDay">
          <div v-for="(row, i) in trendRows" :key="row.date" class="trend-day" :class="{ active: i === selected }" aria-hidden="true">
            <div class="bar-stack">
              <span class="bar chat" :style="{ height: row.chatHeight + '%' }" />
              <span class="bar call" :style="{ height: row.callHeight + '%' }" />
            </div>
            <small :style="{ '--tick': (i + .5) * 100 / trendRows.length + '%' }">{{ row.label.slice(-5) }}</small>
          </div>
          <input v-model.number="selected" type="range" aria-label="查看每日消息与调用" :aria-valuetext="current.date + ' 消息 ' + current.chat + ' 调用 ' + current.call" min="0" :max="trendRows.length - 1">
        </div>
      </template>
      <div v-else-if="loaded" class="feedback">近 30 天暂无统计记录</div>
      <div v-else class="feedback"><i class="el-icon-loading" />正在加载统计</div>
    </section>
    <div v-if="loaded" class="ranking-grid">
      <section v-for="panel in rankings" :key="panel.title" class="summary-card ranking-panel">
        <h2>{{ panel.title }}</h2>
        <div v-if="panel.rows.length" class="ranking-list">
          <div v-for="row in panel.rows" :key="row.key" class="ranking-row">
            <span>{{ row.name }}</span>
            <div><i :style="{ width: row.width + '%' }" /></div>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div v-else class="feedback">暂无统计数据</div>
      </section>
    </div>
  </div>
</template>

<script>
const rankingRows = (items, valueKey, identityKey) => {
  const visible = (items || []).slice(0, 8)
  const maximum = Math.max(1, ...visible.map((item) => Number(item[valueKey]) || 0))
  return visible.map((item) => ({
    key: item[identityKey],
    name: item.name || item[identityKey],
    value: item[valueKey],
    width: item[valueKey] ? Math.max(3, Math.round(Number(item[valueKey]) / maximum * 100)) : 0,
  }))
}

export default {
  name: "DashboardAnalytics",
  data: () => ({
    loaded: false, selected: 0,
    error: "",
    trend: { chat: [], call: [], date: [] },
    groups: [],
    plugins: [],
  }),
  computed: {
    current() { return this.trendRows[this.selected] },
    rankings() {
      return [
        { title: "活跃群组", rows: rankingRows(this.groups, "chat_num", "group_id") },
        { title: "热门插件", rows: rankingRows(this.plugins, "count", "module") },
      ]
    },
    trendRows() {
      const { chat, call, date: dates } = this.trend
      const maximum = Math.max(1, ...chat, ...call)
      return dates.map((date, index) => ({
        date,
        label: index % 5 === 0 || index === dates.length - 1 ? date : "",
        chat: chat[index] || 0,
        call: call[index] || 0,
        chatHeight: chat[index] ? Math.max(2, Math.round(chat[index] / maximum * 100)) : 0,
        callHeight: call[index] ? Math.max(2, Math.round(call[index] / maximum * 100)) : 0,
      }))
    },
  },
  mounted() {
    this.load()
  },
  beforeDestroy() { this.controller?.abort() },
  methods: {
    pointDay(event) {
      if (event.pointerType !== "mouse" || event.buttons) return
      const rect = event.currentTarget.getBoundingClientRect()
      const index = Math.floor((event.clientX - rect.left) * this.trendRows.length / rect.width)
      this.selected = Math.max(0, Math.min(index, this.trendRows.length - 1))
    },
    async load() {
      this.controller?.abort()
      const controller = new AbortController()
      this.controller = controller
      this.loaded = false
      this.error = ""
      try {
        const quiet = { suppressErrorToast: true, signal: controller.signal }
        const monthly = { date_type: "month" }
        const [trend, groups, plugins] = await Promise.all([
          this.getRequest(`${this.$root.prefix}/dashboard/get_chat_and_call_month`, null, quiet),
          this.getRequest(`${this.$root.prefix}/main/get_active_group`, monthly, quiet),
          this.getRequest(`${this.$root.prefix}/main/get_hot_plugin`, monthly, quiet),
        ])
        if (controller.signal.aborted) return
        const failed = [trend, groups, plugins].find(result => !result.suc)
        if (failed) throw new Error(failed.info || "统计数据加载失败")
        if (!["date", "chat", "call"].every(key => Array.isArray(trend.data?.[key]) && trend.data[key].length === trend.data.date.length)) throw new Error("趋势数据不完整")
        this.trend = trend.data
        const total = values => values.reduce((sum, value) => sum + value, 0).toLocaleString()
        this.$emit("summary", this.trend.date.length
          ? `消息 ${total(this.trend.chat)} · 调用 ${total(this.trend.call)}`
          : "暂无统计记录")
        this.selected = Math.max(0, this.trend.date.length - 1)
        this.groups = Array.isArray(groups.data) ? groups.data : []
        this.plugins = Array.isArray(plugins.data) ? plugins.data : []
        this.loaded = true
      } catch (error) {
        if (controller.signal.aborted) return
        this.error = error?.response?.data?.detail || error.message || "统计数据加载失败"
      }
    },
  },
}
</script>

<style scoped>
.analytics-wrap { display:grid; gap:var(--gap); grid-template-columns:minmax(0,1fr); }
.trend-panel { --wash:var(--sky); container:trend / inline-size; }
.trend-panel,.ranking-panel { padding:var(--pad); }
header,h2,.panel-title,.feedback { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
header,.panel-title { justify-content:space-between; }
h2 { font-size:1.12em; font-weight:700; margin:0; }
.panel-title,.muted { color:var(--muted); font-size:max(12px,.88em); }
.panel-title { margin:16px 0; }
.legend { display:inline-block; width:8px; height:8px; margin:0 5px 0 12px; }
.legend.chat,.bar.chat { background:var(--rose); }
.legend.call,.bar.call { background:var(--sky); }
.trend-bars { position:relative; display:grid; height:clamp(184px,34cqi,245px); grid-template-columns:repeat(var(--days),minmax(0,1fr)); gap:clamp(1px,.55cqi,4px); }
.trend-bars input { position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:crosshair; }
.trend-bars:focus-within { outline:2px solid var(--palette-focus); outline-offset:3px; }
.trend-day { display:flex; height:100%; min-width:0; flex-direction:column; }
.bar-stack { display:flex; height:calc(100% - 32px); align-items:flex-end; justify-content:center; gap:clamp(1px,.25cqi,2px); border-bottom:1px solid var(--edge); }
.bar { display:block; width:38%; border-radius:5px 5px 1px 1px; max-width:16px; }
.trend-day.active .bar-stack { background:var(--palette-tint); border-bottom:3px solid var(--primary-color); }
.trend-day small { position:absolute; inset:auto auto 0 var(--tick); translate:-50% 0; white-space:nowrap; font-size:max(11px,.73em); color:var(--muted); }
.trend-day:first-child small { left:0; translate:0 0; }
.trend-day:last-of-type small { left:auto; right:0; translate:0 0; }
.ranking-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); }
.ranking-list { display:flex; flex-direction:column; gap:16px; margin-top:18px; }
.ranking-row { display:grid; grid-template-columns:minmax(0,1fr) 1.5fr minmax(50px,auto); gap:10px; align-items:center; font-size:.94em; }
.ranking-row>div { height:6px; overflow:hidden; background:var(--bg-color); border-radius:4px; }
.ranking-row i { display:block; height:100%; background:var(--mint); }
.ranking-panel:last-child .ranking-row i { background:var(--gold); }
.ranking-row strong { text-align:right; font-variant-numeric:tabular-nums; }
.feedback { min-height:120px; justify-content:center; color:var(--muted); }
.feedback.is-error { color:var(--danger-color); }
@container stats (min-width:1320px) {
  .analytics-wrap:has(.ranking-grid) { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@container stats (max-width:630px) {
  .ranking-grid { grid-template-columns:minmax(0,1fr); }
  .ranking-row { grid-template-columns:minmax(0,1.35fr) 1fr auto; }
}
@container trend (max-width:438px) {
  .trend-day:not(:first-child):not(:nth-child(16)):not(:last-of-type) small { display:none; }
}
</style>
