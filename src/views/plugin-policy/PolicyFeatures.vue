<template>
  <div class="features">
    <div class="filters">
      <el-radio-group :value="kind" size="small" :disabled="saving" aria-label="功能类型" @input="$emit('kind', $event)">
        <el-radio-button label="all">全部功能</el-radio-button>
        <el-radio-button label="plugins">插件</el-radio-button>
        <el-radio-button label="tasks">被动技能</el-radio-button>
      </el-radio-group>
      <el-input v-model="search" :disabled="saving" size="small" clearable prefix-icon="el-icon-search" placeholder="搜索名称或模块" />
      <el-select v-model="filter" :disabled="saving" size="small" aria-label="按状态筛选">
        <el-option label="全部状态" value="all" />
        <el-option :label="layer + '开启'" value="enabled" />
        <el-option :label="layer + '关闭'" value="disabled" />
        <el-option v-if="scope === 'defaults'" label="默认开但全局关" value="inactive" />
        <el-option v-if="scope === 'group'" label="超管锁定" value="locked" />
        <el-option v-if="scope === 'group' && kind !== 'plugins'" label="自动暂停" value="paused" />
        <el-option v-if="!templateOnly" label="未加载" value="unloaded" />
        <el-option v-if="!templateOnly" label="受限" value="restricted" />
      </el-select>
    </div>
    <div v-if="focusModule" class="focus-line">
      <span>精确定位 · {{ focusModule }}</span>
      <el-button type="text" :disabled="saving" @click="clearFocus">查看全部</el-button>
    </div>
    <div class="batch" :class="{ selecting: selected.length }">
      <el-checkbox :value="!!selected.length && selected.length === selectable.length"
        :indeterminate="!!selected.length && selected.length < selectable.length"
        :disabled="saving || !selectable.length" @change="selectAll">全选可操作项（{{ selectable.length }}）</el-checkbox>
      <span v-if="!selected.length">匹配 {{ filtered.length }} 项 · {{ layer }}开 {{ enabledCount }} 项</span>
      <template v-else>
        <span role="status">{{ layer }} · 已选 {{ selected.length }}</span>
        <el-button size="mini" type="primary" plain :disabled="saving" @click="$emit('change', selected, true)">开启所选</el-button>
        <el-button size="mini" :disabled="saving" @click="$emit('change', selected, false)">关闭所选</el-button>
        <el-button type="text" :disabled="saving" @click="selectedKeys = []">取消选择</el-button>
      </template>
    </div>
    <div class="rows" :class="{ ranges: scope === 'global' }">
      <div class="row heading">
        <span></span><span>功能 / 模块</span><span>{{ templateOnly ? '模板设置' : '生效情况' }}</span>
        <span>{{ scope === 'global' ? '可用范围 / 开关' : layer + '设置' }}</span>
      </div>
      <div v-for="item in filtered.slice(0, limit)" :key="item.key" class="row">
        <el-checkbox v-model="selectedKeys" :label="item.key" :disabled="saving || !!item.reason || item.locked"
          :aria-label="'选择 ' + item.title"><span></span></el-checkbox>
        <div class="name">
          <div class="feature-name">
            <strong>{{ item.name }}</strong>
            <el-button v-if="!item.templateOnly && !item.missing && !item.ambiguous" type="text" :disabled="saving"
              :aria-label="item.title + ' 启用范围'" @click="$emit('groups', item)">启用范围</el-button>
          </div>
          <small>{{ item.type }} · {{ item.module }}</small>
        </div>
        <div class="state">
          <span v-if="item.templateOnly">{{ item.summary }}</span>
          <button v-else class="explain" type="button" :class="{ limited: item.restricted }"
            :aria-expanded="expanded === item.key" :aria-label="item.title + ' 生效情况：' + item.summary"
            @click="expanded = expanded === item.key ? '' : item.key">
            <span>{{ item.summary }}<small v-if="item.reasons.length > 1">另有 {{ item.reasons.length - 1 }} 项</small></span>
            <i :class="expanded === item.key ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" aria-hidden="true" />
          </button>
          <small v-if="!item.templateOnly && scope !== 'global' && !item.localPrimary">{{ layer }}{{ item.enabled ? '开启' : '关闭' }}</small>
          <small v-if="item.pending && item.reasons[0].code !== 'pending'" role="status">运行态待核验</small>
        </div>
        <div class="controls">
          <el-select v-if="scope === 'global' && item.kind === 'plugins'" :value="item.block_type || 'BOTH'"
            size="small" :aria-label="item.title + ' 可用范围'" :disabled="saving || !!item.reason" @change="$emit('range', item, $event)">
            <el-option v-for="opt in ranges" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
          <el-switch v-else :value="item.enabled" :disabled="saving || !!item.reason"
            :aria-label="layer + '开启 ' + item.title" @change="$emit('change', [item], $event)" />
          <el-button v-if="scope === 'group'" type="text" :disabled="saving || !!item.reason || (item.missing && !item.locked)" :class="{ locked: item.locked }"
            :icon="item.locked ? 'el-icon-lock' : 'el-icon-unlock'" :aria-label="(item.locked ? '解除超管锁定 ' : '超管锁定 ') + item.title"
            @click="$emit('lock', item)">{{ item.locked ? '解锁' : '锁定' }}</el-button>
          <el-button v-if="scope === 'global' && item.kind === 'plugins' && allowSettings && !item.reason"
            type="text" :disabled="saving" :aria-label="item.name + ' 权限与配置'" @click="$emit('settings', item)">配置</el-button>
          <el-popover v-if="scope === 'global' && item.kind === 'tasks'" trigger="click" placement="left" width="196">
            <strong>{{ item.name }}</strong>
            <p>运行次数：{{ item.run_count }}</p>
            <p>运行时间：{{ item.run_time || '未记录' }}</p>
            <el-button v-if="!item.ambiguous" type="text" :disabled="saving" @click="$emit('groups', item)">启用范围</el-button>
            <el-button slot="reference" type="text" :aria-label="item.name + ' 被动详情'">详情</el-button>
          </el-popover>
        </div>
        <section v-if="expanded === item.key" class="explanation">
          <strong>{{ layer }}{{ item.enabled ? '开启' : '关闭' }} · {{ item.name }}</strong>
          <ul v-if="item.reasons.length">
            <li v-for="(reason, index) in item.reasons" :key="index">{{ reason.text }}</li>
          </ul>
          <p v-if="item.paused">群恢复活跃后按原规则恢复本群开关，不解除锁定。现在开启也会退出本次自动恢复。</p>
          <p v-if="item.locked">已保留本群选择，解锁不会强制开启。</p>
          <p v-if="scope === 'defaults'">这是首次初始化时的选择，不代表现有群的实际状态。</p>
          <p v-if="scope === 'global' || scope === 'account'">具体群聊、私聊和成员权限另计。</p>
          <p v-if="item.kind === 'tasks'">仅说明通用被动检查，不代表后台任务是否运行。插件自身条件和群封禁另计。</p>
          <p v-else>按普通成员说明。超级用户仍受加载状态和账号禁用限制。唤醒指令、插件自身条件、封禁和冷却另计。</p>
          <div class="links">
            <slot name="business" :item="item" />
            <el-button v-if="allowSettings && item.installed" type="text" :disabled="saving"
              @click="$router.push({ path: '/plugin', query: { module: item.installed.module, type: item.installed.feature_type } })">查看已安装插件</el-button>
            <el-button v-if="item.locateGlobal" type="text" :disabled="saving" @click="$emit('locate', 'global', item)">查看全局设置</el-button>
            <el-button v-if="item.locateAccount" type="text" :disabled="saving" @click="$emit('locate', 'account', item)">查看账号设置</el-button>
            <el-button v-if="item.paused && !item.missing" type="text" :disabled="saving" @click="$emit('manual', item)">保持关闭，取消自动恢复</el-button>
            <el-button v-if="allowSettings && item.kind === 'plugins' && item.load_status && !item.readonly && !item.ambiguous"
              type="text" :disabled="saving" @click="$emit('settings', item)">权限与配置（全部账号）</el-button>
          </div>
        </section>
      </div>
      <p v-if="!filtered.length" class="more">{{ items.length ? '没有符合条件的功能' : '暂无可管理的功能' }}</p>
      <div v-else-if="limit < filtered.length" class="more">
        <el-button size="small" @click="limit += 30">加载更多（剩余 {{ filtered.length - limit }} 条）</el-button>
      </div>
    </div>
  </div>
