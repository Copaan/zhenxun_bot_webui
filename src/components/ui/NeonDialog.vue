<template>
  <el-dialog
    :visible="visible"
    :title="title"
    width="min(440px, 94vw)"
    append-to-body
    custom-class="file-confirm"
    :close-on-press-escape="!confirmLoading"
    :close-on-click-modal="!confirmLoading"
    :show-close="!confirmLoading"
    :before-close="handleCancel"
  >
    <span slot="title" class="el-dialog__title">
      <SvgIcon v-if="iconClass" :icon-class="iconClass" class="file-action-icon" />
      {{ title }}
    </span>
    <slot />
    <template #footer>
      <el-button v-if="showCancel" data-initial-focus size="small" class="fm-cancel-btn" :disabled="confirmLoading" @click="handleCancel">{{ cancelText }}</el-button>
      <el-button size="small" class="fm-confirm-btn" :type="type" :loading="confirmLoading" :disabled="confirmDisabled || confirmLoading" @click="handleConfirm">
        {{ confirmLoading ? '处理中…' : confirmText }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script>
import SvgIcon from "../SvgIcon/SvgIcon.vue"

export default {
  name: "NeonDialog",
  components: { SvgIcon },
  props: {
    visible: Boolean,
    title: String,
    type: {
      type: String,
      default: "primary",
      validator: (val) =>
        ["primary", "danger", "warning", "success"].includes(val),
    },
    iconClass: String,
    cancelText: {
      type: String,
      default: "取消",
    },
    confirmText: {
      type: String,
      default: "确定",
    },
    showCancel: {
      type: Boolean,
      default: true,
    },
    confirmDisabled: Boolean,
    confirmLoading: Boolean,
  },
  methods: {
    handleCancel() {
      if (this.confirmLoading) return
      this.$emit("cancel")
      this.$emit("update:visible", false)
      this.$emit("close")
    },
    handleConfirm() {
      if (!this.confirmDisabled && !this.confirmLoading) this.$emit("confirm")
    },
  },
}
</script>

<style scoped>
.file-action-icon { display:inline-block; margin-right:6px; vertical-align:middle; color:var(--primary-color); }
</style>
