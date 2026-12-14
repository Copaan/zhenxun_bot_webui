<template>
  <div class="chat-window">
    <p v-if="chatLimited" class="history-note connection-note" role="status">实时连接已暂停，请关闭多余聊天页面后手动重连。<el-button type="text" size="mini" @click="$chatWebSocket.retryWebSocket()">重新连接</el-button></p>
    <el-empty v-if="!isStartChat" class="chat-empty" :image="emptyChatUrl" :image-size="180" description="选择一个好友或群组开始聊天" />

    <template v-else>
      <header class="chat-header">
        <slot />
        <div class="chat-title">
          <el-avatar :src="chatInfo.ava_url" :size="36" />
          <div>
            <h2 :title="chatInfo.name">{{ chatInfo.name }}</h2>
            <p>{{ chatInfo.group_id ? `群号 ${chatInfo.group_id}` : `QQ ${chatInfo.user_id}` }}</p>
          </div>
        </div>
        <div class="chat-history-actions">
          <el-button v-if="chatInfo.group_id" size="mini" icon="el-icon-refresh" title="读取最近记录" aria-label="读取最近记录" :loading="historyLoading" @click="loadHistory(true)">读取最近记录</el-button>
          <el-button size="mini" icon="el-icon-delete" title="清空本地消息" aria-label="清空本地消息" @click="clearMessage">清空本地消息</el-button>
        </div>
      </header>

      <div id="chat" ref="messages" class="chat-body" @scroll.passive="checkPosition">
        <p v-if="historyError" class="history-error">{{ historyError }} <el-button type="text" size="mini" :loading="historyLoading" @click="loadHistory(true)">重试</el-button></p>
        <p v-if="historyNote" class="history-note">{{ historyNote }}</p>
        <p v-if="historyLoading" class="chat-placeholder">正在读取最近消息…</p>
        <p v-if="!msgList.length && !historyLoading" class="chat-placeholder">{{ chatInfo.group_id ? "暂无历史消息" : "私聊仅显示打开本页后的实时消息" }}</p>
        <div
          v-for="(data, index) in msgList"
          :key="data.message_id || data.history_id || 'live-' + index"
          class="message-row"
          :class="{ 'is-self': data.isSelf }"
        >
          <el-avatar :src="data.ava_url" :size="36" class="avatar" />
          <div class="message-wrapper">
            <p v-if="data.name" class="message-sender">{{ data.name }}</p>
            <div v-for="(msg, msgIndex) in data.message" :key="msgIndex" class="message-item">
              <div class="message-bubble">
                <img
                  v-if="msg.type == 'img'"
                  :src="msg.msg"
                  referrerpolicy="no-referrer"
                  class="message-image"
                  @load="followLatest"
                />
                <span v-else class="message-text">{{ msg.msg }}</span>
              </div>
              <span class="message-time">{{ displayTime(msg.time) }}</span>
            </div>
          </div>
        </div>
      </div>

      <footer class="chat-input">
        <button v-if="!following" class="go-latest" type="button" @click="scrollToBottom">
          {{ unread ? unread + " 条新消息" : "回到底部" }} <i class="el-icon-bottom" />
        </button>
        <el-input
          v-model="message"
          :key="chatId"
          label="输入消息"
          :rows="3"
          type="textarea"
          resize="none"
          placeholder="输入消息，Enter 发送，Shift+Enter 换行"
          @keydown.enter.native="handleEnter"
        />
        <div class="chat-input-actions">
          <el-button size="small" @click="message = ''">清空</el-button>
          <el-button size="small" type="primary" icon="el-icon-s-promotion" :disabled="!message.trim() || sending" @click="sendMessage">发送</el-button>
        </div>
      </footer>
    </template>
  </div>
</template>

<script>
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import emptyChatUrl from "@/assets/image/empty1.png"
import { apiErrorDetail } from "@/utils/api-error"
import { businessNetworkEpoch, isBusinessNetworkFrozen, onBusinessNetworkChange } from "@/utils/restart-network"
import { hasValidAuthToken } from "@/utils/auth-token"
import { contactKey } from "@/utils/websocket/chat-websocket"

