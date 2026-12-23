<template>
  <div v-if="visible" class="restart-recovery" role="status" aria-live="polite">
    <img class="restart-illustration" src="/palette/waiting.jpg" alt="">
    <i v-if="!timedOut && !manualRequired" class="el-icon-loading"></i>
    <i v-else class="el-icon-warning-outline warning"></i>
    <h2>{{ expired ? "登录已失效" : stale ? "本次恢复记录已失效" : manualRequired ? "请手动打开目标入口" : timedOut ? "自动检测已暂停" : verifying ? "正在验证变更" : "正在重启真寻" }}</h2>
    <p v-if="expired">{{ expiredMessage }}</p>
    <p v-else-if="stale">等待记录已过期或已被替换。请刷新页面查看最新状态。</p>
    <p v-else-if="timedOut">尚未确认重启结果。后台任务可能仍在进行，请重新检测，不要重复提交。</p>
    <p v-else-if="state.restoring && verifying">服务已启动，正在验证恢复结果。验证完成后请查看恢复报告。</p>
    <p v-else-if="verifying">服务已启动，正在等待后台确认变更结果，请勿重复提交。</p>
    <p v-else-if="state.restoring">{{ state.message }}</p>
    <p v-else-if="slow">后台可能正在处理依赖或初始化插件。页面会继续自动检测，无需再次重启。</p>
    <p v-else>{{ state.message }}</p>
    <p v-if="state.restoring && !stale && !expired && !manualRequired && !verifying && !timedOut">切换服务期间会应用文件并导入数据，暂时无法读取逐项进度。请勿重复提交。</p>
    <p v-if="!stale && manualRequired && insecureTargets">当前 HTTPS 页面无法安全探测 HTTP 入口，请手动打开目标地址并重新登录。</p>
    <p v-if="!stale && !expired && !manualRequired && displayTargets.length" class="restart-probes">检测入口：{{ displayTargets.join("、") }}</p>
    <div v-if="!stale && manualRequired && insecureTargets" class="restart-actions">
      <el-button v-for="url in httpTargets" :key="url" type="warning" icon="el-icon-link" @click="finish(url, true)">打开 {{ url }} 并重新登录</el-button>
    </div>
    <div v-if="stale && !expired" class="restart-actions">
      <el-button type="primary" @click="refresh">刷新页面</el-button>
    </div>
    <div v-else-if="expired || timedOut || manualRequired || slow" class="restart-actions">
      <el-button v-if="!expired && !manualRequired" type="primary" @click="retry">重新检测</el-button>
      <el-button @click="dismiss">关闭等待页</el-button>
    </div>
    <div v-if="!stale && (timedOut || manualRequired)" class="restart-addresses">
      <a v-for="url in state.accessUrls" :key="url" :href="recoveryHref(url)" @click.prevent="finish(url, true)" @auxclick.prevent="finish(url, true)">{{ url }}</a>
    </div>
  </div>
</template>

<script>
import {
  clearRestartRecovery,
  RESTART_RECOVERY_EVENT,
  restartRecoveryState,
  recoveryProbeTargets,
  recoverySessionIsCurrent,
  recoveryStatusMatches,
} from "@/utils/restart-recovery"
import { clearAuthenticationState } from "@/utils/auth-session"
import statusWebSocket from "@/utils/websocket/status-websocket"
import logWebSocket from "@/utils/websocket/log-websocket"
import chatWebSocket from "@/utils/websocket/chat-websocket"

const REQUEST_TIMEOUT = 3000
const AUTO_WAIT = 20 * 60 * 1000

