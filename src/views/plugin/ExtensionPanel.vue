<template>
  <div ref="surface" class="zx-page extension-view">
    <div v-if="!view" class="waiting" role="status">
      <palette-icon :name="error ? 'plug' : 'clock'" :size="44" />
      <strong>{{ error || '正在读取插件页面…' }}</strong>
      <el-button v-if="permit==='expired'" type="primary" @click="$router.replace({ path:'/',query:{ redirect:$route.fullPath } })">重新登录</el-button>
      <div v-else-if="error">
        <el-button @click="$router.replace('/plugin')">已安装插件</el-button>
        <el-button type="primary" @click="reload">重新检查</el-button>
      </div>
    </div>
    <div v-else class="board" :class="{ inspecting:detail && current }">
      <header class="head">
        <svg v-if="view.icon==='tv'" class="sticker" aria-hidden="true" viewBox="0 0 80 68" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <g transform="rotate(-7 34 33)" stroke="#393552" stroke-width="3.25">
            <path stroke="white" stroke-width="8" d="M32 21 23 8M45 22 54 8M12 29Q12 19 22 19H57Q67 19 67 29V48Q67 58 57 58H22Q12 58 12 48Z"/>
            <path d="M32 21 23 8M45 22 54 8M24 56v5m31-5v5"/>
            <rect x="10" y="18" width="57" height="40" rx="10" fill="#92D8FF"/>
            <rect x="16" y="24" width="45" height="28" rx="6" fill="#FFFDF8" stroke-width="2.5"/>
            <path d="M27 33v6m23-6v6m-15 2q3 5 7 0"/><path d="M22 42h6m21 0h6" stroke="#FFA5B8"/>
            <path fill="#FB85A5" stroke-width="2.5" d="M60 18q-14-12-12-2t12 5q13 10 12 1t-12-4Z"/>
            <circle cx="60" cy="20" r="3.1" fill="#FFE197" stroke-width="2.2"/>
          </g>
          <path stroke="#393552" stroke-width="1.8" fill="#FFD370" d="M9 5Q10 12 16 13Q10 14 9 21Q8 14 2 13Q8 12 9 5Z"/>
        </svg>
        <palette-icon v-else :name="view.icon" :size="38" class="sticker"/>
        <h1>{{ view.title }}</h1>
        <span v-if="view.badge" class="version-badge">{{ view.badge }}</span>
        <div class="head-actions">
          <button type="button" class="reload" title="刷新" aria-label="刷新页面" :disabled="busy" @click="reload"><palette-icon name="refresh" :size="18"/></button>
          <el-button v-if="view.create" type="primary" class="add" icon="el-icon-plus" :disabled="!writable || !!selection" @click="run(view.create)">{{ view.create.label }}</el-button>
        </div>
      </header>
      <p v-if="!view.enabled || view.banner || error" class="notice warn" :class="{ banner:view.enabled && !error }" role="alert">{{ error || (!view.enabled ? "当前页面仅供查看，不能执行操作。" : view.banner) }}</p>
      <div v-if="view.stats.length" class="metrics sheet">
        <button v-for="s in view.stats" :key="s.label" type="button" :class="tone(s.shade)" class="metric" @click="openTab(s.tab,s.filter)">
          <span class="chip"><palette-icon :name="s.icon" :size="23"/></span>
          <span class="metric-text"><span>{{ s.label }}</span><b>{{ s.value }}</b></span>
          <i v-if="s.filter" class="el-icon-arrow-right"/>
        </button>
      </div>
      <div class="grid-panels" :class="{ single:!current }">
        <section class="collection sheet">
          <div class="tools">
            <nav class="tabs" aria-label="切换内容">
              <button v-for="entry in view.sections" :key="entry.key" type="button" :aria-pressed="tab===entry.key" @click="openTab(entry.key)">{{ entry.name }}</button>
            </nav>
            <el-input v-if="section.placeholder" v-model="query" class="lookup" clearable prefix-icon="el-icon-search"
              :placeholder="section.placeholder" :aria-label="section.placeholder" :disabled="dirty || saving || !!selection" maxlength="80" @input="search" @keyup.enter.native="searchNow"/>
          </div>
          <extension-toolbar v-if="hasTools" :key="tab" :view="view" :selection="selection" :facets="facets"
            :disabled="!writable" :busy="busy || saving" @filter="filterBy" @select="selectBatch" @bulk="bulk">
            <div v-if="filter || view.filters.length" class="filters">
              <button v-if="filter" type="button" class="clear" @click="openTab(tab)">只看{{ filterTitle }} <i class="el-icon-close"/></button>
              <button v-for="item in activeFilters" :key="item.key" type="button" @click="openTab(tab,item.key)">{{ item.name }}</button>
            </div>
          </extension-toolbar>
          <div v-if="rows.length" class="rows" :aria-busy="busy">
            <button v-for="row in rows" :key="tab + row.id" class="entry" :disabled="busy || saving || (!!selection && !row.selection)" type="button"
              :data-id="row.id" :aria-pressed="selection ? selection.includes(row.selection) : current===row" @click="openRow(row)">
              <span v-if="selection" class="avatar mark" :class="{checked:selection.includes(row.selection)}" aria-hidden="true">
                <i v-if="selection.includes(row.selection)" class="el-icon-check"/>
              </span>
              <img v-else-if="row.image" class="avatar portrait" :class="{ cover:row.imageShape==='cover' }"
                :src="row.image" alt="" @error="row.image = ''" />
              <span v-else class="chip avatar" :class="tone(row.shade)"><palette-icon :name="row.icon" :size="22"/></span>
              <span class="identity"><strong>{{ row.title }}</strong><small>{{ row.subtitle }}</small></span>
              <span class="tags"><span v-for="tag in row.tags" :key="tag">{{ tag }}</span></span>
              <span class="caption">{{ row.caption }}</span>
              <span class="state" :class="status(row)">{{ row.state }}</span>
              <i class="el-icon-arrow-right"/>
            </button>
          </div>
          <div v-else class="empty" role="status">
            <palette-icon name="search" :size="32"/>
            <strong>{{ filtered ? '没有匹配的记录' : '暂无记录' }}</strong>
            <el-button v-if="filtered" @click="openTab(tab)">清除筛选</el-button>
          </div>
          <footer v-if="view.total > view.size" class="paging">
            <span>共 {{ view.total }} 条</span>
            <button type="button" aria-label="上一页" :disabled="busy || view.page<=1" @click="turn(-1)"><i class="el-icon-arrow-left"/></button>
            <b>{{ view.page }} / {{ Math.ceil(view.total/view.size) }}</b>
            <button type="button" aria-label="下一页" :disabled="busy || view.page*view.size>=view.total" @click="turn(1)"><i class="el-icon-arrow-right"/></button>
          </footer>
        </section>
        <section v-if="current" ref="details" class="details sheet" aria-label="详情">
          <button type="button" class="back" @click="back"><i class="el-icon-arrow-left"/> 返回列表</button>
          <header class="detail-title">
            <img v-if="current.image" :key="current.id" class="portrait" :class="{ cover:current.imageShape==='cover' }"
              :src="current.image" alt="" @error="current.image = ''" />
            <div><h2>{{current.title}}</h2><small>{{current.subtitle}}</small></div>
            <span class="state" :class="status(current)">{{ current.state }}</span>
          </header>
          <p v-if="current.hint" class="notice" :class="status(current)">{{ current.hint }}</p>
          <dl v-if="current.facts.length">
            <div v-for="fact in current.facts" :key="fact[0]"><dt>{{ fact[0] }}</dt><dd>{{ fact[1] }}</dd></div>
          </dl>
          <template v-if="form">
            <extension-fields v-model="draft" :key="current.id + ':' + form.revision" :spec="form" :disabled="!writable" :lookup="lookup" />
            <el-button class="save" type="primary" :disabled="!dirty || !writable || !complete(form,draft)" :loading="saving && dirty" @click="save(form,payload(form,draft))">{{ form.label }}</el-button>
          </template>
          <footer v-if="current.actions.length" class="actions">
            <el-button v-for="op in current.actions" :key="op.action" :data-action="op.action"
              :type="op.primary?'primary':op.danger?'danger':'default'" :plain="!!op.danger"
              :class="{ cooling:waiting(op)>0 }" :disabled="!writable || waiting(op)>0" @click="run(op)">
              {{ op.label }}<span v-if="waiting(op)" class="wait-time"> · {{ countdown(waiting(op)) }}</span>
            </el-button>
          </footer>
        </section>
      </div>
      <el-dialog v-if="editor" ref="dialog" append-to-body :visible="true" :title="editor.label"
        custom-class="extension-editor" width="min(500px, 94vw)" :close-on-click-modal="false"
        :show-close="!saving" :close-on-press-escape="!saving" :before-close="closeEditor">
        <extension-fields v-model="inputs" :key="editStep" :spec="editor" :lookup="lookup" :disabled="!writable"
          @input="editorError = ''" />
        <p v-if="editorError" ref="feedback" role="alert" class="editor-error">{{ editorError }}</p>
        <div slot="footer" class="editor-actions">
          <el-button v-if="steps.length" type="text" :disabled="saving" @click="previous">上一步</el-button>
          <el-button :disabled="saving" @click="closeEditor">取消</el-button>
          <el-button type="primary" class="confirm-add" :loading="saving"
            :disabled="!writable || !complete(editor,inputs)" @click="save(editor,payload(editor,inputs))">{{ editor.submit || editor.label }}</el-button>
        </div>
      </el-dialog>
      <extension-qr v-if="challenge" :code="challenge.code" :send="challenge.send"
        :cancel-on-exit="challenge.cancelOnExit" @close="finishQr(false)" @done="finishQr(true)" />
    </div>
  </div>
