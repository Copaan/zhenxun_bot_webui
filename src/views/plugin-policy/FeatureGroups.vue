<template>
  <dialog ref="drawer" class="feature-groups" aria-labelledby="feature-title" @cancel.prevent="close" @close="finish">
    <header>
      <div>
        <small>启用范围 · {{ feature.kind === 'tasks' ? '被动技能' : '插件' }}</small>
        <h2 id="feature-title" :title="data ? data.feature.name : feature.name">{{ data ? data.feature.name : feature.name }}</h2>
        <small :title="feature.module">{{ feature.module }}</small>
      </div>
      <button class="plain" type="button" aria-label="关闭启用范围" :disabled="saving" @click="close"><i class="el-icon-close" /></button>
    </header>
    <div ref="body" class="body" :aria-busy="loading || saving ? 'true' : 'false'">
      <div class="account">
        <select v-model="bot" aria-label="选择机器人账号" :disabled="busy || !!preview" @change="changeBot">
          <option disabled value="">选择机器人账号</option>
          <option v-for="a in accounts" :key="a.bot_id" :value="a.bot_id">{{ accountLabel(a) }}</option>
        </select>
        <button class="plain" type="button" :disabled="busy || !!preview" @click="refresh">刷新</button>
      </div>
      <p v-if="error" role="alert" class="warning">{{ error }}</p>
      <p v-else-if="loading" role="status">正在读取已知群…</p>
      <p v-else-if="!accounts.length">暂无机器人账号，请先接入机器人。</p>
      <p v-else-if="!bot">选择一个机器人，查看该账号的群设置。</p>
      <template v-if="data">
        <div class="facts">
          <span>全局 · {{ globalRange }}</span>
          <span>新群默认 · {{ data.feature.default_status ? '开启' : '关闭' }}</span>
          <span>账号 · {{ data.account_enabled ? '开启' : '关闭' }}</span>
          <span v-if="!data.bot_enabled" class="warning">机器人休眠</span>
          <span v-if="!data.connected" class="warning">账号离线</span>
        </div>
        <p>只改所选已知群，不影响其他群、新群默认、私聊或上级设置。群列表非实时，插件自身条件另计。</p>
      </template>
      <section v-if="preview" class="notice" aria-labelledby="preview-title">
        <h3 ref="previewTitle" id="preview-title" tabindex="-1">确认{{ preview.enabled ? '开启' : '关闭' }} · {{ feature.name }}</h3>
        <p>{{ bot }} · 选中 {{ preview.rows.length }} 个群，预计变更 {{ preview.changes }}，无变化 {{ preview.same }}，跳过 {{ preview.skip }}。</p>
        <p v-if="preview.limited" class="warning">预计开启后仍受限或待核验：{{ preview.limited }} 个群。</p>
        <p v-if="preview.paused">其中 {{ preview.paused }} 个群将退出该被动的本次自动恢复。</p>
        <p v-if="saving" role="status">已处理 {{ completed }} / {{ preview.rows.length }}，请勿关闭页面。</p>
        <ul><li v-for="row in preview.rows" :key="row.key">{{ label(row) }} · {{ changeLabel(row, preview.enabled) }}</li></ul>
      </section>
      <template v-else>
        <section v-if="results.length" class="notice" aria-label="处理结果">
          <h3 ref="report" tabindex="-1" role="status">{{ report }}</h3>
          <p v-if="needsReview">已保存的项目不会重复提交。冲突或结果未知的群请核对最新设置后重新选择。</p>
          <details :open="needsReview">
            <summary>逐群结果 · {{ results.length }}</summary>
            <ul>
              <li v-for="r in results" :key="r.key">{{ r.name }} · {{ titles[r.status] }}{{ r.message ? '：' + r.message : '' }}{{ verification(r) }}</li>
            </ul>
          </details>
          <button v-if="retryRows.length" type="button" class="plain" :disabled="busy" @click="prepare(retryRows, resultEnabled)">仅重试失败项（{{ retryRows.length }}）</button>
          <button type="button" class="plain" :disabled="busy" @click="results = []">收起结果</button>
        </section>
        <template v-if="data && rows.length">
          <div class="filters">
            <input type="search" v-model="search" placeholder="搜索群名、群号、频道" aria-label="搜索群名、群号、频道" @input="resetSelection" />
            <select v-model="platform" aria-label="筛选平台" @change="resetSelection">
              <option value="">全部平台</option>
              <option v-for="p in platforms" :key="p" :value="p">{{ scopeName(p) }}</option>
            </select>
            <select v-model="filter" aria-label="筛选群状态" @change="resetSelection">
              <option value="">全部状态</option>
              <option value="on">本群开启</option><option value="off">本群关闭</option>
              <option value="limited">受限或待核验</option><option value="locked">超管锁定</option>
              <option value="initial">未初始化</option>
              <option v-if="feature.kind === 'tasks'" value="paused">自动暂停</option>
            </select>
          </div>
          <p class="counts">匹配 {{ filtered.length }} / {{ rows.length }} 群 · 本群开 {{ onCount }} · 关 {{ filtered.length - onCount }} · 锁定 {{ lockedCount }}</p>
          <div v-if="filtered.length" class="pick">
            <label><input type="checkbox" :checked="allPage" :indeterminate.prop="somePage && !allPage" @change="pickPage($event.target.checked)" /> 本页 {{ pageRows.length }}</label>
            <button type="button" class="plain" @click="selection = filtered.map(r => r.key)">选择全部匹配（{{ filtered.length }}）</button>
            <button type="button" class="plain" :disabled="!selection.length" @click="selection = []">清空</button>
          </div>
          <p v-else>没有符合条件的群，请调整筛选。</p>
          <article v-for="row in pageRows" :key="row.key" class="group">
            <label>
              <input type="checkbox" v-model="selection" :value="row.key" />
              <span><strong :title="row.group_name">{{ row.group_name || '群名未同步' }}</strong>
                <small>{{ identity(row) }}</small>
                <small v-if="!row.initialized">未初始化 · 变更时写入</small>
              </span>
            </label>
            <div class="state">
              <span v-if="row.locked && row.info.reasons[0].code !== 'administrator_disabled'" class="warning">超管锁定</span>
              <span v-if="row.paused && row.info.reasons[0].code !== 'auto_paused'">自动暂停</span>
              <details v-if="row.info.reasons.length > 1">
                <summary>{{ row.info.summary }} · 另有 {{ row.info.reasons.length - 1 }} 项</summary>
                <div v-for="(reason, i) in row.info.reasons.slice(1)" :key="i">{{ reason.text }}</div>
              </details>
              <span v-else :class="{ warning: row.locked }">{{ row.info.summary }}</span>
              <small v-if="row.pause_unknown">自动暂停记录异常</small>
            </div>
            <button class="toggle" type="button" role="switch" :aria-checked="String(row.local_enabled)"
              :aria-label="feature.name + ' 本群开启 ' + label(row)" :disabled="row.skip || busy"
              @click="submit([row], !row.local_enabled)">
              本群{{ row.local_enabled ? '开' : '关' }}<i aria-hidden="true" />
            </button>
          </article>
          <nav v-if="pages > 1" aria-label="群列表分页">
            <button type="button" class="plain" :disabled="page === 1" @click="go(-1)">上一页</button>
            <span>{{ page }} / {{ pages }}</span>
            <button type="button" class="plain" :disabled="page === pages" @click="go(1)">下一页</button>
          </nav>
        </template>
        <p v-else-if="data">暂无已知群。请同步群列表，或等待机器人收到群消息。</p>
      </template>
    </div>
    <footer>
      <template v-if="preview">
        <button class="plain" type="button" :disabled="saving" @click="preview = null">返回</button>
        <button class="primary" type="button" :disabled="saving || !preview.changes" @click="submit(preview.rows, preview.enabled)">确认{{ preview.enabled ? '开启' : '关闭' }} {{ preview.changes }} 群</button>
      </template>
      <template v-else>
        <span role="status">已选 {{ selection.length }} 群</span>
        <button class="plain" type="button" :disabled="busy || !selected.length" @click="prepare(selected, false)">关闭所选</button>
        <button class="primary" type="button" :disabled="busy || !selected.length" @click="prepare(selected, true)">开启所选</button>
      </template>
    </footer>
  </dialog>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"
