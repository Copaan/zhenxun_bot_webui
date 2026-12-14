import Vue from "vue"
import App from "./App.vue"
import router from "./router"
import store from "./store"
import ElementUI from "element-ui"
import "element-ui/lib/theme-chalk/index.css"
import "./assets/icons/index"
import "./assets/css/global.css"
import "@/styles/theme.scss"
import "@/assets/tailwind.css" // 引入 Tailwind
import "./assets/css/palette.css"
import PaletteIcon from "./components/ui/PaletteIcon"
import "@/utils/components"
import { message, notify } from "@/utils/message"
import { loading } from "@/utils/loading"
import chatWebSocket from "./utils/websocket/chat-websocket"
import statusWebSocket from "./utils/websocket/status-websocket"
import logWebSocket from "./utils/websocket/log-websocket"
import { isMobile } from "@/utils/validate"
import {
  postRequest,
  putRequest,
  getRequest,
  deleteRequest,
  getBaseUrl,
} from "@/utils/api"
import { startWebuiRevisionPolling } from "@/utils/webui-revision"
import { startSessionActivity } from "@/utils/session-activity"
import { installPickerLayout } from "@/utils/picker-layout"
import { installPanelFocus } from "@/utils/panel-focus"

Vue.use(ElementUI)
installPickerLayout(Vue)
installPanelFocus(Vue)
Vue.component("PaletteIcon", PaletteIcon)
Vue.config.productionTip = false
Vue.prototype.postRequest = postRequest
Vue.prototype.putRequest = putRequest
Vue.prototype.getRequest = getRequest
Vue.prototype.deleteRequest = deleteRequest
Vue.prototype.getBaseUrl = getBaseUrl
let echartsLoader = null
Vue.prototype.$loadEcharts = () => {
  if (!echartsLoader) echartsLoader = import("echarts")
  return echartsLoader
}
Vue.prototype.$message = message
Vue.prototype.$notify = notify
Vue.prototype.getLoading = loading
Vue.prototype.$chatWebSocket = chatWebSocket
Vue.prototype.$statusWebSocket = statusWebSocket
Vue.prototype.$logWebSocket = logWebSocket
Vue.prototype.$isMobile = isMobile
// 窄屏表格直接复用列标签，保留行内表单实例及选择状态。
Vue.prototype.$tableLabel = ({ column }) => ({ "--field-label": JSON.stringify(column.label || "") })
startWebuiRevisionPolling()
startSessionActivity()

const vue = new Vue({
  router,
  store,
  data: {
    prefix: "/zhenxun/api",
  },
  render: (h) => h(App),
}).$mount("#app")

export default vue
