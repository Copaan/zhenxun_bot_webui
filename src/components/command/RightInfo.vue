<template>
  <div class="right-info">
    <dl class="base-info">
      <div><dt>累计登录</dt><dd>{{ botInfo.connect_count ?? "—" }}</dd></div>
      <div><dt>连接时长</dt><dd>{{ connectTime || "—" }}</dd></div>
      <div><dt>连接日期</dt><dd>{{ botInfo.connect_date || "—" }}</dd></div>
    </dl>
    <div class="chart-area">
      <section v-for="panel in rankings" :key="panel.url" :class="panel.name" class="chart-container">
        <h2>{{ panel.title }}</h2>
        <div class="time-filters" role="group" :aria-label="panel.title + '时段'">
          <button
            v-for="(label, value) in periods" :key="value" type="button" class="time-filter"
            :aria-pressed="panel.period === value" @click="selectPeriod(panel, value)"
          >{{ label }}</button>
        </div>
        <div v-show="panel.data.length" ref="canvases" class="chart-canvas" role="img" :aria-label="panel.title + '：' + panel.data.map(item => item.name + ' ' + item.value).join('，')"></div>
        <p v-if="panel.note || !panel.data.length" class="rank-note" role="status">{{ panel.note || '该时段暂无数据' }}</p>
      </section>
    </div>
  </div>
</template>

<script>
import { observeViewActivity, chartDisplayOptions, chartAnimation } from "@/utils/view-activity"
import { abbreviateNumber, getChartOption } from "@/utils/template"
import EventBus from "@/utils/event-bus"

const REFRESH_MS = 25000

