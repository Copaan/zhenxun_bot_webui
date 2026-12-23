<template>
  <div class="restore-track">
    <p v-if="task.supplement_of">本次仅补充所选失败项，不覆盖同名文件或已有数据的表。</p>
    <ol v-if="current >= 0" class="stages" aria-label="恢复阶段">
      <li v-for="(step, index) in steps" :key="step.label"
        :class="{ passed: index < current }" :aria-current="index === current ? 'step' : null">
        <span>{{ index < current ? '✓' : index + 1 }}</span>{{ step.label }}
      </li>
    </ol>
    <div v-if="progress" class="item-progress">
      {{ progress.item }}
      <span v-if="progress.stage === 'importing'"> · {{ progress.rows }} 行</span>
      <template v-if="progress.total">
        <span>{{ progress.index }} / {{ progress.total }}</span>
        <progress :max="progress.total" :value="progress.index" aria-label="当前阶段处理进度" />
      </template>
    </div>
    <div v-if="issue" class="issue" role="status">
      <strong>{{ kinds[issue.kind] }} · {{ issue.name }}</strong>
      <p>{{ issue.reason }}</p>
      <p v-if="association(issue)">{{ association(issue) }}</p>
      <p>全部跳过仅适用于本次任务后续失败的{{ kinds[issue.kind] }}，不会修改原备份。</p>
    </div>
    <template v-if="prep.confirmation_required || finished">
      <p class="summary">{{ finished ? '已恢复' : '待恢复' }}：{{ summary }}</p>
      <p v-if="task.supplement_of && deps.restored && deps.restored.length">补充插件及依赖：{{ deps.restored.join('、') }}</p>
      <p v-if="task.supplement_of && supplementTables.length">本轮关联表：{{ supplementTables.join('、') }}</p>
      <p v-for="(change, name) in deps.nearby" :key="name">{{ name }}：{{ change[0] }} → {{ change[1] }}</p>
      <details v-if="details.length" :open="prep.confirmation_required">
        <summary>未恢复明细（{{ details.length }} 项）</summary>
        <ul><li v-for="(line, i) in details" :key="i">{{ line }}</li></ul>
      </details>
      <details v-if="prep.confirmation_required && prep.changes && prep.changes.files && prep.changes.files.length">
        <summary>查看将写入的文件（{{ prep.changes.files.length }}）</summary>
        <pre>{{ prep.changes.files.join('\n') }}</pre>
      </details>
      <p v-if="prep.confirmation_required">确认后将按以上范围停机切换，未选择的内容不会从备份导入。</p>
    </template>
    <fieldset v-if="items.length" :disabled="busy || (batch && locked)" class="choices">
      <legend>{{ batch ? '预检异常 · 选择要跳过的项目' : '补充恢复 · 选择要补回的项目' }}</legend>
      <p>{{ batch ? '未勾选的项目将重新检查。跳过插件时，其下列关联表也不导入。' : '仅从原备份补回所选项目及其关联表。不会覆盖现有文件或非空表，预检后还需确认。' }}</p>
      <label class="choice select-all">
        <input type="checkbox" :checked="selected.length === items.length"
          :indeterminate.prop="selected.length > 0 && selected.length < items.length"
          @change="selected = $event.target.checked ? items.map((_, i) => i) : []" />
        全选{{ batch ? '跳过' : '补回' }}（{{ selected.length }} / {{ items.length }}）
      </label>
      <div class="choice-list">
        <label v-for="(item, i) in pageItems" :key="offset + i" class="choice">
          <input v-model="selected" type="checkbox" :value="offset + i" />
          <span><strong>{{ kinds[item.kind] }} · {{ item.name }}</strong>
            <span>{{ item.reason }}</span>
            <span v-if="association(item)">{{ association(item) }}</span>
          </span>
        </label>
      </div>
      <div v-if="pages > 1" class="restore-actions">
        <el-button :disabled="!page" @click="page--">上一页</el-button>
        <span aria-live="polite">{{ page + 1 }} / {{ pages }}</span>
        <el-button :disabled="page + 1 === pages" @click="page++">下一页</el-button>
      </div>
    </fieldset>
    <div v-if="canCancel || canRetry || items.length" class="restore-actions">
      <el-button v-if="items.length && !batch" type="primary" :disabled="busy || !selected.length" @click="$emit('supplement', selected)">
        预检并补充所选
      </el-button>
      <el-button v-if="batch && canRetry" type="primary" :disabled="locked || !selected.length" @click="$emit('resume', 'skip_selected', selected)">
        {{ selected.length === items.length ? '跳过所选并继续' : '跳过所选并重试其余' }}
      </el-button>
      <el-button v-if="canRetry" :type="batch ? 'default' : 'primary'" :disabled="locked" @click="$emit('resume', 'retry')">
        {{ prep.confirmation_required ? '确认变更并继续' : batch ? '全部重试' : '重试' }}
      </el-button>
      <template v-if="issue">
        <el-button :disabled="locked" @click="$emit('resume', 'skip')">跳过本次</el-button>
        <el-button :disabled="locked" @click="$emit('resume', 'skip_all')">全部跳过</el-button>
      </template>
      <el-button v-if="canCancel" type="danger" plain :disabled="busy || (task.cancel_requested && !cleanup)" @click="$emit('cancel')">
        {{ cleanup ? '重试候选清理' : task.cancel_requested ? '等待安全中止' : task.kind === 'switch' ? '中止切换' : '中止恢复' }}
      </el-button>
    </div>
  </div>
