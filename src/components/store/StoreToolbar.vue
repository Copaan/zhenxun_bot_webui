<template>
  <header>
    <div class="store-toolbar" :class="{ expanded }">
      <el-input :value="value" clearable prefix-icon="el-icon-search" :label="placeholder"
        placeholder="搜索插件" :title="placeholder" @input="$emit('input', $event)" />
      <el-button class="filter-toggle" icon="el-icon-s-operation" :aria-expanded="String(expanded)"
        :type="expanded || count ? 'primary' : 'default'" plain @click="expanded = !expanded">
        筛选{{ count ? ' ' + count : '' }}
      </el-button>
      <div class="store-filters"><slot /></div>
      <el-button class="check-updates" icon="el-icon-refresh" aria-label="检查更新" title="检查更新"
        :loading="loading" @click="$emit('refresh')">检查更新</el-button>
    </div>
    <div class="result-line">
      <span role="status">{{ loading ? '正在加载…' : error ? '加载失败' : '共 ' + total + ' 个插件' }}</span>
      <button v-if="value || count" type="button" class="clear-query" @click="$emit('clear')">清除筛选</button>
      <slot name="meta" />
    </div>
  </header>
</template>

<script>
export default {
  name: "StoreToolbar",
  props: {
    value: String, placeholder: String, count: Number,
    loading: Boolean, error: String, total: Number,
  },
  data: () => ({ expanded: false }),
}
</script>

<style scoped>
.store-toolbar,.store-filters {
  display:grid; gap:var(--space-2); align-items:center;
}
.store-toolbar {
  grid-template-columns:minmax(218px,1fr) minmax(0,2.5fr) auto;
  padding:var(--space-3);
  background:var(--palette-paper);
  border:1px solid var(--border-color-light);
  box-shadow:var(--palette-shadow);
}
.store-filters { grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,1.55fr); }
.store-filters > * { min-width:0; }
.store-toolbar ::v-deep .el-input__inner::placeholder { text-overflow:ellipsis; }
.store-toolbar .el-button { margin:0; padding-inline:14px; }
.filter-toggle { display:none; }
.result-line {
  display:flex; align-items:center; flex-wrap:wrap; gap:0 14px;
  min-height:44px; padding-inline:4px; font-size:.8125rem; color:var(--text-color-secondary);
}
.clear-query { color:var(--primary-color); font-weight:600; min-height:44px; }
.clear-query:hover { text-decoration:underline; }
@container workspace (max-width:1120px) {
  .store-toolbar { grid-template-columns:minmax(0,1fr) auto auto; }
  .filter-toggle { display:inline-block; }
  .store-filters { grid-area:2/1/3/-1; }
  .store-toolbar:not(.expanded) .store-filters { display:none; }
}
@container workspace (max-width:780px) {
  .store-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .store-filters ::v-deep .el-checkbox { display:flex; align-items:center; white-space:normal; min-height:44px; }
  .store-toolbar .el-button { min-height:44px; }
  .store-toolbar ::v-deep .el-input__inner { height:44px; }
}
@container workspace (max-width:540px) {
  .store-toolbar { gap:6px; padding:8px; }
  .store-toolbar .el-button { padding-inline:9px; }
  .check-updates { width:44px; }
  .check-updates ::v-deep span { display:none; }
  .check-updates ::v-deep i { font-size:18px; }
  .store-filters ::v-deep .download-source { grid-column:1/-1; }
  .store-filters ::v-deep .el-checkbox__label { white-space:normal; padding-left:6px; }
  .result-line { padding-block:4px; gap:0 8px; }
}
</style>
