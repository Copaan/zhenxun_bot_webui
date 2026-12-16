<template>
  <div class="controls">
    <template v-if="selection">
      <button class="select-page" type="button" :disabled="disabled || !tokens.length" @click="togglePage">{{ all ? '取消本页' : '本页全选' }}</button>
      <span role="status">已选 {{ selection.length }} / 40</span>
      <div class="actions">
        <el-button v-for="op in view.bulk" :key="op.action" :data-bulk="op.action" :type="op.danger?'danger':'default'"
          :plain="!!op.danger" :disabled="!selection.length || disabled" @click="$emit('bulk',op)">{{ op.label }}</el-button>
        <button type="button" :disabled="disabled" @click="$emit('select',null)">退出</button>
      </div>
    </template>
    <template v-else>
      <button v-if="view.facets && view.facets.length" type="button" class="expand" :aria-expanded="String(open)"
        :disabled="busy" @click="open=!open">
        <i class="el-icon-s-operation" aria-hidden="true"/> 筛选{{ count ? ' · '+count : '' }}
      </button>
      <slot />
      <button v-if="count" type="button" :disabled="busy" @click="$emit('filter',{})">重置</button>
      <button v-if="view.bulk && view.bulk.length" type="button" class="batch" :disabled="disabled || !tokens.length" @click="$emit('select',[])">
        <i class="el-icon-finished" aria-hidden="true"/> 批量管理
      </button>
      <div v-if="open && view.facets && view.facets.length" class="facets">
        <el-select v-for="item in view.facets" :key="item.key" :data-facet="item.key"
          :value="facets[item.key] || ''" :placeholder="item.label" :aria-label="item.label"
          filterable clearable :allow-create="!!item.custom" :disabled="busy" @input="change(item,$event)">
          <el-option v-for="opt in item.choices" :key="opt.value" :value="opt.value" :label="opt.label"/>
        </el-select>
      </div>
    </template>
  </div>
</template>

<script>
export default {
  name: "ExtensionToolbar",
  props: {
    view: { type: Object, required: true },
    selection: Array,
    facets: { type: Object, required: true },
    busy: Boolean,
    disabled: Boolean,
  },
  data: () => ({ open: false }),
  computed: {
    tokens() {
      return this.view.rows.map((r) => r.selection).filter(Boolean)
    },
    all() {
      return this.tokens.every((token) => this.selection.includes(token))
    },
    count() {
      return Object.values(this.facets).filter(Boolean).length
    },
  },
  methods: {
    togglePage() {
      const values = this.all
        ? this.selection.filter((token) => !this.tokens.includes(token))
        : [...new Set([...this.selection,...this.tokens])]
      if (values.length > 40) return this.$message.warning("一次最多选择 40 条")
      this.$emit("select",values)
    },
    change(item, value) {
      const next = { ...this.facets, [item.key]: value }
      for (const other of this.view.facets) {
        if (other.depends === item.key) delete next[other.key]
      }
      this.$emit("filter", next)
    },
  },
}
</script>

<style scoped>
.controls,.actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.controls { margin-top:9px; color:var(--text-color-secondary); font-size:13px; }
.actions,.batch { margin-left:auto; }
button { display:inline-flex; justify-content:center; align-items:center; gap:5px; min-height:44px; padding:6px 10px; border-radius:11px; font-weight:600; }
button:not(.el-button) { color:var(--primary-color); background:var(--palette-tint); }
button i { font-size:16px; }
.actions .el-button + .el-button { margin:0; }
button:disabled { opacity:.6; cursor:default; }
button:not(:disabled):hover { box-shadow:inset 0 0 0 1px var(--primary-color); }
button:focus-visible { outline:2px solid var(--palette-focus); outline-offset:-2px; }
.facets { width:100%; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr)); gap:8px; padding:4px 0 8px; }
.facets .el-select { width:100%; min-width:0; }
@container collection (max-width:470px) {
  .actions { width:100%; margin-left:0; }
  .actions button { flex:1; min-width:50px; padding-inline:4px; }
  .batch { margin-left:0; }
}
</style>
