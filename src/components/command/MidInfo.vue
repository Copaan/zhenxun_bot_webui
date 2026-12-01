<template>
  <div ref="midInfo" class="mid-info text-gray-800 p-4 flex flex-col h-full">
    <!-- 消息接收 / 功能调用区域 -->
    <div
      v-for="group in metricGroups"
      :key="group.className"
      ref="metricPanels"
      class="metric-panel p-4 mb-3"
      :class="group.className"
      :style="{
        height: compact ? 'auto' : areaHeight + 'px',
        backgroundColor: 'var(--bg-color-secondary)',
        border: '1px solid var(--border-color-light)',
      }"
    >
      <div class="title-box flex items-center mb-3">
        <p
          class="text-md font-bold flex items-center"
          :style="{ color: 'var(--primary-color)' }"
        >
          {{ group.title }}
        </p>
        <span
          class="text-xs ml-3"
          :style="{ color: 'var(--text-color-secondary)' }"
        >
          今日每 30 秒刷新，其他时段每 5 分钟刷新
        </span>
      </div>

      <div v-if="compact" class="stat-grid">
        <div v-for="(item, key) in progressItems" :key="key" class="stat-cell">
          <p
            class="stat-value"
            :style="{ color: item.color }"
            :title="String(group.counts[key])"
          >
            {{ group.counts[key] }}
          </p>
          <p class="stat-label">{{ item.label }}</p>
        </div>
      </div>

      <div
        v-else
        class="progress-grid"
        :style="{ height: areaHeight - 80 + 'px' }"
      >
        <div
          v-for="(item, key) in progressItems"
          :key="key"
          class="progress-item flex flex-col p-1 justify-center"
        >
          <div
            class="progress-container flex-col w-full flex justify-center items-center"
          >
            <div
              class="progress-container w-full flex justify-center items-center"
            >
              <el-progress
                type="circle"
                :percentage="percentage(group.counts, key)"
                :width="progressWidth"
                :stroke-width="strokeWidth"
                :color="item.color"
                :format="() => String(group.counts[key])"
                :style="{
                  '--progress-font-size': fontSize + 'px',
                  'max-width': '100%',
                }"
              />
            </div>
            <p
              class="text-sm font-medium mt-2 text-center truncate w-full"
              :style="{ color: 'var(--text-color-secondary)' }"
            >
              {{ item.label }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- 图表区域 -->
    <div
      class="metric-panel chart-area p-4"
      ref="chartArea"
      :style="{
        backgroundColor: 'var(--bg-color-secondary)',
        border: '1px solid var(--border-color-light)',
        background:
          'linear-gradient(to bottom right, var(--bg-color), var(--bg-color-hover))',
      }"
    >
      <div
        ref="chart"
        class="chart-canvas w-full"
        :style="{ height: compact ? '240px' : '100%' }"
      ></div>
    </div>
  </div>
</template>

<script>
import { observeViewActivity, chartDisplayOptions, chartAnimation } from "@/utils/view-activity"
import EventBus from "@/utils/event-bus"
import { abbreviateNumber, getCssVar } from "@/utils/template"
import { debounce } from "lodash"

const lineSeries = (name, data, yAxisIndex, color, areaFrom, areaTo) => ({
  name,
  type: "line",
  smooth: true,
  data,
  yAxisIndex,
  lineStyle: { width: 3, color: getCssVar(color) },
  itemStyle: { color: getCssVar(color) },
  areaStyle: {
    color: {
      type: "linear",
      x: 0,
      y: 0,
      x2: 0,
      y2: 1,
      colorStops: [
        { offset: 0, color: getCssVar(areaFrom) },
        { offset: 1, color: getCssVar(areaTo) },
      ],
    },
  },
})

const valueAxis = (name, position) => ({
  type: "value",
  name,
  position,
  axisLine: { lineStyle: { color: getCssVar("--border-color") } },
  axisLabel: { color: getCssVar("--text-color-secondary"), fontSize: 12 },
  splitLine: { lineStyle: { color: getCssVar("--border-color-light") } },
})

