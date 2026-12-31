<template>
  <div
    class="zx-page friend-manager-container w-full flex flex-col"
    :class="`mobile-view-${mobileView}`"
  >
    <header class="zx-page-header">
      <div>
        <h1>好友与群组</h1>
      </div>
      <div class="zx-page-actions">
        <el-badge :value="requestCount" :hidden="requestCount <= 0">
          <el-button ref="requestButton" aria-label="请求管理" size="small" icon="el-icon-message" @click="openRequest">请求管理</el-button>
        </el-badge>
      </div>
    </header>

    <!-- 主内容区 -->
    <div class="workspace">
      <!-- 左侧好友列表 -->
      <div class="workspace-panel data-list-container">
        <DataList @getDetail="getDetail" @change-kind="cancelSelection" class="h-full" ref="dataList" />
      </div>

      <!-- 中间聊天窗口 -->
      <div class="workspace-panel chat-container" :inert="selecting ? '' : null">
        <ChatWindow ref="chatWindow" class="panel-body">
          <el-button class="back-to-list" aria-label="返回列表" title="返回列表" type="text" icon="el-icon-arrow-left" @click="showMobileView('list')" />
          <el-button class="show-detail" size="mini" @click="showMobileView('detail')">详情</el-button>
        </ChatWindow>
      </div>

      <!-- 右侧详情信息 -->
      <div class="workspace-panel detail-container" :inert="selecting ? '' : null">
        <div class="mobile-bar">
          <el-button type="text" icon="el-icon-arrow-left" @click="showMobileView(detailReturn)">{{ detailReturn === "list" ? "返回列表" : "返回聊天" }}</el-button>
          <span class="mobile-bar-title">详细信息</span>
        </div>
        <DetailInfo ref="detailInfo" @startChat="startChat" class="panel-body" />
      </div>
    </div>

    <RequestDialog
      v-if="requestDialogVisible"
      @close="closeRequest"
      class="z-50"
    />
  </div>
</template>

<script>
import ChatWindow from "@/components/manage/ChatWindow.vue"
import DataList from "@/components/manage/DataList.vue"
import DetailInfo from "@/components/manage/DetailInfo.vue"
import RequestDialog from "@/components/manage/RequestDialog.vue"

export default {
  name: "FriendGroupMana",
  components: {
    DataList,
    ChatWindow,
    DetailInfo,
    RequestDialog,
  },
  data() {
    return {
      requestDialogVisible: false,
      mobileView: "list",
      detailReturn: "list",
      selecting: false,
      requestCount: 0,
    }
  },
  mounted() {
    const bot = this.$store.state.botInfo
    if (!bot?.self_id) return
    this.getRequestCount()
    const { bot_id, group_id } = this.$route.query
    if (bot.storage_bot_id && bot_id === bot.storage_bot_id && typeof group_id === "string" && /^[1-9]\d*$/.test(group_id)) {
      this.getDetail("group", group_id, false)
    }
  },
  methods: {
    getRequestCount() {
      this.getRequest(`${this.$root.prefix}/manage/get_request_count`).then(
        (resp) => {
          if (resp.suc) {
            if (resp.warning) {
              this.$message.warning(resp.warning)
            } else {
              this.requestCount = resp.data.friend_count + resp.data.group_count
            }
          } else {
            this.$message.error(resp.info)
          }
        }
      ).catch(() => { /* 请求层已展示读取错误。 */ })
    },
    openRequest() {
      this.requestDialogVisible = true
    },
    closeRequest() {
      this.requestDialogVisible = false
      this.$refs.dataList.refresh(true)
      this.getRequestCount()
      this.$nextTick(() => this.$refs.requestButton?.$el.focus())
    },
    startChat(data) {
      this.detailReturn = "chat"
      this.$refs.dataList.select(data.group_id ? "group" : "private", data.group_id || data.user_id)
      this.$refs.chatWindow.startChat(data)
    },
    cancelSelection() {
      if (!this.selecting) return
      this.$refs.detailInfo.cancelRead()
      this._selection = null
      this.selecting = false
    },
    async getDetail(type, id, openChat = true) {
      const request = this._selection = {}
      this.selecting = true
      try {
        const found = await this.$refs.detailInfo.loadDetail(type, id, openChat)
        if (found && request === this._selection) this.showMobileView(openChat ? "chat" : "detail")
      } finally {
        if (request === this._selection) this.selecting = false
      }
    },
    /**
     * 切换移动端显示的面板，切换后刷新目标面板的滚动位置与图表尺寸
     * @param {"list" | "chat" | "detail"} view 目标面板
     */
    showMobileView(view) {
      this.mobileView = view
      this.$nextTick(() => {
        if (view === "chat") this.$refs.chatWindow.syncReadTarget()
        if (view === "list") this.$el.querySelector(".contact-open[aria-pressed=true]")?.focus()
        else if (view === "detail") this.$el.querySelector(".detail-container .mobile-bar button")?.focus({ preventScroll: true })
        else if (!this.$refs.dataList.$el.offsetWidth) this.$el.querySelector(".back-to-list")?.focus({ preventScroll: true })
        else this.$el.querySelector(".show-detail")?.focus({ preventScroll: true })
      })
    },
  },
}
</script>

<style scoped>
.friend-manager-container {
  height:100%;
  overflow:hidden;
  position:relative;
  padding-inline:max(2cqi,(100% - 1840px) / 2);
}
.workspace {
  flex:1;
  min-height:0;
  display:grid;
  grid-template-columns:clamp(260px,21%,350px) minmax(0,1fr) clamp(280px,26%,410px);
  grid-template-rows:minmax(0,1fr);
  gap:12px;
}
.workspace-panel { display:flex; flex-direction:column; overflow:hidden; }
.data-list-container { container:contacts / inline-size; }
.panel-body { flex:1; min-height:0; }
.chat-container { container:contact-chat / size; }
.mobile-bar,.back-to-list,.show-detail { display:none; }
@container workspace (width > 1024px) {
  .mobile-view-list .workspace:has(.chat-empty) .chat-container { grid-column:2/-1; }
  .mobile-view-list .workspace:has(.chat-empty) .detail-container { display:none; }
}
@container workspace (max-width:1024px) {
  .workspace { grid-template-columns:260px minmax(0,1fr); }
  .detail-container,.mobile-view-detail .chat-container { display:none; }
  .mobile-view-detail .detail-container { display:flex; }
  .mobile-bar {
    display:flex;
    flex-shrink:0;
    align-items:center;
    justify-content:space-between;
    gap:8px;
    padding:4px 12px;
    border-bottom:1px solid var(--border-color-light);
  }
  .mobile-bar-title { font-size:15px; font-weight:600; }
  .show-detail { display:inline-flex; order:3; align-items:center; justify-content:center; min-width:44px; padding-inline:6px; }
}
@container workspace (width < 720px) {
  .workspace { grid-template-columns:minmax(0,1fr); }
  .back-to-list { display:inline-block; min-width:44px; margin-left:-4px; font-size:18px; }
  .mobile-view-chat .data-list-container,.mobile-view-detail .data-list-container,
  .mobile-view-list .chat-container,.mobile-view-chat .zx-page-header,.mobile-view-detail .zx-page-header { display:none; }
}
@media (max-height:480px) {
  .friend-manager-container.zx-page { padding-block:3px; }
  .friend-manager-container .zx-page-header { flex-direction:row; align-items:center; gap:6px; margin-bottom:5px; }
  .friend-manager-container .zx-page-actions { width:auto; }
  .mobile-bar { padding:0 9px; }
}
</style>
