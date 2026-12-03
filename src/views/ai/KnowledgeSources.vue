<template>
  <details class="knowledge-sources" @toggle="toggle">
    <summary>资料来源 · 订阅与保鲜</summary>
    <template v-if="open">
      <div class="controls"><el-button size="mini" @click="editing = !editing">添加来源</el-button><el-button size="mini" @click="refresh">刷新</el-button></div>
      <p v-if="error" class="danger" role="alert">{{ error }}</p>
      <el-form v-if="editing" label-position="top" size="small">
        <el-form-item label="类型"><el-radio-group v-model="form.kind"><el-radio-button label="website">网站栏目</el-radio-button><el-radio-button label="folder">指定目录</el-radio-button><el-radio-button label="trend">短期榜单</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="来源名称"><el-input v-model.trim="form.name" maxlength="128" /></el-form-item>
        <el-form-item :label="form.kind === 'folder' ? '相对于服务器资料根目录的路径' : '公开入口地址'"><el-input v-model.trim="form.location" /><small v-if="form.kind === 'folder'">根目录由服务器 ZX_KNOWLEDGE_ROOT 指定，默认 data/knowledge-inbox；不跟随链接。</small><small v-if="form.kind === 'trend'">需要获准的 JSON 数据源，包含 as_of（Unix 秒）和 items（title、url）。不直接采集平台网页。</small></el-form-item>
        <template v-if="form.kind === 'website'">
          <el-form-item label="批准的栏目范围（默认入口路径）"><el-input v-model.trim="form.scope" /></el-form-item>
          <el-form-item label="可选：同站分区 sitemap 地址"><el-input v-model.trim="form.sitemap" /></el-form-item>
          <el-checkbox v-model="form.render">使用服务器预置的隔离渲染器</el-checkbox>
          <small v-if="form.render">需要本地 Docker，并通过 ZX_KNOWLEDGE_RENDER_IMAGE 指定包含 Python Playwright 与 Chromium 的本地镜像 ID；不会使用你的登录态。</small>
          <el-form-item v-if="form.render" label="额外获准的渲染资源源站（每行一个，不扩展资料范围）"><el-input v-model="assetText" type="textarea" /></el-form-item>
        </template>
        <el-form-item label="经许可的用途"><el-select v-model="form.usage"><el-option label="只预览，不订阅" value="preview" /><el-option label="只记录目录或短期榜单" value="metadata" /><el-option v-if="form.kind !== 'trend'" label="可归档正文并交给本库配置的向量模型" value="archive" /></el-select></el-form-item>
        <el-form-item label="最短更新间隔（分钟，0 使用默认）"><el-input-number v-model="minutes" :min="0" :max="43200" /><small>网站默认 360 分钟，目录与榜单默认 15 分钟。榜单数据超过 30 分钟不再用于答复。</small></el-form-item>
        <el-form-item v-if="form.usage === 'archive'" label="每日最多向量化的正文字符数（UTC 日）"><el-input-number v-model="form.daily_chars" :min="1000" :max="2000000" :step="1000" /></el-form-item>
        <el-button size="mini" :loading="busy" @click="preview">预览来源</el-button>
        <div v-if="sample" class="sample"><strong>{{ sample.kind }}</strong><p v-if="sample.notice">{{ sample.notice }}</p><p>{{ sample.example || '没有可用正文' }}</p><p v-for="(l, i) in sample.links" :key="i">{{ l[1] }} · {{ l[0] }}</p>
          <el-button v-if="sample.token" size="mini" type="primary" :loading="busy" @click="approve">确认获准范围并订阅</el-button></div>
      </el-form>
      <p v-if="!rows.length" class="muted">尚未订阅来源；普通上传的文档仍是快照。</p>
      <div v-for="row in rows" :key="row.id" class="source">
        <strong>{{ row.name }}</strong> · {{ row.enabled ? '已启用' : '已暂停' }} · {{ row.kind === 'trend' ? '短期榜单' : '发现 ' + row.discovered + ' / 正文 ' + row.published }}
        <div class="muted">{{ row.scope }} · 上次核验：{{ row.verified ? new Date(row.verified * 1000).toLocaleString() : '尚未完成' }}</div>
        <small v-if="row.kind !== 'trend'">待同步 {{ row.queued }} · 待核验 {{ row.unchecked }}</small>
        <small v-if="row.options.usage === 'archive'"> · 今日向量化预算已用 {{ row.used_chars }} / {{ row.options.daily_chars }} 字</small>
        <div v-if="row.error" class="danger">{{ row.error }}</div>
        <div class="controls">
          <el-button v-if="row.enabled" size="mini" :disabled="busy" @click="control(row, 'sync')">立即同步</el-button>
          <el-button size="mini" :disabled="busy" @click="control(row, row.enabled ? 'pause' : 'resume')">{{ row.enabled ? '暂停' : '恢复' }}</el-button>
          <el-button type="text" size="mini" :disabled="busy" @click="control(row, 'revoke')">撤销并移除资料</el-button>
        </div>
      </div>
    </template>
  </details>
