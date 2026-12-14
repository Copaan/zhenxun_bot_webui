<template>
  <div class="runtime-page" @scroll.passive="onScroll">
    <section class="runtime-hero" :class="`is-${overallStatus}`">
      <div class="hero-copy">
        <div v-if="overview && !loadError" class="hero-presence"><span class="status-dot" :class="`is-${overallStatus}`" />{{ overview.protocols.connection_count }} 个机器人在线</div>
        <h1 aria-live="polite">{{ overallTitle }}</h1>
        <div class="hero-actions">
          <el-button :loading="refreshing" type="primary" @click="loadOverview(true)"><palette-icon v-if="!refreshing" name="refresh" :size="16" /> 重新检查</el-button>
          <span v-if="overview">{{ updatedAt }}</span>
        </div>
      </div>
      <div class="portrait" aria-hidden="true"><img :src="mahiroArt" alt=""></div>
    </section>

    <div v-if="loadError" class="inline-error" role="alert">
      <i class="el-icon-warning-outline"></i>
      <span>{{ loadError }}{{ overview ? " · 服务与连接显示上次检查结果" : "" }}</span>
    </div>

    <section v-if="overview" class="daily-grid" aria-label="今日概况">
      <div><palette-icon name="msg" /><span>今日消息</span><strong>{{ metrics.chat ?? "—" }}</strong></div>
      <div><palette-icon name="plug" /><span>插件调用</span><strong>{{ metrics.call ?? "—" }}</strong></div>
      <div><palette-icon name="box" /><span>{{ loadError ? '上次版本' : '当前版本' }}</span><strong>{{ overview.process.version && overview.process.version !== 'unknown' ? overview.process.version : '未识别' }}</strong></div>
      <div><palette-icon name="clock" /><span>运行时间</span><strong>{{ formatDuration(overview.process.uptime_seconds) }}</strong></div>
    </section>

    <div v-if="overview && metricsSettled && metrics.chat == null" class="inline-error" role="status">今日统计暂不可用</div>

    <div v-if="overview" class="runtime-columns">
      <div class="runtime-stack">
        <section v-if="overview.issues.length" class="summary-card todo-card">
          <div class="summary-heading">
            <h2>待办<span v-if="overview.issues.length" class="muted"> {{ overview.issues.length }} 项</span></h2>
          </div>
          <div class="issue-list">
            <article v-for="issue in visibleIssues" :key="issue.code" class="issue-row" :class="'is-' + issue.severity">
              <i :class="issue.severity === 'critical' ? 'el-icon-circle-close' : 'el-icon-warning-outline'"></i>
              <div><strong>{{ issue.title }}</strong><span>{{ issue.detail }}</span></div>
              <el-button v-if="menuAvailable($router.resolve(issue.action_route).route.path)" type="text" @click="goTo(issue.action_route)">{{ issue.action_label }}</el-button>
            </article>
          </div>
          <el-button v-if="overview.issues.length > 3" type="text" class="issues-toggle" :aria-expanded="String(issuesExpanded)" @click="issuesExpanded = !issuesExpanded">
            {{ issuesExpanded ? '收起' : '展开其余 ' + (overview.issues.length - 3) + ' 项' }}
          </el-button>
        </section>
        <section class="page-section">
          <div class="section-heading"><h2><palette-icon name="sys" /> 服务状态</h2><span v-if="loadError" class="muted">上次检查</span></div>
          <div v-for="service in services" :key="service.key" class="service-item">
            <span class="status-dot" :class="`is-${loadError ? 'unknown' : service.status}`"></span>
            <strong>{{ service.label }}</strong><span>{{ service.detail }}</span>
            <small v-if="service.meta" class="muted">{{ service.meta }}</small>
          </div>
        </section>
      </div>
      <div class="runtime-stack">
        <section v-if="showGettingStarted" class="summary-card getting-started">
          <div class="summary-heading">
            <h2>快速开始</h2>
            <span class="muted">{{ gettingStartedDone }} / {{ gettingStarted.length }} 已完成</span>
          </div>
          <ul class="start-list">
            <li v-for="item in incompleteGettingStarted" :key="item.key" class="start-row">
              <div><strong>{{ item.title }}</strong><span v-if="item.detail">{{ item.detail }}</span></div>
              <el-button type="text" @click="goTo(item.route)">{{ item.action }}</el-button>
            </li>
          </ul>
          <div class="summary-footer">
            <el-button v-if="menuAvailable('/ai/chat')" type="text" @click="goTo('/ai/chat?tab=persona')">聊天人设设置</el-button>
            <el-button type="text" class="start-hide" @click="hideGettingStarted">不再显示</el-button>
          </div>
        </section>
        <section class="page-section">
          <div class="section-heading"><h2><palette-icon name="bot" /> 机器人</h2><span class="muted">{{ loadError ? "上次检查" : overview.bots.length + " 个连接" }}</span></div>
        <div v-if="overview.bots.length" class="bot-list">
          <article v-for="bot in overview.bots" :key="bot.platform + ':' + bot.self_id" class="bot-row">
            <el-avatar :src="botIdentity(bot).ava_url || ''" :size="40" class="runtime-bot-avatar">{{ platformMark(bot) }}</el-avatar>
            <div><strong :title="botIdentity(bot).nickname">{{ botIdentity(bot).nickname || '昵称暂未获取' }}</strong><span>{{ bot.self_id }} · {{ platformName(bot) }}</span></div>
            <span class="muted">已连接 {{ formatDuration(bot.connect_seconds) }}</span>
          </article>
        </div>
        <div v-else class="empty-state">
          <img class="empty-art" :src="offlineIcon" alt="">暂无机器人连接
        </div>
        </section>
      </div>
    </div>

    <section ref="analyticsAnchor" class="page-section deferred-section">
      <div class="section-heading">
        <h2><palette-icon name="chart" /> 近 30 天统计</h2>
      </div>
      <dashboard-analytics v-if="analyticsVisible" />
      <el-button v-else-if="metricsSettled" @click="showAnalytics">加载统计</el-button>
      <div v-else class="empty-state">加载中…</div>
    </section>

    <section class="details-section">
      <button type="button" class="details-toggle" @click="detailsOpen = !detailsOpen">
        <span><palette-icon name="log" /><strong>运行详情与实时日志</strong></span>
        <i :class="detailsOpen ? 'el-icon-arrow-up' : 'el-icon-arrow-down'"></i>
      </button>
      <dashboard-runtime-details
        v-if="detailsOpen && overview"
        :overview="overview"
      />
    </section>
  </div>
