<template>
  <div class="palette-shell" @keydown.esc="closeNavigation" :style="{ background: 'var(--bg-color)' }">
    <div class="flex">
      <div
        v-if="drawerOpen"
        class="mobile-sidebar-mask"
        aria-hidden="true"
        @click="closeNavigation"
      ></div>
      <!-- 侧边栏 -->
      <aside
        class="app-sidebar z-50 h-screen flex flex-col"
        :role="drawerOpen ? 'dialog' : null"
        :aria-modal="drawerOpen ? 'true' : null"
        aria-label="主导航"
        @keydown.tab="drawerOpen && cyclePanelFocus($event)"
        :class="{ 'is-mobile': isMobile || drawerOpen, 'compact': isCollapsed }" :inert="isMobile && !asideShow ? '' : null"
        :style="{
          width: getMenuWidth(),
          height: windowHeight + 'px',
          transform: getTransform(),
          backgroundColor: 'var(--bg-color-secondary)',
        }"
      >
        <div class="flex flex-col h-full overflow-hidden">
          <!-- 顶部内容 -->
          <div class="sidebar-scroll flex-1 overflow-y-auto">
            <div
              class="brand-area flex"
              :class="{ 'is-collapsed': isCollapsed }"
            >
              <div class="palette-brand" aria-label="真寻 Bot">
                <img :src="brandIcon" width="40" height="40" alt="">
                <span v-if="!isCollapsed">真寻 Bot<small>MAHIRO</small></span>
              </div>
              <button
                v-if="drawerOpen"
                type="button"
                class="mobile-sidebar-close"
                aria-label="关闭导航菜单"
                @click="closeNavigation"
              >
                <i class="el-icon-close"></i>
              </button>
            </div>

            <div class="sidebar-directory">
              <el-autocomplete v-if="drawerOpen" v-model="menuSearch" value-key="name" prefix-icon="el-icon-search" aria-label="搜索全部功能" placeholder="搜索全部功能" :fetch-suggestions="queryMenuSearch" @select="selectSearchResult" />
              <nav class="task-index" aria-label="工作区与任务">
                <section v-for="space in spaces" :key="space.id" :class="{ expanded: !isCollapsed && space === currentSpace }">
                  <button class="space-title" :data-workspace="space.id" type="button" :class="{ current: space === currentSpace, 'is-collapsed': isCollapsed }" :aria-label="space.name" :title="space.name" @click="enterSpace(space)">
                    <palette-icon :name="space.icon" /><b>{{ space.name }}</b>
                  </button>
                  <div v-if="!isCollapsed && space === currentSpace && space.items.length > 1" class="task-list" :data-workspace="space.id">
                    <template v-for="(task, n) in space.items">
                      <small v-if="space.grouped && (!n || task.group !== space.items[n-1].group)" :key="task.router + ':group'">{{ task.group }}</small>
                      <button :key="task.router" type="button" :aria-current="activeMenu === task.router ? 'page' : null" @click="handleSelect(task.router)">{{ task.name }}</button>
                    </template>
                  </div>
                </section>
              </nav>
            </div>
          </div>
        </div>
      </aside>

      <!-- 主内容区 -->
      <div
        class="app-content flex-1 flex flex-col"
        :class="{ 'rail-free': isMobile, 'keyboard-open': keyboardOpen, 'short-keyboard': keyboardOpen && windowHeight < 350 }"
        :inert="drawerOpen ? '' : null"
        :style="{
          width: contentWidth,
          height: windowHeight + 'px',
          overflow: 'hidden',
        }"
      >
        <!-- 顶部导航 -->
        <header
          class="app-header flex items-center justify-between sticky top-0 z-30"
        >
          <!-- 左侧功能区 -->
          <div class="header-group header-primary">
            <button
              v-if="isMobile"
              type="button"
              class="header-icon-button"
              aria-label="打开导航菜单"
              @click="toggleMenu"
            >
              <img :src="menuIcon" alt="" width="30" height="30">
            </button>
            <!-- 桌面端菜单展开/收起按钮 -->
            <button
              v-else
              type="button"
              class="header-icon-button"
              :aria-label="isCollapsed ? '展开导航菜单' : '收起导航菜单'"
              @click="toggleCollapse"
            >
              <i :class="isCollapsed ? 'el-icon-s-unfold' : 'el-icon-s-fold'"></i>
            </button>
            <transition name="title-slide" mode="out-in">
              <span :key="currentMenuName" class="header-title" aria-live="polite">{{ !currentSpace || currentSpace.id === 'desk' || (isMobile && activeMenu === '/ai/chat?tab=console') ? currentMenuName : currentSpace.name }}</span>
            </transition>

            <el-autocomplete
              v-if="!isMobile"
              v-model="menuSearch"
              class="global-search" aria-label="搜索全部功能"
              value-key="name"
              prefix-icon="el-icon-search"
              placeholder="搜索功能"
              :fetch-suggestions="queryMenuSearch"
              @select="selectSearchResult"
            />
            <el-tooltip :content="restartTooltip" placement="bottom">
              <el-badge :value="pendingRestartCount" :hidden="!pendingRestartCount" class="restart-badge">
                <button
                  type="button"
                  class="header-icon-button"
                  :disabled="!restartAvailable || restartLoading"
                  aria-label="重启真寻"
                  @click="restartWorker"
                >
                  <i v-if="restartLoading" class="el-icon-loading"></i><palette-icon v-else name="refresh" :size="18" />
                </button>
              </el-badge>
            </el-tooltip>
          </div>

          <!-- 右侧功能区 -->
          <div class="header-group header-actions">
            <el-tooltip :content="startupSummary.detail" placement="bottom" :disabled="startupDrawerVisible">
              <button
                type="button"
                class="startup-status"
                :class="`is-${startupSummary.status}`"
                :aria-label="startupSummary.label"
                @click="openStartupReport"
              >
                <i></i>
                <span class="hidden lg:inline">{{ startupSummary.label }}</span>
              </button>
            </el-tooltip>
            <el-tooltip :content="socketSummary.detail" placement="bottom">
              <span class="socket-status" :class="`is-${socketSummary.status}`">
                <i></i><span class="hidden lg:inline">{{ socketSummary.label }}</span>
              </span>
            </el-tooltip>
            <!-- 主题切换 -->
            <el-dropdown
              @command="handleThemeChange"
              trigger="click"
            >
              <button type="button" class="header-icon-button" aria-label="切换主题">
                <palette-icon name="ai" :size="19" />
              </button>
              <el-dropdown-menu
                slot="dropdown"
                class="shadow-lg overflow-hidden"
              >
                <el-dropdown-item
                  v-for="theme in appThemes"
                  :key="theme.value"
                  :command="theme.value"
                  class="flex items-center px-4 py-2 transition-all duration-200"
                >
                  <i
                    :class="theme.icon"
                    class="mr-2"
                    :style="{ color: theme.color }"
                  ></i>
                  <span :style="{ color: 'var(--text-color)' }">{{
                    theme.label
                  }}</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </el-dropdown>

            <!-- Bot 切换 -->
            <el-dropdown
              v-if="botState === 'ready'"
              placement="bottom-end"
              trigger="click"
              class="bot-switch-dropdown"
              @command="selectBot"
            >
              <button type="button" class="bot-switch flex items-center cursor-pointer group" aria-label="切换 Bot">
                <span class="mr-2 hidden md:inline" :style="{ color: 'var(--text-color)' }">切换 Bot</span>
                <el-image
                  :src="botInfo.ava_url || logoUrl"
                  class="bot-avatar rounded-full object-cover border-2"
                  :style="{ borderColor: 'var(--primary-color)' }"
                >
                  <img slot="error" class="w-full h-full object-cover" :src="logoUrl" alt="当前机器人头像" />
                </el-image>
                <i class="el-icon-arrow-down ml-1 hidden md:inline"></i>
              </button>
              <el-dropdown-menu slot="dropdown" class="bot-switch-menu">
                <el-dropdown-item
                  v-for="bot in botList"
                  :key="bot.bot_key"
                  :command="bot.bot_key"
                  :disabled="bot.bot_key === botInfo.bot_key"
                  class="bot-switch-item"
                >
                  <div class="bot-switch-identity"><el-image
                    :src="bot.ava_url || logoUrl"
                    class="w-9 h-9 rounded-full object-cover border-2"
                    :style="{ borderColor: 'var(--primary-color-light)' }"
                  >
                    <img slot="error" class="w-full h-full object-cover" :src="logoUrl" alt="机器人头像" />
                  </el-image><strong :title="bot.nickname">{{ bot.nickname }}</strong></div>
                  <div class="bot-switch-meta">
                    <span>{{ bot.runtime_bot_id }}</span><span>{{ bot.platform === "qq_official" ? "QQ 官方" : bot.platform === "onebot_v11" ? "OneBot V11" : bot.adapter }}</span>
                  </div>
                </el-dropdown-item>
              </el-dropdown-menu>
            </el-dropdown>
            <button
              v-else
              type="button"
              class="header-icon-button"
              aria-label="连接机器人"
              @click="navigateTo('/protocol')"
            >
              <i class="el-icon-connection"></i>
              <span class="hidden lg:inline">连接机器人</span>
            </button>

            <!-- 用户下拉菜单 -->
            <el-dropdown
              @command="dropdownClick"
              trigger="click"
              popper-class="account-dropdown-menu"
            >
              <button type="button" class="header-icon-button account-switch" aria-label="账户菜单">
                <i class="el-icon-user"></i>
                <span class="hidden md:inline">管理员</span>
                <i class="el-icon-arrow-down hidden md:inline"></i>
              </button>
              <el-dropdown-menu
                slot="dropdown"
                class="account-dropdown-menu shadow-lg overflow-hidden"
              >
                <el-dropdown-item
                  command="account-security"
                  class="account-dropdown-item flex items-center"
                >
                  <i
                    class="el-icon-lock mr-2"
                    :style="{ color: 'var(--primary-color)' }"
                  ></i>
                  <span :style="{ color: 'var(--text-color)' }">账户安全</span>
                </el-dropdown-item>
                <el-dropdown-item
                  divided
                  command="logout"
                  class="account-dropdown-item account-dropdown-danger flex items-center"
                >
                  <i
                    class="el-icon-switch-button mr-2"
                    :style="{ color: 'var(--danger-color)' }"
                  ></i>
                  <span :style="{ color: 'var(--danger-color)' }"
                    >退出登录</span
                  >
                </el-dropdown-item>
              </el-dropdown-menu>
            </el-dropdown>
          </div>
        </header>

        <!-- 主内容 -->
        <main
          class="app-main" :data-workspace="currentSpace && currentSpace.id"
          :style="{ backgroundColor: 'var(--bg-color)' }"
          @click="handleMainClick"
          @focusin="revealField"
        >
          <transition name="route-fade" mode="out-in">
            <bot-required-state
              v-if="routeBlockState"
              key="route-blocked"
              :state="routeBlockState"
              :has-supported-bot="hasSupportedBot"
              @configure="navigateTo('/protocol')"
              @retry="getBotInfo()"
              @switch-supported="switchToSupportedBot"
            />
            <router-view
              v-else
              ref="routeSurface"
              class="route-surface"
              :key="pageKey"
            />
          </transition>
        </main>
        <nav v-if="isMobile && !asideShow && !keyboardOpen" class="pocket-spaces" aria-label="切换工作区">
          <button v-for="space in spaces" :key="space.id" type="button" :data-workspace="space.id" :aria-label="space.name" :aria-current="space === currentSpace ? 'true' : null" @click="enterSpace(space)"><palette-icon :name="space.icon" />{{ space.name }}</button>
        </nav>
      </div>
    </div>
    <account-security-dialog
      :visible.sync="accountSecurityVisible"
      @password-reset="finishLogout"
    />
    <plugin-operation-dialog />
    <el-drawer
      title="启动事务"
      append-to-body
      :visible.sync="startupDrawerVisible"
      :size="isMobile ? '100%' : '460px'"
      custom-class="startup-drawer"
    >
      <div v-loading="startupReportLoading" class="startup-report">
        <div class="startup-report-summary">
          <strong>{{ startupSummary.label }}</strong>
          <span>{{ startupElapsed }}</span>
        </div>
        <div class="startup-report-row">
          <span>运行模式</span>
          <strong :class="{ 'is-failed': startupOperatingMode === 'management_only' }">
            {{ startupOperatingMode === "management_only" ? "仅管理面" : startupOperatingMode === "setup_only" ? "首次配置" : "正常" }}
          </strong>
        </div>
        <div class="startup-report-row">
          <span>Bot 事件入口</span>
          <strong>{{ startupReport.accepts_bot_events ? "开放" : "关闭" }}</strong>
        </div>
        <section v-if="startupReport.running_operations?.length" class="startup-report-section">
          <h3>正在并行准备</h3>
          <div v-for="operation in startupReport.running_operations" :key="operation.component_id" class="startup-report-row">
            <span>{{ operationLabel(operation) }}</span>
            <strong>进行中</strong>
          </div>
        </section>
        <div v-else-if="startupReport.current_operation" class="startup-current-operation">
          <span>当前事务</span>
          <strong>{{ operationLabel(startupReport.current_operation) }}</strong>
        </div>
        <section class="startup-report-section">
          <h3>阶段</h3>
          <div
            v-for="stage in startupStages"
            :key="stage.key"
            class="startup-report-row"
          >
            <span>{{ stage.label }}</span>
            <strong :class="`is-${stage.state}`">{{ stage.value }}</strong>
          </div>
        </section>
        <section v-if="startupReport.load_plan" class="startup-report-section">
          <h3>插件加载</h3>
          <div class="startup-report-row">
            <span>关键预载</span>
            <strong>{{ startupReport.load_plan.counts?.critical_preload || 0 }}</strong>
          </div>
          <div class="startup-report-row">
            <span>运行时加载</span>
            <strong>{{ startupReport.load_plan.counts?.runtime_load || 0 }}</strong>
          </div>
          <div class="startup-report-row">
            <span>完成进度</span>
            <strong>{{ startupReport.load_plan.completed || 0 }} / {{ startupReport.load_plan.total || 0 }}</strong>
          </div>
          <div v-if="startupReport.load_plan.failed_plugins?.length" class="startup-failures">
            {{ startupReport.load_plan.failed_plugins.join("、") }}
          </div>
        </section>
        <section v-if="lifecycleStatus.component_count" class="startup-report-section">
          <h3>生命周期</h3>
          <div class="startup-report-row">
            <span>组件就绪</span>
            <strong>{{ lifecycleReadyCount }} / {{ lifecycleStatus.component_count }}</strong>
          </div>
          <div class="startup-report-row">
            <span>当前变更</span>
            <strong>{{ lifecycleStatus.current_mutation?.kind || "无" }}</strong>
          </div>
          <div v-if="lifecycleStatus.current_mutation?.phase" class="startup-report-row">
            <span>事务阶段</span>
            <strong>{{ lifecycleStatus.current_mutation.phase }}</strong>
          </div>
          <div class="startup-report-row">
            <span>插件代际</span>
            <strong>{{ lifecycleStatus.plugin_runtime?.generation || 0 }}</strong>
          </div>
          <div v-if="lifecycleStatus.plugin_runtime?.last_operation" class="startup-report-row">
            <span>最近代码与配置更新</span>
            <strong>{{ runtimeApplyLabel(lifecycleStatus.plugin_runtime.last_operation.apply_mode) }}</strong>
          </div>
          <p v-if="lifecycleStatus.plugin_runtime?.last_operation?.changed?.length" class="startup-diagnostic">
            {{ lifecycleStatus.plugin_runtime.last_operation.changed.join('、') }}
            <span v-if="lifecycleStatus.plugin_runtime.last_operation.reason"> · {{ runtimeReasonLabel(lifecycleStatus.plugin_runtime.last_operation.reason) }}</span>
          </p>
          <p v-for="reason in lifecycleStatus.plugin_runtime?.pending_restart_reasons || []" :key="reason" class="startup-failures">{{ runtimeReasonLabel(reason) }}</p>
          <NetworkStatus :status="lifecycleStatus.network || {}" />
          <div v-if="lifecycleUnhealthyComponents.length" class="startup-failures">
            {{ lifecycleUnhealthyComponents.join("、") }}
          </div>
        </section>
        <section v-if="startupDegradedReasons.length" class="startup-report-section">
          <h3>降级原因</h3>
          <article
            v-for="reason in startupDegradedReasons"
            :key="`${reason.stage}-${reason.source_type}-${reason.source_id}-${reason.code}`"
            class="startup-diagnostic"
          >
            <div class="startup-diagnostic-heading">
              <strong>{{ degradedReasonLabel(reason) }}</strong>
              <time>{{ formatDiagnosticTime(reason.occurred_at) }}</time>
            </div>
            <code>{{ reason.code }}</code>
            <template v-if="diagnosticFor(reason)">
              <p>
                <strong>{{ diagnosticFor(reason).error_type }}</strong>
                {{ diagnosticFor(reason).summary }}
              </p>
              <small v-if="diagnosticDetail(diagnosticFor(reason))">
                {{ diagnosticDetail(diagnosticFor(reason)) }}
              </small>
            </template>
            <div v-if="reason.diagnostic_id" class="startup-diagnostic-id">
              <span>{{ reason.diagnostic_id }}</span>
              <el-button
                type="text"
                size="mini"
                icon="el-icon-document-copy"
                @click="copyDiagnosticId(reason.diagnostic_id)"
              >复制诊断ID</el-button>
            </div>
          </article>
        </section>
        <section class="startup-report-section">
          <h3>慢事务</h3>
          <div v-if="!startupSlowOperations.length" class="startup-empty">暂无慢事务</div>
          <div
            v-for="operation in startupSlowOperations"
            :key="`${operation.name}-${operation.duration_ms}`"
            class="startup-operation-row"
          >
            <span>{{ operationLabel(operation) }}</span>
            <strong>{{ formatDuration(operation.duration_ms) }}</strong>
          </div>
        </section>
      </div>
    </el-drawer>
  </div>
