<template>
  <main class="duty-login">
    <div class="journal-cover">
      <aside class="cover-art" aria-label="真寻在桌前值班的手绘插画">
        <div class="cover-label"><span>绪山真寻 · 值班室</span><span>Nº 01</span></div>
        <picture><source media="(max-width: 720px)" :srcset="mahiroArt"><img :src="dutyDeskArt" alt="" width="640" height="500"></picture>
        <div class="cover-caption"><span>MAHIRO'S DESK</span><span>当番日誌</span></div>
      </aside>
      <section class="login-card" aria-labelledby="login-heading">
        <span class="journal-kicker">ACCESS RECORD / 01</span>
        <h1 id="login-heading">真寻值班手账</h1>
        <p class="login-intro">管理员登录</p>
        <el-form @submit.native.prevent="submitLogin" v-loading="loading" element-loading-text="正在登录…" :rules="rules" ref="loginForm" :model="loginForm" label-position="top">
          <el-form-item prop="username" label="账号"><el-input v-model="loginForm.username" placeholder="请输入用户名" prefix-icon="el-icon-user" autocomplete="username" /></el-form-item>
          <el-form-item prop="password" label="密码"><el-input v-model="loginForm.password" placeholder="请输入密码" prefix-icon="el-icon-lock" type="password" show-password autocomplete="current-password" /></el-form-item>
          <el-button native-type="submit" type="primary" class="login-submit" :loading="loading">登录</el-button>
        </el-form>
        <el-button type="text" @click="handleForgetPassword">忘记密码？</el-button>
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
import { journalAsset } from "@/utils/workspaces"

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
      mahiroArt: journalAsset("mahiro.svg"),
      dutyDeskArt: journalAsset("duty-desk.svg"),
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
.duty-login { min-height:100%; display:grid; place-items:center; padding:clamp(20px,5vw,80px); color:var(--text-color); background-color:var(--bg-color); background-image:radial-gradient(var(--border-color) .8px,transparent .8px); background-size:10px 10px; }
.journal-cover { width:min(100%,1010px); display:grid; grid-template-columns:1.25fr 1fr; border:1px solid var(--border-color); border-radius:7px; overflow:hidden; background:var(--bg-color-secondary); box-shadow:0 5px 0 -2px var(--bg-color),0 6px 0 -2px var(--border-color),0 18px 40px -26px var(--text-color-secondary); }
.cover-art { display:flex; flex-direction:column; justify-content:space-between; min-width:0; background:var(--journal-cover-bg, #f6ecdb); color:var(--journal-cover-ink, #62454b); }
.cover-label,.cover-caption { display:flex; justify-content:space-between; padding:16px 22px; font:600 12px/1.5 Georgia,serif; letter-spacing:.14em; }
.cover-art img { display:block; width:100%; height:auto; }
.login-card { padding:clamp(24px,4vw,60px); align-self:center; }
.login-card h1 { margin:12px 0 5px; font:700 clamp(28px,3.5vw,44px)/1.2 var(--journal-display); }
.login-intro { margin:0 0 24px; color:var(--text-color-secondary); }
.login-submit { width:100%; margin-bottom:10px; }
@media(max-width:720px){.duty-login{padding:14px}.journal-cover{max-width:420px;grid-template-columns:minmax(0,1fr)}.cover-art{position:relative;min-height:64px;justify-content:center;overflow:hidden}.cover-art img{position:absolute;width:76px;height:auto;right:18px;top:3px}.cover-caption,.cover-label span+span{display:none}.login-card{padding:24px}.login-intro{margin-bottom:16px}}
</style>