export default {
  name: "ChatWindow",
  data() {
    return {
      emptyChatUrl, sending: false, following: true,
      drafts: {},
      isStartChat: false,
      botInfo: this.$store.state.botInfo || {},
      chatInfo: {},
      chatId: null,
      historyLoading: false, historyError: "", historyNote: "", historyRequest: 0, disposed: false, chatLimited: false,
    }
  },
  computed: {
    message: {
      get() { return this.drafts[this.chatId] || "" },
      set(text) { this.setDraft(this.chatId, text) },
    },
    msgList() {
      return this.$store.state.chatObj[this.chatId]?.msgList || []
    },
    unread() { return this.$store.state.chatObj[this.chatId]?.unreadCount || 0 },
  },
  watch: {
    msgList() {
      this.$nextTick(this.followLatest)
    },
  },
  created() {
    this._chatSocketState = event => { if (event.detail?.channel === "chat") this.chatLimited = event.detail.status === "limited" }
    window.addEventListener("zhenxun-websocket-state", this._chatSocketState)
    this._historyTimes = new Map()
    this._invalidateHistory = () => { this.historyRequest++; this.historyLoading = false }
    this._historyVisibility = () => {
      this.syncReadTarget()
      if (document.hidden) this._invalidateHistory()
      else if (this.isStartChat && this.$el.offsetWidth) this.loadHistory()
    }
    document.addEventListener("visibilitychange", this._historyVisibility)
    window.addEventListener("zhenxun-auth-expired", this._invalidateHistory)
    this._offHistoryNetwork = onBusinessNetworkChange(frozen => { this._invalidateHistory(); if (!frozen && this.isStartChat) this.loadHistory() })
  },
  mounted() {
    this._visibility = new ResizeObserver(() => {
      this.syncReadTarget()
      this.followLatest()
    })
    this._visibility.observe(this.$el)
    if (this.botInfo.self_id) this.$store.dispatch("initChatSocket")
  },
  beforeDestroy() {
    clearDirtyState(`contact-drafts-${this._uid}`)
    this._visibility.disconnect()
    if (this.chatId === this.$store.state._chatId) this.$store.commit("SET_CHAT_ID", null)
    window.removeEventListener("zhenxun-websocket-state", this._chatSocketState)
    this.disposed = true; this._invalidateHistory()
    document.removeEventListener("visibilitychange", this._historyVisibility)
    window.removeEventListener("zhenxun-auth-expired", this._invalidateHistory)
    this._offHistoryNetwork?.()
    this.$chatWebSocket.closeWebSocket()
  },
  methods: {
    displayTime(value) { const date = new Date(String(value).replace(" ", "T")); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false }) },
    async loadHistory(force = false) {
      if (this.disposed || this.historyLoading || !this.chatInfo.group_id || document.hidden || !hasValidAuthToken() || isBusinessNetworkFrozen()) return
      const chatId = this.chatId, bot = this.botInfo, epoch = businessNetworkEpoch()
      if (!force && Date.now() - (this._historyTimes.get(chatId) || 0) < 30000) return
      const request = ++this.historyRequest
      const current = () => !this.disposed && request === this.historyRequest && chatId === this.chatId && epoch === businessNetworkEpoch() && hasValidAuthToken() && !isBusinessNetworkFrozen() && (this.$store.state.botInfo?.bot_key || this.$store.state.botInfo?.self_id) === (bot.bot_key || bot.self_id)
      this.historyLoading = true; this.historyError = ""
      try {
        const response = await this.getRequest(this.$root.prefix + "/manage/chat/history", { bot_id: bot.self_id, group_id: this.chatInfo.group_id, limit: 50 }, { timeout: 15000, suppressErrorToast: true })
        if (!current()) return
        if (!response.suc || response.warning) throw new Error(response.info || "历史消息暂不可用")
        const items = (response.data.items || []).map(item => item.isSelf ? { ...item, name: bot.nickname || item.name, ava_url: bot.ava_url || item.ava_url } : item)
        this.$store.commit("MERGE_CHAT_HISTORY", { chatId, items })
        this._historyTimes.set(chatId, Date.now())
        this.historyNote = response.data.recording_enabled ? "仅显示最近 50 条已存消息及实时消息" : "消息存储已关闭，仅显示已有记录及本页实时消息"
      } catch (error) { if (current()) this.historyError = apiErrorDetail(error, "历史读取失败，实时消息不受影响。") }
      finally { if (!this.disposed && request === this.historyRequest) this.historyLoading = false }
    },
    setDraft(recipient, text) {
      if (text) this.$set(this.drafts, recipient, text)
      else this.$delete(this.drafts, recipient)
      const hasContent = Object.values(this.drafts).some((item) => String(item || "").trim())
      setDirtyState(`contact-drafts-${this._uid}`, hasContent)
    },
    async sendMessage() {
      if (this.sending || !this.chatId || !this.message.trim() || !this.botInfo.self_id || !this.$el.offsetWidth || this.$el.closest("[inert]")) return

      const recipient = this.chatId, submitted = this.message
      this.sending = true
      const loading = this.getLoading(".chat-input")

      try {
        const resp = await this.$chatWebSocket.sendMessage(
          this.botInfo,
          this.chatInfo.group_id,
          this.chatInfo.user_id,
          submitted
        ).catch(() => null)
        if (!resp?.suc || resp.warning) return
        if (!this.disposed && this.drafts[recipient] === submitted) this.setDraft(recipient, "")
        if (this.chatId === recipient) this.scrollToBottom()
      } finally {
        this.sending = false
        loading.close()
      }
    },

    /**
     * 输入框回车：Enter 发送，Shift+Enter 换行，输入法组字时不处理
     * @param {KeyboardEvent} event 键盘事件
     */
    handleEnter(event) {
      if (event.shiftKey || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      this.sendMessage()
    },

    checkPosition() {
      const element = this.$refs.messages
      if (!element?.clientHeight) return
      this.following = element.scrollHeight - element.scrollTop - element.clientHeight < 26
      this.syncReadTarget()
    },
    followLatest() {
      if (this.following) this.scrollToBottom()
    },
    scrollToBottom() {
      const element = this.$refs.messages
      if (!element?.clientHeight || this.disposed) return
      element.scrollTop = element.scrollHeight
      this.following = true
      this.syncReadTarget()
    },

    /** 单列返回列表或切至详情时，隐藏的聊天不再消费未读数。 */
    syncReadTarget() {
      if (this.disposed || !this.chatId) return
      const current = this.$el.offsetWidth && !document.hidden && this.following ? this.chatId : null
      if (current === this.$store.state._chatId) return
      this.$store.commit("SET_CHAT_ID", current)
      if (current) this.$store.commit("READ_CHAT", current)
    },
    startChat(data) {
      this._invalidateHistory(); this.historyError = ""; this.historyNote = ""
      this.chatInfo = data
      const chatId = contactKey(this.botInfo, data.group_id ? "group" : "private", data.group_id || data.user_id)
      this.chatId = chatId
      this.following = true
      this.$store.commit("ADD_CHAT_MSG", { chatId })
      this.isStartChat = true
      this.$nextTick(this.syncReadTarget)
      this.$nextTick(this.scrollToBottom)
      this.loadHistory()
    },

    async clearMessage() {
      const chatId = this.chatId
      const result = await this.$confirmAction({
        title: "清空本地消息",
        message: `只清空当前页面缓存的消息，不会删除服务器上的聊天记录。确认清空？`,
        cancelButtonText: "取消",
        confirmButtonText: "确认清空",
      })
      if (result && !this.disposed && chatId === this.chatId) {
        this._invalidateHistory()
        this._historyTimes.set(chatId, Date.now())
        this.$store.commit("CLEAR_CHAT", this.chatId)
        this.$nextTick(this.scrollToBottom)
        this.$message.success("本地消息已清空")
      }
    },
  },
}
</script>

