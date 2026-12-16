<template>
  <div class="extension-fields">
    <div v-if="spec.preview" class="preview">
      <img v-if="spec.preview.image" :src="spec.preview.image" alt="" />
      <span v-else class="initial">{{ spec.preview.title.slice(0,1) }}</span>
      <div><strong>{{ spec.preview.title }}</strong><small>{{ spec.preview.subtitle }}</small></div>
    </div>
    <component v-for="section in sections" :is="section.more ? 'details' : 'div'" :key="String(section.more)"
      :open="section.more && expanded">
      <summary v-if="section.more">{{ spec.disclosure }}</summary>
      <div v-if="section.inputs.length" class="inputs">
        <div v-for="field in section.inputs" :key="field.key" :data-field="field.key">
          <span class="label">{{ field.label }}</span>
          <div v-if="['segments','cards'].includes(field.type)" :class="field.type" role="group" :aria-label="field.label">
            <button v-for="choice in field.choices" :key="choice.value" type="button"
              :aria-pressed="String(value[field.key]===choice.value)" :disabled="disabled || !!choice.disabled"
              :data-choice="choice.value" @click="update(field.key,choice.value)">
              <template v-if="field.type==='cards'">
                <img v-if="choice.image" alt="" :src="choice.image"/>
                <span v-else class="initial">{{ choice.label.slice(0,1) }}</span>
              </template>
              <span>{{ choice.label }}<small v-if="choice.subtitle">{{ choice.subtitle }}</small></span>
              <i v-if="field.type==='cards' && value[field.key]===choice.value" class="el-icon-check" aria-hidden="true"/>
            </button>
          </div>
          <extension-picker v-else-if="field.type==='multiple'" :value="value[field.key]" :field="field" :draft="value"
            :lookup="lookup" :disabled="disabled" @input="update(field.key,$event)" />
          <el-select v-else-if="field.type==='select'" :value="value[field.key]" :disabled="disabled" filterable
            :aria-label="field.label" :placeholder="field.placeholder || '请选择'" @input="update(field.key,$event)">
            <el-option v-for="choice in field.choices" :key="choice.value" :value="choice.value" :label="choice.label" :disabled="!!choice.disabled"/>
          </el-select>
          <el-input v-else :type="field.type" :value="value[field.key]" :disabled="disabled"
            :aria-label="field.label" :maxlength="field.limit || 1000" :placeholder="field.placeholder"
            :rows="field.limit>1000?3:2" resize="vertical" autocomplete="off" @input="update(field.key,$event)"/>
        </div>
      </div>
      <div v-if="section.toggles.length" class="toggles" :class="{ pairs:section.pairs }">
        <button v-for="field in section.toggles" :key="field.key" type="button" role="switch"
          :data-field="field.key" :aria-checked="String(value[field.key])"
          :disabled="disabled || !!(field.requires && !value[field.requires])"
          @click="update(field.key,!value[field.key])">
          <span>{{ field.label }}</span><span class="toggle"/>
        </button>
      </div>
    </component>
    <p v-if="spec.note">{{ spec.note }}</p>
  </div>
</template>

<script>
import ExtensionPicker from "./ExtensionPicker.vue"
import { visible } from "./extensionSpec"

export default {
  name: "ExtensionFields",
  components: { ExtensionPicker },
  props: {
    spec: { type: Object, required: true },
    value: { type: Object, required: true },
    lookup: Function,
    disabled: Boolean,
  },
  computed: {
    sections() {
      const fields = this.spec.fields.filter((f) => visible(f, this.value))
      const marked = fields.some((f) => f.advanced)
      const extra = (f) => !!this.spec.disclosure && (marked ? !!f.advanced : f.type !== "switch")
      return [false, true].map((more) => {
        const items = fields.filter((f) => extra(f) === more)
        const inputs = items.filter((f) => f.type !== "switch")
        const toggles = items.filter((f) => f.type === "switch")
        const pairs = toggles.some((f) => f.requires && toggles.some((k) => k.key === f.requires))
        return { more, inputs, toggles, pairs }
      }).filter((s) => s.inputs.length || s.toggles.length)
    },
    expanded() {
      return this.sections.find((s) => s.more)?.inputs.some((f) => f.required || f.value)
    },
  },
  methods: {
    update(key, next) {
      if (this.value[key] === next) return
      const draft = { ...this.value, [key]: next }
      for (const f of this.spec.fields) {
        if (f.type === "multiple" && f.depends.includes(key)) draft[f.key] = []
      }
      this.$emit("input", draft)
    },
  },
}
</script>

