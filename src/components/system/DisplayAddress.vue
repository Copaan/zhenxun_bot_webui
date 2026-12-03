<template>
  <section class="display-address">
    <h4>启动后显示的对外地址</h4>
    <el-alert v-if="info.warning" :title="info.warning" type="warning" :closable="false" />
    <p>实际监听：{{ actual }} · 当前浏览器入口：{{ browser }}</p>
    <el-radio-group :value="value.mode" @input="change({ mode: $event })" size="small">
      <el-radio-button label="auto">自动</el-radio-button>
      <el-radio-button label="interface">选择网卡</el-radio-button>
      <el-radio-button label="custom">自定义域名或公网地址</el-radio-button>
    </el-radio-group>
    <el-select v-if="value.mode === 'interface'" :value="choice" placeholder="选择监听覆盖的网卡地址" @change="select">
      <el-option v-for="item in options" :key="key(item)" :value="key(item)" :label="item.interface + ' · IPv' + item.family + ' · ' + item.address" />
    </el-select>
    <el-input v-if="value.mode === 'custom'" :value="value.origin" placeholder="bot.example.com 或 https://bot.example.com:8443" @input="change({ origin: $event })" />
    <p>启动后对外显示：<strong>{{ preview }}</strong></p>
    <small>只影响入口展示，不改变监听，也不会重启服务。</small>
  </section>
</template>

<script>
export default {
  props: { value: { type: Object, required: true }, info: { type: Object, required: true }, host: String, port: Number },
  computed: {
    browser() { return window.location.origin },
    actual() { return this.format(this.info.host, this.info.port) },
    options() { return (this.info.interfaces || []).filter(i => this.host === i.address || this.host === (i.family === 4 ? "0.0.0.0" : "::")) },
    choice() { return this.key(this.value) },
    preview() {
      if (this.value.mode === "custom") {
        const text = (this.value.origin || "").trim()
        try {
          if (!text || /[\\?#@\s]/.test(text)) throw Error()
          const url = new URL(text.includes("://") ? text : "https://" + text)
          if (!["https:", "http:"].includes(url.protocol) || url.pathname !== "/") throw Error()
          return url.origin
        } catch { return "请填写有效的 HTTP(S) 入口" }
      }
      if (this.value.mode === "auto") return this.host === this.info.host && this.port === this.info.port && this.info.auto_url || "按监听配置自动选择"
      const matches = this.options.filter(i => i.interface === this.value.interface && i.family === this.value.family)
      const item = matches.find(i => i.address === this.value.address) || (matches.length === 1 && matches[0])
      return item ? this.format(item.address, this.port) : "所选网卡当前不可用，请重新选择"
    },
  },
  methods: {
    format(host, port) { return host ? (this.info.scheme || "http") + "://" + (host.includes(":") ? "[" + host + "]" : host) + ":" + port : "待获取" },
    key(i) { return JSON.stringify([i.interface, i.family, i.address]) },
    change(fields) { this.$emit("input", { ...this.value, ...fields }) },
    select(key) { this.change(this.options.find(i => this.key(i) === key)) },
  },
}
</script>

<style scoped>
.display-address { display: grid; gap: 10px; margin: 14px 0; }
.display-address p, .display-address h4 { margin: 0; overflow-wrap: anywhere; }
</style>
