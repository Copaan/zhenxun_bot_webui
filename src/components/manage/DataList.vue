<template>
  <div class="fg-list">
    <div class="contact-kinds" role="group" aria-label="联系人类型">
      <button type="button" :aria-pressed="activeBtn === 'private'" @click="clickListType('private')">好友<span v-if="count('private') != null"> ({{ count('private') }})</span></button>
      <button type="button" :aria-pressed="activeBtn === 'group'" @click="clickListType('group')">群组<span v-if="count('group') != null"> ({{ count('group') }})</span></button>
    </div>
    <div class="contact-search">
      <el-input v-model="current.query" size="small" :placeholder="activeBtn === 'private' ? '昵称、备注或账号' : '群名或群号'"
        label="搜索联系人" prefix-icon="el-icon-search" clearable @input="showPage(1)" />
      <el-button type="text" icon="el-icon-refresh" :loading="current.loading" title="刷新列表" aria-label="刷新列表" @click="refresh()" />
    </div>
    <div ref="items" v-loading="current.loading" class="contact-items" :aria-busy="String(current.loading)">
      <div v-for="data in visibleItems" :key="activeBtn + ':' + data.id" class="data-item" :class="{ selected: isSelected(data) }">
        <button type="button" class="contact-open" :aria-pressed="isSelected(data)" @click="getDetail(data)">
          <span class="contact-avatar">
            <el-avatar :src="data.ava_url" :size="40"><i class="el-icon-user" /></el-avatar>
            <span v-if="getUnreadCount(data.key)" class="unread" :aria-label="'未读 ' + getUnreadCount(data.key)">{{ getUnreadCount(data.key) }}</span>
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
      <p v-if="!current.loading && !visibleItems.length" class="list-empty">{{ current.error || (current.query.trim() ? "没有匹配的联系人" : activeBtn === "private" ? "暂无好友" : "暂无群组") }}</p>
    </div>
    <nav v-if="pageCount > 1" class="contact-pages" aria-label="联系人翻页">
      <button type="button" aria-label="上一页" :disabled="current.page <= 1" @click="showPage(current.page - 1)"><i class="el-icon-arrow-left" /></button>
      <span aria-live="polite">{{ current.page }} / {{ pageCount }} · {{ matches.length }} 个</span>
      <button type="button" aria-label="下一页" :disabled="current.page >= pageCount" @click="showPage(current.page + 1)"><i class="el-icon-arrow-right" /></button>
    </nav>
  </div>
</template>

<script>
import { contactKey } from "@/utils/websocket/chat-websocket"

const PAGE_SIZE = 40
const contactList = () => ({ items: [], query: "", page: 1, scroll: 0, loading: false, updated: 0, error: "" })