</template>

<script>
const kinds = { resources: "资源文件", data: "插件数据文件", plugin: "商店插件", requirement: "依赖项" }
const pageSize = 30
const steps = [
  { label: "校验解压", states: ["checking", "waiting_credentials", "extracting", "validating"] },
  { label: "检查文件", states: ["files"] },
  { label: "准备依赖", states: ["dependencies", "building"] },
  { label: "切换复核", states: ["database", "orm_check", "waiting_confirmation", "rechecking"] },
  { label: "应用文件", states: ["switching", "pending", "snapshot_ready", "applying"] },
  { label: "导入数据", states: ["importing", "awaiting_orm"] },
  { label: "启动验证", states: ["verifying", "committing"] },
]

export default {
  name: "RestoreProgress",
  props: { task: { type: Object, required: true }, busy: Boolean, allowSupplement: Boolean },
  data: () => ({ kinds, steps, selected: [], page: 0 }),
  watch: {
    selectionKey() { this.selected = []; this.page = 0 },
  },
  methods: {
    association(item) {
      if (!item) return ""
      const tables = (item.tables || []).map(name => item.rows?.[name] == null ? name : name + "（" + item.rows[name] + " 行）")
      const direct = item.direct_dependents || []
      const indirect = (item.dependents || []).filter(name => !direct.includes(name))
      return [
        item.module && "模块：" + item.module,
        item.package && item.package !== item.name && "包：" + item.package,
        tables.length ? "关联表：" + tables.join("、") : "",
        direct.length && "直接依赖它的插件：" + direct.join("、"),
        indirect.length && "间接依赖它的插件：" + indirect.join("、"),
        item.metadata && item.metadata !== "complete" && "依赖信息不完整，仅列出已知关联",
      ].filter(Boolean).join("；")
    },
  },
  computed: {
    prep() { return this.task.state === "preparing" ? this.task.preparation || {} : {} },
    deps() { return this.task.dependencies || {} },
    issue() { return this.prep.phase === "waiting_decision" && this.prep.issue },
    batch() { return this.prep.phase === "waiting_decision" && this.prep.issues?.length > 1 },
    items() { return this.batch ? this.prep.issues : this.allowSupplement ? this.task.remaining || [] : [] },
    selectionKey() { return [this.task.operation_id, this.task.revision, this.prep.phase, this.items.length].join(":") },
    pages() { return Math.ceil(this.items.length / pageSize) },
    offset() { return this.page * pageSize },
    pageItems() { return this.items.slice(this.offset, this.offset + pageSize) },
    finished() { return ["done", "done_partial"].includes(this.task.state) },
    supplementTables() { return (this.task.included_tables || []).filter(name => !this.task.excluded_tables?.includes(name)) },
    current() {
      if (this.task.kind === "switch") return -1
      if (this.finished) return steps.length
      const phase = this.prep.step || this.prep.phase || this.task.state
      return steps.findIndex(step => step.states.includes(phase))
    },
    progress() {
      const p = this.task.progress
      return p?.item && [this.task.state, this.prep.phase].includes(p.stage) ? p : null
    },
    cleanup() { return this.prep.phase === "cleanup_pending" },
    canRetry() { return this.prep.retryable },
    canCancel() { return ["preparing", "pending", "snapshot_ready", "applying", "awaiting_orm", "importing", "verifying"].includes(this.task.state) && !this.task.commit_decision },
    locked() { return this.busy || this.task.cancel_requested },
    summary() {
      const files = Object.values(this.task.file_counts || {}).reduce((a, b) => a + b, 0)
      const tables = this.finished ? Object.keys(this.task.report?.tables || {}).length : this.task.selected_count
      return [tables == null ? "" : tables + " 张表", this.task.file_counts ? files + " 个文件" : "",
        this.deps.restored ? this.deps.restored.length + " 项插件及依赖" : ""].filter(Boolean).join(" · ") || "详见任务记录"
    },
    details() {
      const task = this.task, deps = this.deps, lines = []
      for (const kind of ["resources", "data"]) {
        for (const [name, why] of Object.entries(task.omissions?.[kind] || {})) lines.push(kinds[kind] + " " + name + "：" + why)
      }
      for (const name of task.unrestorable_files || []) lines.push("系统不支持该文件名：" + name)
      for (const name of task.source_skipped_files || []) lines.push("源备份未包含：" + name)
      for (const name of [...(deps.skipped_plugins || []), ...(deps.skipped_requirements || [])]) {
        const prefix = deps.manual_only?.includes(name) ? "需手动安装：" : ""
        lines.push([prefix + name + "：" + (deps.skip_reasons?.[name] || "无法安装"), this.association(task.associations?.[name])].filter(Boolean).join("；"))
      }
      for (const name of deps.unsupported_requirements || []) lines.push("需手动安装：" + name)
      for (const [name, reason] of Object.entries(deps.platform_only || {})) lines.push(name + "：其他平台 · " + reason)
      const skipped = task.report?.skipped_tables || {}
      const excluded = new Set(task.excluded_tables || [])
      for (const name of new Set([...excluded, ...Object.keys(skipped)])) {
        const why = excluded.has(name) ? "已跳过关联插件" : task.included_tables && !task.included_tables.includes(name) ? "未选择" : "未导入"
        lines.push("表 " + name + (skipped[name] == null ? "" : "（" + skipped[name] + " 行）") + "：" + why)
      }
      return lines
    },
  },
}
</script>

