<template>
  <section>
    <DisplayAddress v-if="info" v-model="draft" :info="info" :host="info.host" :port="info.port" />
    <el-button v-if="info" size="small" type="primary" :disabled="busy" @click="request(true)">保存对外地址</el-button>
    <el-button size="small" :disabled="busy" @click="request(false)">刷新网卡</el-button>
    <p role="status">{{ message }}</p>
  </section>
</template>
<script>
import DisplayAddress from "./DisplayAddress.vue"
export default {
  components: { DisplayAddress },
  data() { return { info: null, draft: {}, busy: false, message: "" } },
  mounted() { this.request(false) },
  methods: {
    async request(save) {
      if (this.busy) return
      this.busy = true
      this.message = ""
      try {
        const path = this.$root.prefix + "/system/display-address"
        const r = save ? await this.postRequest(path, this.draft) : await this.getRequest(path)
        if (!r?.suc) throw Error(r?.info || "无法读取或保存地址")
        this.info = r.data
        this.draft = r.data.preference
        if (save) this.message = "已保存，无需重启。"
      } catch (e) { this.message = e.message }
      finally { this.busy = false }
    },
  },
}
</script>