import { isPartial, rangeName } from "@/utils/plugin-range"
import { accountLabel, effect, identityIndex, scopeName } from "./effect"

const keyOf = r => JSON.stringify([r.bot_id, r.platform_scope, r.group_id, r.channel_id])
const titles = { saved: "已保存", unchanged: "无变化", locked: "锁定跳过", skipped: "已跳过",
  conflict: "冲突", failed: "失败", pending: "已保存，运行态待核验", unknown: "结果未知", unsent: "未提交" }
const batchSize = 32
const pageSize = 20

export default {
  name: "FeatureGroups",
  props: { feature: Object, initialBot: String },
  data() {
    return {
      titles, accounts: [], bot: "", data: null, loading: false, saving: false, error: "",
      search: "", platform: "", filter: "", selection: [], page: 1, preview: null,
      results: [], resultEnabled: false, completed: 0,
    }
  },
  computed: {
    base() { return this.$root.prefix + "/plugin-policy/accounts" },
    accountIdentities() { return identityIndex(this.$store.state.botIdentities) },
    url() { return this.base + "/" + encodeURIComponent(this.bot) + "/feature-groups" },
    busy() { return this.loading || this.saving },
    globalRange() {
      const f = this.data.feature
      return isPartial(f.block_type) ? rangeName(f.block_type) : f.global_status ? "开启" : "关闭"
    },
    rows() {
      if (!this.data) return []
      const f = this.data.feature
      return this.data.groups.map(row => {
        const info = effect({ ...f, paused: row.paused }, "group", row, row.publication_pending || f.publication_pending)
        const locked = row.blocked_by.includes("administrator_disabled")
        return { ...row, info, key: keyOf(row), locked, skip: locked || row.pause_unknown }
      })
    },
    platforms() { return [...new Set(this.rows.map(r => r.platform_scope))] },
    filtered() {
      const term = this.search.trim().toLowerCase()
      return this.rows.filter(r => {
        if (this.platform && r.platform_scope !== this.platform) return false
        if (term && !this.label(r).toLowerCase().includes(term)) return false
        switch (this.filter) {
          case "on": return r.local_enabled
          case "off": return !r.local_enabled
          case "limited": return r.info.restricted
          case "initial": return !r.initialized
          case "locked": return r.locked
          case "paused": return r.paused
          default: return true
        }
      })
    },
    onCount() { return this.filtered.filter(r => r.local_enabled).length },
    lockedCount() { return this.filtered.filter(r => r.locked).length },
    pages() { return Math.ceil(this.filtered.length / pageSize) },
    pageRows() { return this.filtered.slice((this.page - 1) * pageSize, this.page * pageSize) },
    selectedKeys() { return new Set(this.selection) },
    selected() { return this.filtered.filter(r => this.selectedKeys.has(r.key)) },
    allPage() { return this.pageRows.every(r => this.selectedKeys.has(r.key)) },
    somePage() { return this.pageRows.some(r => this.selectedKeys.has(r.key)) },
    latest() { return new Map(this.rows.map(r => [r.key, r])) },
    retryRows() {
      return this.results.filter(r => r.status === "failed").map(r => this.latest.get(r.key))
        .filter(r => r && !r.skip && r.local_enabled !== this.resultEnabled)
    },
    needsReview() { return this.results.some(r => !["saved", "unchanged", "locked"].includes(r.status)) },
    report() {
      const counts = {}
      for (const r of this.results) counts[r.status] = (counts[r.status] || 0) + 1
      return Object.entries(counts).map(([key, count]) => titles[key] + " " + count).join(" · ")
    },
  },
  mounted() {
    this.trigger = document.activeElement
    this.$refs.drawer.showModal()
    this.refresh()
  },
  beforeDestroy() {
    if (this.$refs.drawer.open) this.$refs.drawer.close()
  },
  methods: {
    scopeName,
    accountLabel(item) { return accountLabel(item, this.accountIdentities) },
    identity(r) { return scopeName(r.platform_scope) + " · " + r.group_id + (r.channel_id ? " / " + r.channel_id : "") },
    label(r) { return (r.group_name || "群名未同步") + " · " + this.identity(r) },
    close() { if (!this.saving) this.$refs.drawer.close() },
    finish() { this.trigger?.focus({ preventScroll: true }); this.$emit("close") },
    resetSelection() { this.selection = []; this.page = 1 },
    changeBot() {
      this.platform = this.search = this.filter = ""
      this.results = []
      this.refresh()
    },
    async refresh() {
      const previousPage = this.page
      this.loading = true
      this.error = ""
      this.data = null
      this.resetSelection()
      try {
        if (!this.accounts.length) {
          const resp = await this.getRequest(this.base, null, { suppressErrorToast: true })
          if (!resp.suc) throw new Error(resp.info)
          this.accounts = resp.data
          const current = this.accounts.find(a => a.bot_id === this.initialBot)
          this.bot = current?.bot_id || (!this.initialBot && this.accounts.length === 1 ? this.accounts[0].bot_id : "")
        }
        if (!this.bot || this._isDestroyed) return
        const { kind, module } = this.feature
        const resp = await this.getRequest(this.url, { kind, module }, { suppressErrorToast: true })
        if (!resp.suc) throw new Error(resp.info)
        const value = resp.data
        if (value.bot_id !== this.bot || value.feature?.module !== module || value.feature.kind !== kind ||
          value.groups.some(r => r.bot_id !== this.bot)) throw new Error("功能或账号身份不匹配，请重新读取。")
        this.data = value
        this.page = Math.min(previousPage, this.pages || 1)
      } catch (e) {
        this.error = e.response?.status === 404 && !e.response.data?.detail?.code
          ? "本体未提供启用范围接口，请先更新本体。"
          : apiErrorDetail(e, "无法核对启用范围，请刷新后再操作。")
      } finally { this.loading = false }
    },
    go(direction) {
      this.page += direction
      this.$refs.body.querySelector(".pick").scrollIntoView({ block: "start" })
    },
    pickPage(value) {
      const keys = new Set(this.selection)
      for (const row of this.pageRows) {
        if (value) keys.add(row.key)
        else keys.delete(row.key)
      }
      this.selection = [...keys]
    },
    changeLabel(row, enabled) {
      if (row.locked) return "超管锁定，跳过"
      if (row.pause_unknown) return "暂停记录异常，跳过"
      if (row.local_enabled === enabled) return "无变化"
      return enabled ? "开启" : "关闭"
    },
    prepare(rows, enabled) {
      const changes = rows.filter(r => !r.skip && r.local_enabled !== enabled)
      const skip = rows.filter(r => r.skip).length
      this.preview = {
        rows, enabled, changes: changes.length, skip, same: rows.length - changes.length - skip,
        limited: enabled ? changes.filter(r => r.info.reasons.some(reason =>
          !["group_disabled", "auto_paused"].includes(reason.code))).length : 0,
        paused: changes.filter(r => r.paused).length,
      }
      this.$nextTick(() => this.$refs.previewTitle?.focus())
    },
    verification(r) {
      if (!["unknown", "conflict", "failed"].includes(r.status)) return ""
      if (!this.data) return " · 未核对"
      const current = this.latest.get(r.key)
      if (!current) return " · 群关联已失效"
      return current.local_enabled ? " · 当前本群开启" : " · 当前本群关闭"
    },
    async submit(rows, enabled) {
      if (this.busy || !rows.length) return
      const { kind, module } = this.feature
      this.saving = true
      this.completed = 0
      this.resultEnabled = enabled
      this.results = []
      const outcomes = new Map()
      const targets = rows.filter(row => {
        if (row.skip) outcomes.set(row.key, { status: row.locked ? "locked" : "skipped", message: row.pause_unknown ? "暂停记录异常" : "" })
        else if (row.local_enabled === enabled) outcomes.set(row.key, { status: "unchanged" })
        return !outcomes.has(row.key)
      })
      try {
        for (let i = 0; i < targets.length; i += batchSize) {
          if (this._isDestroyed) return
          const batch = targets.slice(i, i + batchSize)
          const payload = batch.map(({ platform_scope, group_id, channel_id, revision }) =>
            ({ platform_scope, group_id, channel_id, expected_revision: revision }))
          try {
            const resp = await this.putRequest(this.url, { kind, module, enabled, targets: payload }, { suppressErrorToast: true })
            if (!resp.suc) throw new Error(resp.info)
            const replies = new Map(resp.data.results.map(r => [keyOf(r), r]))
            for (const row of batch) {
              const result = replies.get(row.key)
              if (!result || !titles[result.status]) throw new Error("返回结果不完整")
              outcomes.set(row.key, result)
            }
          } catch (e) {
            const rejected = [400, 401, 403, 404, 409, 422].includes(e.response?.status)
            const message = rejected ? apiErrorDetail(e, "请求未通过校验") : "未收到完整回执，已停止后续提交"
            for (const row of batch) {
              if (!outcomes.has(row.key)) outcomes.set(row.key, { status: rejected ? "failed" : "unknown", message })
            }
            break
          }
          this.completed = outcomes.size
        }
        if (this._isDestroyed) return
        this.results = rows.map(r => ({ key: r.key, name: this.label(r), status: "unsent", ...outcomes.get(r.key) }))
        this.$emit("changed", this.results.filter(r => ["saved", "pending", "unknown", "conflict"].includes(r.status)).map(r => r.key))
        await this.refresh()
      } finally {
        this.saving = false
        this.preview = null
        this.$nextTick(() => this.$refs.report?.focus())
      }
    },
  },
}
</script>