</template>

<script>
import { isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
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
    offlineIcon: paletteAsset("offline.svg"),
    overview: null,
    metrics: {},
    metricsReadAt: 0,
    metricsSettled: false,
    hasScrolled: false,
    supportsObserver: typeof window.IntersectionObserver === "function",
    loadError: "",
    refreshing: false,
    analyticsVisible: false,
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
      return RUNTIME_TITLES[this.overallStatus] || "正在检查运行状态"
    },
    gettingStarted() {
      const state = this.overview?.getting_started || {}
      return [
        { key: "bot", title: "连接 QQ", detail: "支持 NapCat 等 OneBot 协议端或 QQ 官方机器人", done: !!this.overview?.bots.length, action: "去接入", route: "/protocol" },
        { key: "ai", title: "接入 AI 模型", detail: "", done: !!state.ai_ready, action: "去配置", route: "/ai" },
        { key: "superusers", title: "设置超级用户", detail: "填 QQ 号后可在聊天中使用管理指令", done: !!state.superusers, action: "去设置", route: "/system" },
      ].filter(item => this.menuAvailable(item.route))
    },
    gettingStartedDone() {
      return this.gettingStarted.filter((item) => item.done).length
    },
    incompleteGettingStarted() {
      return this.gettingStarted.filter((item) => !item.done)
    },
    showGettingStarted() {
      return !this.gettingStartedHidden && this.gettingStartedDone < this.gettingStarted.length
    },
    visibleIssues() {
      const priorities = { critical: 0, warning: 1, info: 2 }
      const issues = [...(this.overview?.issues || [])].sort((left, right) =>
        (priorities[left.severity] ?? 3) - (priorities[right.severity] ?? 3))
      return this.issuesExpanded ? issues : issues.slice(0, 3)
    },
    updatedAt() {
      if (!this.overview?.generated_at) return ""
      const time = new Date(this.overview.generated_at).toLocaleTimeString([], {
        hour: "2-digit", minute: "2-digit", second: "2-digit",
      })
      return this.loadError ? `上次成功于 ${time}` : `更新于 ${time}`
    },
    services() {
      if (!this.overview) return []
      return [
        {
          key: "database", ...this.overview.database,
          meta: this.overview.database.latency_ms == null ? "" : `${this.overview.database.latency_ms} ms`,
        },
        { key: "cache", ...this.overview.cache, meta: this.cacheModeDescription },
        {
          key: "protocol", label: "协议连接",
          status: this.overview.protocols.connection_count ? "ok" : "warning",
          detail: this.overview.protocols.connection_count
            ? `${this.overview.protocols.connection_count} 个机器人${this.loadError ? "曾在线" : "在线"}`
            : "等待机器人连接",
          meta: "",
        },
        {
          key: "websocket", label: "WebUI实时通道",
          status: this.overview.websocket.status, detail: this.overview.websocket.status === "ok" ? "服务端通道可用" : "请检查服务端通道",
          meta: `${this.overview.websocket.active_connections} 个连接`,
        },
      ]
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
      this.analyticsVisible = true
    },
    onScroll(event) {
      if (event.target.scrollTop > 0) {
        this.hasScrolled = true
        this.observeAnalytics()
      }
    },
    observeAnalytics() {
      if (!this.hasScrolled) return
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
    goTo(route) {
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

<style lang="scss" scoped>
.runtime-page { padding:20px max(2.7cqi, (100% - 1392px) / 2) 36px; color:var(--text-color); }
.runtime-hero, .section-heading, .hero-actions, .service-item, .issue-row, .bot-row, .details-toggle { display:flex; align-items:center; }
.runtime-hero { position:relative; isolation:isolate; overflow:hidden; min-height:clamp(180px,19cqi,236px); border-radius:24px; background:linear-gradient(115deg,#ffdee9,#ffe9d6 44%,#ffdeaf 76%,#ffefb8); color:#302e4a; }
.runtime-hero:before { content:""; position:absolute; inset:0; z-index:-2; background:radial-gradient(#fff9 1.5px,transparent 1.8px) 0 0/10px 10px; mask-image:linear-gradient(110deg,#000,transparent 22% 32%,#000 57%); }
.runtime-hero:after { content:"✦"; position:absolute; top:15%; left:49%; font-size:44px; color:white; text-shadow:44px -19px #f8a43b,27px 68px #ff98a4; transform:rotate(12deg); z-index:-1; }
.portrait { container-type:size; position:absolute; inset:0 0 0 auto; width:49%; z-index:-1; background:linear-gradient(175deg,#fdd497,#fff7c0); mask-image:linear-gradient(90deg,transparent,#000 30%); }
.portrait img { position:absolute; top:1%; right:clamp(2%, 16cqw - 56px, 8%); width:min(95%,420px); max-inline-size:185cqh; mask-image:linear-gradient(90deg,transparent,black 9% 92%,transparent); }
.hero-copy { width:57%; padding:24px 4%; }
.hero-presence,.hero-actions { display:flex; align-items:center; gap:10px; font-size:13px; font-weight:550; }
.hero-presence .status-dot { box-shadow:0 0 0 4px #fff8; }
#app .runtime-hero h1 { font:normal clamp(29px,3.7cqi,46px)/1.25 var(--palette-display); margin:10px 0 19px; }
.hero-actions { gap:14px; flex-wrap:wrap; font-size:12px; }
#app .hero-actions .el-button { background:#302e4a; color:white; padding:11px 16px; border:0; }
[data-theme=dark] .runtime-hero { background:linear-gradient(114deg,#45344e,#49384b 75%,#685566); color:var(--text-color); }
[data-theme=dark] .portrait { filter:brightness(.78); }
[data-theme=dark] .runtime-hero:before { opacity:.22; }
.muted { font-size: 12px; color: var(--text-color-secondary); }
.inline-error { display: flex; gap: 10px; align-items: center; margin-top: 12px; padding: 12px 16px; color: var(--el-color-danger); background: var(--el-color-danger-light-9); border: 1px solid var(--el-color-danger-light-7); }
.inline-error span { flex: 1; }
.runtime-columns { display:grid; grid-template-columns:1.16fr 1fr; gap:16px; margin-top:16px; }
.runtime-stack { display:flex; flex-direction:column; gap:16px; min-width:0; }
.runtime-stack .page-section { margin-top:0; flex:1; }
.service-item { gap:10px; min-height:44px; border-top:1px solid var(--border-color-light); font-size:14px; overflow-wrap:anywhere; }
.service-item strong { flex:none; min-width:5em; }
.service-item small { margin-left:auto; }
.status-dot { width: 9px; height: 9px; flex: 0 0 9px; border-radius: 50%; background: var(--el-color-info); }
.status-dot.is-ok { background: var(--el-color-success); }
.status-dot.is-warning { background: var(--el-color-warning); }
.status-dot.is-critical { background: var(--el-color-danger); }
.page-section, .details-section { margin-top: 16px; padding: 22px; border: 1px solid var(--border-color-light); border-radius: var(--palette-radius); background: var(--bg-color-secondary); }
.section-heading { justify-content: space-between; margin-bottom: 18px; }
.section-heading h2 { font-size: 17px; font-weight: 700; }
.issue-list, .bot-list { border-top: 1px solid var(--border-color); }
.issue-row { min-height: 68px; gap: 14px; border-bottom: 1px solid var(--border-color); }
.issue-row > i { color: var(--el-color-warning); font-size: 17px; font-weight: 700; }
.issue-row.is-critical > i { color: var(--el-color-danger); }
.issue-row > div { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 3px; }
.issue-row > div span { color: var(--text-color-secondary); }
.daily-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); padding:20px 0; margin-top:18px; background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:var(--palette-radius); }
.daily-grid > div { display:grid; grid-template-columns:auto 1fr; padding:0 2cqi; column-gap:1.2cqi; }
.daily-grid > div+div { border-left:1px solid var(--border-color-light); }
.daily-grid > div:nth-child(2){ --wash:var(--gold); }
.daily-grid > div:nth-child(3),.runtime-stack:last-child .page-section { --wash:var(--mint); }
.daily-grid > div:nth-child(4){ --wash:var(--lilac); }
.daily-grid .palette-icon { grid-row:span 2; align-self:center; width:44px; height:44px; padding:10px; background:color-mix(in srgb,var(--wash) 19%,transparent); border-radius:14px; }
.daily-grid strong { font-size:clamp(18px,2.1cqi,30px); line-height:1.28; overflow-wrap:anywhere; }
.daily-grid span { font-size:13px; color:var(--text-color-secondary); }
.runtime-stack:first-child .page-section { --wash:var(--sky); }
.bot-row { min-height: 64px; gap: 14px; border-bottom: 1px solid var(--border-color); }
.bot-row > div { display: flex; min-width: 0; flex: 1; flex-direction: column; }
.bot-row > div span { color: var(--text-color-secondary); font-family: Consolas, monospace; font-size: 12px; }
.bot-row > div strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.runtime-bot-avatar { flex: none; }.bot-row .muted { flex: none; font-size: 12px; }
.protocol-mark { display: grid; width: 34px; height: 34px; place-items: center; border: 1px solid var(--primary-color); color: var(--primary-color); font-weight: 700; }
.bot-adapter { color: var(--text-color-secondary); }
.empty-state { display: flex; min-height: 110px; align-items: center; justify-content: center; gap: 10px; color: var(--text-color-secondary); border: 1px dashed var(--border-color); }
.bot-list + .empty-state { margin-top: 16px; }
.start-list { margin: 0; padding: 0; border-top: 1px solid var(--border-color); list-style: none; }
.start-row { display: flex; min-height: 0; align-items: center; gap: 12px; padding: 10px 0; font-size: 13px; border-bottom: 1px solid var(--border-color); }
.start-row > div { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 3px; }
.start-row > div span { color: var(--text-color-secondary); }
.deferred-section { min-height: 260px; }
.details-section { padding: 0; overflow: hidden; }
.details-toggle { width: 100%; justify-content: space-between; padding: 20px 24px; color: var(--text-color); }
.details-toggle > span { display:flex;align-items:center;gap:10px; }
.summary-card { min-width: 0; padding: 14px 16px; border: 1px solid var(--border-color-light); border-radius: var(--palette-radius); background: var(--bg-color-secondary); }
.summary-heading, .summary-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.summary-heading { margin-bottom: 8px; }
.summary-heading h2 { margin: 0; font-size: 16px; font-weight:700; }
.summary-heading h2 .muted { margin-left: 6px; font-weight: normal; }
.summary-footer { margin-top: 8px; }
.summary-footer .el-button, .issues-toggle { padding: 4px 0; font-size: 12px; }
.summary-footer .start-hide { color: var(--text-color-secondary); }
.issues-toggle { margin-top: 10px; }
.summary-card .issue-row { min-height: 0; padding: 10px 0; gap: 8px; font-size: 13px; }
.summary-card .issue-row > i { font-size: 16px; }
.summary-card .issue-row > div { overflow-wrap: anywhere; }
.summary-card .issue-row .el-button { flex-shrink: 0; font-size: 12px; }
.summary-card .issue-row:last-child, .start-row:last-child { border-bottom: 0; }
.start-row .el-button { flex-shrink: 0; font-size: 12px; }
@container workspace (max-width: 950px) {
  .daily-grid .palette-icon { width:34px; height:34px; padding:6px; }
  .runtime-columns { grid-template-columns:1fr 1fr; gap:12px; }
  .page-section { padding:16px; min-width:0; }
  .bot-row { flex-wrap:wrap; gap:8px; }
  .hero-copy { width:60%; }
}
@container workspace (max-width: 715px) {
  .runtime-page { padding:12px 12px 22px; }
  .runtime-hero { min-height:162px; border-radius:20px; }
  .hero-copy { width:56%; padding:16px 0 16px 5%; }
  .runtime-hero:after { display:none; }
  .hero-presence { font-size:12px; }
  #app .runtime-hero h1 { font-size:clamp(20px,5.4cqi,30px); margin:8px 0; }
  .hero-actions { flex-direction:column-reverse; align-items:start; gap:8px; }
  .portrait { width:52%; }
  .portrait img { width:min(105%,282px); right:-5%; }
  .daily-grid { grid-template-columns:1fr 1fr; row-gap:16px; margin-top:12px; padding:16px 0; }
  .daily-grid > div { padding-inline:4cqi; column-gap:2cqi; }
  .daily-grid > div:nth-child(3) { border-left:0; }
  .runtime-columns { grid-template-columns:1fr; gap:12px; }
  .runtime-stack { display:contents; }
  .summary-card { order:-1; }
  .issue-row,.start-row { flex-wrap:wrap; }
  .bot-row > div span { overflow-wrap:anywhere; }
}
@container workspace (max-width:360px) {
  .daily-grid .palette-icon { display:none; }
  .daily-grid > div { grid-template-columns:1fr; }
}
@media(max-height:479px){ .runtime-hero {min-height:130px}.hero-copy{padding-block:10px} }
</style>
