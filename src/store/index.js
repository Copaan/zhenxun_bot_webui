import Vue from "vue"
import Vuex from "vuex"
import createPersistedState from "vuex-persistedstate"
import statusWebSocket from "@/utils/websocket/status-websocket"
import logWebSocket from "@/utils/websocket/log-websocket"
import chatWebSocket from "@/utils/websocket/chat-websocket"
import { handleWebuiRevision } from "@/utils/webui-revision"
import { createInitialProgress, finalizeOperationProgress } from "@/utils/plugin-operation"
import restartStatus from "./restart-status"

Vue.use(Vuex)

const emptyPluginOperation = () => ({
  operationId: "",
  submitting: false,
  visible: false,
  active: false,
  status: "idle",
  store: "",
  action: "",
  pluginName: "",
  title: "",
  message: "",
  applyMode: "",
  reason: "",
  restartAvailable: false,
  accessUrls: [],
  accessTargets: [],
  progress: null,
  diagnostic: "",
  constraints: [],
})

const chatMessageKey = item => item.message_id != null && String(item.message_id) !== "" ? "message:" + item.message_id : item.history_id != null ? "history:" + item.history_id : null

// 只合并公开资料，保留选中账号、能力、开关和会话。
function mergeBotProfiles(bots, profiles) {
  for (const bot of bots) {
    const profile = profiles.find(item =>
      item.platform === bot.platform && String(item.self_id) === bot.runtime_bot_id)
    if (profile?.nickname) bot.nickname = profile.nickname
    if (profile?.ava_url) bot.ava_url = profile.ava_url
  }
}

