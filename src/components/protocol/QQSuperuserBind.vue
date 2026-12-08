<template>
  <div class="superuser-bind">
    <div class="bind-heading">
      <div><h3>绑定超级用户</h3><p>QQ 官方机器人按 openid 识别超级用户。生成验证码后，用要绑定的 QQ 私聊官方机器人发送这串验证码，再回到这里确认。</p></div>
      <el-button v-if="!active" size="small" type="primary" :loading="busy" @click="create">生成验证码</el-button>
    </div>
    <div v-if="state.status === 'pending'" class="bind-body">
      <div class="code-field"><code>{{ state.code }}</code><el-button size="small" icon="el-icon-document-copy" @click="$emit('copy', state.code)">复制</el-button></div>
      <p class="hint"><i class="el-icon-loading"></i> 等待机器人收到验证码，剩余 {{ remainingText }}。只接受私聊，第一个发送这串验证码的人会被锁定。</p>
      <div class="actions"><el-button size="small" :disabled="busy" @click="cancel">作废</el-button></div>
    </div>
    <div v-else-if="state.status === 'received'" class="bind-body">
      <dl class="sender">
        <dt>昵称</dt><dd>{{ state.nickname || "未知" }}</dd>
        <dt>openid</dt><dd><code>{{ state.openid }}</code></dd>
        <dt>机器人</dt><dd>{{ botName(state.app_id) }}</dd>
        <dt>收到时间</dt><dd>{{ receivedText }}</dd>
      </dl>
      <el-alert v-if="state.already_superuser" type="info" :closable="false" title="该用户已是超级用户，确认后不会修改配置。" />
      <p class="hint">请核对是否为本人发送，剩余 {{ remainingText }}。确认后以 <code>qq:&lt;openid&gt;</code> 写入 SUPERUSERS，立即生效。</p>
      <div class="actions"><el-button size="small" :disabled="busy" @click="cancel">作废</el-button><el-button size="small" type="primary" :loading="busy" @click="confirm">确认绑定</el-button></div>
    </div>
    <p v-else-if="state.status === 'expired'" class="hint">验证码已过期，请重新生成。</p>
  </div>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"

const POLL_MS = 2000

export default {
  name: "QQSuperuserBind",
  props: {
    bots: { type: Array, default: () => [] },
  },
  data() {
    return { state: { status: "idle" }, busy: false, deadline: 0, now: Date.now(), pollTimer: null, tickTimer: null, sequence: 0 }
  },
  computed: {
    active() { return this.state.status === "pending" || this.state.status === "received" },
    url() { return `${this.$root.prefix}/protocol/qq/superuser` },
    remainingText() {
      const seconds = Math.max(0, Math.round((this.deadline - this.now) / 1000))
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
    },
    receivedText() { return this.state.received_at ? new Date(this.state.received_at * 1000).toLocaleString() : "" },
  },
  mounted() { void this.load() },
  beforeDestroy() { this.sequence++; this.stop() },
  methods: {
    botName(appId) {
      const bot = this.bots.find((item) => item.id === appId)
      return bot && bot.name ? `${bot.name}（${appId}）` : appId
    },
    stop() {
      if (this.pollTimer) window.clearTimeout(this.pollTimer)
      if (this.tickTimer) window.clearInterval(this.tickTimer)
      this.pollTimer = null
      this.tickTimer = null
    },
    apply(data) {
      this.state = data || { status: "idle" }
      this.deadline = Date.now() + (this.state.expires_in || 0) * 1000
      this.now = Date.now()
      this.stop()
      if (!this.active) return
      this.tickTimer = window.setInterval(() => {
        this.now = Date.now()
        if (this.now >= this.deadline) this.apply({ status: "expired" })
      }, 1000)
      if (this.state.status === "pending") this.schedule()
    },
    schedule() {
      const sequence = this.sequence
      if (this.pollTimer) window.clearTimeout(this.pollTimer)
      this.pollTimer = window.setTimeout(() => { if (sequence === this.sequence) void this.load() }, POLL_MS)
    },
    async load() {
      const sequence = ++this.sequence
      try {
        const response = await this.getRequest(`${this.url}/code`, {}, { suppressErrorToast: true })
        if (sequence !== this.sequence) return
        if (!response || !response.suc) throw new Error(response && response.info)
        this.apply(response.data)
      } catch (error) {
        if (sequence !== this.sequence) return
        if (this.state.status === "pending") this.schedule()
      }
    },
    async create() {
      const sequence = ++this.sequence
      this.busy = true
      try {
        const response = await this.postRequest(`${this.url}/code`, {}, { suppressErrorToast: true })
        if (sequence !== this.sequence) return
        if (!response || !response.suc) throw new Error(response && response.info)
        this.apply(response.data)
      } catch (error) {
        if (sequence === this.sequence) this.$message.error(apiErrorDetail(error, "验证码生成失败。"))
      } finally { this.busy = false }
    },
    async cancel() {
      const sequence = ++this.sequence
      this.busy = true
      try {
        const response = await this.deleteRequest(`${this.url}/code`, {}, { suppressErrorToast: true })
        if (sequence !== this.sequence) return
        if (!response || !response.suc) throw new Error(response && response.info)
        this.apply({ status: "idle" })
      } catch (error) {
        if (sequence === this.sequence) this.$message.error(apiErrorDetail(error, "验证码作废失败。"))
      } finally { this.busy = false }
    },
    async confirm() {
      const sequence = ++this.sequence
      this.busy = true
      try {
        const response = await this.postRequest(`${this.url}/confirm`, { code: this.state.code }, { suppressErrorToast: true })
        if (sequence !== this.sequence) return
        if (!response || !response.suc) throw new Error(response && response.info)
        this.$message.success(response.info || "已绑定为超级用户。")
        this.$emit("bound", response.data || {})
        this.apply({ status: "idle" })
      } catch (error) {
        if (sequence !== this.sequence) return
        this.$message.error(apiErrorDetail(error, "绑定失败。"))
        void this.load()
      } finally { this.busy = false }
    },
  },
}
</script>

<style scoped>
.bind-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.bind-heading h3 { margin: 0 0 5px; }
.bind-heading p, .hint { margin: 0; color: var(--text-color-secondary); line-height: 1.6; }
.bind-body { display: flex; flex-direction: column; gap: 10px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border-color-light); }
.code-field { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border: 1px solid var(--border-color-light); border-radius: 5px; background: var(--bg-color); }
.code-field code { min-width: 0; flex: 1; font-family: Consolas, "Courier New", monospace; font-size: 20px; letter-spacing: 2px; overflow-wrap: anywhere; }
.hint { font-size: 12px; }
.sender { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 14px; margin: 0; }
.sender dt { color: var(--text-color-secondary); }
.sender dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
.sender code { font-family: Consolas, "Courier New", monospace; }
.actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 640px) { .bind-heading { align-items: stretch; flex-direction: column; } }
</style>