</template>

<script>
import { getBaseUrl } from "@/utils/api"
import { getAuthToken } from "@/utils/auth-token"
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import ExtensionFields from "@/components/plugin/ExtensionFields.vue"
import ExtensionQr from "@/components/plugin/ExtensionQr.vue"
import ExtensionToolbar from "@/components/plugin/ExtensionToolbar.vue"
import {
  string, safeKey, values, changed, payload, complete, imageOK, operationOK, panelOK, qrOK,
} from "@/components/plugin/extensionSpec"

export default {
  name: "ExtensionPanel",
  components: { ExtensionFields, ExtensionQr, ExtensionToolbar },
  inject: ["extensionHost", "menuAvailable"],
  data: () => ({
    view: null,
    busy: false,
    saving: false,
    error: "",
    serial: 0,
    tab: "",
    query: "",
    filter: "",
    selected: "",
    facets: {},
    selection: null,
    steps: [],
    detail: false,
    draft: {},
    page: 1,
    editor: null,
    inputs: {},
    editStep: 0,
    editorError: "",
    challenge: null,
    elapsed: 0,
  }),
  computed: {
    permit() {
      const { state, pages } = this.extensionHost.state
      if (["idle", "busy"].includes(state)) return "pending"
      if (state !== "ready") return state
      const page = pages.find((p) => p.path === this.$route.path)
      return page && safeKey(this.$route.params.key) && this.menuAvailable(page.path)
        ? page.enabled
          ? "active"
          : "off"
        : "absent"
    },
    api() {
      return this.$root.prefix + "/extensions/v1/" + this.$route.params.key
    },
    writable() {
      return !this.busy && !this.saving && this.permit === "active" && this.view?.enabled && !this.error
    },
    section() {
      return this.view.sections.find((s) => s.key === this.tab) || this.view.sections[0]
    },
    filterTitle() {
      return (
        this.view.stats.find((s) => s.filter === this.filter)?.label ||
        this.view.filters.find((f) => f.key === this.filter)?.name ||
        "筛选结果"
      )
    },
    activeFilters() {
      return this.view.filters.filter((f) => f.key !== this.filter)
    },
    filtered() {
      return !!(this.query || this.filter || Object.values(this.facets).some(Boolean))
    },
    rows() {
      return this.view?.rows || []
    },
    hasTools() {
      return this.filter || this.view.filters.length || this.view.facets?.length || this.view.bulk?.length
    },
    current() {
      if (this.selection) return null
      return this.rows.find((r) => r.id === this.selected) || this.rows[0]
    },
    form() {
      return this.current?.form
    },
    dirty() {
      return changed(this.form, this.draft)
    },
    unsaved() {
      return this.dirty || !!this.steps.length || changed(this.editor, this.inputs)
    },
  },
  watch: {
    permit: {
      immediate: true,
      handler(value, previous) {
        if (value === "pending") return
        clearInterval(this.waitTimer)
        this.challenge = null
        if (this.unsaved && ["active", "off"].includes(previous) && ["active", "off"].includes(value)) {
          this.error = "插件状态已变化，请核对未保存的内容并刷新。"
          if (this.editor) this.editorError = this.error
          return
        }
        this.editor = null
        this.steps = []
        this.selection = null
        if (["active", "off"].includes(value)) return this.load()
        this.serial++
        this.view = null
        this.busy = false
        this.error =
          { starting: "正在等待插件就绪", expired: "登录已失效", error: "插件目录暂时不可用" }[value] ||
          "插件未加载或当前页面不可用"
      },
    },
    form(value) {
      this.draft = values(value)
    },
    editorError(value) {
      if (value) this.$nextTick(() => this.$refs.feedback?.scrollIntoView({ block: "nearest" }))
    },
    unsaved(value) {
      setDirtyState("extension-draft", value, this.$route.path)
    },
  },
  beforeDestroy() {
    clearTimeout(this.searchTimer)
    clearInterval(this.waitTimer)
    this.serial++
    clearDirtyState("extension-draft")
  },
  methods: {
    waiting(op) {
      return Math.max(0, (op.retry_after || 0) - this.elapsed)
    },
    countdown(seconds) {
      const pad = (n) => String(n).padStart(2, "0")
      const minutes = Math.floor(seconds / 60)
      if (minutes >= 1440) return Math.floor(minutes / 1440) + " 天 " + Math.floor(minutes % 1440 / 60) + " 小时"
      const prefix = minutes >= 60 ? Math.floor(minutes / 60) + ":" + pad(minutes % 60) : minutes
      return prefix + ":" + pad(seconds % 60)
    },
    startCountdown(rows) {
      clearInterval(this.waitTimer)
      this.elapsed = 0
      let longest = 0
      for (const row of rows) {
        for (const op of row.actions) longest = Math.max(longest, op.retry_after || 0)
      }
      if (!longest) return
      const start = Date.now()
      this.waitTimer = setInterval(() => {
        this.elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000))
        if (this.elapsed >= longest) {
          clearInterval(this.waitTimer)
          if (!this.busy && !this.saving && !this.editor && !this.challenge && !this.dirty) {
            this.load()
          }
        }
      }, 1000)
    },
    tone(name) {
      return ["rose", "mint", "lilac", "gold", "sky"].includes(name) ? name : "sky"
    },
    status(row) {
      return ["good", "warn", "alert", "info", "muted"].includes(row.tone) ? row.tone : "muted"
    },
    complete,
    payload,
    async filterBy(values) {
      if (!(await this.allowChange())) return
      this.facets = values
      this.searchNow()
    },
    async selectBatch(tokens) {
      if (!(await this.allowChange()) || !this.writable) return
      this.selection = tokens
      this.detail = false
    },
    async bulk(op) {
      const selection = this.selection
      if (!selection?.length) return
      const confirm = op.confirm && ("已选中 " + selection.length + " 条。" + op.confirm)
      await this.save({ ...op, confirm }, { selection })
    },
    async load() {
      if (!["active", "off"].includes(this.permit)) return
      clearTimeout(this.searchTimer)
      clearInterval(this.waitTimer)
      this.busy = true
      const serial = ++this.serial
      try {
        const res = await this.getRequest(
          this.api + "/panel",
          {
            tab: this.tab,
            page: this.page,
            q: this.query.trim(),
            filter: this.filter,
            ...Object.fromEntries(Object.entries(this.facets).map(([k,v]) => ["by_" + k, v])),
          },
          { suppressErrorToast: true }
        )
        if (serial !== this.serial) return
        if (!res?.suc || !panelOK(res.data)) throw new Error("bad panel")
        for (const row of res.data.rows) {
          if (!imageOK(row.image)) row.image = ""
        }
        this.view = res.data
        this.startCountdown(this.view.rows)
        this.tab = this.view.tab
        this.page = this.view.page
        if (this.selected && !this.rows.some((r) => r.id === this.selected)) this.detail = false
        this.error = ""
      } catch (e) {
        if (serial !== this.serial) return
        this.view = null
        this.error = "页面暂时不可用，请刷新重试"
        if ([403, 404, 409].includes(e.response?.status)) await this.extensionHost.refresh()
      } finally {
        if (serial === this.serial) this.busy = false
      }
    },
    async confirm(message, title, label) {
      try {
        await this.$confirm(message, title, {
          confirmButtonText: label,
          cancelButtonText: "取消",
          closeOnClickModal: false,
        })
        return true
      } catch (_) {
        return false
      }
    },
    async allowChange() {
      if (this.busy || this.saving) return false
      if (!this.dirty) return true
      if (!(await this.confirm("当前记录有未保存的修改。", "放弃修改？", "放弃"))) return false
      this.draft = values(this.form)
      return true
    },
    async reload() {
      if (!(await this.allowChange())) return
      this.selection = null
      const before = this.serial
      await this.extensionHost.refresh()
      if (this.serial === before) await this.load()
    },
    async openTab(key, filter = "") {
      if (!(await this.allowChange())) return
      this.tab = key
      this.filter = filter
      this.facets = {}
      this.selection = null
      this.query = ""
      this.searchNow()
    },
    search() {
      clearTimeout(this.searchTimer)
      this.serial++
      this.busy = true
      this.searchTimer = setTimeout(this.searchNow, 300)
    },
    searchNow() {
      this.selected = ""
      this.detail = false
      this.page = 1
      this.load()
    },
    async turn(delta) {
      if (!(await this.allowChange())) return
      this.page += delta
      this.detail = false
      this.selected = ""
      await this.load()
      this.$refs.surface.scrollTop = 0
    },
    async openRow(row) {
      if (this.selection) {
        const token = row.selection
        if (this.selection.includes(token)) this.selection = this.selection.filter((key) => key !== token)
        else if (this.selection.length < 40) this.selection.push(token)
        else this.$message.warning("一次最多选择 40 条")
        return
      }
      if (this.current !== row && !(await this.allowChange())) return
      this.selected = row.id
      this.detail = true
      this.$nextTick(() => {
        const section = this.$refs.details
        if (!section) return
        section.scrollTop = 0
        const back = section.querySelector(".back")
        if (back?.offsetWidth) {
          this.$refs.surface.scrollTop = 0
          back.focus({ preventScroll: true })
        }
      })
    },
    async back() {
      if (!(await this.allowChange())) return
      this.detail = false
      this.$nextTick(() => this.$el.querySelector('.entry[aria-pressed="true"]')?.focus())
    },
    edit(op, inputs = values(op)) {
      this.editorError = ""
      this.inputs = inputs
      this.editStep++
      this.editor = op
      this.$nextTick(() => {
        const body = this.$refs.dialog?.$el?.querySelector(".el-dialog__body")
        if (body) body.scrollTop = 0
      })
    },
    previous() {
      const { editor, inputs } = this.steps.pop()
      this.edit(editor, inputs)
    },
    async lookup(action, fields) {
      if (this.permit !== "active" || !this.view.enabled) throw new Error()
      const { ref, revision } = this.editor || this.form
      const res = await this.postRequest(this.api + "/action",
        { action, ref, revision, fields, generation: this.view.generation }, { suppressErrorToast: true })
      if (!res?.suc) throw Object.assign(new Error(), { hint: res?.info })
      return res.data
    },
    async closeEditor() {
      if (this.saving) return
      if (
        (this.steps.length || changed(this.editor, this.inputs)) &&
        !(await this.confirm("关闭后将丢弃已填写的内容。", "取消编辑？", "放弃"))
      )
        return
      this.editor = null
      this.steps = []
    },
    async run(op) {
      if (this.waiting(op) || !(await this.allowChange()) || !this.writable) return
      if (op.fields) return this.edit(op)
      await this.save(op)
    },
    async save(op, fields) {
      if (!this.writable) return
      if (op.confirm && !(await this.confirm(op.confirm, op.label, op.submit || op.label))) return
      if (!this.writable) return
      this.saving = true
      this.editorError = ""
      const serial = this.serial
      const api = this.api + "/action"
      const { generation } = this.view
      const { action, ref, revision } = op
      try {
        const response = await this.postRequest(
          api,
          { action, ref, revision, generation, fields },
          { suppressErrorToast: true }
        )
        const data = response?.data
        if (response?.suc && data?.qr && qrOK(data.qr)) {
          const code = data.qr
          const send = async (method, manual = false) => {
            const body = { generation, ref, action: method, nonce: code.nonce }
            if (manual && code.recheck && method === code.poll) body.fields = { manual: true }
            const res = await this.postRequest(api, body, { suppressErrorToast: true, timeout: 48000 })
            if (!res?.suc) {
              const hint = res?.suc === false && res.code === 400 && string(res.info) && res.info.slice(0, 160)
              return { state: "failed", message: hint || "未能确认登录结果，请关闭后核对状态。" }
            }
            return res.data
          }
          const cancelOnExit = () => {
            const url = api.startsWith("http") ? api : `${getBaseUrl()}${api}`
            const headers = { "Content-Type": "application/json" }
            const token = getAuthToken()
            if (token) headers.Authorization = token
            window.fetch?.(url, {
              method: "POST",
              keepalive: true,
              headers,
              body: JSON.stringify({ generation, ref, action: code.cancel, nonce: code.nonce }),
            }).catch(() => {})
          }
          if (serial !== this.serial) return send(code.cancel).catch(() => {})
          this.challenge = { code, send, cancelOnExit }
          return
        }
        if (serial !== this.serial) return
        if (!response?.suc) {
          const text = response?.info || "提交失败，请核对内容。"
          if (this.editor) this.editorError = text
          else this.$message.error(text)
          if (!this.editor && op.retry_after != null) await this.load()
          return
        }
        if (data.next && operationOK(data.next) && data.next.fields) {
          if (this.editor) this.steps.push({ editor: this.editor, inputs: this.inputs })
          return this.edit(data.next)
        }
        if (data.qr || data.next) throw new Error("bad operation")
        this.editor = null
        this.steps = []
        this.selection = null
        this.draft = values(this.form)
        if (data.tab && this.view.sections.some((s) => s.key === data.tab)) {
          this.tab = data.tab
          this.filter = ""
          this.facets = {}
          this.query = ""
          this.selected = ""
          this.page = 1
          this.detail = false
        }
        this.$message.success(string(data.message) ? data.message : "操作完成", false)
        await this.load()
      } catch (err) {
        if (serial !== this.serial) return
        if ([403, 404, 409].includes(err.response?.status)) {
          this.error = "插件状态已变化，请刷新后核对。"
          if (this.editor) this.editorError = this.error
          await this.extensionHost.refresh()
        } else {
          this.$message.error("操作结果未确认，请先刷新核对。")
        }
      } finally {
        this.saving = false
      }
    },
    finishQr(done) {
      this.challenge = null
      if (done) this.$message.success("登录已保存", false)
      this.load()
    },
  },
}
</script>