<style scoped>
.extension-fields { container:fields / inline-size; color:var(--text-color); overflow-wrap:anywhere; }
summary { min-height:44px; padding:12px 0; font-weight:600; font-size:13px; color:var(--primary-color); cursor:pointer; }
summary:focus-visible,button:focus-visible { outline:2px solid var(--palette-focus); outline-offset:-2px; }
.preview,.cards button,.segments,.segments button { display:flex; align-items:center; gap:12px; }
.preview { border-radius:15px; background:linear-gradient(105deg,var(--palette-tint),color-mix(in srgb,var(--sky) 12%,var(--palette-paper))); padding:12px; margin-bottom:14px; }
.preview strong { display:block; font-size:17px; font-weight:650; }
small { display:block; margin-top:3px; font-size:12px; color:var(--text-color-secondary); font-weight:400; }
img,.initial { flex:none; width:48px; height:48px; object-fit:cover; border-radius:14px; }
.initial { display:grid; place-content:center; color:var(--primary-color); background:var(--palette-paper); font-size:20px; font-weight:650; }
.cards { display:grid; gap:7px; }
.cards button { border:1px solid var(--border-color-light); border-radius:13px; padding:9px; text-align:left; font-size:14px; }
.cards img,.cards .initial { width:42px; height:54px; border-radius:8px; background:var(--bg-color-hover); }
.cards i { font-size:18px; font-weight:700; flex:none; margin-left:auto; }
.cards [aria-pressed="true"] { border-color:var(--primary-color); background:var(--palette-tint); color:var(--primary-color); }
button { color:var(--text-color); font-size:13px; cursor:pointer; white-space:normal; min-width:0; }
button:disabled { opacity:.58; cursor:default; }
button span,.preview>div { min-width:0; }
.segments { gap:4px; padding:4px; border-radius:13px; background:var(--bg-color-hover); }
.segments button { flex:1; justify-content:center; font-weight:600; min-height:44px; border-radius:10px; padding:6px; }
.segments button[aria-pressed="true"] { color:var(--primary-color); background:var(--palette-paper); box-shadow:0 2px 7px #302e4a12; }
.inputs { display:grid; gap:13px; margin-bottom:12px; }
.inputs>div { min-width:0; }
.label { display:block; margin-bottom:6px; font-size:13px; font-weight:600; }
.el-input,.el-textarea,.el-select { width:100%; font-weight:400; }
.toggles { display:grid; grid-template-columns:1fr; column-gap:16px; }
.toggles.pairs { grid-template-columns:repeat(2,minmax(0,1fr)); }
.toggles button { text-align:left; display:flex; justify-content:space-between; align-items:center; gap:5px; min-height:44px; padding:0; border-bottom:1px solid var(--border-color-light); }
.toggles button:only-child, .toggles button:first-child:nth-last-child(odd) { grid-column:1/-1; }
.toggles button:not(:disabled):hover { color:var(--primary-color); }
.toggle { position:relative; width:34px; height:20px; border-radius:20px; background:var(--text-color-placeholder); flex:none; }
.toggle::before { content:""; position:absolute; top:3px; left:3px; width:14px; height:14px; border-radius:100%; background:white; }
[aria-checked="true"] .toggle { background:var(--palette-stamp); }
[aria-checked="true"] .toggle::before { transform:translateX(14px); background:var(--palette-on-stamp); }
p { color:var(--text-color-secondary); line-height:1.6; font-size:12px; margin:8px 0 0; overflow-wrap:anywhere; }
@container fields (max-width:300px) {
  .toggles.pairs { grid-template-columns:1fr; }
  .toggles.pairs button:nth-child(even) { padding-left:14px; }
}
@media (prefers-reduced-motion:no-preference) { .toggle::before { transition:transform .16s ease-out; } }
</style>