<style scoped>
.feature-groups { position:fixed; inset:0 0 0 auto; margin:0; padding:0; border:0; width:min(740px, 100vw); max-width:100%; height:100%; max-height:100%; background:var(--bg-color-secondary); color:var(--text-color); font:inherit; font-size:14px; line-height:1.55; overflow-wrap:anywhere; }
.feature-groups[open] { display:flex; flex-direction:column; }
@media (min-width:741px) { .feature-groups { border-radius:var(--radius-overlay, 20px) 0 0 var(--radius-overlay, 20px); } }
.feature-groups::backdrop { background:rgba(22,25,45,.46); }
header, footer, .account, .facts, .pick, nav, label, button { display:flex; align-items:center; gap:10px; }
header, footer { flex:none; padding:14px 22px; justify-content:space-between; }
header { border-bottom:1px solid var(--border-color-light); }
header div, label span { min-width:0; }
header div { max-height:25vh; overflow:auto; }
header small { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
header h2 { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; font-weight:700; }
header button { font-size:19px; }
footer { border-top:1px solid var(--border-color-light); padding-bottom:max(14px,env(safe-area-inset-bottom)); }
footer span { margin-right:auto; }
h2, h3 { margin:0; line-height:1.35; font-size:18px; }
h3 { font-size:15px; }
.body { flex:1; overflow-y:auto; overscroll-behavior:contain; padding:14px 22px; }
small, p, .state, li { font-size:13px; color:var(--text-color-secondary); }
small { display:block; }
p { margin:8px 0; }
.warning { color:var(--warning-color); }
button, select, input[type="search"] { min-width:0; min-height:44px; padding:0 12px; background:var(--bg-color-secondary); color:inherit; border:1px solid var(--border-color); border-radius:10px; font:inherit; }
button, summary, select, label, input[type="checkbox"] { cursor:pointer; }
button { justify-content:center; min-width:44px; flex-shrink:0; }
button:disabled, select:disabled { opacity:.55; cursor:not-allowed; }
.plain, .toggle { color:var(--primary-color); background:transparent; border:0; }
button:not(:disabled):hover, .group:hover { background:var(--bg-color-hover); }
.primary, .primary:not(:disabled):hover { background:var(--primary-color); color:var(--bg-color-secondary); border-color:transparent; }
:focus-visible { outline:2px solid var(--primary-color); outline-offset:2px; }
.facts, .pick { flex-wrap:wrap; gap:4px 14px; font-size:13px; }
.facts { margin-top:12px; }
.account select { flex:1; }
.filters, .group { display:grid; gap:12px; align-items:center; }
.filters { grid-template-columns:minmax(0, 1fr) 138px 152px; margin:16px 0 8px; }
.pick { border-block:1px solid var(--border-color-light); }
.pick label { margin-right:auto; }
label { min-height:44px; }
input[type="checkbox"] { appearance:auto; margin:0; width:18px; height:18px; flex:none; accent-color:var(--primary-color); }
.group { grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) 104px; min-height:70px; border-bottom:1px solid var(--border-color-light); padding:8px 0; }
.group strong { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
.state span { display:block; }
.toggle { padding:0 2px; font-size:13px; gap:6px; color:var(--text-color); }
.toggle i { width:35px; height:20px; box-sizing:border-box; border-radius:12px; padding:3px; background:var(--text-color-secondary); }
.toggle i::after { content:""; display:block; background:white; width:14px; height:14px; border-radius:50%; }
.toggle[aria-checked="true"] i { background:var(--primary-color); }
.toggle[aria-checked="true"] i::after { margin-left:auto; }
nav { justify-content:center; margin-top:8px; }
.notice { margin-block:14px; background:var(--bg-color-hover); border-radius:16px; padding:14px; }
.notice button { display:inline-flex; }
.notice ul { padding-left:20px; margin:4px 0; }
summary { min-height:44px; padding-block:10px; box-sizing:border-box; color:var(--primary-color); }
@media (max-width:600px) {
  header, footer, .body { padding-inline:12px; }
  header, footer { gap:4px; padding-block:9px; }
  .filters { grid-template-columns:1fr 1fr; gap:8px; }
  .filters input { grid-column:1/-1; }
  .group { grid-template-columns:minmax(0,1fr) 98px; gap:4px; }
  .state { grid-column:1/-1; padding-left:28px; }
  .toggle { grid-column:2; grid-row:1; }
  button { padding-inline:7px; }
  .pick { column-gap:4px; }
  footer { font-size:13px; }
}
@media (max-height:480px) {
  header { padding-block:4px; }
  header small { display:inline; }
  h2 { display:inline; margin-inline:6px; font-size:15px; }
  footer { padding-block:4px; }
}
</style>
