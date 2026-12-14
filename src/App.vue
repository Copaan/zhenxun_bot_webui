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

const THEMES = [
  { value: "light", label: "日间", icon: "el-icon-sunny", color: "#bf6824" },
  { value: "dark", label: "夜间", icon: "el-icon-moon", color: "#9588d7" },
]

export default {
  name: "App",
  components: { RestartRecoveryOverlay, RouteProgress },
  beforeMount() {
    this.setTheme(document.documentElement.dataset.theme)
  },
  mounted() {
    document.addEventListener("keydown", handleMenuEnter, true)
  },
  beforeDestroy() {
    document.removeEventListener("keydown", handleMenuEnter, true)
  },
  methods: {
    setTheme(themeName) {
      const theme = themeName === "dark" ? "dark" : "light"
      try { localStorage.setItem("app-theme", theme) } catch { /* 存储不可用时仅应用当前主题 */ }
      document.documentElement.setAttribute("data-theme", theme)
    },
  },
  provide() {
    return {
      setAppTheme: this.setTheme,
      appThemes: THEMES,
    }
  },
}
</script>

<style lang="scss">
// Apply global resets and base styles using variables (theme.scss is imported in main.js)

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box; // Apply box-sizing globally
}

html,
body {
  height: 100%;
  margin: 0;
  padding: 0;
  color: var(--text-color);
  background-color: var(--bg-color);
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0); // Prevent tap highlight
}

#app {
  font-family: var(--ui-font);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: var(--text-color); // Use variable for base text color
  height: 100%;
  background-color: var(--bg-color); // Use variable for base background
  transition: background-color 0.3s ease, color 0.3s ease; // Add color transition
}

/* Global scrollbar styling using variables */
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background-color: rgba(0, 0, 0, 0.05); // Keep subtle track or use a variable
  border-radius: 10px;
}
::-webkit-scrollbar-thumb {
  background-color: var(--scrollbar-thumb-color, #c1c1c1);
  border-radius: 10px;
  transition: background-color 0.3s ease;
}
::-webkit-scrollbar-thumb:hover {
  background-color: var(--scrollbar-thumb-hover-color, #a8a8a8);
}

// Removed the conflicting :root definition and font size variables from here
// Removed the duplicate #app styling block
</style>
