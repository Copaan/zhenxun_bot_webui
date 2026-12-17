<template>
  <el-dialog :visible="true" append-to-body :title="code.title" custom-class="extension-qr"
    class="qr-window" width="min(var(--qr-width, 420px), 94vw)" :close-on-click-modal="false" @close="close">
    <div class="qr-body">
      <img v-if="!stopped && !confirmed" :src="'data:image/png;base64,' + code.image" alt="登录二维码" draggable="false"/>
      <div class="qr-note">
        <div role="status" aria-atomic="true">
          <strong>{{ status }}</strong>
          <p v-if="detail" class="qr-issue">{{ detail }}</p>
        </div>
        <span v-if="!stopped">
          剩余 {{ remaining }} 秒
          <template v-if="paused"> · {{ retryIn ? retryIn + ' 秒后可手动检查' : '已暂停自动检查' }}</template>
          <template v-else-if="detail && !busy && retryIn"> · {{ retryIn }} 秒后{{ confirmed ? "自动核验" : "重试" }}</template>
        </span>
        <p v-if="!stopped && !confirmed">{{ code.note }}</p>
      </div>
    </div>
    <div slot="footer" class="qr-actions">
      <el-button @click="close">{{ stopped ? '关闭' : '取消登录' }}</el-button>
      <el-button v-if="code.recheck && !stopped && (paused || detail)" type="primary"
        :disabled="busy || retryIn > 0" :loading="busy && paused" @click="poll(true)">重新检查</el-button>
    </div>
  </el-dialog>
</template>

<script>
export default {
  name: "ExtensionQr",
  props: {
    code: { type: Object, required: true },
    send: { type: Function, required: true },
    cancelOnExit: { type: Function, default: null },
  },
  data: () => ({
    remaining: 0,
    stopped: false,
    busy: false,
    confirmed: false,
    paused: false,
    failures: 0,
    retryIn: 0,
    status: "等待扫码",
    detail: "",
  }),
  mounted() {
    this.remaining = this.code.ttl
    this.deadline = Date.now() + this.remaining * 1000
    this.tick = setInterval(() => {
      this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000))
      if (this.retryIn) this.retryIn = Math.max(0, Math.ceil((this.retryAt - Date.now()) / 1000))
      if (!this.remaining) this.stop("登录会话已过期，请关闭后核对状态。")
    }, 1000)
    this.timer = setTimeout(this.poll, 2500)
    window.addEventListener("pagehide", this.onExit)
  },
  beforeDestroy() {
    window.removeEventListener("pagehide", this.onExit)
    this.stop()
  },
  methods: {
    onExit() {
      if (this.stopped) return
      if (this.cancelOnExit) {
        this.stopped = true
        clearTimeout(this.timer)
        clearInterval(this.tick)
        this.cancelOnExit()
        return
      }
      this.close()
    },
    close() {
      this.stop()
      this.$emit("close")
    },
    stop(reason = "", settled = false, detail = "") {
      if (this.stopped) return
      this.stopped = true
      this.status = reason
      this.detail = detail
      clearTimeout(this.timer)
      clearInterval(this.tick)
      if (!settled) this.send(this.code.cancel).catch(() => {})
    },
    retry(message, seconds, paused) {
      this.detail = message
      this.paused = paused
      this.retryIn = seconds
      this.retryAt = Date.now() + seconds * 1000
      if (!paused) this.timer = setTimeout(this.poll, seconds * 1000)
    },
    async poll(manual = false) {
      if (this.stopped || this.busy || (manual && this.retryIn)) return
      if (Date.now() >= this.deadline) return this.stop("登录会话已过期，请关闭后核对状态。")
      clearTimeout(this.timer)
      this.busy = true
      try {
        const result = await this.send(this.code.poll, manual)
        if (this.stopped) return
        this.failures = 0
        const { state, message, retry_after: delay } = result || {}
        const hint = typeof message === "string" && message.slice(0, 160)
        if (state === "done") {
          this.stop("已登录", true)
          this.$emit("done")
          return
        }
        if (state === "expired") {
          return this.stop("二维码已过期", true, hint || "请关闭后重新申请。")
        }
        if (state === "failed") {
          return this.stop("登录未完成", true, hint || "请关闭后核对登录状态。")
        }
        if (!["waiting", "scanned"].includes(state)) return this.stop("扫码状态无效", true, "请关闭后核对登录状态。")
        this.confirmed = result.confirmed === true
        this.status = this.confirmed ? "已确认，等待核验账号" : state === "scanned" ? "已扫码，请在手机上确认" : "等待扫码"
        if (this.code.recheck && hint) {
          const paused = result.paused === true
          const seconds = Number.isInteger(delay) && delay >= 0 && delay <= 3600 ? delay : 3
          return this.retry(hint, paused ? seconds : Math.max(2, seconds), paused)
        }
        this.detail = ""
        this.paused = false
        this.retryIn = 0
        this.timer = setTimeout(this.poll, 2500)
      } catch (error) {
        if (this.stopped) return
        const http = error?.response?.status
        const issue = http ? `连接真寻服务失败（HTTP ${http}）。` : "暂时无法连接真寻服务。"
        const cooldown = Boolean(error?.response?.headers?.["retry-after"])
        const temporary = !http || [408, 500, 502, 503, 504].includes(http)
        if (this.code.recheck && !error?.__CANCEL__ && temporary && !cooldown) {
          this.failures++
          const paused = this.failures >= 3
          return this.retry(issue, paused ? 2 : 3 * this.failures, paused)
        }
        const reason = {
          401: "管理登录已失效，请重新登录。",
          403: "当前无权操作此插件。",
          404: "插件页面已不可用，请刷新。",
          409: "插件已更新，请刷新后核对登录状态。",
          429: "检查过于频繁，请稍后再试。",
        }[http]
        if (reason) return this.stop("登录已中止", true, `${reason}（HTTP ${http}）`)
        if (cooldown) return this.stop("服务暂不可用", true, issue + "服务要求稍后再试。")
        this.stop("连接失败", false, issue + "请关闭后核对登录状态。")
      } finally {
        this.busy = false
      }
    },
  },
}
</script>

<style scoped>
.qr-body { text-align:center; display:flex; flex-direction:column; align-items:center; gap:12px; }
.qr-body img { width:min(245px,68vw,42dvh); height:auto; border-radius:12px; image-rendering:pixelated; }
.qr-note { display:grid; min-width:0; gap:5px; line-height:1.55; word-break:normal; overflow-wrap:anywhere; }
.qr-note strong { font-size:15px; }
.qr-note span,.qr-note p { color:var(--text-color-secondary); font-size:13px; margin:0; line-height:1.65; }
.qr-note .qr-issue { color:var(--text-color); margin:5px 0 0; padding:6px 10px; border-radius:10px; background:var(--palette-tint); }
.qr-actions { display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; }
.qr-actions .el-button { margin:0; min-height:44px; }
@media (max-height:600px) {
  .qr-window ::v-deep .el-dialog__body { padding-block:10px; }
  .qr-window ::v-deep .el-dialog__footer { padding-block:6px; }
  .qr-body { gap:8px; }
  .qr-body img { width:min(205px,68vw,38dvh); }
}
@media (max-height:600px) and (min-width:460px) {
  .qr-window { --qr-width:560px; }
  .qr-body { flex-direction:row; text-align:left; }
  .qr-body img { width:min(175px,44dvh,38%); flex:none; }
}
@media (max-height:390px) {
  .qr-window ::v-deep .el-dialog__header { padding-block:9px; min-height:44px; }
  .qr-window ::v-deep .el-dialog__headerbtn { top:0; }
}
</style>
