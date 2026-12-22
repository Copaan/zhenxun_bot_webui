<template>
  <div class="system-page">
    <ConfigurationCenter>
      <h1><palette-icon :name="icon" :size="29" />{{ taskTitle($route) }}</h1>
    </ConfigurationCenter>
  </div>
</template>
<script>
import { taskTitle } from "@/utils/workspaces"
import ConfigurationCenter from "@/components/system/ConfigurationCenter.vue"
export default {
  name: "SystemInfo",
  components: { ConfigurationCenter },
  computed: {
    icon() { return { raw: "terminal", files: "box" }[this.$route.query.section] || "sys" },
  },
  methods: { taskTitle },
}
</script>
<style scoped>
.system-page { min-height:100%; min-width:0; overflow-y:auto; color:var(--text-color); }
</style>
