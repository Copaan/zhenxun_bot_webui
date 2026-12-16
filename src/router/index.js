import Vue from "vue"
import VueRouter from "vue-router"
import { clearAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { MessageBox } from "element-ui"
import Login from "@/views/Login"
import Home from "@/views/Home"
import { surfaceKey } from "@/utils/workspaces"
import { consoleStreaming, clearDirtyStatesFor, hasDirtyState } from "@/utils/dirty-state"
import { finishRouteProgress, startRouteProgress } from "@/utils/route-progress"

const PluginManage = () =>
  import(/* webpackChunkName: "plugins" */ "@/views/plugin/PluginManage")
const StoreManage = () =>
  import(/* webpackChunkName: "store" */ "@/views/store/StoreManage")
const MainCommand = () =>
  import(/* webpackChunkName: "command" */ "@/views/command/MainCommand")
const FriendGroupManage = () =>
  import(/* webpackChunkName: "manage" */ "@/views/manage/FriendGroupManage")
const DatabaseManage = () =>
  import(/* webpackChunkName: "database" */ "@/views/database/DatabaseManage")
const MainDashboard = () =>
  import(/* webpackChunkName: "dashboard" */ "@/views/dashboard/MainDashboard")
const PluginPolicy = () =>
  import(/* webpackChunkName: "plugin-policy" */ "@/views/plugin-policy/PluginPolicy")
const SystemInfo = () =>
  import(/* webpackChunkName: "system" */ "@/views/system/SystemInfo")
const Configure = () =>
  import(/* webpackChunkName: "configure" */ "@/views/configure/Configure")
const About = () =>
  import(/* webpackChunkName: "about" */ "@/views/about/About")
const ProtocolSetting = () =>
  import(/* webpackChunkName: "protocol" */ "@/views/protocol/ProtocolSetting")
const AIConfiguration = () =>
  import(/* webpackChunkName: "ai-configuration" */ "@/views/ai/AIConfiguration")
const AIChat = () =>
  import(/* webpackChunkName: "ai-chat" */ "@/views/ai/AIChat")
const NetworkProxy = () =>
  import(/* webpackChunkName: "network-proxy" */ "@/views/network-proxy/NetworkProxy")
const ConsoleConnect = () =>
  import(/* webpackChunkName: "connect" */ "@/views/ConsoleConnect")

Vue.use(VueRouter)

const routes = [
  {
    path: "/",
    name: "Login",
    component: Login,
  },
  {
    path: "/configure",
    name: "Configure",
    component: Configure,
  },
  {
    path: "/connect",
    name: "ConsoleConnect",
    component: ConsoleConnect,
  },
  {
    path: "/home",
    name: "Home",
    component: Home,
    redirect: "/dashboard",
    children: [
      { path: "/dashboard", name: "仪表盘", component: MainDashboard },
      { path: "/plugin-policy", name: "插件策略", component: PluginPolicy },
      {
        path: "/command",
        name: "真寻控制台",
        component: MainCommand,
        meta: { requiresBot: true, requiredCapability: "bot_manage" },
      },
      { path: "/plugin", name: "插件列表", component: PluginManage },
      { path: "/plugin/extension/:key", name: "外置插件", component: () =>
        import(/* webpackChunkName: "extension-view" */ "@/views/plugin/ExtensionPanel.vue") },
      { path: "/store", name: "插件商店", component: StoreManage },
      {
        path: "/manage",
        name: "好友/群组",
        component: FriendGroupManage,
        meta: { requiresBot: true, requiredCapability: "friend_list" },
      },
      { path: "/database", name: "数据与缓存", component: DatabaseManage },
      { path: "/protocol", name: "机器人接入", component: ProtocolSetting },
      { path: "/ai", name: "AI 配置", component: AIConfiguration },
      { path: "/ai/chat", name: "AI 聊天", component: AIChat },
      { path: "/network-proxy", name: "网络代理", component: NetworkProxy },
      { path: "/system", name: "系统设置", component: SystemInfo },
      { path: "/about", name: "更新与维护", component: About },
    ],
  },
]

const router = new VueRouter({
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    } else {
      return { x: 0, y: 0 }
    }
  },
})

const CHUNK_RELOAD_KEY = "zhenxunChunkReloadTarget"

function isChunkLoadError(error) {
  const message = String((error && error.message) || error || "")
  return (
    error?.name === "ChunkLoadError" ||
    error?.code === "CSS_CHUNK_LOAD_FAILED" ||
    /Loading (CSS )?chunk \d+ failed/i.test(message)
  )
}

router.onError((error) => {
  finishRouteProgress()
  if (!isChunkLoadError(error)) {
    console.error(error)
    return
  }

  const target = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (window.sessionStorage.getItem(CHUNK_RELOAD_KEY) !== target) {
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, target)
    window.location.reload()
    return
  }

  MessageBox.alert(
    "前后端 WebUI 资源版本不一致，请刷新页面。若问题持续存在，请重新部署完整构建资源。",
    "页面资源加载失败",
    {
      type: "error",
      confirmButtonText: "重新加载",
      callback: () => {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY)
        window.location.reload()
      },
    }
  )
})

router.beforeEach(async (to, from, next) => {
  const isAuthenticated = window.sessionStorage.getItem("isAuthenticated")
  const hasToken = hasValidAuthToken()


  if (surfaceKey(to) !== surfaceKey(from) && hasDirtyState(from.path)) {
    try {
      await MessageBox.confirm(
        consoleStreaming(from.path) ? "离开将结束本页接收，不会代为停止或重放任务。未保存的输入不会保留。" : "当前页面有尚未保存的修改，离开后这些修改会丢失。",
        "离开当前页面？",
        {
          closeOnHashChange: false,
          confirmButtonText: "放弃修改并离开",
          cancelButtonText: "继续编辑",
          type: "warning",
        }
      )
    } catch (error) {
      next(false)
      return
    }
  }

  if (
    !["/", "/configure", "/connect"].includes(to.path) &&
    (!isAuthenticated || !hasToken)
  ) {
    clearDirtyStatesFor(from.path)
    clearAuthToken()
    window.sessionStorage.removeItem("isAuthenticated")
    next({ path: "/", query: { redirect: to.fullPath } })
  } else {
    if (to.path !== from.path && from.matched.length) startRouteProgress()
    next()
  }
})

router.afterEach((to, from) => {
  if (surfaceKey(to) !== surfaceKey(from)) clearDirtyStatesFor(from.path)
  finishRouteProgress()
})

export default router
