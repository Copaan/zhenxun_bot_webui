<template>
  <div class="picker">
    <el-input v-model="q" clearable prefix-icon="el-icon-search" :maxlength="80"
      :placeholder="field.placeholder" :aria-label="field.label" :disabled="disabled || !ready"
      @input="search" @keydown.down.native.prevent="focusChoice(0)" />
    <div v-if="value.length" class="picked" :aria-label="'已选 ' + value.length + ' 项'">
      <button v-for="id in value" :key="id" type="button" :disabled="disabled"
        :aria-label="'取消选择 ' + (names[id] || id)" @click="toggle(id)">
        <span>{{ names[id] || id }}</span><i class="el-icon-close" aria-hidden="true"/>
      </button>
    </div>
    <div v-if="ready" class="matches" :aria-busy="loading">
      <span v-if="loading" role="status">正在查询…</span>
      <button v-else-if="error" type="button" class="retry" :disabled="disabled" @click="load">
        {{ error }} <b>重试</b>
      </button>
      <span v-else-if="!list.length" role="status">{{ q ? '没有匹配结果' : '暂无可选目标' }}</span>
      <template v-else>
        <button v-for="(item,i) in list" ref="choice" :key="item.value" type="button"
          role="checkbox" :aria-checked="String(value.includes(item.value))" :data-choice="item.value"
          :disabled="disabled || !!item.disabled || (value.length >= 40 && !value.includes(item.value))"
          :tabindex="i === first ? 0 : -1" @click="toggle(item.value)"
          @keydown.up.prevent="focusChoice(i-1,-1)" @keydown.down.prevent="focusChoice(i+1)">
          <i :class="value.includes(item.value)?'el-icon-check':'box'" aria-hidden="true"/>
          <span>{{ item.label }}</span>
        </button>
        <span v-if="more">仅显示前 80 项，请输入名称或号码缩小范围。</span>
      </template>
    </div>
    <small v-if="value.length >= 40" role="status">一次最多选择 40 项。</small>
  </div>
</template>

<script>
import { choicesOK } from "./extensionSpec"

export default {
  name: "ExtensionPicker",
  props: {
    field: { type: Object, required: true },
    value: { type: Array, required: true },
    draft: { type: Object, required: true },
    lookup: { type: Function, required: true },
    disabled: Boolean,
  },
  data: () => ({ q: "", list: [], loading: false, error: "", more: false, serial: 0, names: {} }),
  computed: {
    scope() {
      return Object.fromEntries(this.field.depends.map((key) => [key, this.draft[key]]))
    },
    signature() {
      return JSON.stringify(this.scope)
    },
    ready() {
      return Object.values(this.scope).every(Boolean)
    },
    first() {
      return this.list.findIndex((item) => !item.disabled && (this.value.length < 40 || this.value.includes(item.value)))
    },
  },
  watch: {
    signature: {
      immediate: true,
      handler() {
        this.q = ""
        this.names = {}
        this.load()
      },
    },
  },
  beforeDestroy() {
    this.serial++
    clearTimeout(this.timer)
  },
  methods: {
    search() {
      clearTimeout(this.timer)
      this.serial++
      this.loading = true
      this.timer = setTimeout(this.load, 280)
    },
    async load() {
      clearTimeout(this.timer)
      const serial = ++this.serial
      this.list = []
      this.error = ""
      this.loading = this.ready
      if (!this.ready) return
      try {
        const data = await this.lookup(this.field.lookup, { ...this.scope, q: this.q.trim() })
        if (serial !== this.serial) return
        if (!choicesOK(data?.choices)) throw new Error()
        this.list = data.choices
        this.more = !!data.more
        this.names = {
          ...Object.fromEntries(this.value.map((id) => [id, this.names[id]])),
          ...Object.fromEntries(data.choices.map((c) => [c.value, c.label])),
        }
      } catch (err) {
        if (serial === this.serial) this.error = err.hint || "暂时无法查询。"
      } finally {
        if (serial === this.serial) this.loading = false
      }
    },
    toggle(id) {
      this.$emit("input", this.value.includes(id) ? this.value.filter((v) => v !== id) : [...this.value, id])
    },
    focusChoice(index, step = 1) {
      const options = this.$refs.choice || []
      while (options[index]?.disabled) index += step
      if (index < 0) this.$el.querySelector("input")?.focus()
      else options[index]?.focus()
    },
  },
}
</script>

<style scoped>
.picker { min-width:0; }
.matches,.picked { max-height:156px; max-height:min(156px,38dvh); overflow:auto; overscroll-behavior:contain; margin-top:6px; }
.matches { background:var(--bg-color-hover); border-radius:12px; padding:3px; }
button,.matches>span { min-height:44px; padding:7px 10px; display:flex; align-items:center; gap:9px; width:100%; text-align:left; border-radius:9px; white-space:normal; overflow-wrap:anywhere; font-size:13px; color:var(--text-color); }
.matches>span,small { font-weight:400; color:var(--text-color-secondary); }
.matches button:enabled:hover { background:var(--palette-paper); }
.picked { display:flex; flex-wrap:wrap; gap:5px; }
.picked button { max-width:100%; width:auto; }
.picked button,.matches [aria-checked="true"] { color:var(--primary-color); background:var(--palette-tint); }
button:disabled { opacity:.6; cursor:default; }
button:focus-visible { outline:2px solid var(--palette-focus); outline-offset:-2px; }
button span { min-width:0; }
button i { font-size:15px; font-weight:700; flex:none; }
.matches i { border:1px solid var(--border-color); border-radius:5px; width:17px; height:17px; }
.matches .el-icon-check { color:var(--palette-on-stamp); background:var(--palette-stamp); border-color:transparent; }
.retry b { flex:none; color:var(--primary-color); }
</style>
