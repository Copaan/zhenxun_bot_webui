<template>
  <section v-if="rows.length || plan" class="resolver">
    <template v-if="plan">
      <strong>预演通过 · 尚未应用</strong>
      <div v-for="item in changes" :key="item.name">
        <code>{{ item.name }}</code> {{ item.from || '新增' }} → {{ item.to || item.version || '移除' }}
      </div>
      <div v-for="item in effects" :key="item">{{ item }}</div>
      <p v-if="baseNames.length" class="base-warning">基础环境：{{ baseNames.join('、') }}。重启时在候选依赖构建通过后卸载，后续回滚不会自动恢复这些包。</p>
      <p v-if="plan.source_build_required">需要源码构建，可能执行第三方代码。仅在信任来源时确认。</p>
      <el-button v-if="rows.length" type="text" :disabled="busy" @click="$emit('edit')">修改处理方案</el-button>
    </template>
    <template v-else>
      <strong>处理依赖冲突</strong>
      <p>预演不会卸载包或停用插件。优先尝试自动调整版本。</p>
      <p v-for="(c, i) in displayedConstraints" :key="i">{{ c.owner }} 需要 <code>{{ c.requirement }}</code></p>
      <div v-for="row in rows" :key="row.name" class="choice">
        <div>
          <b>{{ row.name }}</b> {{ row.version }}
          <small v-if="row.tags && row.tags.includes('manual')">手动登记 · 调整时会同步更新版本约束</small>
          <small v-if="managed(row)">NoneBot 托管插件 · 卸载保留配置</small>
          <small v-if="row.location && row.location !== 'layer'">基础环境 · 移除后不可自动恢复</small>
          <small v-else-if="row.risk === 'unreferenced'">未发现引用，可考虑移除</small>
          <small v-if="row.dependents && row.dependents.length">被依赖：{{ row.dependents.join('、') }}</small>
          <small v-if="row.plugins && row.plugins.length">影响插件：{{ row.plugins.join('、') }}</small>
          <small v-else-if="row.risk === 'in_use_warning'">检测到引用或加载，无法确认全部使用方</small>
        </div>
        <el-select :value="mode(row)" :disabled="busy" :aria-label="row.name" @change="choose(row, $event)">
          <el-option label="保持原约束" value="" />
          <el-option v-if="managed(row)" label="卸载此托管插件" value="uninstall" />
          <template v-else>
            <el-option label="自动调整版本（推荐先试）" value="auto" />
            <el-option label="升级到兼容版本" value="upgrade" />
            <el-option label="指定版本或范围" value="version" />
            <el-option v-if="!row.requested" label="替换为其他包" value="replace" />
            <el-option v-if="!row.requested" label="移除包" value="remove" />
          </template>
          <el-option v-for="target in row.trial_targets" :key="target" :label="'试运行：放宽 ' + target + ' 上限'" :value="'trial:' + target" />
        </el-select>
        <el-input v-if="['version','replace'].includes(mode(row))" class="wide" :disabled="busy"
          :placeholder="mode(row) === 'version' ? '例如 ==2.0 或 >=2,<3' : '目标包，例如 other-lib>=2'"
          :value="entry(row).text" @input="choose(row, mode(row), $event)" />
      </div>
      <p v-if="suggestedPause.length">建议同时暂停受影响的插件：{{ suggestedPause.join('、') }}。</p>
      <el-checkbox-group v-if="plugins.length" :value="value.pause || []" :disabled="busy" @input="pause">
        <el-checkbox v-for="plugin in plugins" :key="plugin" :label="plugin">重启后暂停加载 {{ plugin }}（保留文件与配置）</el-checkbox>
      </el-checkbox-group>
      <p v-if="value.pause && value.pause.length">预演会释放暂停插件独占的依赖层包，保留共享依赖。基础环境的包须另选移除。</p>
      <p v-if="hasReplacement">替换只移除旧包并安装新包，不会改写插件的导入或声明。</p>
      <p v-if="hasTrial">试运行不保证运行兼容，仅放宽所选依赖方的版本上限。</p>
      <el-button type="primary" plain :loading="busy" :disabled="!valid" @click="$emit('preview', resolution)">按此方案预演</el-button>
    </template>
  </section>
