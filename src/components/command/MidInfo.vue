<template>
  <div ref="midInfo" class="mid-info">
    <table class="stat-grid" aria-label="消息与功能调用统计">
      <thead>
        <tr><th scope="col">时间</th><th scope="col">消息接收</th><th scope="col">功能调用</th></tr>
      </thead>
      <tbody>
        <tr v-for="(label, key) in periods" :key="key" :class="{ today: key === 'day' }">
          <th scope="row">{{ label }}</th>
          <td>{{ count(chCnt[key]) }}</td>
          <td>{{ count(callCnt[key]) }}</td>
        </tr>
      </tbody>
    </table>
    <small v-if="countsError" role="status">{{ countsError }}</small>
    <div ref="chartArea" class="chart-area">
      <div ref="chart" class="chart-canvas"></div>
    </div>
  </div>
</template>

<script>
import { observeViewActivity, chartDisplayOptions, chartAnimation } from "@/utils/view-activity"
import EventBus from "@/utils/event-bus"
import { abbreviateNumber, getCssVar } from "@/utils/template"
import { debounce } from "lodash"

const lineSeries = (name, data, yAxisIndex, color) => ({
  name,
  type: "line",
  smooth: true,
  data,
  yAxisIndex,
  lineStyle: { width: 3, color: getCssVar(color) },
  itemStyle: { color: getCssVar(color) },
  areaStyle: {
    opacity:0.18,
    color: {
      type: "linear",
      x: 0,
      y: 0,
      x2: 0,
      y2: 1,
      colorStops: [
        { offset: 0, color: getCssVar(color) },
        { offset: 1, color: getCssVar("--bg-color-secondary") },
      ],
    },
  },
})

const valueAxis = (name, position) => ({
  type: "value",
  name,
  position,
  nameTextStyle: { color: getCssVar("--text-color-secondary") },
  axisLine: { lineStyle: { color: getCssVar("--border-color") } },
  axisLabel: { color: getCssVar("--text-color-secondary"), fontSize: 12 },
  splitLine: { lineStyle: { color: getCssVar("--border-color-light") } },
})