</template>

<script>
import AccountSecurityDialog from "@/components/account/AccountSecurityDialog"
import NetworkStatus from "@/components/system/NetworkStatus"
import BotRequiredState from "@/components/common/BotRequiredState"
import PluginOperationDialog from "@/components/store/PluginOperationDialog"
import EventBus from "@/utils/event-bus"
import { clearAuthenticationState } from "@/utils/auth-session"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { availableSpaces, paletteAsset, taskKey, surfaceKey, extensionEntries } from "@/utils/workspaces"
import { clearAllDirtyStates, hasDirtyState } from "@/utils/dirty-state"
import { requestRestartWithRecovery } from "@/utils/restart-flow"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import { pluginOperationResult } from "@/utils/plugin-operation"
import { cyclePanelFocus, revealField } from "@/utils/panel-focus"
export default {
  name: "MainHome",
  components: { AccountSecurityDialog, BotRequiredState, PluginOperationDialog, NetworkStatus },
  data() {
    return {
      accountSecurityVisible: false,
      brandIcon: paletteAsset("mahiro-mark.svg"),
      menuIcon: paletteAsset("menu.svg"),
      logoUrl: paletteAsset("bot-mark.svg"),
      menuSearch: "",
      socketStates: { status: "connecting", log: "idle", chat: "idle" },
      startupStatus: { state: "starting", stages: {}, errors: [] },
      startupReport: { state: "starting", stages: {}, errors: [] },
      lifecycleStatus: {
        component_count: 0,
        state_counts: {},
        components: [],
      },
      startupDrawerVisible: false,
      startupReportLoading: false,
      startupPollTimer: null,
      pluginOperationTimer: null, pluginOperationController: null, pluginReadSequence: 0,
      asideShow: false,
      isCollapsed: false,
      isMobile: false,
      compact: false,
      collapsePreference: null,
      menus: [], keyboardOpen: false,
      ext: { pages: [], state: 'idle', serial: 0 },
      botState: "loading",
      botInitialized: false,
      botRequestSequence: 0,
      restartLoading: false,
      windowHeight: window.innerHeight,
    }
  },
  watch: {
    '$route.path'(next, prev) {
      if (this.pluginRoute(next) && (!this.pluginRoute(prev) || this.ext.state === 'idle'))
        this.loadExtensions(true)
    },
    currentTask: { immediate: true, handler(task) {
      if (task) {
        sessionStorage.setItem('journal-task:' + this.currentSpace.id, task.router)
        this.revealMenuItem()
      }
    } },

    '$store.state.pluginOperation.active'(active) {
      if (!active && this.pluginRoute(this.$route.path)) this.loadExtensions(true)
      if (active) this.schedulePluginOperation()
      else if (this.$store.state.pluginOperation.applyMode === 'unknown') this.schedulePluginOperation()
      else this.pausePluginOperation()
    },
    drawerOpen(open) {
      if (open) {
        this.$nextTick(() => {
          if (this.drawerOpen) this.$el.querySelector('.mobile-sidebar-close')?.focus({ preventScroll: true })
        })
        this.revealMenuItem()
      }
    },
    isCollapsed(collapsed) { if (!collapsed) this.revealMenuItem() },
    asideShow() {
      EventBus.$emit("sidebar-aside", {
        asideShow: this.asideShow,
        timestamp: Date.now(),
      })
    },
  },
  computed: {
    spaces() { return availableSpaces(this.menus, this.ext.pages) },
    activeMenu() { return taskKey(this.$route) },
    pageKey() { return JSON.stringify([surfaceKey(this.$route), this.routeRequiresBot && this.botInfo.bot_key]) },
    currentSpace() { return this.spaces.find(space => space.items.some(item => item.router === this.activeMenu)) },
    currentTask() { return this.currentSpace?.items.find(task => task.router === this.activeMenu) },
    currentMenuName() { return this.currentTask?.name || this.$route.name || "真寻" },
    botInfo() {
      return this.$store.state.botInfo || {}
    },
    botList() { return this.$store.state.botIdentities },
    routeRequiresBot() {
      return this.$route.matched.some((record) => record.meta.requiresBot)
    },
    requiredCapability() {
      const record = [...this.$route.matched]
        .reverse()
        .find((item) => item.meta.requiredCapability)
      return record ? record.meta.requiredCapability : ""
    },
    hasSupportedBot() {
      return Boolean(this.requiredCapability) && this.botList.some(
        (item) => item.capabilities?.[this.requiredCapability]
      )
    },
    routeBlockState() {
      if (!this.routeRequiresBot) return ""
      if (this.botState !== "ready") return this.botState
      if (
        this.requiredCapability &&
        !this.botInfo.capabilities?.[this.requiredCapability]
      ) {
        return "unsupported"
      }
      return ""
    },
    drawerOpen() { return this.isMobile ? this.asideShow : this.compact && !this.isCollapsed },
    contentWidth() {
      if (this.isMobile) return "100%"
      return this.drawerOpen ? "100%" : `calc(100% - ${this.getMenuWidth()})`
    },
    socketSummary() {
      const state = this.socketStates.status
      if (state === "connected") {
        return { status: "ok", label: "实时通道正常", detail: "WebUI状态通道已连接" }
      }
      if (state === "reconnecting") {
        return { status: "warning", label: "正在重连", detail: "状态通道断开，正在自动重连" }
      }
      return { status: "warning", label: "正在连接", detail: "正在建立WebUI状态通道" }
    },
    startupSummary() {
      const state = this.startupStatus.state || "starting"
      if (this.startupStatus.operating_mode === "setup_only") return { status: "warning", label: "等待配置", detail: "首次配置尚未完成，Bot运行时和数据库暂未启动" }
      if (state === "warmup_ready") return { status: "ok", label: "服务正常", detail: "服务启动正常" }
      if (state === "runtime_ready") return { status: "warning", label: "服务预热", detail: "Bot运行时已就绪，渲染与AI服务正在预热" }
      if (state === "degraded") {
        const reason = (this.startupStatus.degraded_reasons || [])[0]
        const source = reason?.display_name || reason?.source_id
        const stage = this.startupStageLabel(reason?.stage)
        return { status: "warning", label: "部分降级", detail: source ? `${stage}：${source} (${reason.code})` : `启动完成，但有 ${this.startupStatus.errors?.length || 1} 项能力降级` }
      }
      if (state === "failed") return { status: "danger", label: "启动异常", detail: "Bot运行时初始化失败，管理功能仍可用于诊断" }
      if (state === "unknown") return { status: "unknown", label: "启动状态暂不可读取", detail: "启动状态接口请求失败，无法确认当前启动状态，稍后会自动重试" }
      return { status: "warning", label: "运行时初始化", detail: "WebUI与数据库已可用，Bot事件暂不处理" }
    },
    startupElapsed() {
      return this.formatDuration(this.startupReport.elapsed_ms || this.startupStatus.elapsed_ms || 0)
    },
    startupOperatingMode() {
      return this.startupReport.operating_mode || this.startupStatus.operating_mode || "normal"
    },
    startupStages() {
      const stages = this.startupReport.stages || this.startupStatus.stages || {}
      const labels = { management: "管理服务", runtime: "Bot运行时", warmup: "服务预热" }
      return ["management", "runtime", "warmup"].map((key) => {
        const stage = stages[key] || { state: "pending", duration_ms: null }
        const value = stage.state === "completed"
          ? this.formatDuration(stage.duration_ms)
          : stage.state === "failed" ? "失败" : stage.state === "running" ? "进行中" : stage.state === "skipped" ? "待首次配置" : "等待"
        return { key, label: labels[key], state: stage.state, value }
      })
    },
    startupSlowOperations() {
      return (this.startupReport.slow_operations || this.startupStatus.slow_operations || []).slice(0, 12)
    },
    startupDegradedReasons() {
      return this.startupReport.degraded_reasons || this.startupStatus.degraded_reasons || []
    },
    startupDiagnosticMap() {
      return (this.startupReport.diagnostics || []).reduce((result, diagnostic) => {
        result[diagnostic.diagnostic_id] = diagnostic
        return result
      }, {})
    },
    lifecycleReadyCount() {
      const states = this.lifecycleStatus.state_counts || {}
      return Number(states.ready || 0)
    },
    lifecycleUnhealthyComponents() {
      return (this.lifecycleStatus.components || [])
        .filter((component) => ["degraded", "failed"].includes(component.state))
        .slice(0, 8)
        .map((component) => component.component_id)
    },
    restartSnapshot() { return this.$store.state.restartStatus.snapshot },
    restartAvailable() { return this.restartSnapshot.launcher_managed },
    pendingRestartCount() { return this.restartSnapshot.pending_count },
    pendingRestartReasons() { return this.restartSnapshot.pending_reasons },
    restartStatusUnknown() { return !this.$store.state.restartStatus.known },
    restartTooltip() { return this.$store.getters["restartStatus/message"] },
  },
  created() {
    this.getBotInfo()
  },
  mounted() {
    this._stopNetworkWatch = onBusinessNetworkChange(this.handleRecoveryNetwork)
    this.getMenus()
    this.loadStartupStatus()
    this.restorePluginOperation()
    this.$store.dispatch("initStatusSocket")
    window.visualViewport?.addEventListener("resize", this.handleResize)
    window.visualViewport?.addEventListener("scroll", this.fitViewport)
    document.addEventListener("focusin", this.onFieldFocus)
    document.addEventListener("focusout", this.onFieldFocus)
    window.addEventListener("resize", this.handleResize)
    window.addEventListener("zhenxun-websocket-state", this.handleSocketState)
    window.addEventListener("zhenxun-auth-expired", this.closeSockets)
    window.addEventListener("zhenxun-auth-expired", this.expireExtensions)
    document.addEventListener("visibilitychange", this.pluginOperationVisibility)
    window.addEventListener("zhenxun-restart-status-changed", this.loadRestartStatus)
    const savedCollapse = localStorage.getItem("menuCollapsed")
    this.collapsePreference =
      savedCollapse == null ? null : savedCollapse === "true"
    this.fitViewport()
    this.applyScreenState(true)
  },
  beforeDestroy() {
    this.ext.serial++
    this.pauseStatusReads()
    this.pausePluginOperation()
    document.removeEventListener("visibilitychange", this.pluginOperationVisibility)
    this._stopNetworkWatch?.()
    window.visualViewport?.removeEventListener("resize", this.handleResize)
    window.visualViewport?.removeEventListener("scroll", this.fitViewport)
    document.removeEventListener("focusin", this.onFieldFocus)
    document.removeEventListener("focusout", this.onFieldFocus)
    window.clearTimeout(this._keyboardTimer)
    document.body.style.removeProperty("--panel-height")
    document.body.style.removeProperty("--panel-offset")
    document.body.classList.remove("compact-calendar", "short-panel")
    window.cancelAnimationFrame(this._menuFrame)
    window.removeEventListener("resize", this.handleResize)
    window.removeEventListener("zhenxun-websocket-state", this.handleSocketState)
    window.removeEventListener("zhenxun-auth-expired", this.closeSockets)
    window.removeEventListener("zhenxun-auth-expired", this.expireExtensions)
    window.removeEventListener("zhenxun-restart-status-changed", this.loadRestartStatus)
    if (this.startupPollTimer) window.clearTimeout(this.startupPollTimer)
    document.body.style.overflow = ""
  },
  inject: ["setAppTheme", "appThemes"],
  provide() { return {
    menuAvailable: path => this.spaces.some(space => space.items.some(task => task.path === path)),
    extensionHost: { state: this.ext, refresh: () => this.loadExtensions(true) }
  } },
  methods: {
    pluginRoute(path) {
      return ['/plugin', '/store', '/plugin-policy'].includes(path) || path.startsWith('/plugin/extension/')
    },
    expireExtensions() {
      this.ext.serial++
      this.ext.pages = []
      this.ext.state = 'expired'
      this._catalog = null
    },
    loadExtensions(force = false) {
      if (this.ext.state === 'expired') return
      if (!this.menus.some(menu => String(menu.router).replace(/^\/+/, '') === 'plugin')) return
      if (this._catalog && !force) return this._catalog
      if (!force && ['ready','absent'].includes(this.ext.state)) return
      const serial = ++this.ext.serial
      if (this.ext.state === 'idle') this.ext.state = 'busy'
      this._catalog = this.getRequest(this.$root.prefix + '/extensions/v1/catalog', {}, { suppressErrorToast: true })
        .then(res => {
          if (serial !== this.ext.serial) return
          if (res?.suc !== true || res.data?.v !== 1 || !Array.isArray(res.data.pages)) throw new Error('bad manifest')
          this.ext.pages = extensionEntries(res.data)
          this.ext.state = 'ready'
        })
        .catch(error => {
          if (serial !== this.ext.serial) return
          this.ext.pages = []
          const response = error?.response
          this.ext.state = response?.status === 409 && response.data?.detail === 'extension_runtime_pending'
            ? 'starting' : response?.status === 404 ? 'absent' : 'error'
        }).finally(() => { if (serial === this.ext.serial) this._catalog = null })
      return this._catalog
    },
    cyclePanelFocus,
    revealField,
    revealMenuItem() {
      window.cancelAnimationFrame(this._menuFrame)
      this._menuFrame = window.requestAnimationFrame(() => {
        if (this.isCollapsed || (this.isMobile && !this.asideShow)) return
        this.$el.querySelector('.task-list [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      })
    },
    runtimeApplyLabel(mode) {
      return { hot_reloaded: "插件已热重载", config_reloaded: "配置已应用", component_restarted: "组件已重建", webui_refresh: "页面资源已更新", restart_pending: "等待重启", restart_requested: "已请求重启", failed: "更新失败", rolled_back: "更新已回滚" }[mode] || "状态未确认"
    },
    runtimeReasonLabel(reason) {
      const labels = { dependencies_changed: "依赖声明变化，需要重启", plugin_dependencies_changed: "插件依赖变化，需要重启", builtin_plugin: "内置插件变化，需要重启", library_plugin: "库插件变化，需要重启", orm_model_changed: "数据库模型变化，需要重启", orm_model_new_plugin: "新插件包含数据库模型，需要重启", external_patch: "插件修改了外部模块，需要重启", thread_or_process: "插件使用了线程或进程，需要重启", dependency_missing: "缺少第三方依赖，需要安装后重启", plugin_not_hot_reloadable: "此插件不能安全热重载", import_time_config_consumer_requires_restart: "配置消费者需要重启", component_rollback_failed: "组件重建失败，需要重启", plugin_classification_miss: "插件需在启动早期加载，重启后生效" }
      if (String(reason).startsWith("environment:")) return `环境配置 ${reason.slice(12)} 需要重启`
      return labels[reason] || `更新原因：${reason}`
    },
    handleRecoveryNetwork(frozen) {
      this.pauseStatusReads()
      if (frozen) this.$store.dispatch("restartStatus/invalidate")
      this.pausePluginOperation()
      if (this.startupPollTimer) window.clearTimeout(this.startupPollTimer)
      this.startupPollTimer = null
      if (!frozen && !this._isDestroyed && !this._isBeingDestroyed) {
        this.loadStartupStatus()
        this.$store.dispatch("initStatusSocket")
        this.restorePluginOperation()
      }
    },
    startupStageLabel(stage) {
      return { management: "管理阶段", runtime: "运行时", warmup: "预热阶段" }[stage] || "启动阶段"
    },
    degradedReasonLabel(reason) {
      const source = reason.display_name || reason.source_id || "未知来源"
      return `${this.startupStageLabel(reason.stage)} · ${source}`
    },
    diagnosticFor(reason) {
      return this.startupDiagnosticMap[reason.diagnostic_id] || null
    },
    diagnosticDetail(diagnostic) {
      const details = diagnostic?.details || {}
      if (details.filename) {
        const position = [details.line, details.column].filter(Boolean).join(":")
        return `${details.filename}${position ? ` · ${position}` : ""}`
      }
      if (details.fields?.length) return `字段：${details.fields.join("、")}`
      return ""
    },
    formatDiagnosticTime(value) {
      if (!value) return ""
      try { return new Date(value).toLocaleString("zh-CN", { hour12: false }) } catch (error) { return value }
    },
    async copyDiagnosticId(value) {
      try {
        await navigator.clipboard.writeText(value)
      } catch (error) {
        const input = document.createElement("textarea")
        input.value = value
        input.style.position = "fixed"
        input.style.opacity = "0"
        document.body.appendChild(input)
        input.select()
        document.execCommand("copy")
        input.remove()
      }
      this.$message.success("诊断ID已复制")
    },
    pauseStatusReads() {
      this._startupRead?.controller.abort()
      this._startupRead = null
      window.clearTimeout(this.startupPollTimer)
      this.startupPollTimer = null
      this.$store.dispatch("restartStatus/pause")
    },
    loadStartupStatus() {
      if (document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken() || this._isDestroyed || this._isBeingDestroyed) return
      const epoch = businessNetworkEpoch()
      const token = getAuthToken()
      const pending = this._startupRead
      if (pending && pending.epoch === epoch && pending.token === token) return pending.promise
      pending?.controller.abort()
      window.clearTimeout(this.startupPollTimer)
      this.startupPollTimer = null
      const read = { epoch, token, controller: new AbortController() }
      this._startupRead = read
      read.promise = this.readStartupStatus(read).finally(() => {
        if (this._startupRead === read) this._startupRead = null
      })
      return read.promise
    },
    async readStartupStatus(read) {
      const { controller, token, epoch } = read
      const current = () => this._startupRead === read && !document.hidden && !isBusinessNetworkFrozen() && hasValidAuthToken() && token === getAuthToken() && epoch === businessNetworkEpoch() && !this._isDestroyed && !this._isBeingDestroyed
      try {
        const response = await this.getRequest(this.$root.prefix + "/system/startup/status", {}, { signal: controller.signal, suppressErrorToast: true })
        if (!current()) return
        if (response?.suc && response.data?.state) {
          if (this.startupStatus.boot_id !== response.data.boot_id) this.$store.dispatch("restartStatus/invalidate")
          this.startupStatus = response.data
          if (this.ext.state === 'starting' && response.data.accepts_bot_events === true &&
              !this._catalog && this.pluginRoute(this.$route.path)) this.loadExtensions(true)
          if (this.startupDrawerVisible) this.startupReport = { ...this.startupReport, ...response.data }
        } else this.startupStatus = { ...this.startupStatus, state: "unknown", errors: [{ code: "status_unavailable" }] }
      } catch (error) {
        if (!current()) return
        this.startupStatus = { ...this.startupStatus, state: "unknown", errors: [{ code: "status_unavailable" }] }
      }
      if (!current()) return
      await this.loadRestartStatus()
      if (!current()) return
      const settled = ["warmup_ready", "degraded", "failed", "unknown"].includes(this.startupStatus.state) && (this.restartStatusUnknown || !this.restartSnapshot.reconciliation_pending)
      this.startupPollTimer = window.setTimeout(this.loadStartupStatus, settled ? (this.isMobile ? 30000 : 10000) : 1200)
    },
    async openStartupReport() {
      this.startupDrawerVisible = true
      this.startupReportLoading = true
      this.startupReport = { ...this.startupStatus }
      try {
        const [response, lifecycleResponse] = await Promise.all([
          this.getRequest(
            `${this.$root.prefix}/system/startup/report`,
            {},
            { suppressErrorToast: true }
          ),
          this.getRequest(
            `${this.$root.prefix}/system/lifecycle/status`,
            {},
            { suppressErrorToast: true }
          ),
        ])
        if (response?.suc && response.data) this.startupReport = response.data
        if (lifecycleResponse?.suc && lifecycleResponse.data) {
          this.lifecycleStatus = lifecycleResponse.data
        }
      } finally {
        this.startupReportLoading = false
      }
    },
    operationLabel(operation) {
      const labels = {
        "warmup:renderer": "渲染准备",
        "warmup:resources": "资源完整性检查",
        "warmup:runtime_index": "运行索引准备",
        "warmup:ai": "AI 服务准备",
        "warmup:ai_sandbox": "AI 沙箱准备",
        "runtime:legacy_data": "旧业务数据修复"
      }
      if (labels[operation.name]) return labels[operation.name]
      const plugin = operation.details?.plugin_id
      if (plugin) return plugin
      return String(operation.name || "启动事务")
        .replace(/^plugin_import:/, "")
        .replace(/^native_(prebind_)?(startup|ready):/, "")
    },
    formatDuration(value) {
      const duration = Number(value || 0)
      return duration >= 1000
        ? `${(duration / 1000).toFixed(2)} s`
        : `${Math.round(duration)} ms`
    },
    pausePluginOperation() {
      this.pluginReadSequence++; clearTimeout(this.pluginOperationTimer); this.pluginOperationTimer = null
      this.pluginOperationController?.abort(); this.pluginOperationController = null
    },
    pluginOperationVisibility() {
      if (document.hidden) { this.pauseStatusReads(); this.pausePluginOperation() }
      else { this.loadStartupStatus(); this.restorePluginOperation() }
    },
    schedulePluginOperation() {
      clearTimeout(this.pluginOperationTimer)
      if (!this._isDestroyed && !this._isBeingDestroyed && !document.hidden && !isBusinessNetworkFrozen() && hasValidAuthToken()) this.pluginOperationTimer = setTimeout(() => this.restorePluginOperation(), 1500)
    },
    async restorePluginOperation() {
      this.pausePluginOperation()
      if (this._isDestroyed || this._isBeingDestroyed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      let saved
      const raw = sessionStorage.getItem("zhenxun_plugin_operation")
      try { saved = JSON.parse(raw || "null") } catch (error) { saved = null }
      if (!saved?.operationId) return
      const sequence = this.pluginReadSequence
      const epoch = businessNetworkEpoch()
      const token = getAuthToken()
      const current = () => sequence === this.pluginReadSequence && raw === sessionStorage.getItem('zhenxun_plugin_operation') && !document.hidden && !isBusinessNetworkFrozen() && hasValidAuthToken() && token === getAuthToken() && epoch === businessNetworkEpoch() && !this._isDestroyed && !this._isBeingDestroyed
      const controller = new AbortController(); this.pluginOperationController = controller
      const options = { signal: controller.signal, suppressErrorToast: true }
      const context = { action: saved.action || "install", pluginName: saved.pluginName || "插件" }
      try {
        const response = await this.getRequest(`${this.$root.prefix}/store/operations/${saved.operationId}`, {}, options)
        if (!current()) return
        if (response?.suc && response.data) {
          const entry = response.data
          if (entry.status === "running") {
            this.$store.commit("START_PLUGIN_OPERATION", { ...context, title: "插件操作仍在进行", message: "页面已恢复操作进度，请等待后端完成。" })
            this.schedulePluginOperation()
            return
          }
          const result = pluginOperationResult(entry, this.restartAvailable, saved.store)
          if (['preparing', 'applying', 'verifying'].includes(result.applyMode)) {
            this.$store.commit("START_PLUGIN_OPERATION", { ...context, title: result.title, message: result.message })
            this.schedulePluginOperation()
            return
          }
          if (saved.dismissed && result.applyMode === 'restart_pending') return
          this.$store.commit("START_PLUGIN_OPERATION", { ...context, title: "插件操作结果", message: "正在恢复上次操作结果。" })
          this.$store.commit("FINISH_PLUGIN_OPERATION", result)
          return
        }
        const pendingResponse = await this.getRequest(`${this.$root.prefix}/store/transactions/pending`, {}, options)
        if (!current()) return
        const store = ['zhenxun', 'nonebot'].find(key => pendingResponse?.data?.[key]?.operations?.some(operation => operation.operation_id === saved.operationId))
        const transaction = store && pendingResponse.data[store]
        if (transaction) {
          const mode = { pending_restart: transaction.preparation_only ? 'preparing' : 'restart_pending', migration_blocked: 'attention_required', verification_pending: 'verifying', preparing: 'preparing', building: 'preparing', applying: 'applying', committing: 'verifying', settling: 'verifying', rolling_back: 'verifying', committed: 'applied', cleanup_pending: 'cleanup_pending', recovery_required: 'recovery_required', failed: transaction.rollback_confirmed ? 'rolled_back' : 'recovery_required' }[transaction.state]
          if (saved.dismissed && mode === 'restart_pending') return
          this.$store.commit("START_PLUGIN_OPERATION", { ...context, ...this.pluginTransactionNotice(transaction) })
          if (['verifying', 'preparing', 'applying'].includes(mode)) this.schedulePluginOperation()
          else this.$store.commit("FINISH_PLUGIN_OPERATION", pluginOperationResult({ status: transaction.state, result: { apply_mode: mode, transaction_state: transaction.state, cleanup_error: transaction.cleanup_error } }, this.restartAvailable, store))
          return
        }
      } catch (error) {
        if (!current()) return
      }
      if (saved.dismissed) return
      this.$store.commit("START_PLUGIN_OPERATION", context)
      this.$store.commit("FINISH_PLUGIN_OPERATION", pluginOperationResult({}, this.restartAvailable, saved.store))
      this.schedulePluginOperation()
    },
    /**
     * 按插件事务状态生成恢复进度提示
     * @param {Object} transaction 待处理插件事务
     * @returns {{title: string, message: string}} 提示标题与说明
     */
    pluginTransactionNotice(transaction) {
      const notices = {
        building: ["插件事务正在准备", "正在构建插件依赖，请等待完成。"],
        pending_restart: ["插件事务等待重启", "插件修改已暂存，重启后统一应用。"],
        migration_blocked: ["等待手工数据库迁移", "数据库迁移未完成，插件修改暂未应用；完成手工处理后再验证。"],
        verification_pending: ["插件事务等待验证", "插件修改已应用，正在等待新进程启动验证。"],
        committed: ["插件事务已完成", "插件修改已生效。"],
        cleanup_pending: ["插件事务已完成", "插件修改已生效，旧文件清理待完成。"],
        recovery_required: ["插件事务需要恢复", "插件事务未能完成，需要恢复后才能继续操作。"],
        failed: ["插件事务失败", transaction.rollback_confirmed ? "插件修改应用失败，已回滚。" : "插件修改应用失败，回滚尚未确认。"],
      }
      const [title, message] = notices[transaction.state] || ["插件事务状态未确认", "正在恢复上次插件操作结果。"]
      return { title, message }
    },
    handleSocketState(event) {
      const channel = event.detail?.channel
      if (channel && Object.prototype.hasOwnProperty.call(this.socketStates, channel)) {
        this.$set(this.socketStates, channel, event.detail.status)
        if (channel === "status" && event.detail.status === "connected") this.loadStartupStatus()
      }
    },
    loadRestartStatus(event) {
      return this.$store.dispatch("restartStatus/refresh", {
        request: options => this.getRequest(this.$root.prefix + "/system/restart/status", {}, options),
        alive: () => !this._isDestroyed && !this._isBeingDestroyed,
        bootId: this.startupStatus.boot_id || "",
        force: event?.type === "zhenxun-restart-status-changed",
      })
    },
    async restartWorker() {
      if (!this.restartAvailable || this.restartLoading) return
      this.restartLoading = true
      const warning = hasDirtyState()
        ? "当前页面有尚未保存的修改，重启后这些修改会丢失。是否继续重启？"
        : "重启会短暂断开所有 Bot 和 WebUI 连接，是否继续？"
      try {
        await this.$confirm(warning, "确认重启", { type: "warning", confirmButtonText: "确认重启" })
      } catch (error) { this.restartLoading = false; return }
      if (this._isDestroyed || this._isBeingDestroyed) { this.restartLoading = false; return }
      try {
        await requestRestartWithRecovery(this, {
          request: () => this.postRequest(`${this.$root.prefix}/system/restart`, {}),
          recovery: { returnRoute: this.$route.fullPath, message: "正在等待 launcher 启动新的真寻进程。" },
        })
      } catch (error) {
        this.$message.error(error.response?.data?.detail || error.message || "重启请求失败。")
      } finally {
        this.restartLoading = false
      }
    },
    enterSpace(space) {
      if (this.isCollapsed && space === this.currentSpace) { this.toggleCollapse(); return }
      if (space === this.currentSpace) { if (this.isMobile && !this.asideShow) this.toggleMenu(); return }
      if (this.isCollapsed && space.items.length > 1 && !this.compact) this.toggleCollapse()
      const recent = sessionStorage.getItem('journal-task:' + space.id)
      const available = space.items.filter(task => {
        const capability = this.$router.resolve(task.router).route.meta.requiredCapability
        return !capability || Boolean(this.botInfo.capabilities?.[capability])
      })
      this.handleSelect((available.find(task => task.router === recent) || available[0] || space.items[0]).router)
    },
    async selectBot(botKey) {
      if (botKey === this.botInfo.bot_key) return
      if (this.routeRequiresBot && hasDirtyState(this.$route.path)) {
        try { await this.$confirm('切换机器人会放弃当前账号未保存的修改。', '切换机器人？', {type:'warning'}) } catch { return }
      }
      this.getBotInfo(botKey)
    },
    async queryMenuSearch(query, callback) {
      await this.loadExtensions()
      const keyword = String(query || "").trim().toLowerCase()
      const results = this.spaces.flatMap(space => space.items.filter(task => `${space.name} ${task.group} ${task.name} ${task.alias || ''} ${task.router}`.toLowerCase().includes(keyword)))
      callback(results.map((menu) => ({ ...menu, value: menu.name })))
    },
    selectSearchResult(menu) {
      this.menuSearch = ""
      this.handleSelect(menu.router)
    },
    normalizeRoute(route) {
      const value = String(route || "/")
      return value.startsWith("/") ? value : `/${value}`
    },
    /**
     * 当前页面内容平滑滚动回顶部
     */
    scrollContentTop() {
      const surface = this.$refs.routeSurface
      const element = surface && (surface.$el || surface)
      if (element && element.scrollTo) element.scrollTo({ top: 0, behavior: "smooth" })
    },
    navigateTo(route) {
      const target = this.normalizeRoute(route)
      if (target === this.$route.fullPath) {
        this.scrollContentTop()
        return Promise.resolve(false)
      }
      return new Promise((resolve) => {
        this.$router.push(
          target,
          () => resolve(true),
          () => resolve(false)
        )
      })
    },
    async dropdownClick(cmd) {
      if (cmd === "account-security") {
        this.accountSecurityVisible = true
      } else if (cmd === "logout") {
        if (hasDirtyState()) {
          try {
            await this.$confirm(
              "当前页面有尚未保存的修改，退出登录后这些修改会丢失。",
              "确认退出登录？",
              {
                confirmButtonText: "放弃修改并退出",
                cancelButtonText: "继续编辑",
                type: "warning",
              }
            )
          } catch {
            return
          }
        }
        this.finishLogout(true)
      }
    },
    closeSockets() {
      this.pauseStatusReads()
      this.$store.dispatch("restartStatus/invalidate", true)
      this.pausePluginOperation()
      window.clearTimeout(this.startupPollTimer)
      this.startupPollTimer = null
      this.$statusWebSocket.closeWebSocket()
      this.$logWebSocket.closeWebSocket()
      this.$chatWebSocket.closeWebSocket()
    },
    switchToSupportedBot() {
      const bot = this.botList.find(
        (item) => item.capabilities?.[this.requiredCapability]
      )
      if (bot) this.selectBot(bot.bot_key)
      else this.navigateTo("/protocol")
    },
    finishLogout(showMessage = false) {
      clearAllDirtyStates()
      this.closeSockets()
      clearAuthenticationState()
      window.sessionStorage.removeItem("zhenxunSetupToken")
      window.sessionStorage.removeItem("zhenxunSetupRestartReceipt")
      if (showMessage === true) {
        this.$message.success("已退出登录！")
      }
      this.$router.replace("/")
    },
    getMenuWidth() {
      if (this.isCollapsed) {
        return "var(--rail-width)"
      }
      return "calc(216px + env(safe-area-inset-left))"
    },
    getTransform() {
      if (this.isMobile) {
        return this.asideShow ? "translateX(0)" : "translateX(-100%)"
      }
      return this.asideShow ? "translateX(0)" : "translateX(-1%)"
    },
    onFieldFocus(event) {
      if (!window.visualViewport || !event.target.matches("input, textarea, [contenteditable]")) return
      // Safari 有时在最后一次 resize 之后才完成键盘的位移。
      window.clearTimeout(this._keyboardTimer)
      this._keyboardTimer = window.setTimeout(this.fitViewport, 400)
    },
    fitViewport() {
      const viewport = window.visualViewport
      const unzoomed = viewport && viewport.height > 0 && Math.abs(viewport.scale - 1) < 0.01
      const layout = Math.max(document.documentElement.clientHeight, window.innerHeight)
      this.windowHeight = unzoomed ? Math.round(viewport.height) : window.innerHeight
      this.keyboardOpen = !!unzoomed && layout - this.windowHeight > 100
      const offset = this.keyboardOpen
        ? Math.max(0, Math.min(layout - this.windowHeight, Math.round(viewport.offsetTop))) : 0
      // Element 的浮层挂在 body 下，软键盘出现时与工作区共享可视高度。
      const style = document.body.style
      style.setProperty("--panel-height", this.keyboardOpen ? this.windowHeight + "px" : "")
      style.setProperty("--panel-offset", offset ? offset + "px" : "")
      document.body.classList.toggle("compact-calendar", this.keyboardOpen || this.windowHeight <= 550)
      document.body.classList.toggle("short-panel", this.windowHeight < 250)
    },
    handleResize() {
      this.fitViewport()
      this.applyScreenState(false)
      if (!this.isCollapsed && (!this.isMobile || this.asideShow)) this.revealMenuItem()
      this.revealField({ target: document.activeElement })
    },
    applyScreenState(initial) {
      const wasMobile = this.isMobile
      const wasCompact = this.compact
      const { clientWidth: width, clientHeight: height } = document.documentElement
      this.isMobile = width < 520 || (width < 700 && height >= 480)
      this.compact = !this.isMobile && width < 1360
      if (!initial && wasMobile === this.isMobile && wasCompact === this.compact) return
      document.body.style.overflow = ""
      this.asideShow = !this.isMobile
      this.isCollapsed = this.compact || (!this.isMobile && Boolean(this.collapsePreference))
    },
    closeNavigation() {
      if (!this.drawerOpen) return
      if (this.isMobile) this.toggleMenu()
      else this.isCollapsed = true
      this.$nextTick(() => this.$el.querySelector('.header-primary button')?.focus())
    },
    handleMainClick() { this.closeNavigation() },
    async handleSelect(index) {
      const navigated = await this.navigateTo(index)
      if (navigated || index === this.$route.fullPath) this.closeNavigation()
    },
    toggleMenu() {
      this.asideShow = !this.asideShow
      if (this.isMobile) {
        document.body.style.overflow = this.asideShow ? "hidden" : ""
      }
    },
    toggleCollapse() {
      if (!this.isMobile) {
        this.isCollapsed = !this.isCollapsed
        if (this.compact) return
        this.collapsePreference = this.isCollapsed
        localStorage.setItem("menuCollapsed", this.isCollapsed)
        EventBus.$emit("sidebar-aside", {
          asideShow: !this.isCollapsed,
          timestamp: Date.now(),
        })
      }
    },
    getMenus() {
      this.getRequest(`${this.$root.prefix}/menu/get_menus`, {}, { suppressErrorToast: true }).then((resp) => {
        if (resp.suc) {
          this.menus = resp.data.menus
          if (!this.menus.some(m => String(m.router).replace(/^\/+/, '') === 'plugin')) this.ext.state = 'absent'
          if (this.pluginRoute(this.$route.path)) {
            this.loadExtensions()
          }
          this.$store.commit("SET_BOT_TYPE", resp.data.bot_type)
        } else {
          this.ext.state = 'error'
          this.$message.error(resp.info)
        }
      }).catch(() => {
        if (this.ext.state !== 'expired') {
          this.ext.state = 'error'
          this.$message.error("菜单加载失败，请刷新页面重试")
        }
      })
    },
    async getBotInfo(botKey) {
      const requestSequence = ++this.botRequestSequence
      const previousProfiles = this.$store.state.refreshedProfiles
      if (!this.botInfo.self_id) this.botState = "loading"
      try {
        const resp = await this.getRequest(
          `${this.$root.prefix}/main/get_base_info`,
          { bot_id: botKey || this.$store.state.selectedBotKey || undefined },
          { suppressErrorToast: true }
        )
        if (requestSequence !== this.botRequestSequence) return
        if (resp.suc) {
          const previousKey = this.botInfo.bot_key
          this.$store.commit("SET_BOT_IDENTITIES", { bots: resp.data || [], previousProfiles })
          if (!this.botList.length) {
            this.$store.commit("SET_BOT", null)
            this.botState = "empty"
          } else {
            const persistedKey = this.$store.state.selectedBotKey
            const selected =
              this.botList.find((bot) => botKey && bot.bot_key === botKey) ||
              this.botList.find(
                (bot) => !botKey && bot.bot_key === persistedKey
              ) ||
              this.botList.find((bot) => bot.is_select) ||
              this.botList[0]
            this.$store.commit("SET_BOT", selected)
            this.botState = "ready"
          }
          if (this.botInfo.bot_key !== previousKey) this.$store.commit("CLEAR_CHAT")
        } else {
          this.botState = this.botInfo.self_id ? "ready" : "error"
        }
      } catch (error) {
        if (requestSequence !== this.botRequestSequence) return
        this.botState = this.botInfo.self_id ? "ready" : "error"
      } finally {
        if (requestSequence === this.botRequestSequence) this.botInitialized = true
      }
    },
    handleThemeChange(command) {
      this.setAppTheme(command)
      EventBus.$emit("change-theme", { timestamp: Date.now() })
    },
  },
}
</script>

<style scoped>
.app-sidebar,
.app-content {
  transition: width 180ms ease, transform 180ms ease;
}

.app-sidebar {
  position: relative;
  border-right: 1px solid var(--border-color-light);
}

.app-sidebar.is-mobile {
  position: fixed;
  transition-property:transform;
  top: 0;
  left: 0;
  width:min(290px,90vw) !important;
  border-right: 0;
  border-radius: 0 16px 16px 0;
  box-shadow:none;
}
.app-sidebar.is-mobile[inert] { visibility:hidden; }

.mobile-sidebar-mask {
  position: fixed;
  inset: 0;
  z-index: 45;
  background: rgba(15, 23, 42, 0.4);
}

.mobile-sidebar-close {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  place-items: center;
  border-radius: 10px;
  color: var(--text-color-secondary);
  background: var(--bg-color-hover);
}

.brand-area {
  height: 84px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 14px 18px 8px;
}

.app-sidebar.is-mobile .brand-area {
  justify-content: space-between;
  padding: 16px 14px 8px 18px;
}

.brand-area.is-collapsed {
  height: 70px;
  padding: 10px;
}


.app-header {
  min-height: 64px;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border-color-light);
}

.header-group {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.header-title {
  display: inline-block;
  min-width: 0;
  max-width: 40vw;
  overflow: hidden;
  color: var(--text-color);
  font-size: 16px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-primary { flex: 1 1 0; }
.header-actions { flex: 0 0 auto; }
.header-actions > *, .header-primary > .restart-badge { flex-shrink: 0; }

.header-icon-button {
  display: inline-flex;
  min-width: 38px;
  height: 38px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  color: var(--primary-color);
  background: var(--bg-color-secondary);
  font-size: 16px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.2s, border-color 0.2s;
}

.header-icon-button span {
  color: var(--text-color);
  font-size: 14px;
}

.header-icon-button:hover:not(:disabled) {
  border-color: var(--primary-color-light-7);
  background: var(--primary-color-light-9);
}

.bot-avatar {
  width: 38px;
  height: 38px;
}

.header-icon-button:disabled { opacity: .45; cursor: not-allowed; }
.bot-switch-menu { width: 280px; max-width: calc(100vw - 24px); max-height: min(70vh, 600px); overflow-y: auto; }.bot-switch-item { height: auto !important; padding: 10px 12px !important; line-height: 1.4 !important; }.bot-switch-identity { display: flex; align-items: center; min-width: 0; gap: 10px; }.bot-switch-identity .el-image { flex: none; }.bot-switch-identity strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.bot-switch-meta { display: flex; justify-content: space-between; gap: 10px; margin-top: 5px; font-size: 12px; color: var(--text-color-secondary); }.bot-switch-meta span { min-width: 0; overflow-wrap: anywhere; }

.app-main {
  flex: 1;
  min-height: 0;
}

.route-surface {
  height: 100%;
  min-width: 0;
  overflow: auto;
}

.route-fade-enter-active {
  transition: opacity 300ms ease-in-out, transform 300ms ease-in-out;
}
.route-fade-enter {
  opacity: 0;
  transform: translateY(20px);
}
.title-slide-enter-active,
.title-slide-leave-active {
  transition: opacity 300ms ease, transform 300ms ease;
}
.title-slide-enter {
  opacity: 0;
  transform: translateY(-10px);
}
.title-slide-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
@media (prefers-reduced-motion: reduce) {
  .route-fade-enter-active,
  .title-slide-enter-active,
  .title-slide-leave-active {
    transition: opacity 120ms ease;
  }
  .route-fade-enter,
  .title-slide-enter,
  .title-slide-leave-to {
    transform: none;
  }
}

.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: var(--primary-color-light-9);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: var(--primary-color-light-7);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: var(--primary-color-light-5);
}

.global-search {
  flex: 1 1 180px;
  width: 180px;
  min-width: 0;
  max-width: 330px;
}

@media (max-width: 1199px) {
  .global-search { flex: 1 1 130px; width: 130px; max-width: 220px; }
}

::v-deep .global-search .el-input__inner {
  height: 38px;
  border-color: var(--border-color);
  border-radius: 10px;
  background: var(--bg-color);
  color: var(--text-color);
}

.socket-status,
.startup-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-color-secondary);
  font-size: 12px;
  white-space: nowrap;
}

@media (max-width: 767px) {
  .socket-status {
    display: none;
  }
}

.startup-status {
  min-height: 34px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.startup-status:focus-visible {
  outline: 2px solid var(--primary-color);
  outline-offset: 2px;
}

.socket-status i,
.startup-status i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--el-color-warning);
}

.socket-status.is-ok i,
.startup-status.is-ok i {
  background: var(--el-color-success);
}

.startup-status.is-danger i { background: var(--el-color-danger); }
.startup-status.is-unknown i { background: var(--el-color-info); }

::v-deep .startup-drawer {
  background: var(--bg-color-secondary);
  color: var(--text-color);
}

::v-deep .startup-drawer .el-drawer__body {
  min-height: 0;
  overflow: hidden;
}

.startup-report {
  height: 100%;
  overflow-y: auto;
  padding: 0 22px 28px;
}

.startup-report-summary,
.startup-current-operation,
.startup-report-row,
.startup-operation-row {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.startup-report-summary {
  padding: 4px 0 18px;
  border-bottom: 1px solid var(--border-color-light);
}

.startup-current-operation {
  align-items: flex-start;
  padding: 14px 0;
  color: var(--text-color-secondary);
}

.startup-current-operation strong,
.startup-operation-row span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.startup-report-section {
  padding: 18px 0 4px;
  border-top: 1px solid var(--border-color);
}

.startup-report-section h3 {
  margin: 0 0 12px;
  color: var(--text-color);
  font-size: 14px;
  letter-spacing: 0;
}

.startup-report-row,
.startup-operation-row {
  min-height: 34px;
  color: var(--text-color-secondary);
  font-size: 13px;
}

.startup-report-row strong,
.startup-operation-row strong {
  color: var(--text-color);
  font-weight: 600;
  white-space: nowrap;
}

.startup-report-row strong.is-failed,
.startup-failures {
  color: var(--danger-color);
}

.startup-failures,
.startup-empty {
  padding: 8px 0;
  overflow-wrap: anywhere;
  color: var(--text-color-secondary);
  font-size: 13px;
}

.startup-diagnostic {
  min-width: 0;
  margin-bottom: 10px;
  padding: 12px;
  border: 1px solid var(--danger-color);
  border-radius: 6px;
  background: var(--bg-color);
}

.startup-diagnostic-heading,
.startup-diagnostic-id {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.startup-diagnostic-heading strong,
.startup-diagnostic p,
.startup-diagnostic code,
.startup-diagnostic-id span {
  overflow-wrap: anywhere;
}

.startup-diagnostic-heading strong {
  color: var(--text-color);
  font-size: 13px;
}

.startup-diagnostic-heading time,
.startup-diagnostic-id {
  color: var(--text-color-secondary);
  font-size: 11px;
}

.startup-diagnostic > code {
  display: inline-block;
  margin-top: 8px;
  color: var(--danger-color);
  font-size: 12px;
}

.startup-diagnostic p {
  margin: 8px 0 0;
  color: var(--text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.startup-diagnostic small {
  display: block;
  margin-top: 5px;
  overflow-wrap: anywhere;
  color: var(--text-color-secondary);
  font-size: 11px;
}

.startup-diagnostic p strong {
  margin-right: 5px;
  color: var(--text-color);
}

.startup-diagnostic-id {
  margin-top: 8px;
  border-top: 1px solid var(--border-color-light);
  padding-top: 6px;
}

.sidebar-scroll::-webkit-scrollbar {
  width: 4px;
}
.sidebar-scroll::-webkit-scrollbar-track {
  background: transparent !important;
}

@media (max-width: 767px) {
  .app-header { min-height: 56px; padding: 9px 12px; }
  .header-group { gap: 8px; }
  .header-icon-button, .bot-avatar { min-width: 36px; width: auto; height: 36px; }
  .bot-avatar { width: 36px; }
  .startup-diagnostic-heading { align-items: flex-start; flex-direction: column; gap: 3px; }
}

.palette-shell { --rail-width:calc(84px + env(safe-area-inset-left)); }
.palette-shell > .flex { position:relative; top:var(--panel-offset); }
@media (any-pointer:coarse), (max-width:699px) {
  .palette-shell > .flex:has(.console-page) { position:fixed; inset-inline:0; overscroll-behavior:none; }
}
.palette-brand { display:flex; align-items:center; gap:10px; font-weight:750; font-size:21px; white-space:nowrap; }
.palette-brand small { display:block; font:700 10px/1.35 var(--ui-font); color:var(--primary-color); letter-spacing:.25em; }
.sidebar-directory { padding:0 8px; }
.task-index { padding:0 5px 14px; }
.task-index section + section { margin-top:5px; }
.space-title, .task-list button, .pocket-spaces button { cursor:pointer; background:transparent; color:var(--text-color); border:0; }
.space-title { display:flex; align-items:center; gap:13px; width:100%; min-height:50px; padding:8px 15px; border-radius:14px; text-align:left; }
.space-title.is-collapsed { flex-direction:column; gap:4px; justify-content:center; padding:7px 0; font-size:12px; min-height:60px; }
.space-title:hover, .task-list button:hover { background:var(--bg-color-hover); }
.space-title.current, .pocket-spaces button[aria-current] {
  background:color-mix(in srgb,var(--wash) 18%,var(--palette-paper));
  box-shadow:inset 4px 0 var(--wash);
}
.task-list { margin:6px 0 12px 23px; padding-left:10px; border-left:1px solid var(--border-color-light); }
.task-list small {
  display:flex; align-items:center; gap:7px; margin:14px 8px 4px 5px;
  color:color-mix(in srgb,var(--wash) 39%,var(--text-color)); font-size:12px; line-height:1.6; font-weight:700;
}
.task-list[data-workspace="ai"] small { color:var(--palette-violet-ink); }
.task-list[data-workspace="maintenance"] small { color:var(--info-color); }
.task-list small:first-child { margin-top:5px; }
.task-list small::before { content:""; width:7px; height:7px; background:var(--wash); transform:rotate(45deg); border-radius:2px; }
.task-list small::after { content:""; flex:1; height:1px; background:color-mix(in srgb,var(--wash) 36%,var(--border-color-light)); }
.task-list button { display:block; width:100%; padding:8px 10px; border-radius:10px; text-align:left; font-size:14px; }
.task-list button[aria-current] { color:var(--primary-color); background:var(--palette-tint); font-weight:650; }
.pocket-spaces { display:flex; flex:none; border-top:1px solid var(--border-color-light); background:var(--palette-paper); padding:5px 6px; z-index:2; }
.pocket-spaces button { flex:1; min-height:56px; display:grid; gap:3px; place-content:center; justify-items:center; font-size:12px; border-radius:14px; }
.pocket-spaces button[aria-current] { box-shadow:none; font-weight:700; }
.app-content { min-width:0; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) 0; }
.app-content.rail-free { padding-left:env(safe-area-inset-left); }
.app-content.keyboard-open { padding-bottom:0; }
.short-keyboard:has(.agent-console,.friend-manager-container.mobile-view-chat) .app-header { display:none; }
.app-header { container: topbar / inline-size; padding-inline:clamp(12px,2vw,38px); background:var(--bg-color); }
.header-title { font-size:clamp(15px,1.5vw,21px); font-weight:750; }
@container topbar (max-width:820px) {
  .account-switch :is(span,.el-icon-arrow-down) { display:none; }
}
@container topbar (max-width:670px) {
  .bot-switch > :is(span,.el-icon-arrow-down) { display:none; }
}
@container topbar (max-width:460px) {
  .header-primary:has(.global-search) .header-title { display:none; }
  .global-search ::v-deep .el-input__inner { padding-right:5px; }
}
.sidebar-scroll,.task-list { scrollbar-width:thin; }
.app-sidebar { padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom) env(safe-area-inset-left); }
.app-sidebar.is-mobile { top:var(--panel-offset); }
.sidebar-directory .el-autocomplete { width:100%; margin:8px 0 12px; flex:none; }
@media(min-height:610px) {
  .sidebar-scroll,.sidebar-directory,.task-index,.task-index .expanded { display:flex; flex-direction:column; min-height:0; }
  .sidebar-directory,.task-index { flex:1; }
  .brand-area,.space-title,.task-index section:not(.expanded) { flex:none; }
  .task-list { min-height:88px; overflow-y:auto; overscroll-behavior:contain; scroll-padding-block:5px; }
}
/* 矮窗将目录放在主入口旁，菜单和查找框不随长目录滚走。 */
@media(max-height:609px) {
  .app-sidebar.is-mobile { width:min(360px,94vw) !important; }
  .app-sidebar:not(.compact) .sidebar-scroll {
    display:grid; grid-template-rows:52px minmax(220px,1fr); grid-template-columns:56px 1fr 56px;
  }
  .app-sidebar.is-mobile .brand-area,.sidebar-directory,.task-index section { display:contents; }
  .app-sidebar:not(.is-mobile) .brand-area { grid-column:1/-1; height:52px; padding:6px; }
  .is-mobile .palette-brand,.mobile-sidebar-close { place-self:center; }
  .is-mobile .palette-brand span { display:none; }
  .mobile-sidebar-close { grid-column:3; min-width:44px; min-height:44px; }
  .sidebar-directory .el-autocomplete { grid-area:1/2; align-self:center; margin:0; min-width:0; }
  .app-sidebar:not(.compact) .task-index {
    grid-column:1/-1; display:grid; grid-template-rows:repeat(5,1fr); padding:0 6px;
  }
  .task-index:has(.task-list) { grid-template-columns:56px minmax(0,1fr); }
  .task-index:has(.task-list) .space-title {
    grid-column:1; flex-direction:column; justify-content:center; gap:0; padding:0; font-size:12px; min-height:44px;
  }
  .task-list { grid-area:1/2/-1/3; min-height:0; margin:0 0 0 6px; padding:0 0 0 6px; overflow-y:auto; overscroll-behavior:contain; }
  .task-list button { padding-inline:6px; }
}
@media(pointer:coarse),(max-width:699px){
  .task-list button,.mobile-sidebar-close,.startup-status,.bot-switch { min-height:44px; }
  .mobile-sidebar-close,.startup-status,.bot-switch { min-width:44px; justify-content:center; }
  .mobile-sidebar-close { flex-basis:44px; }
  .header-primary > button:first-child { background:transparent; border:none; padding:0; }
  .app-header { padding-block:6px; }
}
@media(max-width:410px){
  .header-title { font-size:13px; max-height:2.4em; overflow:hidden; }
  .header-primary { flex:auto; }
}
@media(max-width:370px){.header-title {display:none;}}
@media(max-height:479px) and (min-width:520px){
  .palette-shell { --rail-width:calc(70px + env(safe-area-inset-left)); }
  .compact .brand-area { display:none; }
  .compact .task-index { padding:4px 0; }
  .compact section + section { margin-top:1px; }
  .space-title.is-collapsed { min-height:50px; gap:1px; padding:4px 0; }
  .app-header { min-height:48px; padding-block:2px; }
}
</style>

<style>
.account-dropdown-menu {
  width: 180px;
  padding: 5px !important;
  border-color: var(--border-color) !important;
  border-radius: 8px !important;
  background: var(--bg-color-secondary) !important;
}

.account-dropdown-menu .account-dropdown-item {
  box-sizing: border-box;
  width: 100%;
  height: 40px;
  margin: 0;
  padding: 0 12px !important;
  border-radius: 5px;
  line-height: 40px;
  background: transparent !important;
}

.account-dropdown-menu .account-dropdown-item:hover,
.account-dropdown-menu .account-dropdown-item:focus {
  background: var(--bg-color-hover) !important;
}

.account-dropdown-menu .account-dropdown-danger {
  margin-top: 5px;
  border-top: 1px solid var(--border-color) !important;
  border-radius: 0 0 5px 5px;
}

.account-dropdown-menu .account-dropdown-danger::before {
  display: none;
}
</style>