</template>
<script>
export default {
  name: 'DependencyConflictResolver',
  props: {
    value: { type: Object, required: true },
    blockers: { type: Array, default: () => [] },
    constraints: { type: Array, default: () => [] },
    busy: Boolean,
    plan: Object,
  },
  computed: {
    displayedConstraints() { return this.constraints.length ? this.constraints : this.value.constraints || [] },
    baseNames() { return Object.keys(this.plan?.base_removals || {}) },
    suggestedPause() {
      const affected = this.rows.filter(row => ['remove', 'replace', 'uninstall'].includes(this.mode(row)))
      return [...new Set(affected.flatMap(row => row.plugins || []))].filter(p => !this.value.pause?.includes(p))
    },
    rows() {
      const items = new Map()
      for (const row of [...(this.value.rows || []), ...this.blockers]) items.set(row.name, row)
      return Array.from(items.values())
    },
    plugins() {
      return [...new Set(this.rows.flatMap(row => row.plugins || []))]
    },
    hasReplacement() { return this.rows.some(row => this.mode(row) === 'replace') },
    hasTrial() { return this.rows.some(row => this.mode(row).startsWith('trial:')) },
    valid() {
      return (this.rows.some(row => this.mode(row)) || !!this.value.pause?.length) &&
        this.rows.every(row => !['version', 'replace'].includes(this.mode(row)) || this.entry(row).text.trim())
    },
    resolution() {
      const packages = {}
      const trials = {}
      for (const row of this.rows) {
        const mode = this.mode(row)
        if (!mode) continue
        if (mode.startsWith('trial:')) trials[row.name] = mode.slice(6)
        else if (mode === 'version') {
          const spec = this.entry(row).text.trim()
          packages[row.name] = row.name + (/^[<>=!~]/.test(spec) ? spec : '==' + spec)
        }
        else if (mode === 'replace') packages[row.name] = this.entry(row).text.trim()
        else packages[row.name] = mode
      }
      return { packages, trials, pause: this.value.pause || [], resume: this.value.resume || [] }
    },
    changes() {
      const c = this.plan.package_changes || {}
      return this.plan.changes || [...(c.added || []), ...(c.changed || []), ...(c.removed || [])]
    },
    effects() {
      const r = this.plan.resolution || {}
      return [
        ...Object.entries(r.packages || {}).map(([name, action]) => {
          const label = { upgrade: '升级到兼容版本', auto: '自动调整版本', remove: '移除', uninstall: '卸载托管插件（保留配置）' }[action] || action
          return name + '：' + label
        }),
        ...(r.pause || []).map(p => '暂停加载：' + p),
        ...(r.resume || []).map(p => '恢复加载：' + p),
        ...Object.entries(r.trials || {}).map(([owner, name]) => owner + ' 试运行：放宽 ' + name + ' 上限'),
        ...Object.entries(this.plan.impacts || {}).filter(([, list]) => list.length).map(([name, list]) => name + ' 影响插件：' + list.join('、')),
      ]
    },
  },
  methods: {
    managed(row) { return row.tags?.includes('managed_plugin') },
    entry(row) { return this.value.choices?.[row.name] || {} },
    mode(row) { return this.entry(row).mode || '' },
    choose(row, mode, text = '') {
      const choices = { ...this.value.choices, [row.name]: { mode, text } }
      this.$emit('input', { ...this.value, choices, rows: this.rows, constraints: this.displayedConstraints })
    },
    pause(pause) { this.$emit('input', { ...this.value, pause, rows: this.rows, constraints: this.displayedConstraints }) },
  },
}
</script>
<style scoped>
.resolver { margin: 12px 0; padding: 14px; border: 1px solid var(--border-color); border-radius: 12px; background: var(--bg-color); color: var(--text-color); overflow-wrap: anywhere; line-height: 1.65; font-size: 14px; }
.resolver p { margin: 6px 0; }
.resolver strong { font-size: 15px; }
.choice { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 192px), 1fr)); gap: 8px; align-items: center; margin: 10px 0; padding-top: 10px; border-top: 1px solid var(--border-color-light); }
.choice > * { min-width: 0; }
.choice small { display: block; color: var(--text-color-secondary); }
.base-warning { color: var(--danger-color); font-weight: 600; }
.wide { grid-column: 1 / -1; }
.resolver .el-checkbox { display: flex; white-space: normal; align-items: center; min-height: 44px; margin: 0; }
.resolver .el-button { min-height: 44px; }
</style>
