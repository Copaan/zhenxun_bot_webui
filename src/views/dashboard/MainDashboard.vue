<template>
  <div class="runtime-page" @scroll.passive="onScroll">
    <div class="dashboard-board">
      <div class="dashboard-lead" :class="{ pending: !overview }">
        <section class="runtime-hero" :class="'is-' + overallStatus">
          <div class="hero-lead">
            <div class="hero-copy">
              <div v-if="overview" class="hero-presence">
                <span class="status-dot" />
                <template v-if="showOnline">{{ overview.protocols.connection_count }} 个机器人在线</template>
                <span :class="{ 'secondary-time': showOnline }">{{ updatedAt }}</span>
              </div>
              <h1 aria-live="polite" :class="{ 'dynamic-title': !!primaryIssue && primaryIssue.code !== 'protocol_not_connected' }">{{ overallTitle }}</h1>
              <div v-if="overview || loadError" class="hero-actions">
                <button v-if="primaryAction" type="button" class="hero-primary" @click="goTo(primaryAction.route)">{{ primaryAction.label }} <i class="el-icon-right" /></button>
                <button type="button" :class="primaryAction ? 'recheck' : 'hero-primary'" :disabled="refreshing" aria-label="重新检查" @click="loadOverview(true)">
                  <i v-if="refreshing" class="el-icon-loading" /><palette-icon v-else name="refresh" :size="18" /><span>重新检查</span>
                </button>
              </div>
            </div>
            <div class="portrait" aria-hidden="true"><img :src="mahiroArt" alt="" fetchpriority="high"></div>
            <palette-icon class="spark" name="ai" :size="34" />
          </div>
          <p v-if="primaryIssue && !simpleIssue && primaryIssue.detail" class="hero-detail">{{ primaryIssue.detail }}</p>
        </section>
        <section v-if="overview" class="daily-grid summary-card" :class="{ wide: wideReadings }" aria-label="今日概况">
          <div v-for="item in readings" :key="item.icon" :class="item.color">
            <div class="tiny-tile"><palette-icon :name="item.icon" /></div>
            <span>{{ item.label }}</span><strong>{{ item.value }}</strong>
          </div>
        </section>
      </div>
      <div v-if="loadError" class="inline-error" role="alert"><palette-icon name="warn" />{{ loadError }}{{ overview ? " · 服务与连接显示上次结果" : "" }}</div>
      <div v-if="overview && metricsSettled && !countsCurrent" class="inline-error" role="status">今日统计暂不可用</div>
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
        <nav v-if="shortcuts.length" class="shortcuts" aria-label="常用操作">
          <button v-for="item in shortcuts" :key="item.route" :class="['shortcut','summary-card',item.color]" type="button" @click="goTo(item.route)">
            <palette-icon :name="item.icon" /><span>{{ item.name }}</span><i class="el-icon-arrow-right" />
          </button>
        </nav>

        <div class="runtime-grid" :class="{ expanded: analyticsVisible, 'has-bots': overview.bots.length, 'has-start': showGettingStarted }">
          <dashboard-analytics v-if="analyticsMounted" v-show="analyticsVisible" @visible="onAnalyticsMounted" />
          <section class="summary-card desk-card services">
            <header><h2><palette-icon name="bot" class="mint" />服务状态</h2><span v-if="loadError" class="muted">上次检查</span></header>
            <div v-for="service in services" :key="service.key" class="service-item desk-row" :class="'is-' + (loadError ? 'unknown' : service.status)">
              <strong>{{ service.label }}</strong>
              <small>{{ service.meta }}</small>
              <span class="service-val"><i />{{ service.detail }}</span>
              <small v-if="service.note" class="service-note">{{ service.note }}</small>
            </div>
          </section>
          <section v-if="overview.bots.length" class="summary-card desk-card robot-card">
            <header><h2><palette-icon name="people" class="gold" />机器人</h2><span class="muted">{{ loadError ? "上次检查" : overview.bots.length + " 个在线" }}</span></header>
            <div class="bot-list">
              <article v-for="bot in overview.bots" :key="bot.platform + ':' + bot.self_id" class="bot-row">
                <el-avatar :src="botIdentity(bot).ava_url || ''" :size="40" class="runtime-bot-avatar">{{ platformMark(bot) }}</el-avatar>
                <div><strong>{{ botIdentity(bot).nickname || '昵称暂未获取' }}</strong><span>{{ bot.self_id }} · {{ platformName(bot) }}</span></div>
                <span class="muted">已连接 {{ formatDuration(bot.connect_seconds) }}</span>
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

        <div class="dashboard-bottom">
          <div ref="analyticsAnchor" class="deferred-section">
            <button type="button" class="summary-card details-toggle" :aria-expanded="String(analyticsVisible)" @click="toggleAnalytics">
              <strong><palette-icon name="chart" class="sky" />近 30 天统计</strong>
              <small>{{ analyticsVisible ? '收起统计' : '加载统计' }} <i :class="analyticsVisible ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" /></small>
            </button>
          </div>
          <button type="button" class="summary-card details-toggle" :aria-expanded="String(detailsOpen)" @click="detailsOpen = !detailsOpen">
            <strong><palette-icon name="log" class="lilac" />运行详情与实时日志</strong>
            <small>{{ detailsOpen ? '收起' : '展开' }} <i :class="detailsOpen ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" /></small>
          </button>
        </div>
        <dashboard-runtime-details v-if="detailsOpen" class="runtime-expanded summary-card" :overview="overview" />
      </template>
    </div>
  </div>