</template>

<script>
import { rangeOptions } from "@/utils/plugin-range"

export default {
  name: "PolicyFeatures",
  props: { items: Array, kind: String, scope: String, layer: String, saving: Boolean, allowSettings: Boolean, focusModule: String },
  data() {
    return { ranges: rangeOptions, search: "", filter: "all", selectedKeys: [], limit: 30, expanded: "" }
  },
  computed: {
    templateOnly() { return !!this.items[0]?.templateOnly },
    filtered() {
      const term = this.search.trim().toLowerCase()
      return this.items.filter(item => {
        if (this.kind !== "all" && this.kind !== item.kind) return false
        if (this.focusModule && this.focusModule !== item.module) return false
        if (term && ![item.name, item.module, item.menu_type].some(v => v?.toLowerCase().includes(term))) return false
        switch (this.filter) {
          case "enabled": return item.enabled
          case "disabled": return !item.enabled
          case "inactive": return item.enabled && !item.global_status
          case "unloaded": return !item.load_status || !!item.readonly || !!item.unloaded_owner
          case "locked": return item.locked
          case "paused": return item.paused
          case "restricted": return item.restricted
          default: return true
        }
      })
    },
    enabledCount() { return this.filtered.filter(item => item.enabled).length },
    selectable() { return this.filtered.filter(item => !item.reason && !item.locked) },
    selected() {
      const keys = new Set(this.selectedKeys)
      return this.selectable.filter(item => keys.has(item.key))
    },
  },
  watch: {
    search: "reset", filter: "reset", focusModule: "reset",
    kind() {
      if (this.filter === "paused" && this.kind === "plugins") this.filter = "all"
      this.reset()
    },
    items() { this.selectedKeys = [] },
  },
  methods: {
    reset() { this.selectedKeys = []; this.limit = 30; this.expanded = "" },
    clearFocus() { this.search = ""; this.filter = "all"; this.$emit("kind", this.kind) },
    selectAll(checked) { this.selectedKeys = checked ? this.selectable.map(item => item.key) : [] },
  },
}
</script>