export default {
  name: "RightInfo",
  data() {
    return {
      botInfo: this.$store.state.botInfo || {},
      connectTime: "",
      periods: { all: "全部", day: "今日", week: "近7天", month: "近30天", year: "近一年" },
      rankings: [
        { name: "active-group", title: "活跃群组", url: "get_active_group", axis: "群组", count: "chat_num" },
        { name: "hot-plugin", title: "热门插件", url: "get_hot_plugin", axis: "插件", count: "count" },
      ].map(panel => ({ ...panel, period: "all", data: [], note: "正在读取…", loadedAt: 0 })),
    }
  },
  mounted() {
    if (!this.botInfo.self_id) return
    this._requests = new Set()
    this._charts = new Map()
    this._epoch = 0
    this._observer = new ResizeObserver(this.scheduleResize)
    this.$refs.canvases.forEach(element => this._observer.observe(element))
    this._stopView = observeViewActivity(this.$el, (active, refresh) => {
      this._active = active
      clearInterval(this._clock)
      clearInterval(this._timer)
      if (!active) return
      if (refresh) ++this._epoch
      if (this.botInfo.connect_time) {
        this.updateConnectTime()
        this._clock = setInterval(this.updateConnectTime, 1000)
      }
      for (const panel of this.rankings) {
        if (refresh || Date.now() - panel.loadedAt >= REFRESH_MS) this.loadRanking(panel)
      }
      this._timer = setInterval(() => this.rankings.forEach(panel => this.loadRanking(panel)), REFRESH_MS)
      this.scheduleResize()
    })
    EventBus.$on("change-theme", this.renderCharts)
  },
  beforeDestroy() {
    this._active = false
    this._stopView?.()
    clearInterval(this._timer)
    clearInterval(this._clock)
    this._observer?.disconnect()
    cancelAnimationFrame(this._frame)
    EventBus.$off("change-theme", this.renderCharts)
    this._charts?.forEach(chart => chart.dispose())
  },
  methods: {
    updateConnectTime() {
      const seconds = Math.max(0, Math.floor(Date.now() / 1000) - this.botInfo.connect_time)
      this.connectTime = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, "0")).join(":")
    },
    selectPeriod(panel, period) {
      if (panel.period === period && !panel.note) return
      panel.period = period
      panel.data = []
      panel.loadedAt = 0
      panel.note = "正在读取…"
      this.loadRanking(panel)
    },
    /** 按榜单与时段复用在途读取，仅展示当前选中的结果。 */
    async loadRanking(panel) {
      if (!this._active) return
      const botId = this.botInfo.storage_bot_id || this.botInfo.self_id
      const epoch = this._epoch
      const { period, url } = panel
      const key = [epoch, botId, url, period].join(":")
      if (this._requests.has(key)) return
      this._requests.add(key)
      const current = () => this._active && epoch === this._epoch && period === panel.period
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/main/${url}`, {
          date_type: period === "all" ? null : period,
          bot_id: botId,
        }, { suppressErrorToast: true })
        if (!current()) return
        if (!resp.suc || resp.warning || !Array.isArray(resp.data)) throw new Error()
        panel.data = resp.data.map(row => ({ name: String(row.name || row.group_id || "—"), value: row[panel.count] }))
        panel.loadedAt = Date.now()
        panel.note = ""
        await this.$nextTick()
        if (current()) await this.renderChart(panel)
      } catch {
        if (current()) panel.note = panel.data.length ? "更新失败，显示上次结果" : "榜单暂不可用"
      } finally {
        this._requests.delete(key)
      }
    },
    scheduleResize() {
      cancelAnimationFrame(this._frame)
      this._frame = requestAnimationFrame(() => this.renderCharts())
    },
    renderCharts() {
      this.rankings.forEach(panel => this.renderChart(panel))
    },
    async renderChart(panel) {
      if (!this._active || !panel.data.length) return
      const el = this.$refs.canvases[this.rankings.indexOf(panel)]
      if (!el?.clientWidth || !el.clientHeight) return
      let chart = this._charts.get(panel)
      if (!chart) {
        const echarts = await this.$loadEcharts()
        if (!this._active || !el.clientWidth || !panel.data.length || this._charts.has(panel)) return
        chart = echarts.init(el, null, chartDisplayOptions())
        this._charts.set(panel, chart)
      }
      if (chart.getWidth() !== el.clientWidth || chart.getHeight() !== el.clientHeight) chart.resize()
      const option = getChartOption()
      option.animation = chartAnimation()
      option.xAxis.name = panel.axis
      option.xAxis.data = panel.data.map(item => item.name)
      option.series[0].data = panel.data
      if (el.clientWidth < 360) {
        option.grid = { top: 24, bottom: 4, left: 4, right: 8, containLabel: true }
        option.xAxis.name = ""
        option.xAxis.axisLabel.rotate = 40
        option.xAxis.axisLabel.fontSize = 11
        option.xAxis.axisLabel.formatter = value => value.length > 4 ? value.slice(0, 4) + "…" : value
        option.yAxis.splitNumber = 3
        option.yAxis.axisLabel.fontSize = 11
        option.yAxis.axisLabel.formatter = abbreviateNumber
        option.series[0].label.show = false
      }
      // 保留悬浮提示实例，尺寸变化时只替换会随断点改变的坐标、网格与数据。
      chart.setOption(option, { replaceMerge: ["grid", "xAxis", "yAxis", "series"] })
    },
  },
}
</script>

<style scoped>
.right-info {
  display:flex;
  flex-direction:column;
  min-height:100%;
  padding:clamp(12px,1.4cqi,24px);
  gap:16px;
  color:var(--text-color);
  container:rankings / inline-size;
}
.base-info { display:grid; gap:10px; }
.base-info > div { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.base-info dt { flex:none; color:var(--text-color-secondary); font-size:13px; }
.base-info dd { font-size:14px; font-weight:650; text-align:right; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
.chart-area { flex:1; display:grid; gap:16px; grid-template-columns:minmax(0,1fr); }
.chart-container { display:flex; flex-direction:column; border-top:1px solid var(--border-color); padding-top:14px; }
.chart-container h2 { font-size:16px; }
.time-filters { display:flex; gap:4px; flex-wrap:wrap; margin:10px 0; }
.time-filter {
  flex:1 0 auto; min-height:32px; padding:3px 4px; font-size:12px; border-radius:10px;
  color:var(--text-color-secondary); background:var(--bg-color);
}
.time-filter:hover { color:var(--primary-color); }
.time-filter[aria-pressed="true"] { color:var(--palette-on-stamp); background:var(--palette-stamp); }
.chart-canvas { flex:1; min-width:0; min-height:164px; overflow:hidden; }
.rank-note { text-align:center; margin:auto; color:var(--text-color-secondary); padding:18px 0; font-size:13px; }
@container rankings (min-width:560px) {
  .chart-area { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .chart-canvas { min-height:240px; }
}
@media (pointer:coarse), (max-width:699px) {
  .time-filter { min-height:44px; min-width:44px; }
}
</style>