<style scoped>
.history-note { margin: 0 0 12px; font-size: 12px; line-height: 1.6; color: var(--text-color-secondary); overflow-wrap: anywhere; }
.chat-history-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }.chat-history-actions .el-button { margin-left: 0; }.history-error { color: var(--danger-color, #c45656); font-size: 13px; overflow-wrap: anywhere; }
.chat-window {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.chat-empty {
  flex: 1;
  min-height:0;
  overflow:auto;
}
.connection-note { flex:none; padding:6px 10px; margin:0; }

.chat-header {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-color);
}
.chat-header ::v-deep .el-button { margin-left:0; }
.chat-history-actions { order:2; }

.chat-title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex:1 0 min(140px,100%);
  order:1;
}
.chat-title .el-avatar { flex:none; }

.chat-title > div {
  min-width: 0;
}

.chat-title h2 {
  margin: 0;
  overflow: hidden;
  color: var(--text-color);
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-title p {
  margin: 2px 0 0;
  color: var(--text-color-secondary);
  font-size: 12px;
  overflow-wrap:anywhere;
}

.chat-body {
  flex: 1;
  min-height: 0;
  padding: 16px;
  overflow-y: auto;
  background: var(--bg-color);
}

.chat-placeholder {
  margin: 40px 0;
  color: var(--text-color-secondary);
  font-size: 13px;
  text-align: center;
}

.message-row {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}

.message-row:last-child {
  margin-bottom: 0;
}

.message-row.is-self {
  flex-direction: row-reverse;
}

.avatar {
  flex-shrink: 0;
}

.message-wrapper {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  max-width: 72%;
}

.message-row.is-self .message-wrapper {
  align-items: flex-end;
}

.message-sender {
  overflow-wrap:anywhere;
  margin: 0 0 4px;
  color: var(--text-color-secondary);
  font-size: 12px;
}

.message-item {
  display: flex;
  flex-direction: column;
  align-items: inherit;
  max-width: 100%;
  margin-bottom: 8px;
}

.message-item:last-child {
  margin-bottom: 0;
}

.message-bubble {
  max-width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--border-color);
  border-radius: 4px 12px 12px 12px;
  color: var(--text-color);
  background: var(--bg-color-secondary);
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.message-row.is-self .message-bubble {
  border-color: var(--primary-color-light-7);
  border-radius: 12px 4px 12px 12px;
  background: var(--palette-bubble);
}

.message-text {
  white-space: pre-wrap;
}

.message-image {
  display: block;
  max-width: min(280px, 100%);
  max-height: 280px;
  border-radius: 6px;
}

.message-time {
  margin-top: 4px;
  color: var(--text-color-secondary);
  font-size: 11px;
}

.chat-input {
  position:relative;
  flex-shrink: 0;
  padding: 12px 16px;
  border-top: 1px solid var(--border-color);
}
.go-latest {
  position:absolute; inset:auto 10px calc(100% + 8px) auto;
  min-height:40px; padding:0 13px; border-radius:22px; color:var(--primary-color);
  background:var(--palette-paper); border:1px solid var(--border-color); box-shadow:var(--palette-shadow);
}
@media(pointer:coarse) { .go-latest { min-height:44px; } }

.chat-input-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

@container contact-chat (max-width: 540px) {
  .chat-header {
    padding: 6px 10px;
    gap:6px;
  }
  .chat-history-actions { flex:1 0 100%; order:4; }

  .chat-body {
    padding: 12px;
  }

  .chat-input {
    padding: 10px 12px;
  }

  .chat-input-actions {
    margin-top: 8px;
  }

  .message-wrapper {
    max-width: 80%;
  }
}
@container contact-chat (max-height: 410px) {
  .chat-window { overflow-y:auto; overscroll-behavior:contain; }
  .chat-header { padding:2px 9px; flex-direction:row; flex-wrap:wrap; align-items:center; gap:4px; }
  .chat-title { flex:1 0 min(125px,100%); gap:6px; }
  .chat-history-actions { flex:0 1 auto; gap:4px; order:2; }
  .chat-history-actions .el-button { padding-inline:7px; }
  .chat-body { min-height:46px; padding:5px 9px; }
  .chat-placeholder,.history-note { margin:4px 0; }
  .chat-input { position:sticky; bottom:0; display:flex; gap:6px; align-items:center; padding:4px 8px; background:var(--palette-paper); }
  .chat-input .el-textarea { flex:1; min-width:0; }
  .chat-input ::v-deep textarea { height:44px; min-height:44px; padding:8px; overflow:auto; }
  .chat-input-actions { flex-shrink:0; gap:4px; margin:0; }
  .chat-input-actions .el-button { margin:0; min-width:44px; padding-inline:7px; }
}
@container contact-chat (max-height:410px) and (max-width:520px) {
  .chat-history-actions .el-button { min-width:44px; font-size:16px; padding-inline:6px; }
  .chat-history-actions ::v-deep .el-button span { display:none; }
}
@container contact-chat (max-height:410px) and (max-width:410px) {
  .chat-title .el-avatar { display:none; }
  .chat-title { flex-basis:78px; }
}
</style>