<style scoped>
.features { container:features / inline-size; margin-top:12px; }
.filters, .batch, .controls { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.filters .el-radio-group { margin-right:auto; }
.filters .el-input { flex:1 1 170px; max-width:320px; }
.filters .el-select { width:152px; }
.batch { margin-top:10px; min-height:48px; border-block:1px solid var(--border-color-light); color:var(--text-color-secondary); font-size:13px; }
.batch.selecting { position:sticky; top:0; background:var(--bg-color-secondary); z-index:3; }
.batch > span { margin-right:auto; }
.batch .el-button { margin-left:0; }
.ranges { --control-width:196px; }
.row { display:grid; grid-template-columns:44px minmax(0,1.6fr) minmax(0,1fr) var(--control-width,135px); align-items:center; gap:12px; min-height:68px; padding:6px 0; box-sizing:border-box; border-bottom:1px solid var(--border-color-light); }
.row:not(.heading):hover { background:var(--bg-color-hover); }
.heading { min-height:36px; color:var(--text-color-secondary); font-size:12px; }
.heading span:last-child { text-align:right; }
.name, .state { min-width:0; overflow-wrap:anywhere; font-size:14px; line-height:1.5; }
.feature-name { display:flex; align-items:center; flex-wrap:wrap; gap:0 10px; }
.feature-name .el-button { font-size:12px; padding-block:0; }
.state { font-size:13px; color:var(--text-color-secondary); }
.focus-line, .links, .explain { display:flex; align-items:center; gap:6px 14px; }
.focus-line, .links { flex-wrap:wrap; color:var(--text-color-secondary); font-size:13px; overflow-wrap:anywhere; }
.links .el-button { margin:0; }
.explain { min-height:44px; max-width:100%; gap:6px; padding:0; background:none; border:0; font:inherit; color:var(--text-color); text-align:left; cursor:pointer; }
.explain span { min-width:0; overflow-wrap:anywhere; }
.explain:focus-visible { outline:2px solid var(--primary-color); outline-offset:2px; }
.explain:hover, .explain[aria-expanded="true"] { color:var(--primary-color); }
.limited, .locked { color:var(--warning-color); }
.explanation { grid-column:2/-1; min-width:0; padding:12px 16px; border-left:3px solid var(--primary-color); background:var(--bg-color-hover); border-radius:6px; font-size:13px; line-height:1.65; overflow-wrap:anywhere; }
.explanation ul { margin:6px 0; padding-left:18px; }
.explanation p { color:var(--text-color-secondary); margin:4px 0; }
small { display:block; color:var(--text-color-secondary); font-size:12px; }
.controls { justify-content:flex-end; gap:6px; }
.controls .el-select { width:140px; }
.filters ::v-deep .el-radio-button__inner { background:var(--bg-color-secondary); color:var(--text-color); border-color:var(--border-color); }
.filters ::v-deep .el-radio-button__orig-radio:checked + .el-radio-button__inner {
  background:var(--primary-color); border-color:var(--primary-color); color:var(--bg-color-secondary); box-shadow:none;
}
.el-checkbox, .el-switch { display:inline-flex; align-items:center; min-height:44px; min-width:44px; margin:0; }
.row .el-checkbox { justify-content:center; }
.row .el-checkbox ::v-deep .el-checkbox__label { display:none; }
.el-button { min-height:44px; min-width:44px; }
.more { text-align:center; margin:16px auto; color:var(--text-color-secondary); }
@container features (max-width: 690px) {
  .filters { display:grid; grid-template-columns:minmax(0,1fr) minmax(120px,40%); gap:8px; }
  .filters .el-radio-group { grid-column:1/-1; }
  .filters .el-select, .filters .el-input { width:100%; max-width:none; }
  .batch { gap:0 8px; padding:4px 0; }
  .el-radio-group ::v-deep .el-radio-button__inner { padding:14px 10px; }
  .el-select ::v-deep .el-input__inner, .filters ::v-deep .el-input__inner { min-height:44px; }
}
@container features (max-width: 560px) {
  .heading { display:none; }
  .rows .row:not(.heading) { grid-template-columns:44px minmax(0,1fr); gap:4px 6px; padding:10px 0; }
  .row .el-checkbox { align-self:start; }
  .state { grid-column:2; }
  .explanation { grid-column:1/-1; }
  .links .el-button { white-space:normal; text-align:left; }
  .controls { grid-column:2; justify-content:flex-start; }
  .controls .el-select { width:min(140px, 100%); }
}
</style>
