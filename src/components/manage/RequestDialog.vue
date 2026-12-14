<template>
  <el-dialog
    class="moe-dialog" title="好友与群组请求" width="min(640px, 94vw)"
    :visible="true" append-to-body custom-class="moe-dialog-container"
    @close="close"
  >
    <div class="moe-container" v-loading="fetching || pendingAction.startsWith('clear:')">
      <div class="tabs" role="group" aria-label="请求类型">
        <button type="button" :aria-pressed="activeTab === 'friend'" @click="activeTab = 'friend'">
          好友请求 <span>{{ dataObj.friend.length }}</span>
        </button>
        <button type="button" :aria-pressed="activeTab === 'group'" @click="activeTab = 'group'">
          群组请求 <span>{{ dataObj.group.length }}</span>
        </button>
      </div>
      <div :key="activeTab" class="request-list" :class="activeTab + '-list'">
        <div v-if="!fetching && !dataObj[activeTab].length" class="empty-state">
          <img src="/palette/records.svg" alt="">
          {{ activeTab === 'friend' ? '暂无好友请求' : '暂无群组请求' }}
        </div>
        <article v-for="data in dataObj[activeTab]" :key="data.oid" class="request-card">
          <div class="user-info">
            <el-avatar :src="data.ava_url" :size="42"><i class="el-icon-user" /></el-avatar>
            <div>
              <template v-if="activeTab === 'friend'">
                <strong>{{ data.nickname || data.id }}</strong>
                <p>ID：{{ data.id }}</p>
              </template>
              <template v-else>
                <strong>{{ data.group_name || '群聊 ' + data.invite_group }}</strong>
                <p>群 ID：{{ data.invite_group }}</p>
                <p>邀请人：{{ data.nickname ? data.nickname + '（' + data.id + '）' : data.id }}</p>
              </template>
              <p v-if="data.comment">留言：{{ data.comment }}</p>
            </div>
          </div>
          <div class="action-buttons">
            <el-button size="small" type="primary" :loading="pendingAction === actionKey('approve', data)" :disabled="Boolean(pendingAction)" @click="handleApprove(data)">同意</el-button>
            <el-button size="small" type="danger" plain :loading="pendingAction === actionKey('refuse', data)" :disabled="Boolean(pendingAction)" @click="handleRefuse(data)">拒绝</el-button>
            <el-button size="small" :loading="pendingAction === actionKey('ignore', data)" :disabled="Boolean(pendingAction)" @click="handleIgnore(data)">忽略</el-button>
          </div>
        </article>
      </div>
    </div>
    <template #footer>
      <el-button v-if="dataObj[activeTab].length" size="small" type="text" :disabled="Boolean(pendingAction) || fetching" @click="clearRequest(activeTab.toUpperCase())">
        {{ activeTab === 'friend' ? '忽略全部好友请求' : '忽略全部群组请求' }}
      </el-button>
      <el-button size="small" @click="close">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script>
export default {
  data() {
    return {
      activeTab: "friend",
      dataObj: {
        friend: [],
        group: [],
      },
      pendingAction: "",
      fetching: false,
      destroyed: false,
    }
  },
  mounted() {
    this.fetchRequests()
  },
  methods: {
    actionKey(action, data) {
      return action + ":" + data.oid
    },
    async fetchRequests() {
      if (this.fetching) return
      this.fetching = true
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/manage/get_request_list`)
        if (this.destroyed) return
        if (!resp.suc) this.$message.error(resp.info)
        else if (resp.warning) this.$message.warning(resp.warning)
        else this.dataObj = { friend: resp.data?.friend || [], group: resp.data?.group || [] }
      } catch (error) {
        if (!this.destroyed) this.$message.error(error.response?.data?.detail || error.message || "请求列表加载失败")
      } finally {
        this.fetching = false
      }
    },
    async clearRequest(request_type) {
      if (this.pendingAction || this.fetching) return
      this.pendingAction = `confirm-clear:${request_type}`
      const result = await this.$confirmAction({
        title: "全部忽略",
        message: `确定要忽略全部未处理的${request_type === "FRIEND" ? "好友" : "群组"}请求吗？忽略后不会通知对方。`,
        cancelButtonText: "取消",
        confirmButtonText: "全部忽略",
      })
      if (result && !this.destroyed) {
        this.pendingAction = `clear:${request_type}`
        try {
          const resp = await this.postRequest(`${this.$root.prefix}/manage/clear_request`, { request_type })
          if (!resp.suc) this.$message.error(resp.info)
          else if (resp.warning) this.$message.warning(resp.warning)
          else this.$message.success(resp.info)
        } catch (error) {
          this.$message.error(error.response?.data?.detail || error.message || "忽略请求失败")
        } finally {
          this.pendingAction = ""
          if (!this.destroyed) await this.fetchRequests()
        }
      } else {
        this.pendingAction = ""
      }
    },
    async handleRequestAction(action, data, endpoint, payload) {
      if (this.pendingAction || this.fetching) return
      this.pendingAction = this.actionKey(action, data)
      try {
        const resp = await this.postRequest(`${this.$root.prefix}/manage/${endpoint}`, payload)
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.$message.success(resp.info)
          }
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        this.$message.error(error.response?.data?.detail || error.message || "请求处理失败")
      } finally {
        this.pendingAction = ""
        if (!this.destroyed) await this.fetchRequests()
      }
    },
    handleApprove(data) {
      return this.handleRequestAction("approve", data, "approve_request", { bot_id: data.bot_id, id: data.oid })
    },
    handleRefuse(data) {
      return this.handleRequestAction("refuse", data, "refuse_request", { bot_id: data.bot_id, id: data.oid })
    },
    handleIgnore(data) {
      return this.handleRequestAction("ignore", data, "delete_request", { id: data.oid })
    },

    close() {
      this.$emit("close")
    },
  },

  beforeDestroy() {
    this.destroyed = true
  },
}
</script>

<style scoped>
.moe-dialog ::v-deep .el-dialog__body { padding:12px 16px; }
.tabs { display:flex; gap:4px; padding:4px; border-radius:14px; background:var(--bg-color); }
.tabs button { flex:1; font-weight:600; font-size:14px; min-height:44px; border-radius:11px; }
.tabs button[aria-pressed="true"] { background:var(--palette-paper); color:var(--primary-color); box-shadow:var(--palette-shadow); }
.tabs span { margin-left:4px; font-variant-numeric:tabular-nums; }
.request-list { min-height:90px; }
.empty-state { display:grid; justify-items:center; gap:12px; padding:26px 0; color:var(--text-color-secondary); }
.empty-state img { width:56px; }
.request-card { padding:14px 4px; border-bottom:1px solid var(--border-color-light); }
.user-info { display:flex; gap:12px; color:var(--text-color); overflow-wrap:anywhere; }
.user-info .el-avatar { flex:none; }
.user-info p { margin-top:4px; color:var(--text-color-secondary); font-size:13px; }
.action-buttons { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; margin-top:10px; }
.action-buttons button { margin:0; }
</style>
