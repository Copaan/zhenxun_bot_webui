<template>
  <div class="base">
    <div class="base-info">
      <SettingForm />
    </div>
  </div>
</template>

<script>
import SettingForm from "@/components/configure/SettingForm.vue"
export default {
  name: "SetupConfigure",
  components: { SettingForm },
}
</script>

<style lang="scss" scoped>
.base {
  background-color: var(--bg-color);
  height: 100%;
  min-height: 0;
  width: 100%;
  overflow: auto;
}

.base-info {
  height: 100%;
  min-height: 0;
  width: 100%;
}
</style>
