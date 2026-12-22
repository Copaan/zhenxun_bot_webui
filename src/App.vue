<template>
  <div id="app">
    <router-view />
    <route-progress />
    <restart-recovery-overlay />
  </div>
</template>

<script>
import RestartRecoveryOverlay from "@/components/system/RestartRecoveryOverlay"
import RouteProgress from "@/components/ui/RouteProgress"
import { handleMenuEnter } from "@/utils/panel-focus"
import EventBus from "@/utils/event-bus"

const systemDark = window.matchMedia("(prefers-color-scheme: dark)")
const THEMES = [
  { value: "system", label: "跟随系统", icon: "el-icon-monitor" },
  { value: "light", label: "日间", icon: "el-icon-sunny" },
  { value: "dark", label: "夜间", icon: "el-icon-moon" },
]

export default {
  name: "App",
  components: { RestartRecoveryOverlay, RouteProgress },
  data: () => ({ theme: { mode: "system", active: document.documentElement.dataset.theme } }),
  beforeMount() {
    this.readTheme()
    systemDark.addEventListener("change", this.applyTheme)
    window.addEventListener("storage", this.readTheme)
  },
  mounted() {
    document.addEventListener("keydown", handleMenuEnter, true)
  },
  beforeDestroy() {
    systemDark.removeEventListener("change", this.applyTheme)
    window.removeEventListener("storage", this.readTheme)
    document.removeEventListener("keydown", handleMenuEnter, true)
  },
  methods: {
    readTheme(event) {
      if (event && event.key !== "app-theme" && event.key !== null) return
      let saved
      try { saved = localStorage.getItem("app-theme") } catch { /* 默认跟随系统 */ }
      if (saved === "one-dark") saved = "dark"
      this.theme.mode = ["light", "dark"].includes(saved) ? saved : "system"
      this.applyTheme()
    },
    setTheme(mode) {
      this.theme.mode = mode
      try {
        if (mode === "system") localStorage.removeItem("app-theme")
        else localStorage.setItem("app-theme", mode)
      } catch { /* 存储不可用时仅应用当前主题 */ }
      this.applyTheme()
    },
    applyTheme() {
      const mode = this.theme.mode
      const active = mode === "system" ? (systemDark.matches ? "dark" : "light") : mode
      if (active === this.theme.active) return
      this.theme.active = active
      document.documentElement.dataset.theme = active
      document.querySelector('meta[name="color-scheme"]').content = active
      EventBus.$emit("change-theme", { timestamp: Date.now() })
    },
  },
  provide() {
    return {
      setAppTheme: this.setTheme,
      appThemes: THEMES,
      appTheme: this.theme,
    }
  },
}
</script>

<style lang="scss">
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body {
  font-family: var(--ui-font);
  font-variant-numeric: tabular-nums;
  height: 100%;
  margin: 0;
  padding: 0;
  color: var(--text-color);
  background-color: var(--bg-color);
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0);
}

#app {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: var(--text-color);
  height: 100%;
  background-color: var(--bg-color);
  transition: background-color var(--ui-transition), color var(--ui-transition);
}
</style>