</template>

<script>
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
    overview: null,
    metrics: {},
    metricsReadAt: 0,
    metricsSettled: false,
    hasScrolled: false,
    supportsObserver: typeof window.IntersectionObserver === "function",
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
    analyticsObserver: null,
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
      return this.primaryIssue?.title || RUNTIME_TITLES[this.overallStatus] || "正在检查运行状态"
    },
    countsCurrent() {
      return this.metrics.chat != null && (!this.metrics.day || this.metrics.day === this.overview?.generated_at.slice(0, 10))
    },
    readings() {
      const process = this.overview.process
      return [
        { icon: "msg", color: "rose", label: "今日消息", value: this.countsCurrent ? this.metrics.chat : "—" },
        { icon: "plug", color: "gold", label: "插件调用", value: this.countsCurrent ? this.metrics.call : "—" },
        { icon: "box", color: "mint", label: this.loadError ? "上次版本" : "当前版本", value: process.version && process.version !== "unknown" ? process.version : "未识别" },
        { icon: "clock", color: "lilac", label: "运行时间", value: this.formatDuration(process.uptime_seconds) },
      ]
    },
    wideReadings() {
      return this.readings.some(({ value }) => typeof value === "number" ? value >= 1000000 : value.length > 8)
    },
    protocolKnown() {
      return this.overview?.protocols.available !== false && !this.overview?.issues.some(item => item.code === "protocol_status_unavailable")
    },
    showOnline() {
      return this.protocolKnown && !this.loadError && this.overview?.protocols.connection_count > 0
    },
    shortcuts() {
      return [
        { icon: "ai", color: "lilac", name: "运行记录", route: "/ai/chat?tab=runs" },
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
      return this.issues.find(item => this.canOpen(item.action_route)) || this.issues[0]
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
      const time = new Date(this.overview.generated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      return (this.loadError ? "上次成功于 " : "检查于 ") + time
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
          meta: websocket.active_connections + " 个连接",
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
    this.disconnectAnalytics()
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
      if (!this.canPollOverview()) { this.stopOverviewPolling(); this.disconnectAnalytics(); return }
      this.$nextTick(this.observeAnalytics)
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
        this.loadError = ""
        this.$nextTick(this.observeAnalytics)
        // 只在服务端日期变化时补读，日常健康轮询不增加统计查询。
        if (!withCounts && previousDay !== this.overview.generated_at.slice(0, 10)) {
          this.metrics = {}
          await this.loadMetrics(signal)
        }
      } catch (error) {
        if (!signal.aborted && this.canPollOverview()) this.loadError = error?.response?.data?.detail || error.message || "运行状态暂时不可用"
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
          this.metrics = metrics
          this.metricsReadAt = metrics.chat == null ? 0 : Date.now()
          this.metricsSettled = true
          this.$nextTick(this.observeAnalytics)
        }
      }
    },
    disconnectAnalytics() {
      this.analyticsObserver?.disconnect()
      this.analyticsObserver = null
    },
    showAnalytics() {
      if (!this.canPollOverview() || this.analyticsVisible) return
      this.disconnectAnalytics()
      this.analyticsMounted = true
      this.analyticsVisible = true
    },
    toggleAnalytics() {
      if (this.analyticsVisible) { this.analyticsVisible = false; return }
      this.revealWhenMounted = !this.analyticsMounted
      this.showAnalytics()
      if (!this.revealWhenMounted) this.revealAnalytics()
    },
    onAnalyticsMounted() {
      if (this.revealWhenMounted) this.revealAnalytics()
      this.revealWhenMounted = false
    },
    revealAnalytics() {
      this.$nextTick(() => {
        if (this.analyticsVisible) this.$el.querySelector(".trend-panel")?.scrollIntoView({ block: "nearest" })
      })
    },
    onScroll(event) {
      if (event.target.scrollTop > 0) {
        this.hasScrolled = true
        this.observeAnalytics()
      }
    },
    observeAnalytics() {
      if (!this.hasScrolled || this.analyticsMounted) return
      if (!this.canPollOverview() || !this.overview || !this.metricsSettled ||
          this.analyticsVisible || this.analyticsObserver || !this.supportsObserver ||
          !this.$refs.analyticsAnchor) return
      this.analyticsObserver = new IntersectionObserver((entries, observer) => {
        if (observer === this.analyticsObserver && entries.some(entry => entry.isIntersecting)) this.showAnalytics()
      })
      this.analyticsObserver.observe(this.$refs.analyticsAnchor)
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
    formatDuration(seconds) {
      const value = Math.max(0, Number(seconds) || 0)
      const days = Math.floor(value / 86400)
      if (days) return `${days}天`
      const hours = Math.floor(value / 3600)
      if (hours) return `${hours}小时`
      const minutes = Math.floor(value / 60)
      return minutes ? `${minutes}分钟` : "刚刚"
    },
  },
}
</script>

