<template>
  <div class="runtime-page">
    <div class="dashboard-board">
      <div class="dashboard-lead" :class="{ pending: !overview && loadError }">
        <section class="runtime-hero" :class="'is-' + overallStatus">
          <div class="hero-lead">
            <div class="hero-copy">
              <div v-if="overview" class="hero-presence">
                <strong v-if="primaryIssue"><i class="el-icon-warning-outline" />{{ primaryIssue.severity === 'critical' ? '需要处理' : '需要留意' }}</strong>
                <strong v-else-if="showOnline"><i class="el-icon-circle-check" />{{ overview.protocols.connection_count }} 个机器人在线</strong>
                <span>{{ updatedAt }}</span>
              </div>
              <h1 aria-live="polite" :class="{ 'dynamic-title': overallTitle.length > 9 || (!!primaryIssue && primaryIssue.code !== 'protocol_not_connected') }">{{ overallTitle }}</h1>
              <p v-if="primaryIssue && !simpleIssue && primaryIssue.detail" class="hero-detail">{{ primaryIssue.detail }}</p>
              <div v-if="overview || loadError" class="hero-actions">
                <button v-if="primaryAction" type="button" class="hero-primary" @click="goTo(primaryAction.route)">{{ primaryAction.label }} <i class="el-icon-right" /></button>
                <button type="button" :class="primaryAction ? 'recheck' : 'hero-primary'" :disabled="refreshing" aria-label="重新检查" @click="loadOverview(true)">
                  <i v-if="refreshing" class="el-icon-loading" /><palette-icon v-else name="refresh" :size="18" /><span>{{ refreshing ? '检查中' : '重新检查' }}</span>
                </button>
              </div>
            </div>
            <template v-if="overallStatus === 'ok' || overallStatus === 'loading'">
              <div class="portrait" aria-hidden="true"><img :src="mahiroArt" width="828" height="676" alt="" fetchpriority="high"></div>
              <palette-icon class="spark" name="ai" :size="34" />
            </template>
            <img v-else :src="waitingArt" class="waiting-sticker" width="236" height="234" alt="">
          </div>
        </section>
        <section v-if="overview" class="daily-grid summary-card" aria-label="今日概况">
          <div v-for="item in readings" :key="item.icon" :class="item.color">
            <span><palette-icon :name="item.icon" />{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
          </div>
          <small v-if="metricsReadAt && countsCurrent" :class="{ stale: metricsFailed }" role="status">
            {{ metricsFailed ? '统计刷新失败，保留 ' : '统计更新于 ' }}{{ timeLabel(metricsReadAt) }}{{ metricsFailed ? ' 的数据' : '' }}
          </small>
          <small v-else-if="metricsSettled" class="stale" role="status">今日统计暂不可用</small>
        </section>
        <div v-else-if="!loadError" class="daily-grid summary-card placeholders" aria-hidden="true">
          <div v-for="n in 4" :key="n"><span /><strong /></div>
        </div>
      </div>
      <div v-if="loadError" class="inline-error" role="alert"><palette-icon name="warn" />{{ loadError }}{{ overview ? " · 服务与连接显示上次结果" : "" }}</div>
      <template v-if="overview">
        <section v-if="otherIssues.length" class="summary-card desk-card todo-card">
          <header><h2><palette-icon name="warn" />待办</h2><span class="muted">{{ otherIssues.length }} 项</span></header>
          <article v-for="issue in visibleIssues" :key="issue.code" class="issue-row desk-row">
            <i :class="issue.severity === 'critical' ? 'el-icon-circle-close' : 'el-icon-warning-outline'" />
            <div><strong>{{ issue.title }}</strong><small>{{ issue.detail }}</small></div>
            <el-button v-if="canOpen(issue.action_route)" type="text" @click="goTo(issue.action_route)">{{ issue.action_label }}</el-button>
          </article>
          <el-button v-if="otherIssues.length > 3" type="text" :aria-expanded="String(issuesExpanded)" @click="issuesExpanded = !issuesExpanded">
            {{ issuesExpanded ? '收起' : '其余 ' + (otherIssues.length - 3) + ' 项' }}
          </el-button>
        </section>
        <div class="runtime-grid" :class="{ 'services-only': !shortcuts.length && !overview.bots.length }">
          <nav v-if="shortcuts.length" class="shortcuts summary-card desk-card" aria-label="常用操作">
            <header><h2><palette-icon name="arrow" class="rose" />常用操作</h2></header>
            <div class="shortcut-links">
              <button v-for="item in shortcuts" :key="item.route" :class="['shortcut',item.color]" type="button" @click="goTo(item.route)">
                <palette-icon :name="item.icon" /><span>{{ item.name }}</span><i class="el-icon-arrow-right" />
              </button>
            </div>
          </nav>
          <section class="summary-card desk-card services">
            <header>
              <h2><palette-icon name="sys" class="sky" />服务状态</h2>
              <span class="muted">{{ loadError ? '上次检查' : serviceSummary }}</span>
            </header>
            <div v-for="service in services" :key="service.key" class="service-item desk-row" :class="'is-' + (loadError ? 'unknown' : service.status)">
              <strong>{{ service.label }}</strong>
              <small>{{ service.meta }}</small>
              <span class="service-val"><i :class="loadError || service.status === 'unknown' ? 'el-icon-question' : service.status === 'ok' ? 'el-icon-circle-check' : 'el-icon-warning-outline'" />{{ service.detail }}</span>
              <small v-if="service.note" class="service-note">{{ service.note }}</small>
            </div>
          </section>
          <section v-if="overview.bots.length" class="summary-card desk-card robot-card">
            <header><h2><palette-icon name="bot" class="mint" />机器人</h2><span class="muted">{{ loadError ? "上次检查" : overview.bots.length + " 个在线" }}</span></header>
            <div class="bot-list">
              <article v-for="bot in overview.bots" :key="bot.platform + ':' + bot.self_id" class="bot-row">
                <el-avatar :src="bot.ava_url || botIdentity(bot).ava_url || ''" :size="40" class="runtime-bot-avatar">{{ platformMark(bot) }}</el-avatar>
                <div><strong>{{ bot.nickname || botIdentity(bot).nickname || '昵称暂未获取' }}</strong><span>{{ bot.self_id }} · {{ platformName(bot) }}</span></div>
                <span class="muted">{{ connectionDuration(bot.connect_seconds) }}</span>
              </article>
            </div>
          </section>
          <section v-if="showGettingStarted" class="summary-card desk-card getting-started">
            <header><h2><palette-icon name="book" class="gold" />初始设置</h2><button type="button" class="muted" @click="hideGettingStarted">不再显示</button></header>
            <div v-for="item in gettingStarted" :key="item.key" class="start-row desk-row">
              <strong>{{ item.title }}</strong><small>{{ item.detail }}</small>
              <button v-if="item.action" type="button" @click="goTo(item.route)">{{ item.action }} <i class="el-icon-arrow-right" /></button>
            </div>
            <div v-if="menuAvailable('/ai/chat')" class="start-row desk-row"><strong>聊天人设</strong><small /><button type="button" @click="goTo('/ai/chat?tab=persona')">去设置 <i class="el-icon-arrow-right" /></button></div>
          </section>
        </div>

        <div class="dashboard-bottom" :class="{ both: analyticsVisible && detailsOpen }">
          <button type="button" class="summary-card details-toggle" aria-controls="monthly-stats" :aria-expanded="String(analyticsVisible)" @click="toggleSection('analyticsVisible', $event)">
            <strong><palette-icon name="chart" class="sky" />近 30 天统计</strong>
            <span v-if="trendSummary" class="muted">{{ trendSummary }}</span>
            <small>{{ analyticsVisible ? '收起' : '展开' }} <i :class="analyticsVisible ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" /></small>
          </button>
          <div v-show="analyticsVisible" id="monthly-stats" class="stats-expanded">
            <dashboard-analytics v-if="analyticsMounted" @summary="trendSummary = $event" />
          </div>
          <button type="button" class="summary-card details-toggle runtime-toggle" aria-controls="runtime-info" :aria-expanded="String(detailsOpen)" @click="toggleSection('detailsOpen', $event)">
            <strong><palette-icon name="log" class="lilac" />运行详情与实时日志</strong>
            <small>{{ detailsOpen ? '收起' : '展开' }} <i :class="detailsOpen ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" /></small>
          </button>
          <div v-if="detailsOpen" id="runtime-info" class="runtime-expanded summary-card">
            <dashboard-runtime-details :overview="overview" />
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"
import { isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import { capability, checkLabel, replyName } from "@/utils/reply-status"
import { paletteAsset } from "@/utils/workspaces"
const DashboardAnalytics = () =>
  import("@/components/dashboard/DashboardAnalytics.vue")
const DashboardRuntimeDetails = () =>
  import("@/components/dashboard/DashboardRuntimeDetails.vue")
const GETTING_STARTED_KEY = "zhenxunGettingStartedHidden"
const RUNTIME_TITLES = { ok: "真寻运行正常", warning: "有事项需要留意", critical: "有核心服务需要处理" }
const count = value => Number.isSafeInteger(value) && value >= 0

function validOverview(data) {
  return data && typeof data.overall_status === "string" && Object.hasOwn(RUNTIME_TITLES, data.overall_status) &&
    typeof data.generated_at === "string" && Number.isFinite(Date.parse(data.generated_at)) &&
    count(data.process?.uptime_seconds) && count(data.protocols?.connection_count) &&
    [data.database, data.cache, data.websocket].every(item => item && Object.hasOwn(RUNTIME_TITLES, item.status)) &&
    Array.isArray(data.bots) && Array.isArray(data.issues)
}

export default {
  name: "MainDashboard",
  inject: { menuAvailable: { default: () => () => true } },
  components: { DashboardAnalytics, DashboardRuntimeDetails },
  data: () => ({
    mahiroArt: paletteAsset("online.jpg"),
    waitingArt: paletteAsset("waiting.jpg"),
    overview: null,
    metrics: {},
    metricsReadAt: 0,
    metricsSettled: false,
    metricsFailed: false,
    trendSummary: "",
    loadError: "",
    refreshing: false,
    analyticsVisible: false,
    analyticsMounted: false,
    detailsOpen: false,
    issuesExpanded: false,
    overviewTimer: null,
    overviewRequest: null,
    overviewController: null,
    pageActive: true,
    pageDisposed: false,
    networkUnsubscribe: null,
    gettingStartedHidden: window.localStorage.getItem(GETTING_STARTED_KEY) === "1",
  }),
  computed: {
    cacheModeDescription() {
      const cache = this.overview?.cache || {}
      const actual = cache.actual_mode || cache.mode || "未取得"
      const states = { invalid: "配置模式无效", externally_overridden: "被外部环境覆盖", restart_pending: "重启后生效", unconfirmed: "应用状态未确认" }
      return cache.application_status && cache.application_status !== "applied"
        ? `当前 ${actual} · 配置 ${cache.configured_mode || "未设置"} · ${states[cache.application_status] || "状态未确认"}`
        : actual
    },
    overallStatus() {
      if (this.loadError) return "unknown"
      return this.overview?.overall_status || "loading"
    },
    overallTitle() {
      if (this.loadError) return this.overview ? "运行状态刷新失败" : "未能读取运行状态"

      if (this.primaryIssue?.code === "protocol_not_connected") return "暂无机器人连接"
      if (this.primaryIssue?.code === "protocol_status_unavailable") return "协议状态待确认"
      const name = this.overview?.getting_started?.self_nickname?.trim()
      if (!this.primaryIssue && this.overallStatus === "ok" && name) return name + "运行正常"
      return this.primaryIssue?.title || RUNTIME_TITLES[this.overallStatus] || "正在检查运行状态"
    },
    countsCurrent() {
      return this.metrics.chat != null && (!this.metrics.day || this.metrics.day === this.overview?.generated_at.slice(0, 10))
    },
    readings() {
      const process = this.overview.process
      return [
        { icon: "msg", color: "rose", label: "今日消息", value: this.countsCurrent ? this.metrics.chat.toLocaleString() : "—" },
        { icon: "plug", color: "gold", label: "插件调用", value: this.countsCurrent ? this.metrics.call.toLocaleString() : "—" },
        { icon: "box", color: "mint", label: this.loadError ? "上次版本" : "当前版本", value: process.version && process.version !== "unknown" ? process.version : "未识别" },
        { icon: "clock", color: "lilac", label: "运行时间", value: this.formatDuration(process.uptime_seconds) },
      ]
    },
    serviceSummary() {
      const issues = this.services.filter(service => ["warning", "critical"].includes(service.status)).length
      if (issues) return issues + " 项需检查"
      return this.services.filter(service => service.status === "ok").length + " / " + this.services.length + " 项正常"
    },
    protocolKnown() {
      return this.overview?.protocols.available !== false && !this.overview?.issues.some(item => item.code === "protocol_status_unavailable")
    },
    showOnline() {
      return this.protocolKnown && !this.loadError && this.overview?.protocols.connection_count > 0
    },
    shortcuts() {
      return [
        { icon: "ai", color: "lilac", name: "AI 运行记录", route: "/ai/chat?tab=runs" },
        { icon: "box", color: "gold", name: "已安装插件", route: "/plugin" },
        { icon: "msg", color: "mint", name: "聊天记录", route: "/database?section=history" },
        { icon: "sys", color: "sky", name: "系统配置", route: "/system" },
      ].filter(item => this.canOpen(item.route))
    },
    issues() {
      const priorities = { critical: 0, warning: 1, info: 2 }
      return [...(this.overview?.issues || [])].sort((left, right) =>
        (priorities[left.severity] ?? 3) - (priorities[right.severity] ?? 3))
    },
    primaryIssue() {
      if (this.loadError) return null
      const first = this.issues[0]
      return this.issues.find(issue => issue.severity === first.severity && this.canOpen(issue.action_route)) || first
    },
    simpleIssue() {
      return ["protocol_not_connected", "protocol_status_unavailable"].includes(this.primaryIssue?.code)
    },
    primaryAction() {
      if (this.loadError) return null
      const issue = this.primaryIssue
      if (issue) {
        if (!this.canOpen(issue.action_route) || issue.action_route === "/dashboard") return null
        return { label: issue.action_label, route: issue.action_route }
      }
      return this.showOnline && this.menuAvailable("/command") ? { label: "机器人控制台", route: "/command" } : null
    },
    otherIssues() { return this.issues.filter(item => item !== this.primaryIssue) },
    visibleIssues() { return this.issuesExpanded ? this.otherIssues : this.otherIssues.slice(0, 3) },
    gettingStarted() {
      const state = this.overview?.getting_started || {}
      const reply = state.reply
      const dsh = reply?.executor === "dsh"
      const aiRoute = state.ai_enabled === false || reply?.executor === "unknown" ? "/ai/chat?tab=start" : dsh ? "/ai/chat?tab=dsh" : "/ai"
      const aiTitle = state.ai_enabled === false ? "启用 AI" : dsh ? replyName(reply) : reply?.executor === "unknown" ? "检查 AI 设置" : "接入 AI 模型"
      const aiDetail = state.ai_enabled === false ? "" : [reply?.reason, checkLabel(reply)].filter(Boolean).join(" · ")
      return [
        { key: "bot", title: "连接机器人", done: !this.protocolKnown || this.overview?.bots.length || this.simpleIssue, action: "去接入", route: "/protocol" },
        { key: "ai", title: aiTitle, detail: aiDetail, done: state.ai_ready || state.ai_enabled === null || (dsh && state.ai_enabled && reply?.reason_code === "stale"), action: dsh && state.ai_enabled !== false ? "去检查" : "去配置", route: aiRoute },
        { key: "superusers", title: "设置超级用户", done: state.superusers, action: "去设置", route: "/system" },
      ].filter(item => !item.done && this.canOpen(item.route))
    },
    showGettingStarted() { return !this.gettingStartedHidden && !this.loadError && this.gettingStarted.length > 0 },
    updatedAt() {
      return (this.loadError ? "上次成功于 " : "检查于 ") + this.timeLabel(this.overview.generated_at)
    },
    services() {
      const { database, cache, websocket, getting_started: start } = this.overview
      const cacheLabel = { NONE: "未启用", MEMORY: "内存缓存", REDIS: "Redis" }[this.cacheModeDescription]
      const list = [
        {
          key: "database", label: database.label, status: database.status,
          detail: database.status === "ok" ? "连接正常" : "需要检查",
          note: database.status === "ok" ? "" : database.detail,
          meta: database.latency_ms == null ? "" : database.latency_ms + " ms",
        },
        {
          key: "cache", label: cache.label, status: cache.status,
          detail: cache.status === "ok" ? cacheLabel || "已连接" : "需要检查",
          note: cache.status !== "ok" ? cache.detail : !cacheLabel ? this.cacheModeDescription : "",
          meta: this.cacheModeDescription === "NONE" ? "直读数据库" : "",
        },
        {
          key: "protocol", label: "协议连接",
          status: !this.protocolKnown ? "unknown" : this.overview.protocols.connection_count ? "ok" : "warning",
          detail: !this.protocolKnown ? "待确认" : this.overview.protocols.connection_count ? "已连接" : "等待连接",
        },
        {
          key: "websocket", label: "实时通道", status: websocket.status,
          detail: websocket.status === "ok" ? "服务端可用" : "需要检查",
          meta: count(websocket.active_connections) ? websocket.active_connections + " 个连接" : "",
        },
      ]
      if (start?.reply && this.menuAvailable("/ai/chat") && !(this.showGettingStarted && this.gettingStarted.some(item => item.key === "ai"))) {
        const { reply, ai_enabled: enabled } = start
        const chat = capability(reply.chat)
        list.push({
          key: "ai", label: "AI 回复", meta: replyName(reply),
          status: enabled !== true ? "unknown" : reply.chat === "blocked" ? "warning" : start.ai_ready ? "ok" : "unknown",
          detail: enabled === false ? "总开关关闭" : enabled !== true ? "开关待确认" : chat,
          note: enabled && [reply.reason, checkLabel(reply)].filter(Boolean).join(" · "),
        })
      }
      return list
    },
  },
  mounted() {
    document.addEventListener("visibilitychange", this.syncOverviewPolling)
    this.networkUnsubscribe = onBusinessNetworkChange(this.syncOverviewPolling)
    this.syncOverviewPolling()
  },
  activated() { this.pageActive = true; this.syncOverviewPolling() },
  deactivated() { this.pageActive = false; this.syncOverviewPolling() },
  watch: {
    "$route.path": "syncOverviewPolling",
  },
  beforeDestroy() {
    this.pageDisposed = true
    this.stopOverviewPolling()
    document.removeEventListener("visibilitychange", this.syncOverviewPolling)
    this.networkUnsubscribe?.()
  },
  methods: {
    stopOverviewPolling() {
      if (this.overviewTimer) window.clearInterval(this.overviewTimer)
      this.overviewTimer = null
      this.overviewController?.abort()
      this.overviewController = null
      this.overviewRequest = null
      this.refreshing = false
    },
    canPollOverview() {
      return !this.pageDisposed && this.pageActive && this.$route.path === "/dashboard" &&
        !document.hidden && !isBusinessNetworkFrozen()
    },
    syncOverviewPolling() {
      if (!this.canPollOverview()) { this.stopOverviewPolling(); return }
      if (this.overviewTimer) return
      this.loadOverview(false, Date.now() - this.metricsReadAt >= 30000)
      this.overviewTimer = window.setInterval(() => this.loadOverview(false), 30000)
    },
    loadOverview(force, refreshCounts = false) {
      if (!this.canPollOverview()) return Promise.resolve()
      if (this.overviewRequest && (!force || this.refreshing)) return this.overviewRequest
      this.overviewController?.abort()
      const controller = new AbortController()
      this.overviewController = controller
      this.refreshing = !!force
      const withCounts = force || refreshCounts || !this.metricsSettled
      this.overviewRequest = Promise.all([
        this.fetchOverview(force, controller.signal, withCounts),
        withCounts && this.loadMetrics(controller.signal),
      ]).finally(() => {
        if (controller.signal.aborted) return
        this.overviewController = null
        this.overviewRequest = null
        this.refreshing = false
      })
      return this.overviewRequest
    },
    async fetchOverview(force, signal, withCounts) {
      try {
        const response = await this.getRequest(
          `${this.$root.prefix}/dashboard/overview`,
          { force: force ? "true" : "false" },
          { suppressErrorToast: true, signal }
        )
        if (signal.aborted || !this.canPollOverview()) return
        if (response?.suc !== true) throw new Error(response?.info || "运行状态暂时不可用")
        if (!validOverview(response.data)) throw new Error("运行状态不完整")
        const previousDay = this.overview?.generated_at.slice(0, 10)
        this.overview = response.data
        if (force) this.$store.commit("REFRESH_BOT_PROFILES", this.overview.bots)
        this.loadError = ""
        // 只在服务端日期变化时补读，日常健康轮询不增加统计查询。
        if (!withCounts && previousDay !== this.overview.generated_at.slice(0, 10)) {
          this.metrics = {}
          await this.loadMetrics(signal)
        }
      } catch (error) {
        if (!signal.aborted && this.canPollOverview()) this.loadError = apiErrorDetail(error, "运行状态暂时不可用")
      }
    },
    async loadMetrics(signal) {
      let metrics = {}
      try {
        const response = await this.getRequest(
          `${this.$root.prefix}/main/today_counts`, null,
          { suppressErrorToast: true, signal }
        )
        if (response?.suc === true && count(response.data?.chat) && count(response.data?.call)) metrics = response.data
      } catch (error) {
        if (signal.aborted) return
      } finally {
        if (!signal.aborted && this.canPollOverview()) {
          this.metricsFailed = metrics.chat == null
          if (!this.metricsFailed) {
            this.metrics = metrics
            this.metricsReadAt = Date.now()
          }
          this.metricsSettled = true
        }
      }
    },
    toggleSection(key, event) {
      if (!this[key] && !this.canPollOverview()) return
      this[key] = !this[key]
      if (!this[key]) return
      if (key === "analyticsVisible") this.analyticsMounted = true
      const button = event.currentTarget
      this.$nextTick(() => {
        if (!button.isConnected) return
        // 仅在按钮靠近底部时露出下方内容，保留收起入口。
        const page = this.$el.getBoundingClientRect()
        const rect = button.getBoundingClientRect()
        const delta = Math.min(rect.top - page.top - 8, rect.bottom + 240 - page.bottom)
        if (delta > 0) this.$el.scrollTop += delta
      })
    },
    hideGettingStarted() {
      window.localStorage.setItem(GETTING_STARTED_KEY, "1")
      this.gettingStartedHidden = true
    },
    canOpen(route) {
      return typeof route === "string" && route.startsWith("/") && this.menuAvailable(this.$router.resolve(route).route.path)
    },
    goTo(route) {
      if (!this.canOpen(route)) return
      if (this.$route.path === route) this.loadOverview(true)
      else this.$router.push(route)
    },
    platformName(bot) {
      if (bot.platform === "onebot_v11") return "OneBot V11"
      if (bot.platform === "qq_official") return "QQ官方机器人"
      return bot.adapter || "其他协议"
    },
    botIdentity(bot) { return (this.$store.state.botIdentities || []).find(item => item.runtime_bot_id === String(bot.self_id) && item.platform === bot.platform) || {} },
    platformMark(bot) {
      if (bot.platform === "qq_official") return "官"
      if (bot.platform === "onebot_v11") return "11"
      return (bot.adapter || "·").charAt(0).toUpperCase()
    },
    timeLabel(date) {
      return new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
    },
    connectionDuration(seconds) {
      return count(seconds) ? "已连接 " + this.formatDuration(seconds) : "时长待确认"
    },
    formatDuration(seconds) {
      const value = Math.max(0, Number(seconds) || 0)
      const days = Math.floor(value / 86400)
      if (days) return `${days} 天`
      const hours = Math.floor(value / 3600)
      if (hours) return `${hours} 小时`
      const minutes = Math.floor(value / 60)
      return minutes ? `${minutes} 分钟` : "不到 1 分钟"
    },
  },
}
</script>

<style scoped>
.runtime-page {
  padding:clamp(12px,2cqi,32px) clamp(12px,2.4cqi,40px) 28px;
  color:var(--text-color);
}
.dashboard-board {
  --edge:var(--border-color-light);
  --muted:var(--text-color-secondary);
  --pad:clamp(var(--space-4),1.8cqi,var(--space-6));
  --gap:clamp(var(--space-3),1.5cqi,var(--space-6));
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap);
  max-width:1600px; margin-inline:auto; overflow-wrap:anywhere;
  font-size:clamp(.875rem,.75rem + .25cqi,.9375rem);
}
.rose { --wash:var(--rose); }
.lilac { --wash:var(--lilac); }
.mint { --wash:var(--mint); }
.gold { --wash:var(--gold); }
.sky { --wash:var(--sky); }
.palette-icon { width:1.4em; height:1.4em; flex:none; }
.dashboard-lead,.runtime-grid,.shortcut-links,.daily-grid,.dashboard-bottom {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap);
}
.dashboard-lead,.runtime-grid { grid-template-columns:minmax(0,1.4fr) minmax(350px,1fr); }
.dashboard-lead.pending,.runtime-grid.services-only,.dashboard-bottom { grid-template-columns:minmax(0,1fr); }
.runtime-hero {
  position:relative; display:flex; isolation:isolate; overflow:hidden;
  min-height:clamp(212px,18cqi,278px); border-radius:var(--radius-hero);
  color:#302e4a; background:linear-gradient(110deg,#ffe0ea,#fff0dc 57%,#ffd89d);
}
.runtime-hero::before {
  content:""; position:absolute; inset:0; pointer-events:none;
  background:radial-gradient(#fff 1.4px,transparent 1.6px) 0 0/10px 10px;
  mask-image:linear-gradient(120deg,#000,transparent 24% 40%,#000 70%);
}
.hero-lead { position:relative; display:flex; flex:1; align-items:center; padding:var(--pad) 5%; container:hero / inline-size; }
.hero-copy { position:relative; z-index:1; width:59%; }
.portrait {
  position:absolute; inset:0 0 0 auto; width:49%; pointer-events:none;
  container-type:size; overflow:hidden;
  mask-image:linear-gradient(90deg,transparent,black 28%);
  background:linear-gradient(175deg,#fdd497,#fff7c0);
}
.portrait img {
  position:absolute; right:0; bottom:0; width:clamp(124cqh,106%,155cqh); height:98%; max-width:136%;
  object-fit:cover; object-position:center top;
  mask-image:linear-gradient(90deg,transparent,#000 12% 94%,transparent);
}
.runtime-hero .spark { position:absolute; right:40%; top:9%; color:white; transform:rotate(-8deg); filter:drop-shadow(2px 2px 0 #ee9773); }
.waiting-sticker {
  position:absolute; right:6%; width:29%; max-width:190px; height:auto; aspect-ratio:1;
  border:4px solid var(--palette-paper); border-radius:50%; transform:rotate(6deg);
  box-shadow:0 5px 0 #38214712; pointer-events:none;
}
.hero-presence,.hero-presence strong,.hero-actions,.hero-actions button,.daily-grid span,.shortcut,
.details-toggle,.details-toggle strong,.desk-card header,.desk-card h2,.service-val,.start-row button,.bot-row,.inline-error {
  display:flex; align-items:center; gap:var(--space-2);
}
.hero-presence,.hero-actions,.desk-card header,.details-toggle { flex-wrap:wrap; }
.hero-presence { font-size:.8125rem; gap:var(--space-3); }
.hero-presence strong {
  padding:4px 10px; border-radius:24px; gap:5px;
  background:#fff9; color:#794002;
}
.is-ok .hero-presence strong { color:#126451; }
.is-critical .hero-presence strong { color:#a92646; }
.hero-presence i,.service-val i { font-size:1.12em; font-weight:700; }
#app .runtime-hero h1 {
  color:inherit; margin:12px 0 20px; letter-spacing:.015em; text-wrap:balance;
  font:normal clamp(1.5rem,1rem + 3.2cqi,2.5rem)/1.25 var(--palette-display);
}
#app .runtime-hero .dynamic-title { font-family:var(--ui-font); font-size:clamp(1.375rem,1rem + 2cqi,2rem); font-weight:750; }
.hero-detail { margin:-8px 0 16px; line-height:1.55; }
.hero-actions button { justify-content:center; min-height:44px; min-width:44px; padding:8px 16px; border-radius:var(--radius-control); font-weight:600; }
.hero-actions button:hover:not(:disabled),.shortcut:hover,.details-toggle:hover { box-shadow:inset 0 0 0 2px var(--primary-color); }
.hero-primary { background:var(--palette-focus); color:var(--palette-on-stamp); }
.recheck { background:#fffc; }
.hero-actions .palette-icon { width:18px; height:18px; }
[data-theme=dark] .runtime-hero { color:var(--text-color); background:linear-gradient(120deg,#452946,#483448 52%,#875652); }
[data-theme=dark] .portrait { mask-image:linear-gradient(90deg,transparent,#000 42%); }
[data-theme=dark] .portrait::after { content:""; position:absolute; inset:0; background:radial-gradient(ellipse at 50% 38%,#85275208,#51213a22 42%,#48244299); }
[data-theme=dark] .runtime-hero::before { opacity:.18; }
[data-theme=dark] .hero-presence strong,[data-theme=dark] .recheck { background:#21172c99; color:var(--text-color); }
[data-theme=dark] .hero-presence i { color:var(--gold); }
[data-theme=dark] .is-ok .hero-presence i { color:var(--success-color); }
[data-theme=dark] .is-critical .hero-presence i { color:var(--danger-color); }

.daily-grid { padding:var(--pad) 0 var(--space-3); row-gap:12px; column-gap:0; }
.daily-grid>div { align-self:center; padding-inline:var(--pad); }
.daily-grid>div:nth-child(even) { border-left:1px solid var(--edge); }
.daily-grid span,.daily-grid small,.desk-row small,.muted,.details-toggle small,.bot-row span:not(.runtime-bot-avatar) { font-size:.8125rem; color:var(--muted); }
.daily-grid .palette-icon { color:var(--text-color); }
.daily-grid strong { display:block; font-size:1.125rem; line-height:1.3; margin-top:4px; font-variant-numeric:tabular-nums; }
.daily-grid>div:nth-child(-n+2) strong { font-size:clamp(1.375rem,1rem + 1cqi,2rem); }
.daily-grid small { grid-column:1/-1; border-top:1px dashed var(--border-color); margin-inline:var(--pad); padding-top:8px; align-self:end; }
.daily-grid .stale { color:var(--warning-color); }
.placeholders :is(span,strong) { width:70%; height:1em; background:var(--bg-color-hover); border-radius:var(--radius-tag); }

.runtime-grid,.dashboard-bottom { align-items:start; }
.services { grid-area:1/1/span 2; display:flex; flex-direction:column; }
.service-item { flex:1; }
.runtime-grid:not(:has(.bot-row + .bot-row)) .services { align-self:stretch; }
.shortcuts,.robot-card { grid-column:2; }
.getting-started { grid-column:1/-1; }
@container workspace (min-width:881px) {
  .runtime-grid:has(.shortcuts):not(:has(.robot-card)) .getting-started { grid-column:2; }
}
.desk-card,.details-toggle,.runtime-expanded { padding:var(--pad); }
.desk-card { padding-block:16px 10px; }
.desk-card header,.details-toggle { justify-content:space-between; }
.desk-card header { padding-bottom:12px; }
.desk-card h2 { margin:0; font-size:clamp(1rem,.95rem + .2cqi,1.125rem); font-weight:700; }
.desk-card header:has(button) { padding-bottom:6px; margin-top:-6px; }
.desk-card button { min-height:44px; }
.desk-row { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; border-top:1px solid var(--edge); min-height:52px; gap:12px; padding-block:6px; }
.desk-row strong { font-weight:600; }
.start-row button { color:var(--primary-color); font-weight:600; }
.start-row button:hover { text-decoration:underline; }
.service-val { color:var(--warning-color); font-size:.875rem; gap:6px; }
.is-ok .service-val { color:var(--success-color); }
.is-unknown .service-val { color:var(--muted); }
.service-note { grid-column:1 / -1; }
.inline-error,.issue-row>i,.is-critical .service-val { color:var(--danger-color); }
.inline-error { min-width:0; overflow-wrap:anywhere; padding:12px; border-radius:var(--radius-control); background:var(--palette-paper); }
.issue-row small { display:block; }
.shortcut-links { gap:8px; margin-bottom:6px; }
.shortcut-links button:only-child,.shortcut-links button:last-child:nth-child(3) { grid-column:1/-1; }
.shortcut {
  padding:8px 12px; font-weight:600; text-align:left; border-radius:var(--radius-control);
  background:color-mix(in srgb,var(--wash) 14%,var(--palette-paper));
}
.shortcut i { margin-left:auto; color:var(--muted); font-size:.8125rem; }
.bot-row { gap:12px; border-top:1px solid var(--edge); min-height:64px; padding-block:8px; }
.bot-row >div { display:grid; min-width:0; flex:1; row-gap:4px; }
.bot-row .muted { max-width:38%; text-align:right; }
.bot-row ::v-deep img { object-fit:contain!important; }
.runtime-bot-avatar { flex:none; }
.details-toggle { width:100%; min-height:64px; padding-block:16px; }
.details-toggle small { flex:none; margin-left:auto; }
.details-toggle .muted { order:1; width:100%; text-align:left; padding-left:28px; }
.details-toggle[aria-expanded="true"] { box-shadow:inset 0 -3px var(--primary-color); }
.stats-expanded,.runtime-expanded { min-width:0; min-height:240px; }
.stats-expanded { container:stats / inline-size; }
.runtime-expanded { container:runtime / inline-size; }
@container workspace (min-width:900px) {
  .dashboard-bottom { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .runtime-toggle { grid-area:1/2; }
  .dashboard-bottom:not(.both) > :is(.stats-expanded,.runtime-expanded) { grid-column:1/-1; }
}
@container hero (max-width:520px) {
  .hero-presence strong + span,.recheck span,.spark { display:none; }
  .hero-actions button { padding-inline:10px; }
}
@container hero (max-width:335px) {
  .hero-copy { width:66%; }
  .waiting-sticker { right:3%; width:30%; }
  .hero-actions { gap:4px; }
  .hero-actions .hero-primary { padding-inline:8px; }
  .hero-primary .el-icon-right { display:none; }
  .portrait { width:45%; }
  .portrait img { right:-16%; }
}
@container workspace (max-width:880px) {
  .dashboard-lead,.runtime-grid { grid-template-columns:minmax(0,1fr); }
  .services,.robot-card,.shortcuts { grid-area:auto; }
  .runtime-hero { min-height:176px; }
  .daily-grid { grid-template-columns:repeat(4,minmax(0,1fr)); padding-top:16px; }
  .daily-grid>div+div { border-left:1px solid var(--edge); }
  .daily-grid>div:nth-child(n) strong { font-size:1.125rem; }
  .shortcut-links { grid-template-columns:repeat(auto-fit,minmax(135px,1fr)); }
  .shortcuts .shortcut { justify-content:center; }
  .shortcut i { display:none; }
  .desk-row { min-height:46px; }
}
@container workspace (max-width:640px) {
  .daily-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .daily-grid>div:nth-child(3) { border:0; }
  .shortcut-links { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .runtime-hero { min-height:164px; }
  .desk-row { gap:8px; }
  .shortcut { padding-inline:4px; gap:6px; }
}
@container workspace (max-width:370px) {
  .hero-actions button { font-size:.875rem; }
  .daily-grid>div { padding-inline:12px; }
  .desk-row > small:not(:empty) { grid-area:2/1/3/-1; }
  .service-item:has(.service-note) .service-note { grid-row:3; }
  .service-val,.start-row button { grid-column:3; }
}
@container workspace (max-height:410px) and (min-width:500px) {
  .runtime-page { padding-block:8px 16px; }
  .runtime-hero { min-height:136px; }
  .hero-lead { padding-block:10px; }
  #app .runtime-hero h1 { margin:6px 0 10px; font-size:1.5rem; }
}
</style>
