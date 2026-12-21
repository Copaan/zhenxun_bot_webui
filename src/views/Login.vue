<template>
  <main class="login-page">
    <div class="login-layout">
      <aside class="cover-art" aria-hidden="true"><img :src="mahiroArt" alt=""></aside>
      <section class="login-card" aria-labelledby="login-heading">
        <div class="brand"><img :src="brandIcon" width="40" height="40" alt="">真寻 Bot</div>
        <h1 id="login-heading">管理员登录</h1>
        <el-form @submit.native.prevent="submitLogin" :rules="rules" ref="loginForm" :model="loginForm" label-position="top">
          <el-form-item prop="username" label="账号"><el-input v-model="loginForm.username" placeholder="请输入用户名" prefix-icon="el-icon-user" autocomplete="username" :disabled="loading" /></el-form-item>
          <el-form-item prop="password" label="密码"><el-input v-model="loginForm.password" placeholder="请输入密码" prefix-icon="el-icon-lock" type="password" show-password autocomplete="current-password" :disabled="loading" /></el-form-item>
          <el-button native-type="submit" type="primary" class="login-submit" :loading="loading">{{ loading ? "正在登录…" : "登录" }}</el-button>
        </el-form>
        <el-button type="text" :disabled="loading" @click="handleForgetPassword">忘记密码？</el-button>
      </section>
    </div>
  </main>
</template>

<script>
import qs from "qs"
import {
  clearAuthenticationState,
  establishSession,
  showTransportWarning,
} from "@/utils/auth-session"
import { paletteAsset } from "@/utils/workspaces"

export default {
  name: "MainLogin",
  data() {
    const validateName = (rules, value, callback) => {
      if (!value) {
        callback(new Error("账号不能为空哦~"))
      } else {
        callback()
      }
    }
    const validatePwd = (rules, value, callback) => {
      if (!value) {
        callback(new Error("密码不能为空哦~"))
      } else {
        callback()
      }
    }
    return {
      mahiroArt: paletteAsset("welcome.jpg"),
      brandIcon: paletteAsset("mahiro-mark.svg"),
      loginForm: {
        username: "",
        password: "",
      },
      rules: {
        username: [{ validator: validateName, trigger: "blur" }],
        password: [{ validator: validatePwd, trigger: "blur" }],
      },
      loading: false,
    }
  },
  methods: {
    async checkFirstRun() {
      try {
        const response = await this.getRequest(
          `${this.$root.prefix}/configure/status`
        )
        const state = response && response.data && response.data.state
        if (["unconfigured", "partial", "restart_pending"].includes(state)) {
          this.$router.replace("/configure")
        }
      } catch (error) {
        // Login remains available when an older backend has no setup status route.
      }
    },
    async submitLogin() {
      if (this.loading) return
      try {
        const valid = await new Promise((resolve) => {
          this.$refs.loginForm.validate((isValid) => resolve(isValid))
        })
        if (!valid || this.loading) return

        this.loading = true
        const response = await this.postRequest(
          `${this.$root.prefix}/login`,
          qs.stringify({
            username: this.loginForm.username,
            password: this.loginForm.password,
          }),
          { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
        )

        if (response.suc) {
          if (response.warning) {
            this.$message.warning(response.warning)
          } else {
            if (!response.data.transport_warning) this.$message.success({
              message: response.info,
              duration: 1500,
              showClose: true,
            })

            establishSession(`${response.data.token_type} ${response.data.access_token}`)

            const requestedPath = String(this.$route.query.redirect || "")
            const path = requestedPath.startsWith("/") && !requestedPath.startsWith("//")
              ? requestedPath
              : "/home"
            await this.$router.replace(
              path === "/" ? "/home" : path
            )
            showTransportWarning(response.data.transport_warning || "")
          }
        } else {
          this.$message.error({
            message: response.info,
            duration: 2000,
            showClose: true,
          })
        }
      } catch (error) {
        console.error("登录错误:", error)
        this.$message.error("登录过程中发生错误")
      } finally {
        this.loading = false
      }
    },

    handleForgetPassword() {
      {
        this.$message.warning({
          message: "密码已加密无法查看。请使用本次启动控制台的连接链接登录后修改，或修改 data/config.yaml 中 web-ui.password 并重启。",
          duration: 8000,
        })
      }
    },
  },
  mounted() {
    if (this.$route.query.reauth === "1") {
      clearAuthenticationState()
    }
    this.checkFirstRun()
  },
}
</script>

<style scoped>
.login-page { display:grid; min-height:100dvh; place-items:center; background:radial-gradient(ellipse at 0 0, color-mix(in srgb,var(--rose) 17%,transparent),transparent 58%),radial-gradient(ellipse at 100% 100%,color-mix(in srgb,var(--gold) 19%,transparent),transparent 60%),var(--bg-color); }
.login-layout { display:grid; width:min(960px,100%); grid-template-columns:1.06fr 1fr; overflow:hidden; background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:32px; box-shadow:0 18px 64px #43386013; }
.cover-art { position:relative; overflow:hidden; min-height:clamp(440px,68vh,600px); background:#fff2e3; }
.cover-art img { position:absolute; width:100%; height:100%; object-fit:cover; object-position:50% 15%; mix-blend-mode:multiply; }
.cover-art:after { content:""; position:absolute; inset:0; background:radial-gradient(#fff 1.5px,transparent 2px) 0 0/12px 12px; mask-image:linear-gradient(110deg,#000,transparent 30% 82%,#000); }
[data-theme=dark] .cover-art { filter:brightness(.8); }
.login-card { padding:clamp(28px,4.5vw,66px); align-self:center; min-width:0; }
.brand { display:flex; align-items:center; gap:10px; font-size:22px; font-weight:750; }
.login-card h1 { margin:30px 0 20px; font:normal 32px/1.25 var(--palette-display); }
.login-submit { width:100%; min-height:46px; margin-bottom:8px; }
@media(max-width:720px) {
  .login-layout { max-width:425px; grid-template-columns:1fr; }
  .cover-art { container-type:size; min-height:0; height:clamp(104px,24svh,192px); }
  .cover-art img { left:50%; transform:translateX(-50%); width:min(100%,139cqh); object-position:50% 2%; mask-image:linear-gradient(90deg,transparent,#000 18% 82%,transparent); }
  .login-card { padding:20px 24px 14px; }
  .login-card h1 { margin:12px 0; font-size:26px; }
}
@media(max-height:550px){ .cover-art{display:none}.login-layout{grid-template-columns:1fr;max-width:440px}.login-card{padding:18px 28px}.login-card h1{margin:8px 0;font-size:22px} }
.login-page {
  padding-block:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-bottom));
  padding-inline:max(14px,env(safe-area-inset-left)) max(14px,env(safe-area-inset-right));
}
</style>