export default {
  name: "MidInfo",
  data() {
    return {
      compact: false,
      chCnt: {},
      callCnt: {},
      countsError: "",
      periods: { day: "今日", week: "近 7 天", month: "近 30 天", year: "近一年", num: "累计" },
      countInterval: null,
      destroyed: false,
      sidebarResizeHandler: null,
      themeChangeHandler: null,
      chatAndCallMonth: {},
    }
  },
  created() {
    this.chart = null
    this.chartObserver = null
    this._viewActive = false
    this._viewEpoch = 0
    this._requests = new Map()
    this._chartSizes = new Map()
  },
  async mounted() {
    window.addEventListener("resize", this.handleResize)
    this.handleResize()
    if (window.ResizeObserver) {
      this.chartObserver = new ResizeObserver(() => {
        if (this._resizeFrame != null) return
        this._resizeFrame = window.requestAnimationFrame(() => {
          this._resizeFrame = null
          this.handleResize()
        })
      })
      this.chartObserver.observe(this.$refs.midInfo)
      this.chartObserver.observe(this.$refs.chartArea)
    }
    if (!this.statsBotId) return
    const echarts = await this.$loadEcharts()
    if (this.destroyed || !this.$refs.chart) return
    this.chart = echarts.init(this.$refs.chart, null, chartDisplayOptions())
    this._stopView = observeViewActivity(this.$el, (active, refresh) => {
      this._viewActive = active
      clearInterval(this.countInterval)
      if (active) {
        if (refresh) this._viewEpoch += 1
        if (refresh || !this._lastCount || Date.now() - this._lastCount >= 30000) this.loadCounts(this.statsBotId)
        if (refresh || !this._lastMonth || Date.now() - this._lastMonth >= 300000) this.loadMonth(this.statsBotId)
        this.countInterval = setInterval(() => this.loadCounts(this.statsBotId, Date.now() - this._lastFull < 300000), 30000)
        this.handleResize()
      }
    })
    this.handleResize()
    this.renderChart()
    this.sidebarResizeHandler = debounce(this.handleResize, 200)
    this.themeChangeHandler = debounce(this.renderChart, 200)
    EventBus.$on("sidebar-aside", this.sidebarResizeHandler)
    EventBus.$on("change-theme", this.themeChangeHandler)
  },
  watch: {
    statsBotId() {
      this._viewEpoch += 1
      this._lastFull = 0
      this._lastCount = this._lastMonth = 0
      this._statsDay = null
      this.chCnt = {}
      this.callCnt = {}
      this.countsError = ""
      this.chatAndCallMonth = {}
      this.renderChart()
      if (this._viewActive && this._stopView && this.statsBotId) {
        this.loadCounts(this.statsBotId)
        this.loadMonth(this.statsBotId)
      }
    },
  },
  computed: {
    statsBotId() { const bot = this.$store.state.botInfo; return bot?.storage_bot_id || bot?.self_id },
  },
  beforeDestroy() {
    this._viewEpoch += 1
    this._stopView?.()
    window.cancelAnimationFrame(this._resizeFrame)
    this.destroyed = true
    clearInterval(this.countInterval)
    window.removeEventListener("resize", this.handleResize)
    this.chartObserver?.disconnect()
    this.chartObserver = null
    if (this.sidebarResizeHandler) {
      EventBus.$off("sidebar-aside", this.sidebarResizeHandler)
      this.sidebarResizeHandler.cancel()
    }
    if (this.themeChangeHandler) {
      EventBus.$off("change-theme", this.themeChangeHandler)
      this.themeChangeHandler.cancel()
    }
    this.chart?.dispose()
    this.chart = null
  },
  methods: {
    resizeChart(name) {
      if (this.destroyed || !this._viewActive) return
      const element = this.$refs[name]
      if (!element) return
      const size = element.clientWidth + ":" + element.clientHeight
      if (size === this._chartSizes.get(name)) return
      this._chartSizes.set(name, size)
      this[name]?.resize()
    },
    /** 按趋势图实际宽度设置坐标和图例。 */
    handleResize() {
      if (this.destroyed) return
      const width = this.$refs.chart?.clientWidth
      if (!width) return
      const compact = width < 440
      if (compact !== this.compact) {
        this.compact = compact
        this.renderChart()
      } else {
        this.resizeChart("chart")
      }
    },
    count(value) { return Number.isFinite(value) ? value.toLocaleString() : "—" },
    async loadMonth(botId) {
      if (!botId || !this._viewActive || this._requests.has("loadMonth")) return
      const epoch = this._viewEpoch
      this._requests.set("loadMonth", true)
      const loading = this.getLoading(".chart-area")
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/dashboard/get_chat_and_call_month`, { bot_id: botId }).catch(() => null)
        if (this.destroyed || !this._viewActive || epoch !== this._viewEpoch || !resp) return
        if (!resp.suc) this.$message.error(resp.info)
        else if (resp.warning) this.$message.warning(resp.warning)
        else {
          this.chatAndCallMonth = resp.data
          this._lastMonth = Date.now()
          this.renderChart()
        }
      } finally {
        this._requests.delete("loadMonth")
        if (!this.destroyed && this._viewActive && epoch !== this._viewEpoch) this.loadMonth(this.statsBotId)
        loading.close()
      }
    },
    async loadCounts(botId, todayOnly = false) {
      if (!botId || !this._viewActive || this._requests.has("loadCounts")) return
      const epoch = this._viewEpoch
      this._requests.set("loadCounts", true)
      const current = () => !this.destroyed && this._viewActive && epoch === this._viewEpoch
      const read = path => this.getRequest(`${this.$root.prefix}/main/${path}`, { bot_id: botId }, { suppressErrorToast: true })
      try {
        if (todayOnly) {
          const resp = await read("today_counts")
          if (!current()) return
          if (!resp.suc || resp.warning) throw new Error()
          if (resp.data.day === this._statsDay) {
            this._lastCount = Date.now()
            this.chCnt = { ...this.chCnt, day: resp.data.chat }
            this.callCnt = { ...this.callCnt, day: resp.data.call }
            this.countsError = ""
            return
          }
        }
        const resp = await read("get_chat_and_call_count")
        if (!current()) return
        if (!resp.suc || resp.warning || !resp.data?.chat || !resp.data.call) throw new Error()
        this._lastFull = this._lastCount = Date.now()
        this._statsDay = resp.data.stats_day
        this.chCnt = resp.data.chat
        this.callCnt = resp.data.call
        this.countsError = ""
      } catch {
        if (current()) this.countsError = this._statsDay ? "统计更新失败，显示上次结果" : "统计暂不可用"
      } finally {
        this._requests.delete("loadCounts")
        if (!this.destroyed && this._viewActive && epoch !== this._viewEpoch) this.loadCounts(this.statsBotId)
      }
    },
    chartOption() {
      const textStyle = { color: getCssVar("--text-color"), fontSize: 14 }
      const option = {
        animation: chartAnimation(),
        title: { text: "近 30 天趋势", textStyle: { color: getCssVar("--text-color"), fontSize: 16 } },
        tooltip: {
          trigger: "axis",
          confine: true,
          backgroundColor: getCssVar("--el-bg-color-overlay"),
          borderColor: getCssVar("--border-color-light"),
          borderWidth: 1,
          textStyle,
        },
        legend: { data: ["消息统计", "调用统计"], top: 30, textStyle },
        grid: { top: 86, left: "3%", right: "4%", bottom: "3%", containLabel: true, backgroundColor: getCssVar("--bg-color-secondary") },
        toolbox: {
          feature: { saveAsImage: { title: "保存图片", pixelRatio: 2 } },
          iconStyle: { borderColor: getCssVar("--primary-color-light") },
        },
        xAxis: {
          type: "category",
          boundaryGap: false,
          data: this.chatAndCallMonth.date || [],
          axisLine: { lineStyle: { color: getCssVar("--border-color") } },
          axisLabel: { color: getCssVar("--text-color-secondary"), fontSize: 12 },
        },
        yAxis: [valueAxis("消息统计"), valueAxis("调用统计", "right")],
        series: [
          lineSeries("消息统计", this.chatAndCallMonth.chat || [], 0, "--primary-color"),
          lineSeries("调用统计", this.chatAndCallMonth.call || [], 1, "--success-color"),
        ],
      }
      return this.compact ? this.compactChartOption(option) : option
    },
    /**
     * 将趋势图配置调整为移动端紧凑布局：图例置底，隐藏纵轴名称，缩小字号并缩写纵轴刻度
     *
     * @param {Object} option 桌面端图表配置
     * @returns {Object} 移动端图表配置
     */
    compactChartOption(option) {
      const textStyle = { ...option.legend.textStyle, fontSize: 12 }
      option.title.textStyle.fontSize = 14
      option.tooltip.textStyle = textStyle
      option.legend = { ...option.legend, top: 'auto', bottom: 0, itemWidth: 16, itemHeight: 8, textStyle }
      option.grid = { ...option.grid, top: 44, left: 0, right: 0, bottom: 28 }
      option.toolbox.itemSize = 12
      option.xAxis.axisLabel.fontSize = 10
      option.yAxis.forEach((axis) => {
        axis.splitNumber = 3
        axis.name = ""
        axis.axisLabel = { ...axis.axisLabel, fontSize: 10, formatter: abbreviateNumber }
      })
      return option
    },
    renderChart() {
      if (this.destroyed || !this.chart) return
      this.chart.setOption(this.chartOption(), true)
      this.$nextTick(() => {
        if (!this.destroyed && this.chart) this.resizeChart("chart")
      })
    },
  },
}
</script>

<style scoped>
.mid-info {
  display:flex;
  flex-direction:column;
  gap:16px;
  padding:clamp(12px,1.4cqi,24px);
  color:var(--text-color);
}
.stat-grid {
  width:100%;
  border-collapse:separate;
  border-spacing:0;
  table-layout:fixed;
  font-size:14px;
  font-variant-numeric:tabular-nums;
}
.stat-grid th,.stat-grid td {
  text-align:right;
  overflow-wrap:anywhere;
  padding:10px 6px;
  border-bottom:1px solid var(--border-color-light);
}
.stat-grid th:first-child { width:27%; text-align:left; }
.stat-grid th { font-size:13px; font-weight:500; color:var(--text-color-secondary); }
.stat-grid thead th { border:0; }
.stat-grid td { font-weight:650; }
.today { background:color-mix(in srgb,var(--primary-color) 8%,var(--palette-paper)); }
.today th,.today td { border:0; color:var(--primary-color); font-weight:700; }
.today th { border-radius:12px 0 0 12px; }
.today td:last-child { border-radius:0 12px 12px 0; }
.mid-info small { color:var(--warning-color); }
.chart-area { flex:1 1 auto; min-height:250px; position:relative; }
.chart-canvas { position:absolute; inset:0; overflow:hidden; }
@media (max-height:720px) {
  .mid-info { padding:12px; gap:8px; }
  .stat-grid th,.stat-grid td { padding-block:6px; }
  .chart-area { min-height:210px; }
}
@container workspace (max-width:1020px) {
  .mid-info { height:auto; }
  .chart-area { height:clamp(250px,38cqi,340px); }
}
</style>