<style scoped>
.extension-view { --edge:var(--border-color-light); --sub:var(--text-color-secondary); --ink:var(--text-color); --paper:var(--palette-paper); --brand:var(--primary-color); --tint:var(--palette-tint); font-size:14px; line-height:1.45; }
.board { max-width:1580px; margin:auto; container:board / inline-size; }
.board * { min-width:0; overflow-wrap:anywhere; }
button:not(.el-button) { color:inherit; text-align:left; }
button:disabled { cursor:default; }
h1,h2,p,dl,dd { margin:0; }
strong { font-weight:650; }
small,.caption { font-size:12px; color:var(--sub); }
h2 { font-size:18px; font-weight:750; }
.head,.head-actions,.metric,.metrics,.tools,.entry,.tabs,.detail-title,.state,.actions,dl>div { display:flex; align-items:center; }
.head { flex-wrap:wrap; gap:12px; margin-bottom:18px; }
.head h1 { font-size:clamp(19px,3cqi,26px); max-width:100%; line-height:1.3; }
.sticker { width:62px; height:54px; filter:drop-shadow(0 3px 1px #33265415); }
.version-badge { white-space:nowrap; padding:3px 8px; border:1px dashed var(--border-color); border-radius:8px; font-size:12px; font-weight:500; color:var(--sub); }
.head-actions { margin-left:auto; gap:10px; }
.reload,.chip { display:grid; place-items:center; flex:none; }
.reload { width:44px; height:44px; border:1px solid var(--border-color); background:var(--paper); border-radius:12px; }
.reload:hover { border-color:var(--brand); color:var(--brand); }
.head .add { min-height:44px; font-weight:650; }
.sheet { background:var(--paper); border:1px solid var(--edge); box-shadow:var(--palette-shadow); border-radius:var(--palette-radius); }
.metrics { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); padding:16px; gap:12px; margin-bottom:18px; }
.metric { border-radius:13px; gap:15px; position:relative; padding:7px 6%; min-height:60px; }
.metric:not(:last-child)::after { content:""; position:absolute; width:1px; height:72%; right:0; background:var(--edge); }
.metric:hover { background:color-mix(in srgb,var(--wash) 10%,var(--paper)); }
.metric i { margin-left:auto; color:var(--sub); }
.metric-text,.identity { display:grid; gap:3px; }
.metric-text { color:var(--sub); font-size:13px; }
.metric-text b { color:var(--ink); font-size:clamp(22px,2cqi,28px); line-height:1.1; font-weight:750; }
.sky { --wash:var(--sky); }
.rose { --wash:var(--rose); }
.gold { --wash:var(--gold); }
.mint { --wash:var(--mint); }
.lilac { --wash:var(--lilac); }
.chip { border-radius:17px; background:color-mix(in srgb,var(--wash) 21%,var(--paper)); width:48px; height:48px; }
.chip.avatar { width:42px; height:42px; border-radius:15px; }
.portrait { flex:none; width:42px; height:42px; border-radius:50%; object-fit:cover; box-shadow:0 0 0 1px var(--edge); }
.portrait.cover { border-radius:10px; object-position:50% 30%; }
.grid-panels { display:grid; grid-template-columns:minmax(0,1fr) clamp(330px,31%,438px); align-items:start; gap:18px; }
.grid-panels.single { grid-template-columns:1fr; }
.grid-panels.single .tools { justify-content:flex-start; }
.grid-panels.single .lookup { margin-left:auto; }
.collection { container:collection / inline-size; padding:0 16px 10px; }
.tools { justify-content:space-between; gap:16px; border-bottom:1px solid var(--edge); margin:0 5px; }
.tabs { gap:20px; flex:none; flex-wrap:wrap; max-width:100%; }
.tabs button { position:relative; color:var(--sub); font-size:15px; height:66px; min-width:44px; text-align:center; font-weight:650; white-space:nowrap; }
.tabs button:is(:hover,[aria-pressed="true"]) { color:var(--brand); }
.tabs button[aria-pressed="true"]::after { content:""; position:absolute; height:4px; border-radius:4px; bottom:-1px; inset-inline:2px; background:var(--rose); }
.lookup { max-width:256px; }
.rows { display:grid; gap:3px; margin-top:8px; }
.entry { width:100%; min-height:74px; display:grid; grid-template-columns:auto minmax(144px,1.45fr) minmax(120px,1fr) 72px 82px 14px; gap:12px; position:relative; border-radius:13px; padding:12px 13px; }
.entry + .entry::before { content:""; position:absolute; inset: -2px 12px auto; height:1px; background:var(--edge); }
.entry:hover { background:var(--bg-color-hover); }
.entry[aria-pressed="true"] { background:var(--tint); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rose) 50%,transparent); }
.identity strong { font-size:15px; line-height:1.46; }
.caption { max-width:88px; text-align:right; }
.entry i { justify-self:end; color:var(--sub); }
.entry[aria-pressed="true"] i { font-weight:700; color:var(--brand); }
.tags { display:flex; gap:4px; flex-wrap:wrap; }
.tags span { border-radius:7px; background:var(--bg-color-hover); color:var(--sub); font-size:12px; padding:3px 7px; }
.entry[aria-pressed="true"] .tags span { background:var(--paper); }
.good { --status:var(--success-color); }
.warn { --status:var(--warning-color); }
.alert { --status:var(--danger-color); }
.info { --status:var(--info-color); }
.muted { --status:var(--sub); }
.state { gap:6px; font-size:12px; font-weight:600; color:var(--status); white-space:normal; max-width:8em; flex:none; }
.state::before { content:""; flex:none; width:7px; height:7px; border-radius:50%; background:currentColor; box-shadow:0 0 0 3px color-mix(in srgb,currentColor 7%,transparent); }
.entry[aria-pressed="true"] .state { font-weight:700; }
.details { container:details / inline-size; padding:20px; position:sticky; top:0; max-height:calc(100dvh - 126px); overflow:auto; }
.detail-title { gap:8px; justify-content:space-between; padding:0 0 15px; border-bottom:1px dashed var(--border-color); }
.detail-title > div { flex:1; }
.detail-title small { display:block; margin-top:3px; }
.detail-title .state { background:color-mix(in srgb,var(--status) 8%,var(--paper)); padding:5px 10px; border-radius:12px; }
.notice { display:block; margin:12px 0; font-size:13px; padding:12px; line-height:1.65; color:var(--status,var(--sub)); background:color-mix(in srgb,var(--status,var(--sub)) 7%, var(--paper)); border-radius:10px; }
.clear { color:var(--brand); background:var(--tint); }
.back { display:none; min-height:44px; color:var(--brand); font-weight:650; }
.actions { border-top:1px dashed var(--border-color); padding-top:15px; margin-top:10px; flex-wrap:wrap; gap:8px; }
.actions .el-button { min-height:44px; margin:0; padding:10px 12px; white-space:normal; }
.details .actions .el-button.cooling.is-disabled { opacity:1; background:var(--bg-color-hover); border-color:var(--edge); color:var(--sub); }
.wait-time { white-space:nowrap; font-variant-numeric:tabular-nums; }
.actions .el-button--danger { margin-left:auto; }
@container details (max-width:360px) {
  .actions .el-button { flex:1 0 calc(50% - 4px); }
}
dl>div { align-items:baseline; justify-content:space-between; gap:12px; padding:11px 0; }
dl>div + div { border-top:1px solid var(--edge); }
dt { color:var(--sub); flex:none; max-width:40%; }
dd { text-align:right; font-weight:600; }
.waiting,.empty { min-height:min(420px,55dvh); display:grid; place-content:center; justify-items:center; gap:16px; color:var(--sub); padding:16px; text-align:center; }
@container collection (max-width:680px) {
  .entry { grid-template-columns:auto minmax(110px,1fr) auto auto 12px; padding:12px 9px; }
  .tags { display:none; }
}
@container collection (max-width:520px) {
  .tools { display:grid; grid-template-columns:1fr; gap:12px; padding-bottom:12px; }
  .tabs { justify-content:space-between; gap:6px; }
  .tabs button { height:48px; font-size:14px; }
  .lookup { max-width:100%; }
  .entry { display:grid; grid-template-columns:auto 1fr auto; grid-template-areas:"face title state" "face title cap"; gap:3px 10px; min-height:72px; }
  .avatar { grid-area:face; }
  .identity { grid-area:title; }
  .identity strong { font-size:14px; }
  .caption { grid-area:cap; }
  .state { grid-area:state; justify-self:end; }
  .entry i { display:none; }
}
@container board (max-width:905px) {
  .grid-panels { display:block; }
  .board:not(.inspecting) .details,.inspecting :is(.head,.collection,.metrics,.banner) { display:none; }
  .details { position:static; padding:6px 18px 16px; max-height:none; }
  .back { display:block; margin-bottom:6px; }
  .entry[aria-pressed="true"] { background:none; box-shadow:none; }
  .entry[aria-pressed="true"] .tags span { background:var(--bg-color-hover); }
  .metric { padding:7px; gap:9px; }
  .metric .chip { width:40px; height:40px; border-radius:13px; }
}
@container board (max-width:680px) {
  .head { gap:6px; margin-bottom:12px; }
  .head-actions { gap:5px; }
  .head .add { padding-inline:12px; }
  .sticker { width:46px; height:43px; }
  .metrics { grid-template-columns:1fr 1fr; gap:4px; padding:7px; margin-bottom:12px; }
  .metric { min-height:55px; gap:10px; padding:6px 10px; }
  .metric:nth-child(2)::after,.metric i { display:none; }
  .collection { padding:0 9px 8px; }
}
@container board (max-width:392px) {
  .metrics { gap:2px; }
  .caption { max-width:68px; }
  .metric { padding-inline:5px; gap:7px; }
  .metric .chip { width:34px; height:34px; border-radius:12px; }
  .metric-text { font-size:12px; gap:1px; }
  .version-badge { display:none; }
  .sticker { width:34px; height:38px; }
  .head-actions { gap:3px; }
  .head .add { padding-inline:9px; font-size:13px; }
  .reload { border:none; background:none; }
}
@container board (max-width:335px) {
  .sticker { display:none; }
  .head { gap:4px; }
  .head-actions { gap:0; }
  .head .add { padding-inline:7px; }
  .details { padding-inline:12px; }
}
@media (max-height:750px) {
  .details { position:static; max-height:none; }
}
@container workspace (max-height:785px) and (min-width:960px) {
  .app-main .extension-view { padding-block:14px; }
  .head { margin-bottom:12px; }
  .sticker { width:52px; height:44px; }
  .metrics { padding:8px 12px; margin-bottom:12px; }
  .metric { min-height:52px; padding-block:5px; }
  .entry { padding-block:8px; min-height:65px; }
  .tabs button { height:55px; }
  .details { padding:16px; }
  .detail-title { padding-bottom:10px; }
  .actions { margin-top:6px; padding-top:9px; }
}
@media (max-height:640px) {
  .extension-view.zx-page { padding-block:7px; }
  .head { margin-bottom:6px; }
  .sticker { height:36px; width:40px; }
  .metrics { grid-template-columns:repeat(4,minmax(0,1fr)); padding:2px; gap:0; margin-bottom:7px; }
  .metric { min-height:44px; padding:2px; justify-content:center; }
  .metric-text { display:flex; align-items:center; gap:5px; font-size:12px; }
  .metric-text b { font-size:17px; }
  .metric .chip,.metric i { display:none; }
  .metric:nth-child(2)::after { display:block; }
  .entry { min-height:60px; padding-block:7px; }
  .rows { margin-top:4px; }
  @container collection (min-width:520px) {
    .tools { display:flex; gap:15px; padding:2px 0; }
    .tabs { gap:12px; }
    .tabs button { height:44px; font-size:14px; }
    .lookup { max-width:230px; }
  }
  @container board (max-width:450px) {
    .metric-text { display:grid; gap:0; justify-items:center; }
    .notice { margin-block:7px; padding:7px 9px; line-height:1.5; }
    .tools { gap:6px; padding-bottom:6px; }
    .tabs button { height:44px; }
  }
}
.filters,.paging { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.mark { display:grid; place-content:center; width:25px; height:25px; border:2px solid var(--border-color); border-radius:8px; }
.mark.checked { border-color:var(--palette-stamp); background:var(--palette-stamp); }
.entry .mark.checked i { display:block; color:var(--palette-on-stamp); font-weight:800; font-size:16px; }
.editor-actions { display:flex; align-items:center; justify-content:flex-end; gap:8px; width:100%; flex-wrap:wrap; }
.editor-actions .el-button { margin:0; padding-inline:15px; min-height:44px; }
.editor-actions .el-button--text { padding-inline:4px; margin-right:auto; }
@media(max-width:370px) { .editor-actions .el-button { padding-inline:8px; } }
.filters button,.paging button { min-height:44px; min-width:44px; padding:0 10px; text-align:center; border-radius:11px; color:var(--brand); background:var(--tint); }
.paging { margin-top:8px; justify-content:flex-end; font-size:13px; }
.paging span { color:var(--sub); margin-right:auto; }
.paging button:disabled { color:var(--text-color-placeholder); background:none; }
.save { width:100%; min-height:44px; margin:5px 0 6px; }
.editor-error { color:var(--danger-color); margin:12px 0 0; }
button:focus-visible { outline:2px solid var(--palette-focus); outline-offset:-2px; }
@media (prefers-reduced-motion:no-preference) {
  .rows { animation:rise-in .18s ease-out; }
  @keyframes rise-in { from { opacity:0; transform:translateY(4px); } }
}
</style>