export default new Vuex.Store({
  modules: { restartStatus },
  plugins: [
    createPersistedState({
      reducer: (state) => {
        return {
          botType: state.botType,
          selectedBotKey: state.selectedBotKey,
        }
      },
    }),
  ],
  state: {
    botType: null,
    botInfo: null,
    botIdentities: [],
    refreshedProfiles: [],
    selectedBotKey: null,
    chatObj: {}, // 聊天ws信息存储
    _chatId: null,
    wsStatusData: null,
    runtimeGeneration: 0,
    webuiRevision: "",
    wsStatusObj: {
      cpuList: [],
      memoryList: [],
      diskList: [],
      timeList: [],
    },
    pluginOperation: emptyPluginOperation(),
  },
  getters: {
    getWsStatusData(state) {
      return state.wsStatusData
    },
    getWsStatusObj(state) {
      return state.wsStatusObj
    },
  },
  mutations: {
    SET_BOT_TYPE(state, botType) {
      state.botType = botType
    },
    SET_BOT(state, botInfo) {
      state.botInfo = botInfo
      if (botInfo && botInfo.bot_key) state.selectedBotKey = botInfo.bot_key
    },
    SET_BOT_IDENTITIES(state, { bots, previousProfiles }) {
      // 基础信息还在等好友、群组统计时，手动刷新的账号资料可能先返回。
      if (previousProfiles !== state.refreshedProfiles) mergeBotProfiles(bots, state.refreshedProfiles)
      state.botIdentities = bots
    },
    REFRESH_BOT_PROFILES(state, profiles) {
      state.refreshedProfiles = profiles
      mergeBotProfiles(state.botIdentities, profiles)
    },
    SET_BOT_STATUS(state, { key, status }) {
      const bot = state.botIdentities.find(item => item.bot_key === key)
      if (bot) bot.status = status
    },
    START_PLUGIN_OPERATION(state, payload) {
      const store = payload.store || "zhenxun"
      const progress = payload.progress || createInitialProgress(store, payload.action, payload.message)
      state.pluginOperation = {
        ...emptyPluginOperation(),
        operationId: payload.operationId,
        submitting: Boolean(payload.submitting),
        visible: true,
        active: true,
        status: "running",
        store,
        action: payload.action,
        pluginName: payload.pluginName,
        title: payload.title,
        message: payload.message,
        progress,
      }
    },
    UPDATE_PLUGIN_OPERATION_PROGRESS(state, payload) {
      if (!state.pluginOperation.active || !payload?.operationId || payload.operationId !== state.pluginOperation.operationId) return
      if (!payload.progress) return
      const prevPercent = Number(state.pluginOperation.progress?.percent || 0)
      const nextPercent = Number(payload.progress.percent || 0)
      state.pluginOperation = {
        ...state.pluginOperation,
        progress: {
          ...payload.progress,
          percent: Math.max(prevPercent, nextPercent),
        },
      }
    },
    FINISH_PLUGIN_OPERATION(state, payload) {
      if (!state.pluginOperation.active || !payload.operationId || payload.operationId !== state.pluginOperation.operationId) return
      state.pluginOperation = {
        ...state.pluginOperation,
        visible: true,
        active: false,
        submitting: false,
        status: payload.status,
        title: payload.title,
        message: payload.message,
        applyMode: payload.applyMode || "",
        reason: payload.reason || "",
        restartAvailable: Boolean(payload.restartAvailable),
        accessUrls: payload.accessUrls || [],
        accessTargets: payload.accessTargets || [],
        diagnostic: payload.diagnostic || "",
        constraints: payload.constraints || [],
        progress: finalizeOperationProgress(state.pluginOperation.progress, payload.status, payload.applyMode, payload.failedStage),
      }
    },
    CLEAR_PLUGIN_OPERATION(state, operationId) {
      if (operationId === state.pluginOperation.operationId) state.pluginOperation = emptyPluginOperation()
    },
    SET_CHAT_ID(state, chatId) {
      state._chatId = chatId
    },
    SET_WS_STATUS_DATA(state, data) {
      state.runtimeGeneration = Number(data.runtime_generation || 0)
      state.webuiRevision = data.webui_revision || ""
      handleWebuiRevision(data)
      state.wsStatusObj.timeList.push(data.check_time.split("T")[1])
      state.wsStatusObj.cpuList.push(data.cpu)
      state.wsStatusObj.memoryList.push(data.memory)
      state.wsStatusObj.diskList.push(data.disk)
      if (state.wsStatusObj.timeList.length > 10) {
        state.wsStatusObj.timeList.splice(0, 1)
        state.wsStatusObj.cpuList.splice(0, 1)
        state.wsStatusObj.memoryList.splice(0, 1)
        state.wsStatusObj.diskList.splice(0, 1)
      }
      state.wsStatusData = data
    },
    ADD_CHAT_MSG(state, data) {
      const chatObj = { ...state.chatObj }
      if (!chatObj[data.chatId]) {
        chatObj[data.chatId] = {
          unreadCount: 0,
          msgList: [],
          time: 0,
        }
      }
      if (data.obj) {
        const key = chatMessageKey(data.obj)
        if (key && chatObj[data.chatId].msgList.some(item => chatMessageKey(item) === key)) return
        chatObj[data.chatId].msgList.push(data.obj)
        chatObj[data.chatId].time = Date.now()

        if (!data.obj.isSelf && data.chatId !== state._chatId) {
          chatObj[data.chatId].unreadCount += 1
        }
        if (chatObj[data.chatId].msgList.length > 50) {
          chatObj[data.chatId].msgList.splice(0, 1)
        }
      }
      state.chatObj = chatObj
    },
    MERGE_CHAT_HISTORY(state, { chatId, items }) {
      const current = state.chatObj[chatId] || { unreadCount: 0, msgList: [], time: 0 }
      const messages = [], indexes = new Map()
      for (const item of [...items, ...current.msgList]) {
        const key = chatMessageKey(item)
        if (key && indexes.has(key)) messages[indexes.get(key)] = item
        else { if (key) indexes.set(key, messages.length); messages.push(item) }
      }
      const stamp = item => Date.parse(String(item.message?.[0]?.time || "").replace(" ", "T")) || 0
      messages.sort((a, b) => stamp(a) - stamp(b))
      state.chatObj = { ...state.chatObj, [chatId]: { ...current, msgList: messages.slice(-50) } }
    },
    READ_CHAT(state, chatId) {
      let chatObj = { ...state.chatObj }
      if (chatObj[chatId]) {
        chatObj[chatId].unreadCount = 0
        state.chatObj = chatObj
      }
    },
    CLEAR_CHAT(state, chatId) {
      let chatObj = { ...state.chatObj }
      if (chatId) {
        chatObj[chatId] = {
          unreadCount: 0,
          msgList: [],
          time: 0,
        }
      } else {
        chatObj = {}
      }
      state.chatObj = chatObj
    },
  },
  actions: {
    initStatusSocket({ commit }) {
      statusWebSocket.initWebSocket((event) => {
        const data = JSON.parse(event.data)

        commit("SET_WS_STATUS_DATA", data)
      })
    },
    initLogSocket(context, callable) {
      logWebSocket.initWebSocket((event) => {
        callable(event.data)
      })
    },
    initChatSocket(context, callable) {
      chatWebSocket.initWebSocket()
    },
  },
})
