<template>
  <div class="fg-list">
    <div class="contact-kinds" role="group" aria-label="联系人类型">
      <button type="button" :aria-pressed="activeBtn === 'private'" @click="clickListType('private')">好友<span v-if="botInfo.friend_count != null"> ({{ botInfo.friend_count }})</span></button>
      <button type="button" :aria-pressed="activeBtn === 'group'" @click="clickListType('group')">群组<span v-if="botInfo.group_count != null"> ({{ botInfo.group_count }})</span></button>
    </div>

    <div class="data-list-container" :aria-busy="String(listLoading)">
      <div v-for="data in dataList" :key="activeBtn + ':' + data.id" class="data-item" :class="{ selected: isSelected(data) }">
        <button type="button" class="contact-open" :aria-pressed="isSelected(data)" @click="getDetail(data)">
          <span class="contact-avatar">
            <el-avatar :src="data.ava_url" :size="40"><i class="el-icon-user" /></el-avatar>
            <span v-if="getUnreadCount(data.id)" class="unread" :aria-label="'未读 ' + getUnreadCount(data.id)">{{ getUnreadCount(data.id) }}</span>
          </span>
          <span class="contact-label">
            <strong class="contact-name" :title="displayName(data)">{{ displayName(data) }}</strong>
            <span class="contact-id" :title="String(data.id)">{{ data.id }}</span>
          </span>
        </button>
        <el-dropdown trigger="click" @command="command => handleCommand(command, data)">
          <button type="button" class="contact-more" :aria-label="displayName(data) + ' 的更多操作'">
            <i class="el-icon-more" aria-hidden="true" />
          </button>
          <el-dropdown-menu slot="dropdown">
            <el-dropdown-item command="open" icon="el-icon-chat-dot-round">打开对话</el-dropdown-item>
            <el-dropdown-item command="delete" icon="el-icon-delete" divided :style="{ color: 'var(--danger-color)' }">
              {{ activeBtn === "private" ? "删除好友" : "退出群聊" }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </el-dropdown>
      </div>
      <p v-if="!listLoading && !dataList.length" class="list-empty">{{ activeBtn === "private" ? "暂无好友" : "暂无群组" }}</p>
    </div>
  </div>
</template>

<script>
import { contactKey } from "@/utils/websocket/chat-websocket"

export default {
  name: "DataList",
  data() {
    return {
      dataList: [],
      activeBtn: "private",
      botInfo: {},
      detailId: null,
      detailType: null,
      listLoading: false,
      listSequence: 0,
      deletingId: null,
    }
  },
  created() {
    this.botInfo = this.$store.state.botInfo || {}
  },
  mounted() {
    if (this.botInfo.self_id) this.refresh()
    window.sortFriendGroupList = this.sortFriendGroupList
  },
  beforeDestroy() {
    this.listSequence += 1
    if (window.sortFriendGroupList === this.sortFriendGroupList) {
      delete window.sortFriendGroupList
    }
  },
  methods: {
    displayName(data) { return data.remark || data.nickname || data.group_name || String(data.id) },
    isSelected(data) { return this.detailType === this.activeBtn && String(this.detailId) === String(data.id) },
    sortFriendGroupList(type) {
      if (type == this.activeBtn && this.dataList.length) {
        this.dataList.forEach((e) => {
          const chat = this.$store.state.chatObj[contactKey(this.botInfo, type, e.id)]
          if (chat) {
            e.time = chat.time
          }
        })
        this.dataList.sort((a, b) => b.time - a.time)
      }
    },
    getUnreadCount(id) {
      const chat = this.$store.state.chatObj[contactKey(this.botInfo, this.activeBtn, id)]
      if (chat) {
        const unreadCount = chat.unreadCount
        if (unreadCount > 99) {
          return "99+"
        }
        return chat.unreadCount
      }
    },
    getDetail(data) {
      if (this.listLoading) return
      this.$emit("getDetail", this.activeBtn, data.id)
    },
    select(type, id) {
      this.detailType = type
      this.detailId = id
    },
    refresh() {
      if (!this.botInfo.self_id) return
      if (this.activeBtn == "private") {
        this.getFriendList()
      } else {
        this.getGroupList()
      }
    },
    clickListType(type) {
      if (type !== this.activeBtn) {
        this.$emit("change-kind")
        this.dataList = []
      }
      this.activeBtn = type
      if (type == "private") {
        this.getFriendList()
      } else {
        this.getGroupList()
      }
    },
    handleCommand(command, data) {
      if (!this.dataList.includes(data) || this.listLoading) return
      if (command === "open") this.getDetail(data)
      else if (command === "delete") {
        this.deleteHandle(data)
      }
    },
    async deleteHandle(target) {
      if (this.deletingId) return
      const id = target.id
      const name = this.displayName(target)
      const isFriend = this.activeBtn === "private"
      const action = isFriend ? "删除好友" : "退出群聊"
      this.deletingId = id
      const listSequence = this.listSequence
      try {
        await this.$confirm(`确认${action}「${name}」（${id}）？`, action, {
          confirmButtonText: action,
          cancelButtonText: "取消",
          type: "warning",
          confirmButtonClass: "el-button--danger",
        })
        if (listSequence !== this.listSequence || !this.dataList.includes(target)) return
        let url = null
        let data = null
        if (isFriend) {
          url = "delete_friend"
          data = { bot_id: this.botInfo.self_id, user_id: id }
        } else {
          url = "leave_group"
          data = { bot_id: this.botInfo.self_id, group_id: id }
        }
        const resp = await this.postRequest(`${this.$root.prefix}/manage/${url}`, data)
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.$message.success(resp.info)
            setTimeout(() => {
              if (listSequence === this.listSequence) this.refresh()
            }, 500)
          }
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        if (error !== "cancel" && error !== "close") this.$message.error(error.response?.data?.detail || error.message || action + "失败")
      } finally {
        this.deletingId = null
      }
    },
    getGroupList() {
      if (!this.botInfo.self_id) return
      const sequence = ++this.listSequence
      this.listLoading = true
      const loading = this.getLoading(".data-list-container")
      this.getRequest(`${this.$root.prefix}/manage/get_group_list`, {
        bot_id: this.botInfo.self_id,
      }).then((resp) => {
        if (sequence !== this.listSequence) return
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.dataList = resp.data.map((e) => {
              return { id: e.group_id, time: 0, ...e }
            })
            this.sortFriendGroupList("group")
          }
        } else {
          this.$message.error(resp.info)
        }
      }).catch((error) => {
        if (sequence === this.listSequence) this.$message.error(error.response?.data?.detail || error.message || "群组列表加载失败")
      }).finally(() => {
        loading.close()
        if (sequence === this.listSequence) this.listLoading = false
      })
    },
    getFriendList() {
      if (!this.botInfo.self_id) return
      const sequence = ++this.listSequence
      this.listLoading = true
      const loading = this.getLoading(".data-list-container")
      this.getRequest(`${this.$root.prefix}/manage/get_friend_list`, {
        bot_id: this.botInfo.self_id,
      }).then((resp) => {
        if (sequence !== this.listSequence) return
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.dataList = resp.data.map((e) => {
              return { id: e.user_id, time: 0, ...e }
            })
            this.sortFriendGroupList("private")
          }
        } else {
          this.$message.error(resp.info)
        }
      }).catch((error) => {
        if (sequence === this.listSequence) this.$message.error(error.response?.data?.detail || error.message || "好友列表加载失败")
      }).finally(() => {
        loading.close()
        if (sequence === this.listSequence) this.listLoading = false
      })
    },
  },
}
</script>

