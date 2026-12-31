<template>
  <el-dialog title="选择开启范围" width="min(420px, 94vw)" append-to-body
    :visible="visible" :before-close="cancel" :close-on-click-modal="false">
    <p>{{ description }}</p>
    <el-radio-group v-model="choice" aria-label="可用范围">
      <el-radio v-for="item in options" :key="item.value" :label="item.value">{{ item.label }}</el-radio>
    </el-radio-group>
    <template #footer>
      <el-button @click="cancel">取消</el-button>
      <el-button type="primary" :disabled="!choice" @click="finish(choice)">确认开启</el-button>
    </template>
  </el-dialog>
</template>

<script>
import { rangeOptions } from "@/utils/plugin-range"

export default {
  name: "PluginRangeDialog",
  data() {
    return { visible: false, description: "", choice: "", options: rangeOptions.filter(item => item.value !== "ALL") }
  },
  beforeDestroy() { this.cancel() },
  methods: {
    choose(description) {
      this.description = description
      this.choice = ""
      this.visible = true
      return new Promise(resolve => { this.resolveChoice = resolve })
    },
    cancel() { this.finish(null) },
    finish(value) {
      this.visible = false
      this.resolveChoice?.(value)
      this.resolveChoice = null
    },
  },
}
</script>

<style scoped>
p { margin:0 0 12px; line-height:1.6; overflow-wrap:anywhere; }
.el-radio-group { display:grid; }
.el-radio { display:flex; align-items:center; min-height:44px; margin-right:0; }
</style>
