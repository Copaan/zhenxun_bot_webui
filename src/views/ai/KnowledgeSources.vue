<template>
  <details class="knowledge-sources" @toggle="toggle">
    <summary>资料来源 · 游戏 Wiki / 本地目录 / 热搜榜单订阅</summary>
    <template v-if="open">
      <div class="controls">
        <el-button size="mini" @click="editing = !editing">{{ editing ? '收起表单' : '添加来源' }}</el-button>
        <el-button size="mini" @click="refresh">刷新</el-button>
      </div>
      <p v-if="error" class="danger" role="alert">{{ error }}</p>
      <el-form v-if="editing" label-position="top" size="small">
        <el-form-item label="类型">
          <el-radio-group v-model="form.kind">
            <el-radio-button label="website">游戏 Wiki / 网页</el-radio-button>
            <el-radio-button label="folder">本地目录</el-radio-button>
            <el-radio-button label="trend">热搜 / RSS 榜单</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="来源名称">
          <el-input v-model.trim="form.name" maxlength="128" placeholder="如：塔科夫中文Wiki / 碧蓝档案攻略 / B站热搜" />
        </el-form-item>
        <el-form-item :label="form.kind === 'folder' ? '相对于服务器资料根目录的路径（留空或 . 表示根目录）' : form.kind === 'trend' ? 'RSS / Atom 或 JSON 接口地址' : 'Wiki / 站点入口地址'">
          <el-input v-model.trim="form.location" :placeholder="form.kind === 'folder' ? '.' : 'https://...'" />
          <small v-if="form.kind === 'folder'">根目录由环境变量 ZX_KNOWLEDGE_ROOT 指定，默认 data/knowledge-inbox。</small>
          <small v-if="form.kind === 'trend'">支持标准 RSS / Atom（如 RSSHub 榜单、游戏公告）或 JSON 数组/列表接口，不写入分块，供 AI 实时查询。</small>
        </el-form-item>
        <template v-if="form.kind === 'website'">
          <el-form-item label="收录路径范围（可选，默认与入口路径一致）">
            <el-input v-model.trim="form.scope" placeholder="留空自动按入口路径收录，如 https://www.gamekee.com/ba/" />
          </el-form-item>
          <el-form-item label="同站 Sitemap 地址（可选，加速发现 Wiki 全部词条）">
            <el-input v-model.trim="form.sitemap" placeholder="如 https://www.eftarkov.com/sitemap.xml" />
          </el-form-item>
          <el-form-item label="每日最多入库字符数（UTC 日）">
            <el-input-number v-model="form.daily_chars" :min="1000" :max="5000000" :step="50000" />
          </el-form-item>
        </template>
        <el-form-item label="最短更新间隔（分钟，0 使用默认）">
          <el-input-number v-model="minutes" :min="0" :max="43200" />
          <small>网站默认 360 分钟，本地目录与热搜榜单默认 15 分钟。</small>
        </el-form-item>
        <div class="controls">
          <el-button size="mini" :loading="busy" @click="preview">测试预览</el-button>
          <el-button size="mini" type="primary" :loading="busy" :disabled="!form.name || !form.location" @click="save">保存并订阅</el-button>
        </div>
        <div v-if="sample" class="sample">
          <strong>{{ sample.kind }}</strong>
          <p v-if="sample.notice">{{ sample.notice }}</p>
          <p>{{ sample.example || '（入口页无正文，将从发现的链接继续抓取）' }}</p>
          <p v-for="(l, i) in sample.links" :key="i">{{ l[1] }} · {{ l[0] }}</p>
        </div>
      </el-form>
      <p v-if="!rows.length" class="muted">尚未订阅来源；手动上传的文档仍可正常检索。</p>
      <div v-for="row in rows" :key="row.id" class="source">
        <strong>{{ row.name }}</strong> · {{ row.enabled ? '已启用' : '已暂停' }} · {{ row.kind === 'trend' ? '榜单/资讯' : '发现 ' + row.discovered + ' / 已入库 ' + row.published }}
        <div class="muted">{{ row.scope }} · 上次同步：{{ row.verified ? new Date(row.verified * 1000).toLocaleString() : '尚未完成' }}</div>
        <small v-if="row.kind !== 'trend'">待同步 {{ row.queued }} · 失败 {{ row.unchecked }}</small>
        <small v-if="row.options.usage === 'archive'"> · 今日已用 {{ row.used_chars }} / {{ row.options.daily_chars }} 字</small>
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

const empty = () => ({ kind: "website", name: "", location: "", scope: "", sitemap: "", daily_chars: 500000 })
export default {
  name: "KnowledgeSources",
  props: { kbId: { type: Number, required: true }, request: { type: Function, required: true } },
  data() { return { open: false, editing: false, busy: false, rows: [], form: empty(), sample: null, error: "", minutes: 0, seq: 0 } },
  computed: { path() { return `/knowledge/bases/${this.kbId}/sources` } },
  watch: {
    form: { deep: true, handler() { this.sample = null } },
    minutes() { this.sample = null },
    "form.kind"() { this.form.scope = ""; this.form.sitemap = "" },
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
    payload() {
      return {
        ...this.form,
        usage: this.form.kind === "trend" ? "metadata" : "archive",
        interval: (this.minutes || 0) * 60,
      }
    },
    async preview() {
      const data = this.payload()
      const rev = JSON.stringify(data)
      this.sample = null
      await this.run(async () => {
        const r = await this.request("post", this.path + "/preview", data)
        if (rev === JSON.stringify(this.payload())) this.sample = r.data
      })
    },
    async save() {
      await this.run(async () => {
        await this.request("post", this.path, this.payload())
        this.form = empty()
        this.sample = null
        this.editing = false
        await this.refresh()
      })
    },
    async control(row, action) {
      if (action === "revoke") {
        try { await this.$confirm("停止同步并移除该来源的正文或榜单。其他来源和手动上传文档保留。", "撤销资料来源", { type: "warning" }) } catch { return }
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
