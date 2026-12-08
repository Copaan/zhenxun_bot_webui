<template>
  <div class="ai-impressions">
    <p class="muted">开启“用户印象”后，AI 整理记忆时会根据发言者自己说的话修订对他的印象（性格、说话风格、相处方式），回复时只附上当前发言者的印象，用来调整语气，不会复述给对方。群里按群区分，私聊单独一份；用户也可以让 AI 忘掉对自己的印象。</p>
    <div class="toolbar">
      <el-select v-model="scope" size="small" clearable filterable placeholder="全部范围" class="scope" @change="load(1)">
        <el-option v-for="s in scopes" :key="s.scope" :label="`${scopeName(s.scope)}（${s.count}）`" :value="s.scope" />
      </el-select>
      <el-input v-model="query" size="small" clearable placeholder="搜索用户或内容" class="search" @change="load(1)" />
      <el-button size="small" icon="el-icon-refresh" @click="load()">刷新</el-button>
    </div>
    <div v-loading="loading" class="items">
      <p v-if="!items.length" class="muted">没有印象。</p>
      <div v-for="item in items" :key="item.id" class="item">
        <div class="item-head">
          <strong class="mono">{{ item.user_id }}</strong>
          <small class="muted">{{ scopeName(item.scope) }} · {{ sourceNames[item.source] || item.source }} · 第 {{ item.revision + 1 }} 版 · {{ formatTime(item.updated_at) }}</small>
          <span class="actions">
            <el-button type="text" size="mini" @click="edit(item)">编辑</el-button>
            <el-button type="text" size="mini" class="danger" @click="remove(item)">删除</el-button>
          </span>
        </div>
        <p class="wrap">{{ item.content }}</p>
      </div>
    </div>
    <el-pagination v-if="total > pageSize" layout="prev, pager, next" :page-size="pageSize" :total="total" :current-page.sync="page" small @current-change="load" />

    <el-dialog :title="`编辑印象 · ${form.user_id}`" :visible.sync="form.visible" width="520px" append-to-body>
      <el-input v-model="form.content" type="textarea" :rows="6" maxlength="300" show-word-limit placeholder="性格、说话风格、相处方式" />
      <template #footer>
        <el-button size="small" @click="form.visible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="form.saving" :disabled="!form.content.trim()" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"

const QUIET = { suppressErrorToast: true }

export default {
  name: "AIImpressions",
  data() {
    return {
      scopes: [], items: [], total: 0, page: 1, pageSize: 50, loading: false, loadSequence: 0,
      scope: "", query: "",
      form: { visible: false, saving: false, id: null, user_id: "", content: "" },
      sourceNames: { auto: "整理更新", webui: "手动修改" },
    }
  },
  mounted() {
    this.viewAlive = true
    this.load(1)
  },
  beforeDestroy() { this.viewAlive = false },
  methods: {
    async request(method, url, data) {
      const response = await this[`${method}Request`](`${this.$root.prefix}/ai${url}`, data, QUIET)
      if (!this.viewAlive) throw Object.assign(new Error("请求已失效"), { cancelled: true })
      if (!response.suc) throw new Error(response.info)
      return response
    },
    fail(error, fallback) { if (error && error.cancelled) return; this.$message.error(apiErrorDetail(error, fallback)) },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
    scopeName(scope) { return scope === "private" ? "私聊" : scope.startsWith("group:") ? `群 ${scope.slice(6)}` : scope },
    /**
     * 按筛选条件加载印象
     * @param {number} page 页码
     */
    async load(page) {
      const sequence = ++this.loadSequence
      this.page = page || this.page
      this.loading = true
      try {
        const params = { scope: this.scope || undefined, query: this.query || undefined, page: this.page }
        const data = (await this.request("get", "/memory/impressions", params)).data
        if (sequence !== this.loadSequence) return
        if (this.scope && !(data.scopes || []).some((s) => s.scope === this.scope)) {
          this.scope = ""
          await this.load(1)
          return
        }
        if (this.page > 1 && !(data.items || []).length && data.total > 0) {
          await this.load(Math.max(1, Math.ceil(data.total / (data.page_size || this.pageSize || 50))))
          return
        }
        this.items = data.items
        this.total = data.total
        this.pageSize = data.page_size
        this.scopes = data.scopes
      } catch (error) { this.fail(error, "印象加载失败。") } finally { if (sequence === this.loadSequence) this.loading = false }
    },
    edit(item) {
      this.form = { visible: true, saving: false, id: item.id, user_id: item.user_id, content: item.content }
    },
    async save() {
      if (this.form.saving) return
      const form = this.form
      form.saving = true
      try {
        this.$message.success((await this.request("put", `/memory/impressions/${form.id}`, { content: form.content.trim() })).info)
        form.visible = false
        await this.load()
      } catch (error) { this.fail(error, "保存失败。") } finally { form.saving = false }
    },
    async remove(item) {
      try { await this.$confirm(`删除对 ${item.user_id} 的印象？之后整理记忆时会重新形成。`, "删除印象", { type: "warning" }) } catch (error) { return }
      try {
        this.$message.success((await this.request("delete", `/memory/impressions/${item.id}`)).info)
        await this.load()
      } catch (error) { this.fail(error, "删除失败。") }
    },
  },
}
</script>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0; }
.scope { width: 220px; }
.search { width: 200px; }
.items { min-height: 80px; }
.item { padding: 10px 0; border-bottom: 1px solid var(--border-color-light); font-size: 13px; }
.item-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.item-head .actions { margin-left: auto; }
.item-head .el-button + .el-button { margin-left: 8px; }
.wrap { margin: 4px 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.mono { font-family: var(--font-mono, monospace); overflow-wrap: anywhere; }
.muted { color: var(--text-color-secondary, #909399); }
.danger { color: var(--danger-color); }
.el-pagination { margin-top: 12px; text-align: right; }
</style>