export default {
  name: "MidInfo",
  data() {
    return {
      progressWidth: 80,
      strokeWidth: 8,
      fontSize: 14,
      areaHeight: 300,
      compact: window.innerWidth < 768,
      chCnt: { num: 0, day: 0, week: 0, month: 0, year: 0 },
      callCnt: { num: 0, day: 0, week: 0, month: 0, year: 0 },
      progressItems: {
        num: { label: "总数", color: "#f97316" },
        day: { label: "今日", color: "#ec4899" },
        week: { label: "近7天", color: "#a855f7" },
        month: { label: "近30天", color: "#3b82f6" },
        year: { label: "近一年", color: "#10b981" },
      },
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
    this.groupChart = null
    this.hotPluginChart = null
    this._viewActive = true
    this._viewEpoch = 0
    this._requests = new Map()
    this._chartSizes = new Map()
  },
  async mounted() {
    window.addEventListener("resize", this.handleResize)
    this.handleResize()
    if (window.ResizeObserver) {
      this.chartObserver = new ResizeObserver(this.handleResize)
      this.chartObserver.observe(this.$refs.midInfo)
      this.chartObserver.observe(this.$refs.chartArea)
    }
    if (!this.statsBotId) return
    const echarts = await this.$loadEcharts()
    if (this.destroyed || !this.$refs.chart) return
    this.chart = echarts.init(this.$refs.chart, null, chartDisplayOptions())
    this._stopView = observeViewActivity(this.$el, active => {
      this._viewActive = active
      this._viewEpoch += 1
      clearInterval(this.countInterval)
      if (active) {
        this.loadCounts(this.statsBotId, true)
        this.loadMonth(this.statsBotId)
        this.countInterval = setInterval(() => this.loadCounts(this.statsBotId, true, Date.now() - this._lastFull < 300000), 30000)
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
      this.chCnt = this.callCnt = { num: 0, day: 0, week: 0, month: 0, year: 0 }
      this.chatAndCallMonth = {}
      this.renderChart()
      if (this._viewActive && this._stopView && this.statsBotId) {
        this.loadCounts(this.statsBotId, true)
        this.loadMonth(this.statsBotId)
      }
    },
  },
  computed: {
    statsBotId() { const bot = this.$store.state.botInfo; return bot?.storage_bot_id || bot?.self_id },
    /**
     * 消息接收与功能调用两组统计数据
     */
    metricGroups() {
      return [
        { title: "消息接收", className: "message-area", counts: this.chCnt },
        { title: "功能调用", className: "function-area", counts: this.callCnt },
      ]
    },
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
    updateAreaHeight() {
      if (this.$isMobile()) {
        // 移动端使用固定高度
        this.areaHeight = 500
      } else {
        // 桌面端保持原有动态计算逻辑
        const height = window.innerHeight
        this.areaHeight = height * 0.2
        if (height > 1080) {
          this.areaHeight = height * 0.25
        }
        if (height > 1440) {
          this.areaHeight = height * 0.3
        }
        // 确保最小高度
        this.areaHeight = Math.max(this.areaHeight, 200)
      }
    },

    /** 按统计卡片可用空间调整圆环和紧凑布局，并刷新图表尺寸。 */
    handleResize() {
      if (this.destroyed) return
      const panel = this.$refs.metricPanels?.[0]
      const style = panel && window.getComputedStyle(panel)
      const width = panel ? panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) : 0
      const compact = window.innerWidth < 768 || width < 340
      if (compact !== this.compact) {
        this.compact = compact
        this.renderChart()
      }

      this.updateAreaHeight()
      this.progressWidth = Math.max(40, Math.min(120, this.areaHeight - 120, Math.floor((width - 48) / 5) - 8))
      this.strokeWidth = Math.max(6, Math.min(12, Math.round(this.progressWidth / 10)))
      this.fontSize = Math.max(10, Math.min(18, Math.round(this.progressWidth / 6)))

      this.$nextTick(() => {
        if (!this.destroyed && this.chart) this.resizeChart("chart")
      })
    },
    percentage(counts, key) {
      if (!counts.num) return 0
      return Math.min(100, (counts[key] / counts.num) * 100)
    },
    async loadMonth(botId) {
      if (!botId || !this._viewActive || this._requests.has("loadMonth")) return
      const epoch = this._viewEpoch
      this._requests.set("loadMonth", true)
      const loading = this.getLoading(".chart-area")
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/dashboard/get_chat_and_call_month`, { bot_id: botId }).catch(() => null)
        if (this.destroyed || epoch !== this._viewEpoch || !resp) return
        if (!resp.suc) this.$message.error(resp.info)
        else if (resp.warning) this.$message.warning(resp.warning)
        else {
          this.chatAndCallMonth = resp.data
          this.renderChart()
        }
      } finally {
        this._requests.delete("loadMonth")
        if (!this.destroyed && this._viewActive && epoch !== this._viewEpoch) this.loadMonth(this.statsBotId)
        loading.close()
      }
    },
    async loadCounts(botId, silent = false, todayOnly = false) {
      if (!botId || !this._viewActive || this._requests.has("loadCounts")) return
      const epoch = this._viewEpoch
      this._requests.set("loadCounts", true)
      const loadings = silent ? [] : [this.getLoading(".message-area"), this.getLoading(".function-area")]
      try {
        let resp = await this.getRequest(`${this.$root.prefix}/main/${todayOnly ? "today_counts" : "get_chat_and_call_count"}`, { bot_id: botId }, { suppressErrorToast: silent }).catch(() => null)
        if (this.destroyed || epoch !== this._viewEpoch || !resp) return
        if (resp.suc && !resp.warning) {
          if (todayOnly && resp.data.day === this._statsDay) {
            this.chCnt = { ...this.chCnt, day: resp.data.chat }
            this.callCnt = { ...this.callCnt, day: resp.data.call }
            return
          }
          if (todayOnly) {
            resp = await this.getRequest(`${this.$root.prefix}/main/get_chat_and_call_count`, { bot_id: botId }, { suppressErrorToast: true }).catch(() => null)
            if (this.destroyed || epoch !== this._viewEpoch || !resp?.suc || resp.warning) return
          }
          this._lastFull = Date.now()
          this._statsDay = resp.data.stats_day
          this.chCnt = resp.data.chat
          this.callCnt = resp.data.call
        } else if (!silent) {
          this.$message[resp.suc ? "warning" : "error"](resp.warning || resp.info)
        }
      } finally {
        this._requests.delete("loadCounts")
        loadings.forEach((item) => item.close())
        if (!this.destroyed && this._viewActive && epoch !== this._viewEpoch) this.loadCounts(this.statsBotId, true)
      }
    },
    chartOption() {
      const textStyle = { color: getCssVar("--text-color"), fontSize: 14 }
      const option = {
        animation: chartAnimation(),
        title: { text: "近30天消息/调用统计", textStyle: { color: getCssVar("--primary-color"), fontSize: 16 } },
        tooltip: {
          trigger: "axis",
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
          lineSeries("消息统计", this.chatAndCallMonth.chat || [], 0, "--primary-color", "--primary-color-light", "--el-fill-color-light"),
          lineSeries("调用统计", this.chatAndCallMonth.call || [], 1, "--primary-color-light", "--el-fill-color", "--el-fill-color-lighter"),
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
  background-color: var(--bg-color);
}

.metric-panel {
  border: 1px solid var(--border-color-light);
  border-radius: 8px;
  background: var(--bg-color-secondary);
}

.message-area,
.function-area {
  transition: height 0.3s ease, font-size 0.3s ease;
}

.chart-area {
  flex: 1 1 0;
  min-height: 180px;
}

@media (max-width: 1024px) {
  .chart-area {
    flex: none;
    height: 320px;
  }
}

@media (max-width: 767px) {
  .chart-area {
    height: auto;
    min-height: 0;
  }
}

.title-box {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
}

.text-md {
  font-size: 1rem;
  line-height: 1.5;
}

.text-sm {
  font-size: 0.875rem;
  line-height: 1.5;
}

.text-xs {
  font-size: 0.75rem;
  line-height: 1.5;
}

.progress-container {
  display: flex;
  min-width: 0;
  justify-content: center;
  align-items: center;
}

.progress-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.progress-item { min-width: 0; }

.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.stat-cell {
  min-width: 0;
  padding: 8px 4px;
  text-align: center;
  border: 1px solid var(--border-color-light);
  border-radius: 6px;
  background: var(--bg-color);
}

.stat-value {
  overflow: hidden;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat-label {
  margin-top: 2px;
  color: var(--text-color-secondary);
  font-size: 12px;
  line-height: 1.4;
}

/* 移动端响应式样式 */
@media (max-width: 767px) {
  .mid-info {
    height: auto;
    padding: 0;
  }

  .metric-panel {
    padding: 12px;
  }

  .title-box {
    margin-bottom: 8px;
  }
}

/* 平板响应式样式 */
@media (max-width: 1024px) and (min-width: 768px) {
  .message-area,
  .function-area {
    padding: 12px;
  }
}

/* 自定义滚动条 */
.mid-info::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.mid-info::-webkit-scrollbar-thumb {
  background-color: var(--scrollbar-thumb-color);
  border-radius: 9999px;
}

.mid-info::-webkit-scrollbar-track {
  background-color: var(--bg-color);
}

/* 打印样式 */
@media print {
  .mid-info {
    background-color: white !important;
  }

  .message-area,
  .function-area,
  .chart-area {
    border: 1px solid var(--border-color) !important;
    box-shadow: none !important;
  }
}
</style>