</template>
<script>
import { apiErrorDetail } from "@/utils/api-error"

const empty = () => ({ kind: "website", name: "", location: "", scope: "", sitemap: "", render: false, usage: "preview", daily_chars: 120000 })
export default {
  name: "KnowledgeSources",
  props: { kbId: { type: Number, required: true }, request: { type: Function, required: true } },
  data() { return { open: false, editing: false, busy: false, rows: [], form: empty(), sample: null, error: "", assetText: "", minutes: 0, seq: 0 } },
  computed: { path() { return `/knowledge/bases/${this.kbId}/sources` } },
  watch: {
    form: { deep: true, handler() { this.sample = null } },
    assetText() { this.sample = null },
    minutes() { this.sample = null },
    "form.kind"() { this.form.usage = "preview"; this.form.render = false; this.form.scope = ""; this.form.sitemap = "" },
  },
  methods: {
    async refresh() { await this.load(); this.$emit("changed") },
    toggle(event) { this.open = event.target.open; if (this.open) this.load() },
    async load() {
      const seq = ++this.seq
      try { const r = await this.request("get", this.path); if (seq === this.seq) this.rows = r.data }
      catch (e) { this.error = apiErrorDetail(e, "来源读取失败。") }
    },
    async run(fn) {
      if (this.busy) return
      this.busy = true; this.error = ""
      try { await fn() } catch (e) { this.error = apiErrorDetail(e, "来源操作失败。") } finally { this.busy = false }
    },
    async preview() {
      const payload = { ...this.form, interval: (this.minutes || 0) * 60, assets: this.form.render ? this.assetText.split(/\s+/).filter(Boolean) : [] }
      const rev = JSON.stringify([this.form, this.assetText, this.minutes])
      this.sample = null
      await this.run(async () => { const r = await this.request("post", this.path + "/preview", payload); if (rev === JSON.stringify([this.form, this.assetText, this.minutes])) this.sample = r.data })
    },
    async approve() {
      if (!this.sample?.token) return
      const token = this.sample.token
      await this.run(async () => { await this.request("post", this.path, { token }); this.form = empty(); this.sample = null; this.editing = false; await this.refresh() })
    },
    async control(row, action) {
      if (action === "revoke") {
        try { await this.$confirm("停止同步，移除该来源的正文、待办条目或榜单。其他来源和上传文档保留。", "撤销资料来源", { type: "warning" }) } catch { return }
      }
      await this.run(async () => { await this.request("post", this.path + "/" + row.id + "/control", { action, revision: row.revision }); await this.refresh() })
    },
  },
}
</script>
<style scoped>
.knowledge-sources { margin: 16px 0; border-block: 1px solid var(--zx-border, #ddd); padding: 12px 0; }
summary { cursor: pointer; font-weight: 600; }
.controls, .source, .sample { margin: 10px 0; }
.source, .sample { overflow-wrap: anywhere; }
.sample p { white-space: pre-wrap; }
.danger { color: #b43b32; }
</style>