export default {
  name: "DataList",
  data() {
    return {
      lists: { private: contactList(), group: contactList() },
      activeBtn: "private",
      botInfo: {},
      detailId: null,
      detailType: null,
      listSequence: 0,
      deletingId: null,
    }
  },
  computed: {
    current() { return this.lists[this.activeBtn] },
    matches() {
      const query = this.current.query.trim().toLowerCase()
      return query ? this.current.items.filter(item => item.search.includes(query)) : this.current.items
    },
    pageCount() { return Math.ceil(this.matches.length / PAGE_SIZE) },
    visibleItems() {
      const start = (this.current.page - 1) * PAGE_SIZE
      return this.matches.slice(start, start + PAGE_SIZE)
    },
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
    count(kind) {
      const list = this.lists[kind]
      return list.updated ? list.items.length : kind === "private" ? this.botInfo.friend_count : this.botInfo.group_count
    },
    displayName(data) {
      if (data.remark && data.nickname && data.remark !== data.nickname) return data.remark + " · " + data.nickname
      return data.remark || data.nickname || data.group_name || String(data.id)
    },
    isSelected(data) { return this.detailType === this.activeBtn && String(this.detailId) === String(data.id) },
    sortFriendGroupList(type) {
      const items = this.lists[type].items
      if (!items.length) return
      for (const item of items) item.time = this.$store.state.chatObj[item.key]?.time || 0
      items.sort((a, b) => b.time - a.time)
    },
    getUnreadCount(key) {
      const chat = this.$store.state.chatObj[key]
      if (chat) {
        const unreadCount = chat.unreadCount
        if (unreadCount > 99) {
          return "99+"
        }
        return chat.unreadCount
      }
    },
    getDetail(data) {
      if (this.current.loading) return
      this.$emit("getDetail", this.activeBtn, data.id)
    },
    select(type, id) {
      this.detailType = type
      this.detailId = id
    },
    showPage(page) {
      this.current.page = page
      this.current.scroll = 0
      this.$refs.items.scrollTop = 0
    },
    clickListType(type) {
      if (type === this.activeBtn) return
      this.$emit("change-kind")
      this.current.scroll = this.$refs.items.scrollTop
      this.listSequence++
      this.activeBtn = type
      if (this.current.page > this.pageCount) this.showPage(this.pageCount || 1)
      if (Date.now() - this.current.updated > 60000) this.refresh()
      this.$nextTick(() => { if (this.$refs.items) this.$refs.items.scrollTop = this.current.scroll })
    },
    handleCommand(command, data) {
      if (!this.visibleItems.includes(data) || this.current.loading) return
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
        if (listSequence !== this.listSequence || !this.current.items.includes(target)) return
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
            const kind = isFriend ? "private" : "group"
            Object.assign(this.lists[kind], { updated: 0, request: null, loading: false })
            if (kind === this.activeBtn && !this._isDestroyed) this.refresh()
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
    async refresh(invalidateBoth = false) {
      const type = this.activeBtn, list = this.current
      if (!this.botInfo.self_id) return
      if (invalidateBoth) {
        for (const cache of Object.values(this.lists)) {
          cache.updated = 0
          cache.loading = false
          cache.request = null
        }
      }
      if (list.loading) return
      const request = list.request = ++this.listSequence
      const friend = type === "private"
      const endpoint = friend ? "get_friend_list" : "get_group_list"
      list.loading = true
      list.error = ""
      try {
        const resp = await this.getRequest(this.$root.prefix + "/manage/" + endpoint, { bot_id: this.botInfo.self_id })
        if (this._isDestroyed || request !== list.request) return
        if (!resp.suc || resp.warning) throw new Error(resp.warning || resp.info)
        list.items = resp.data.map(item => {
          const id = friend ? item.user_id : item.group_id
          const search = [id, item.nickname, item.remark, item.group_name].filter(Boolean).join(" ").toLowerCase()
          return { ...item, id, key: contactKey(this.botInfo, type, id), search, time: 0 }
        })
        list.updated = Date.now()
        this.sortFriendGroupList(type)
        if (type === this.activeBtn && list.page > this.pageCount) this.showPage(this.pageCount || 1)
      } catch (error) {
        if (this._isDestroyed || request !== list.request) return
        list.error = error.response?.data?.detail || error.message || "列表加载失败"
        if (type === this.activeBtn) this.$message.error(list.error)
      } finally {
        if (request === list.request) list.loading = false
      }
    },
  },
}
</script>

<style scoped>
.fg-list { display:flex; min-height:0; flex-direction:column; padding:12px; gap:10px; }
.contact-kinds { display:flex; padding:4px; gap:4px; border-radius:14px; background:var(--bg-color); }
.contact-kinds button { flex:1; min-height:38px; border-radius:10px; font-size:14px; font-weight:600; color:var(--text-color-secondary); }
.contact-kinds button[aria-pressed="true"] { background:var(--palette-paper); color:var(--primary-color); box-shadow:var(--palette-shadow); }
.contact-search, .contact-pages { display:flex; align-items:center; gap:4px; }
.contact-search .el-button, .contact-pages button { width:40px; min-height:36px; flex:none; padding:0; font-size:17px; border-radius:12px; }
.contact-pages { justify-content:space-between; font-size:13px; padding-top:4px; border-top:1px solid var(--border-color-light); color:var(--text-color-secondary); }
.contact-pages button:not(:disabled):hover,.contact-search .el-button:hover { color:var(--primary-color); background:var(--palette-tint); }
.contact-pages button:disabled { opacity:.45; cursor:default; }
.contact-items { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; }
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
  .contact-search .el-button, .contact-pages button { min-height:44px; min-width:44px; }
}
@media(max-height:480px) {
  .fg-list { padding:5px 8px; gap:4px; overflow:auto; }
  .contact-items { min-height:62px; }
  .contact-pages { border:0; padding:0; }
  .contact-kinds { padding:0; }
  .contact-open { padding-block:7px; }
  @container contacts (min-width:420px) {
    .fg-list { display:grid; grid-template-columns:1fr 1fr; grid-template-rows:auto minmax(0,1fr) auto; }
    .contact-items { grid-row:2; grid-column:1/-1; }
    .contact-pages { grid-row:3; grid-column:1/-1; }
  }
}
</style>
