<template>
  <main class="connect-shell">
    <section class="connect-panel">
      <img :src="mahiroArt" alt="真寻" class="connect-logo" />
      <span class="connect-kicker">真寻 Bot</span>
      <h1>{{ title }}</h1>
      <p v-if="message">{{ message }}</p>
      <i v-if="connecting" class="el-icon-loading connect-icon" />
      <i v-else class="el-icon-warning-outline connect-icon error" />
      <div v-if="!connecting" class="connect-actions">
        <el-button type="primary" @click="goToLogin">使用密码登录</el-button>
        <el-button @click="retry">重试</el-button>
      </div>
    </section>
  </main>
</template>

<script>

import { establishSession } from "@/utils/auth-session"
import { paletteAsset } from "@/utils/workspaces"

const RESTART_RECEIPT_KEY = "zhenxunSetupRestartReceipt"

export default {
  name: "ConsoleConnect",
  data() {
    return {
      mahiroArt: paletteAsset("waiting.jpg"),
      connecting: true,
      title: "正在验证控制台连接",
      message: "",
      connectionCode: "",
    }
  },
  async mounted() {
    this.connectionCode = String(this.$route.query.code || "")
    try {
      await this.$router.replace({ path: "/connect" })
    } catch (error) {
      if (error.name !== "NavigationDuplicated") throw error
    }
    await this.connect()
  },
  methods: {
    clearSetupState() {
      window.sessionStorage.removeItem(RESTART_RECEIPT_KEY)
    },
    async connect() {
      this.connecting = true
      if (!this.connectionCode) {
        this.fail("连接链接缺少授权信息，请使用当前启动控制台中的完整链接。")
        return
      }
      try {
        const response = await this.postRequest(
          `${this.$root.prefix}/auth/console-connect`,
          { code: this.connectionCode },
          { suppressErrorToast: true }
        )
        const payload = response && response.data
        if (!payload || typeof payload.mode !== "string") {
          this.fail("服务器返回了无法识别的连接状态。")
          return
        }
        if (payload.mode === "setup") {
          if (!payload.access_token || !payload.token_type) {
            this.fail("服务器认证接口版本不一致，请更新前后端。")
            return
          }
          this.clearSetupState()
          establishSession(`${payload.token_type} ${payload.access_token}`)
          if (payload.transport_warning) {
            this.$message.warning({ message: payload.transport_warning, duration: 8000, showClose: true })
          }
          await this.$router.replace("/configure")
          return
        }
        if (payload.mode === "login") {
          if (!payload.access_token || !payload.token_type) {
            this.fail("服务器返回的登录凭据无效。")
            return
          }
          this.clearSetupState()
          establishSession(`${payload.token_type} ${payload.access_token}`)
          if (payload.transport_warning) {
            this.$message.warning({ message: payload.transport_warning, duration: 8000, showClose: true })
          }
          await this.$router.replace("/home")
          this.$message.success(response.info || "连接成功")
          return
        }
        this.fail("服务器返回了无法识别的连接状态。")
      } catch (error) {
        const detail =
          error.response && error.response.data && error.response.data.detail
        this.fail(detail || "无法连接到真寻，请检查服务状态。")
      }
    },
    fail(message) {
      this.connecting = false
      this.title = "连接链接不可用"
      this.message = message
    },
    retry() {
      this.connect()
    },
    goToLogin() {
      this.$router.replace("/")
    },
  },
}
</script>

<style scoped>
.connect-shell {
  display: grid;
  min-height: 100%;
  padding: 24px;
  place-items: center;
  background: var(--bg-color);
}
.connect-panel {
  width: min(520px, 100%);
  padding: 52px 46px;
  text-align: center;
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  box-shadow: 0 18px 54px rgba(61, 66, 84, 0.1);
}
.connect-logo { width: 96px; height: 96px; object-fit: cover; margin:auto; border-radius:50%; }
.connect-kicker { display: block; margin-top: 18px; color: var(--primary-color); font-size: 12px; font-weight: 700; }
h1 { margin-top: 10px; color: var(--text-color); font-size: 25px; }
p { margin-top: 12px; color: var(--text-color-secondary); line-height: 1.7; }
.connect-icon { display: block; margin-top: 30px; color: var(--primary-color); font-size: 34px; }
.connect-icon.error { color: var(--warning-color); }
.connect-actions { display: flex; justify-content: center; gap: 10px; margin-top: 30px; }
@media (max-width: 520px) {
  .connect-shell { padding: 0; background: var(--bg-color-secondary); }
  .connect-panel { min-height: 100vh; padding: 72px 22px; border: 0; box-shadow: none; }
  .connect-actions { flex-direction: column; }
  .connect-actions .el-button { width: 100%; margin-left: 0; }
}
</style>
