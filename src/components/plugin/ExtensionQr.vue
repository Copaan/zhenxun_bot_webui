<template>
  <el-dialog :visible="true" append-to-body :title="code.title" custom-class="extension-qr"
    width="min(390px, 94vw)" :close-on-click-modal="false" @close="close">
    <div class="qr-body">
      <img v-if="!stopped" :src="'data:image/png;base64,' + code.image" alt="登录二维码" draggable="false"/>
      <div class="qr-note">
        <strong role="status">{{ status }}</strong>
        <span v-if="!stopped">剩余 {{ remaining }} 秒</span>
        <p>{{ code.note }}</p>
      </div>
    </div>
    <el-button slot="footer" @click="close">{{ stopped ? '关闭' : '取消登录' }}</el-button>
  </el-dialog>
</template>

<script>
export default {
  name: "ExtensionQr",
  props: {
    code: { type: Object, required: true },
    send: { type: Function, required: true },
  },
  data: () => ({ remaining: 0, stopped: false, status: "等待扫码" }),
  mounted() {
    this.remaining = this.code.ttl
    this.deadline = Date.now() + this.remaining * 1000
    this.tick = setInterval(() => {
      this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000))
      if (!this.remaining) this.stop("二维码已过期，请重新申请。")
    }, 1000)
    this.timer = setTimeout(this.poll, 2500)
    window.addEventListener("pagehide", this.close)
  },
  beforeDestroy() {
    window.removeEventListener("pagehide", this.close)
    this.stop()
  },
  methods: {
    close() {
      this.stop()
      this.$emit("close")
    },
    stop(reason = "", done = false) {
      if (this.stopped) return
      this.stopped = true
      this.status = reason
      clearTimeout(this.timer)
      clearInterval(this.tick)
      if (!done) this.send(this.code.cancel).catch(() => {})
    },
    async poll() {
      if (this.stopped) return
      if (Date.now() >= this.deadline) return this.stop("二维码已过期，请重新申请。")
      try {
        const { state } = await this.send(this.code.poll)
        if (this.stopped) return
        if (state === "done") {
          this.stop("已登录", true)
          this.$emit("done")
          return
        }
        if (!["waiting", "scanned"].includes(state)) return this.stop("二维码已失效，请重新申请。")
        this.status = state === "scanned" ? "已扫码，请在手机上确认" : "等待扫码"
        this.timer = setTimeout(this.poll, 2500)
      } catch (_) {
        this.stop("登录检查已中止，请关闭后核对状态。")
      }
    },
  },
}
</script>

<style scoped>
.qr-body { text-align:center; display:flex; flex-direction:column; align-items:center; gap:12px; }
.qr-body img { width:min(245px,68vw,42dvh); height:auto; border-radius:12px; image-rendering:pixelated; }
.qr-note { display:grid; gap:5px; overflow-wrap:anywhere; }
.qr-note span,.qr-note p { color:var(--text-color-secondary); font-size:13px; margin:0; line-height:1.65; }
@media (max-height:530px) and (min-width:520px) {
  .qr-body { flex-direction:row; text-align:left; }
  .qr-body img { width:min(175px,44dvh); }
}
</style>