<style scoped>
.runtime-page { padding:clamp(12px,1.8cqi,40px) clamp(12px,2.5cqi,48px) 28px; color:var(--text-color); }
.dashboard-board {
  --edge:var(--border-color-light);
  --muted:var(--text-color-secondary);
  --pad:clamp(15px,1.55cqi,30px);
  --gap:clamp(12px,1.28cqi,24px);
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap);
  width:100%; max-width:2220px; margin-inline:auto;
  font-size:clamp(14px,1.1cqi,18px); overflow-wrap:anywhere;
}
.rose { --wash:var(--rose); }
.lilac { --wash:var(--lilac); }
.mint { --wash:var(--mint); }
.gold { --wash:var(--gold); }
.sky { --wash:var(--sky); }
.palette-icon { width:1.45em; height:1.45em; flex:none; }
.dashboard-lead,.runtime-grid,.shortcuts,.dashboard-bottom { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); }
.dashboard-lead { grid-template-columns:minmax(0,1.62fr) minmax(360px,1fr); }
.dashboard-lead.pending { grid-template-columns:1fr; }
.runtime-hero {
  display:flex; flex-direction:column; position:relative; overflow:hidden; isolation:isolate; min-width:0;
  min-height:clamp(182px,17.6cqi,298px); border-radius:22px;
  color:#302e4a; background:linear-gradient(112deg,#ffdde8,#ffebd6 52%,#ffdaa0 86%);
}
.runtime-hero::before { content:""; position:absolute; inset:0; pointer-events:none; background:radial-gradient(#fffe 1.25px,transparent 1.6px) 0 0/9px 9px; mask-image:linear-gradient(115deg,#000,transparent 24% 37%,#000 65%); }
.portrait { position:absolute; inset:0 0 0 auto; width:51%; pointer-events:none; overflow:hidden; container-type:size; mask-image:linear-gradient(90deg,transparent,black 24%); background:linear-gradient(175deg,#fdd497,#fff7c0); }
.portrait img { position:absolute; right:1%; top:2%; width:clamp(124cqh,96%,177cqh); max-width:152%; mask-image:linear-gradient(90deg,transparent,#000 8% 93%,transparent); }
.hero-lead { display:flex; flex:1; align-items:center; position:relative; min-height:154px; padding:20px 5%; }
.hero-copy { position:relative; z-index:2; max-width:62%; overflow-wrap:anywhere; }
.runtime-hero .spark { position:absolute; right:41%; top:17%; z-index:1; pointer-events:none; transform:rotate(-8deg); color:white; width:2em; height:2em; filter:drop-shadow(2px 2px 0 #ee9773); }
.hero-presence,.hero-actions,.hero-actions button { display:flex; align-items:center; gap:.63em; }
.hero-presence { font-weight:530; font-size:max(12px,.87em); flex-wrap:wrap; }
.secondary-time::before { content:"· "; }
.status-dot,.service-val i { display:inline-block; flex:none; width:.55em; height:.55em; border-radius:50%; background:#995400; }
.status-dot { box-shadow:0 0 0 4px #fffa; margin:0 3px; }
.is-ok .status-dot { background:#126856; }
.is-critical .status-dot { background:#a92646; }
#app .runtime-hero h1 { color:inherit; margin:.22em 0 .45em; letter-spacing:.01em; font:normal clamp(25px,3.03cqi,47px)/1.3 var(--palette-display); }
#app .runtime-hero .dynamic-title { font-family:var(--ui-font); font-weight:750; font-size:clamp(22px,2.5cqi,38px); text-wrap:balance; }
.hero-detail { position:relative; margin:0; padding:.8em 5%; background:color-mix(in srgb,var(--palette-paper) 62%,transparent); font-size:max(13px,.91em); line-height:1.55; }
.hero-actions { flex-wrap:wrap; }
.hero-actions button { justify-content:center; min-height:44px; min-width:44px; padding:.55em 1.15em; border-radius:13px; font-weight:600; line-height:1.3; }
.hero-actions button:hover,.shortcut:hover,.details-toggle:hover { box-shadow:0 0 0 2px var(--primary-color) inset; }
.hero-primary { background:#332e4b; color:white; }
.hero-primary i { font-size:1.15em; }
.recheck { background:#fff9; border:1px solid #fff9; }
.recheck .palette-icon { width:1.2em; height:1.2em; color:inherit; }
[data-theme=dark] .runtime-hero { color:#fef9ff; background:linear-gradient(130deg,#482b47,#4d3548 45%,#7e574c 92%); }
[data-theme=dark] .portrait { filter:brightness(.77); }
[data-theme=dark] .runtime-hero::before { opacity:.23; }
[data-theme=dark] .status-dot { background:var(--gold); box-shadow:0 0 0 4px #fff2; }
[data-theme=dark] .is-ok .status-dot { background:var(--mint); }
[data-theme=dark] .hero-primary { color:#302e4a; background:#ffb4cb; }
[data-theme=dark] .recheck { background:#332e4b77; border-color:#eed1ee55; }
.daily-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding:10px; }
.daily-grid>div { display:grid; grid-template-columns:auto minmax(0,1fr); align-content:center; column-gap:.76em; row-gap:.14em; padding:.8em .97em; }
.daily-grid>div:nth-child(-n+2) { border-bottom:1px solid var(--edge); }
.daily-grid>div:nth-child(2n) { border-left:1px solid var(--edge); }
.tiny-tile { display:grid; place-items:center; align-self:center; grid-row:span 2; width:2.92em; aspect-ratio:1; border-radius:.96em; background:color-mix(in srgb,var(--wash) 22%,transparent); }
.tiny-tile .palette-icon { width:1.6em; height:1.6em; }
.daily-grid span { color:var(--muted); font-size:max(12px,.93em); }
.daily-grid strong { font-size:clamp(19px,1.9cqi,32px); line-height:1.25; font-variant-numeric:tabular-nums; }
.daily-grid.wide>div { grid-template-columns:minmax(0,1fr); text-align:center; }
.daily-grid.wide .tiny-tile { display:none; }
.daily-grid.wide strong { font-size:clamp(16px,1.65cqi,27px); }
.shortcuts { grid-template-columns:repeat(auto-fit,minmax(min(21%,240px),1fr)); }
.shortcut,.details-toggle,.details-toggle strong,.details-toggle small,.desk-card header,.desk-card h2,.service-val,.start-row button,.bot-row,.inline-error { display:flex; align-items:center; gap:.6em; }
#app .shortcut { background:linear-gradient(105deg,color-mix(in srgb,var(--wash) 13%,var(--palette-paper)),var(--palette-paper)); padding:1.02em 1.2em; gap:.8em; font-weight:600; min-height:50px; border-radius:15px; }
.shortcut .palette-icon { width:1.8em; height:1.8em; }
.shortcut i { margin-left:auto; color:var(--muted); }
.desk-card,.details-toggle,.runtime-expanded { padding:var(--pad); }
.desk-card { padding-block:calc(var(--pad)*.85) calc(var(--pad)*.55); }
.desk-card header,.details-toggle { justify-content:space-between; }
.desk-card header { padding-bottom:.85em; flex-wrap:wrap; }
.desk-card h2 { margin:0; font-size:1.13em; font-weight:700; }
.desk-row { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; border-top:1px solid var(--edge); min-height:clamp(46px,4.1cqi,66px); gap:.72em; padding-block:5px; }
.desk-row strong { font-weight:550; }
.desk-row small,.muted,.details-toggle small { color:var(--muted); font-size:max(12px,.9em); }
.desk-card button { min-height:44px; }
.desk-card header:has(button) { padding-block:0 .45em; margin-top:-.4em; }
.start-row { padding-block:1px; }
.start-row button { color:var(--primary-color); font-weight:600; }
.start-row button:hover { text-decoration:underline; }
.service-val { color:var(--warning-color); font-size:.94em; }
.is-ok .service-val { color:var(--success-color); }
.is-unknown .service-val { color:var(--muted); }
.service-val i { background:currentColor; }
.service-note { grid-column:1 / -1; }
.inline-error,.issue-row>i,.is-critical .service-val { color:var(--danger-color); }
.inline-error { padding:12px; border-radius:12px; background:var(--palette-paper); }
.issue-row small { display:block; }
.bot-row { gap:.85em; border-top:1px solid var(--edge); min-height:clamp(69px,6cqi,96px); padding-block:6px; }
.bot-row >div { display:grid; flex:1; row-gap:4px; }
.bot-row >div span,.bot-row .muted { font-size:max(12px,.83em); color:var(--muted); }
.bot-row ::v-deep img { object-fit:contain!important; }
.runtime-bot-avatar { flex:none; }
.details-toggle { width:100%; padding-block:1.1em; }
.details-toggle small { flex:none; }
.runtime-grid:not(.has-bots):not(.has-start) .services,.runtime-grid.has-bots .getting-started { grid-column:1/-1; }
.runtime-grid:not(.has-bots):not(.has-start) .services { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:var(--pad); }
.runtime-grid .services header { grid-column:1/-1; }
@container workspace (min-width:1560px) {
  .runtime-grid.expanded.has-bots { grid-template-columns:minmax(0,1.9fr) repeat(2,minmax(0,1fr)); }
  .runtime-grid.expanded.has-bots .bot-row .muted { white-space:nowrap; }
  .runtime-grid.has-bots.has-start:not(.expanded) { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .runtime-grid.has-bots.has-start:not(.expanded) .getting-started { grid-column:auto; }
}
@container workspace (max-width:1100px) {
  .dashboard-lead { grid-template-columns:minmax(0,1fr) 334px; }
  .daily-grid>div { padding:.55em .65em; }
  .tiny-tile { width:2.55em; }
  .recheck { padding:0 !important; }
  .recheck span { display:none; }
}
@container workspace (max-width:836px) {
  .secondary-time { display:none; }
  .dashboard-lead { grid-template-columns:minmax(0,1fr); }
  .runtime-hero { min-height:170px; }
  .daily-grid { grid-template-columns:repeat(4,minmax(0,1fr)); padding:10px 4px; }
  .daily-grid>div { padding:.25em 1.2cqi; gap:0 .52em; }
  .daily-grid>div:nth-child(-n+2) { border:0; }
  .daily-grid>div+div { border-left:1px solid var(--edge); }
  .tiny-tile { width:2.4em; }
  .tiny-tile .palette-icon { width:1.45em; height:1.45em; }
  #app .shortcut { gap:.48em; padding:.9em .85em; }
  .shortcut .palette-icon { width:1.55em; height:1.55em; }
  .shortcuts { gap:8px; }
  .desk-row { gap:.48em; }
}
@container workspace (max-width:680px) {
  .runtime-grid,.dashboard-bottom,.runtime-grid:not(.has-bots):not(.has-start) .services { grid-template-columns:minmax(0,1fr); }
  .shortcuts { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .shortcuts button:only-child,.shortcuts button:last-child:nth-child(3) { grid-column:1/-1; }
  .runtime-hero { min-height:154px; border-radius:18px; }
  .hero-lead { padding:14px 4.5%; }
  .runtime-hero .spark { display:none; }
  .hero-copy { max-width:64%; }
  #app .runtime-hero h1,#app .runtime-hero .dynamic-title { font-size:clamp(20px,5.75cqi,30px); margin:.31em 0 .54em; }
  .portrait { width:47%; }
  .portrait img { width:clamp(124cqh,112%,178cqh); right:-11%; }
  .hero-actions button { padding-inline:.9em; }
  .tiny-tile { display:none; }
  .daily-grid { padding:12px 4px; }
  .daily-grid>div { display:flex; flex-direction:column; align-items:center; gap:.35em; }
  .daily-grid strong { font-size:18px; }
  .desk-card h2 { font-size:16px; }
}
@container workspace (max-width:520px) {
  .daily-grid.wide { grid-template-columns:repeat(2,minmax(0,1fr)); padding-block:5px; }
  .daily-grid.wide>div { gap:.22em; padding-block:.46em; }
  .daily-grid.wide>div:nth-child(3) { border-left:none; }
  .daily-grid.wide>div:nth-child(-n+2) { border-bottom:1px solid var(--edge); }
}
@container workspace (max-width:359px) {
  .portrait img { right:-31%; }
  .hero-actions button { padding-inline:10px; }
  .hero-primary i.el-icon-right { display:none; }
  .daily-grid strong { font-size:16px; }
  #app .shortcut { padding-inline:9px; }
  .shortcut i { display:none; }
  .desk-row small { font-size:12px; }
}
@container workspace (max-height:410px) {
  .runtime-page { padding:8px 12px 18px; }
  .dashboard-board { --gap:9px; }
  .runtime-hero { min-height:126px; }
  .hero-lead { min-height:126px; padding:9px 4%; }
  #app .runtime-hero h1 { font-size:23px; margin:.11em 0 .28em; }
  .runtime-hero .spark { display:none; }
  .daily-grid { padding:5px; }
  .daily-grid>div { gap:0 .5em; }
  .daily-grid strong { font-size:17px; }
  .shortcuts { grid-template-columns:repeat(auto-fit,minmax(21%,1fr)); }
  #app .shortcut { justify-content:center; min-height:44px; gap:4px; padding:.32em 2px; font-size:13px; border-radius:12px; }
  .shortcut .palette-icon { width:1.35em; height:1.35em; }
  .shortcut i { display:none; }
}
</style>