<style scoped>
.restore-track { min-width:0; overflow-wrap:anywhere; color:var(--text-color); font-size:var(--font-size-sm); }
.stages, .restore-actions { display:flex; flex-wrap:wrap; gap:8px 12px; margin:12px 0 0; padding:0; }
.stages li { display:flex; align-items:center; gap:5px; color:var(--text-color-secondary); }
.stages span { display:grid; place-items:center; width:1.5em; height:1.5em; border:1px solid var(--border-color); border-radius:50%; font-size:.88em; }
.stages .passed span { color:var(--success-color); }
.stages [aria-current] { color:var(--primary-color); font-weight:600; }
.stages [aria-current] span { border-color:currentColor; }
.item-progress,.issue,.summary { margin-top:12px; }
.item-progress span { font-variant-numeric:tabular-nums; }
progress { display:block; width:100%; height:10px; margin-top:4px; accent-color:var(--primary-color); }
.issue { padding:12px; border-radius:var(--radius-control); background:var(--palette-paper); }
.issue p { margin:4px 0 0; }
.choices { min-width:0; margin:16px 0 0; padding:8px 12px 12px; border:1px solid var(--border-color); border-radius:var(--radius-control); background:var(--palette-paper); }
.choices legend { padding:0 5px; color:var(--text-color); font-weight:600; }
.choices p { margin:0; color:var(--text-color-secondary); }
.choice-list { max-height:min(22rem, 48vh); overflow:auto; }
.choice { display:flex; align-items:flex-start; gap:10px; min-height:44px; padding:10px 4px; line-height:1.6; cursor:pointer; }
.choice-list .choice { border-top:1px solid var(--border-color); }
.choice input { flex:none; width:18px; height:18px; margin:2px 0 0; accent-color:var(--primary-color); }
.choice > span { min-width:0; }
.choice span span { display:block; color:var(--text-color-secondary); }
.choice:focus-within, .choice:hover { background:var(--bg-color-hover); }
.choices .restore-actions { align-items:center; }
summary { cursor:pointer; padding:12px 0; color:var(--text-color); font-weight:600; }
ul, pre { max-height:16rem; overflow:auto; }
ul { padding-left:18px; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; }
.restore-actions .el-button { margin:0; min-height:44px; padding:8px 12px; white-space:normal; line-height:1.4; }
</style>