<style scoped>
.fg-list { display:flex; min-height:0; flex-direction:column; padding:12px; gap:10px; }
.contact-kinds { display:flex; padding:4px; gap:4px; border-radius:14px; background:var(--bg-color); }
.contact-kinds button { flex:1; min-height:38px; border-radius:10px; font-size:14px; font-weight:600; color:var(--text-color-secondary); }
.contact-kinds button[aria-pressed="true"] { background:var(--palette-paper); color:var(--primary-color); box-shadow:var(--palette-shadow); }
.data-list-container { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.data-item { display:flex; align-items:center; gap:4px; margin-bottom:4px; border-radius:13px; }
.data-item:hover { background:var(--bg-color-hover); }
.data-item.selected { background:var(--palette-tint); box-shadow:inset 3px 0 var(--primary-color); }
.contact-open { display:flex; gap:10px; flex:1; min-width:0; align-items:center; padding:10px 0 10px 10px; text-align:left; border-radius:12px; }
.contact-avatar { position:relative; display:flex; flex:none; }
.unread { position:absolute; top:-5px; right:-6px; padding-inline:4px; min-width:19px; line-height:19px; text-align:center; font-size:12px; border-radius:12px; background:var(--danger-color); color:var(--palette-paper); }
.contact-label { display:grid; flex:1; min-width:0; grid-template-columns:minmax(0,1fr); gap:2px; }
.contact-name { font-size:15px; font-weight:650; text-overflow:ellipsis; white-space:nowrap; overflow:hidden; }
.contact-id,.list-empty { color:var(--text-color-secondary); font-size:13px; overflow-wrap:anywhere; }
.list-empty { text-align:center; padding:12px; }
.contact-more { display:grid; place-items:center; width:44px; height:44px; color:var(--text-color-secondary); border-radius:12px; }
.contact-more:hover { color:var(--primary-color); background:var(--palette-paper); }
.fg-list button:focus-visible { outline:2px solid var(--primary-color); outline-offset:-2px; }
@media(pointer:coarse),(max-width:699px) {
  .contact-kinds button { min-height:44px; }
}
@media(max-height:480px) {
  .fg-list { padding:5px 8px; gap:4px; }
  .contact-kinds { padding:0; }
  .contact-open { padding-block:7px; }
}
</style>