export default {
  name: "RestartRecoveryOverlay",
  data() {
    return { visible: false, timedOut: false, expired: false, stale: false, slow: false, verifying: false, state: { accessUrls: [], returnRoute: "/dashboard", message: "" }, runId: 0 }
  },
  mounted() {
    window.addEventListener(RESTART_RECOVERY_EVENT, this.handleStart)
    window.addEventListener("zhenxun-auth-expired", this.authenticationExpired)
    const saved = restartRecoveryState()
    if (saved) this.begin(saved)
  },
  computed: {
    displayTargets() { return recoveryProbeTargets(this.state) },
    insecureTargets() { return window.location.protocol === "https:" && this.state.accessUrls.some(url => new URL(url).protocol === "http:") },
    httpTargets() { return this.state.accessUrls.filter(url => new URL(url).protocol === "http:") },
    manualRequired() { return !recoveryProbeTargets(this.state).length },
    expiredMessage() {
      return this.state.accessUrls.length
        ? "登录已失效或已被其他页面接管，请打开下方地址重新登录。"
        : "登录已失效或已被其他页面接管，请关闭此页后重新登录。"
    },
  },
  beforeDestroy() {
    window.removeEventListener(RESTART_RECOVERY_EVENT, this.handleStart)
    window.removeEventListener("zhenxun-auth-expired", this.authenticationExpired)
    this.stopPolling()
  },
  methods: {
    authenticationExpired() { this.stopPolling(); this.expired = true; this.timedOut = true },
    refresh() { window.location.reload() },
    recoveryHref(baseUrl) {
      const returnRoute = this.state.returnRoute.startsWith("/") ? this.state.returnRoute : `/${this.state.returnRoute}`
      return `${baseUrl}/#/?reauth=1&redirect=${encodeURIComponent(returnRoute)}`
    },
    handleStart(event) { this.begin(event.detail) },
    begin(state) {
      this.stopPolling()
      this.state = state
      this.visible = true
      this.timedOut = false
      this.expired = false
      this.stale = false
      this.slow = false
      this.verifying = false
      ;[statusWebSocket, logWebSocket, chatWebSocket].forEach(socket => socket.closeWebSocket())
      this.poll(this.runId)
    },
    stopPolling() {
      this.runId += 1
      this._statusController?.abort()
      window.clearTimeout(this._pollTimer)
      if (this._pollResolve) this._pollResolve()
      this._pollResolve = null
    },
    waitForPoll(delay) {
      return new Promise(resolve => {
        this._pollResolve = resolve
        this._pollTimer = window.setTimeout(() => {
          this._pollResolve = null
          resolve()
        }, delay)
      })
    },
    async readStatus(baseUrl) {
      if (!recoveryProbeTargets(this.state).includes(baseUrl)) return null
      const controller = new AbortController()
      this._statusController = controller
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
      try {
        const url = new URL("/zhenxun/api/configure/status", baseUrl)
        url.searchParams.set("_", String(Date.now()))
        const response = await fetch(url.toString(), {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: controller.signal,
        })
        return response.ok ? await response.json() : null
      } finally {
        window.clearTimeout(timeout)
        if (this._statusController === controller) this._statusController = null
      }
    },
    finish(baseUrl, manual = false) {
      if (!this.state.accessUrls.includes(baseUrl)) return
      const returnRoute = this.state.returnRoute.startsWith("/")
        ? this.state.returnRoute
        : `/${this.state.returnRoute}`
      const destination = new URL(baseUrl)
      const sameOrigin = destination.origin === window.location.origin
      destination.pathname = "/"
      destination.hash = sameOrigin && !manual
        ? returnRoute
        : `/?reauth=1&redirect=${encodeURIComponent(returnRoute)}`
      const target = destination.toString()
      this.stopPolling()
      this.visible = false
      clearRestartRecovery()
      if (this.state.setup) {
        window.sessionStorage.removeItem("zhenxunSetupToken")
        window.sessionStorage.removeItem("zhenxunSetupRestartReceipt")
        window.sessionStorage.removeItem("zhenxunSetupRestartTargets")
      }
      if (sameOrigin && !manual) {
        window.history.replaceState(null, "", `/#${returnRoute}`)
        window.location.reload()
        return
      }
      clearAuthenticationState()
      window.location.replace(target)
    },
    isCurrent(runId) {
      if (runId !== this.runId) return false
      if (recoverySessionIsCurrent(this.state)) return true
      this.stale = true
      this.timedOut = true
      return false
    },
    async poll(runId, immediate = false) {
      if (!recoveryProbeTargets(this.state).length) return
      const deadline = Date.now() + AUTO_WAIT
      for (let attempt = 0; Date.now() < deadline && runId === this.runId; attempt += 1) {
        if (!immediate || attempt > 0) await this.waitForPoll(this.slow ? 5000 : 1500)
        if (!this.isCurrent(runId)) return
        this.slow = Date.now() - this.state.startedAt >= 30000
        const targets = recoveryProbeTargets(this.state)
        const candidates = attempt < 8 ? targets.slice(0, 1) : targets
        for (const baseUrl of candidates) {
          try {
            const payload = await this.readStatus(baseUrl)
            if (!this.isCurrent(runId)) return
            const data = payload?.data
            if (payload?.suc !== false && data?.boot_id && data.boot_id !== this.state.bootId) {
              this.verifying = data.transaction_verification_pending === true
            }
            if (!recoveryStatusMatches(this.state, payload)) continue
            this.finish(baseUrl)
            return
          } catch (error) {
            if (runId !== this.runId) return
            // Connection failures are expected while launcher replaces the worker.
          }
        }
      }
      if (runId === this.runId) this.timedOut = true
    },
    retry() {
      if (this.expired || !this.isCurrent(this.runId)) return
      this.stopPolling()
      this.timedOut = false
      this.poll(this.runId, true)
    },
    dismiss() {
      this.stopPolling()
      this.visible = false
      clearRestartRecovery({ resumeNetwork: true })
    },
  },
}
</script>

<style scoped>
.restart-recovery { position: fixed; inset: 0; z-index: 6000; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 10px; padding: 24px; color: var(--text-color); background: var(--bg-color); text-align: center; }
.restart-recovery > i { color: var(--primary-color); font-size: 42px; }.restart-recovery > i.warning { color: var(--warning-color); }.restart-recovery h2, .restart-recovery p { margin: 0; }.restart-recovery p { color: var(--text-color-secondary); line-height: 1.6; }.restart-actions { display: flex; gap: 8px; margin-top: 8px; }.restart-addresses { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }.restart-addresses a { color: var(--primary-color); overflow-wrap: anywhere; }
.restart-recovery { overflow-y: auto; }.restart-actions { flex-wrap: wrap; justify-content: center; max-width: 100%; }.restart-actions .el-button { max-width: 100%; margin: 0; white-space: normal; overflow-wrap: anywhere; line-height: 1.5; }
.restart-probes {overflow-wrap:anywhere;max-width:100%}
.restart-illustration { width:88px; aspect-ratio:1; border-radius:50%; object-fit:cover; margin:0 auto 12px; }
@media(max-height:550px){.restart-illustration{display:none}}
</style>
