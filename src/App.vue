<template>
  <div id="app" :style="{ height: computedHeight + 'px' }">
    <router-view />
    <route-progress />
    <restart-recovery-overlay />
  </div>
</template>

<script>
import RestartRecoveryOverlay from "@/components/system/RestartRecoveryOverlay"
import RouteProgress from "@/components/ui/RouteProgress"

const THEMES = [
  { value: "pink", label: "真寻手账", icon: "el-icon-present", color: "#A53D60" },
  { value: "dark", label: "暗黑模式", icon: "el-icon-moon", color: "#6B7280" },
  { value: "light", label: "亮色模式", icon: "el-icon-sunny", color: "#F59E0B" },
  { value: "one-dark", label: "One Dark", icon: "el-icon-monitor", color: "#7C3AED" },
]

export default {
  name: "App",
  components: { RestartRecoveryOverlay, RouteProgress },
  data() {
    return {
      windowHeight: window.innerHeight,
    }
  },
  computed: {
    computedHeight() {
      return this.windowHeight - 1
    },
  },
  beforeMount() {
    this.setTheme(localStorage.getItem("app-theme"))
  },
  mounted() {
    window.addEventListener("resize", this.handleResize)
  },
  methods: {
    handleResize() {
      this.windowHeight = window.innerHeight
    },
    setTheme(themeName) {
      const theme = THEMES.some((item) => item.value === themeName) ? themeName : "pink"
      localStorage.setItem("app-theme", theme)
      document.documentElement.setAttribute("data-theme", theme)
    },
  },
  beforeDestroy() {
    window.removeEventListener("resize", this.handleResize)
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
  font-family: "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", sans-serif;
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
