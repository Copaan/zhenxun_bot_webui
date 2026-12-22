<template>
  <el-dialog
    append-to-body
    :visible="operation.visible"
    :show-close="!operation.active"
    :close-on-click-modal="false"
    :close-on-press-escape="!operation.active"
    :before-close="close"
    :title="operation.title"
    width="min(500px, 94vw)"
    custom-class="plugin-operation-dialog"
  >
    <div slot="title" class="operation-content" :class="`is-${operation.status}`">
      <i :class="iconClass" class="operation-status-icon" aria-hidden="true"></i>
      <div class="operation-heading">
        <h3>{{ operation.title }}</h3>
        <span v-if="operation.pluginName" class="operation-target">{{ operation.pluginName }}</span>
      </div>
    </div>
    <p v-if="operation.message" class="operation-message" :role="operation.status === 'error' ? 'alert' : 'status'">{{ operation.message }}</p>
    <dl v-if="operation.constraints && operation.constraints.length" class="operation-constraints">
      <div v-for="item in operation.constraints" :key="item.owner + ':' + item.requirement">
        <dt>{{ item.owner }}</dt>
        <dd>{{ item.requirement }}</dd>
      </div>
    </dl>
    <div v-if="steps.length" class="operation-progress-panel">
      <div class="progress-meta">
        <span class="progress-stage-label" role="status">{{ currentStageText }}</span>
        <span v-if="operation.active && progressPercent != null" class="progress-percent">{{ progressPercent }}%</span>
      </div>
      <template v-if="operation.active">
        <progress v-if="progressPercent == null" key="busy" :aria-label="currentStageText" />
        <progress v-else key="measured" max="100" :value="progressPercent" :aria-label="currentStageText" />
      </template>
      <ol class="operation-steps">
        <li
          v-for="(step, idx) in steps"
          :key="step.key || idx"
          class="operation-step"
          :class="`step-${step.status}`"
        >
          <span class="step-marker" aria-hidden="true">
            <i v-if="step.status === 'done'" class="el-icon-check"></i>
            <i v-else-if="step.status === 'active'" class="el-icon-loading"></i>
            <i v-else-if="step.status === 'error'" class="el-icon-close"></i>
            <i v-else-if="step.status === 'warning'" class="el-icon-time"></i>
            <span v-else class="step-dot">{{ idx + 1 }}</span>
          </span>
          <div class="step-text">
            <span class="step-label">{{ step.label }}</span>
            <span
              v-if="step.status === 'active' && progressDetail"
              class="step-detail"
            >{{ progressDetail }}</span>
            <span
              v-else-if="step.status === 'warning' && !operation.active && progressDetail"
              class="step-detail"
            >{{ progressDetail }}</span>
          </div>
        </li>
      </ol>
    </div>
    <details v-if="operation.diagnostic" class="operation-diagnostic">
      <summary>查看诊断详情</summary>
      <p class="operation-message">{{ operation.diagnostic }}</p>
    </details>

    <span v-if="!operation.active" slot="footer">
      <template v-if="canApplyRestart">
        <el-button @click="close">稍后处理</el-button>
        <el-button v-if="operation.restartAvailable" type="primary" :loading="restarting" @click="restart">立即重启</el-button>
      </template>
      <el-button v-else type="primary" @click="close">{{ operation.status === 'success' ? '完成' : '关闭' }}</el-button>
    </span>
  </el-dialog>
</template>

<script>
import { clearPluginOperation } from "@/utils/plugin-operation"
import { requestRestartWithRecovery } from "@/utils/restart-flow"

export default {
  name: "PluginOperationDialog",
  data() { return { restarting: false } },
  computed: {
    canApplyRestart() {
      const status = this.$store.state.restartStatus
      return this.operation.applyMode === 'restart_pending' && status.known && !status.snapshot.reconciliation_pending
    },
    operation() {
      return this.$store.state.pluginOperation
    },
    progress() {
      return this.operation.progress || null
    },
    steps() {
      return Array.isArray(this.progress?.steps) ? this.progress.steps : []
    },
    progressPercent() {
      const val = this.progress?.percent
      if (this.progress?.initial || !Number.isFinite(val)) return null
      return Math.max(0, Math.min(100, Math.round(val)))
    },
    progressDetail() {
      return this.progress?.detail === this.operation.message ? "" : this.progress?.detail || ""
    },
    currentStageText() {
      if (!this.operation.active) {
        if (this.operation.status === "success") return "全部步骤已完成"
        if (this.operation.applyMode === "restart_pending") return "执行记录"
        if (this.operation.status === "error") {
          const failed = this.steps.find(item => item.status === "error")
          return failed ? "失败步骤：" + failed.label : "执行记录"
        }
        return "待后续处理"
      }
      const active = this.steps.find(item => item.status === "active")
      return active ? `当前步骤：${active.label}` : "正在执行…"
    },
    iconClass() {
      if (this.operation.active) return "el-icon-loading"
      if (this.operation.status === "pending") return "el-icon-time"
      return this.operation.status === "success"
        ? "el-icon-circle-check"
        : "el-icon-warning-outline"
    },
  },
  methods: {
    async restart() {
      if (this.restarting || !this.canApplyRestart) return
      const { operationId } = this.operation
      this.restarting = true
      try {
        const started = await requestRestartWithRecovery(this, {
          request: () => this.postRequest(`${this.$root.prefix}/system/restart/apply-pending`, {}),
          recovery: {
            policy: "preserve",
            returnRoute: this.$route.fullPath,
            message: "插件变更将在新进程中生效。",
            accessUrls: this.operation.accessUrls,
            accessTargets: this.operation.accessTargets,
          },
        })
        if (started) clearPluginOperation(this.$store, operationId)
      } catch (error) {
        this.$message.error(error.response?.data?.detail || error.message || "重启请求失败。")
      } finally {
        this.restarting = false
      }
    },
    close(done) {
      if (this.operation.active) return
      if (clearPluginOperation(this.$store, this.operation.operationId) && typeof done === "function") done()
    },
  },
}
</script>

<style>
.el-dialog.plugin-operation-dialog {
  --operation-inset: clamp(16px, 4vw, 22px);
}
.el-dialog.plugin-operation-dialog > .el-dialog__header {
  padding: 18px 52px 10px var(--operation-inset);
  border-bottom: 0;
}
.el-dialog.plugin-operation-dialog .el-dialog__headerbtn {
  top: 8px;
  right: 8px;
  width: 44px;
  height: 44px;
}
.el-dialog.plugin-operation-dialog > .el-dialog__body {
  padding: 2px var(--operation-inset) 8px;
}
.el-dialog.plugin-operation-dialog > .el-dialog__footer {
  padding: 8px var(--operation-inset) 16px;
}
.el-dialog.plugin-operation-dialog > .el-dialog__body:last-child { padding-bottom: 16px; }
@media (max-height: 460px) {
  .el-dialog.plugin-operation-dialog > .el-dialog__header { padding-block: 10px 6px; }
  .el-dialog.plugin-operation-dialog .el-dialog__headerbtn { top: 0; }
  .el-dialog.plugin-operation-dialog > .el-dialog__body,
  .el-dialog.plugin-operation-dialog > .el-dialog__footer { padding-bottom: 8px; }
}
</style>

<style scoped>
.operation-content {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--text-color);
}
.operation-status-icon {
  color: var(--primary-color);
  font-size: 24px;
  flex-shrink: 0;
}
.operation-content.is-success .operation-status-icon { color: var(--success-color); }
.operation-content.is-error .operation-status-icon { color: var(--danger-color); }
.operation-content.is-pending .operation-status-icon { color: var(--warning-color); }
.operation-heading {
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.operation-heading h3 {
  margin: 0;
  font-size: 17px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.operation-target {
  display: inline-block;
  box-sizing: border-box;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: var(--palette-tint);
  color: var(--primary-color);
  overflow-wrap: anywhere;
}
.operation-message {
  margin: 0;
  font-size: .875rem;
  color: var(--text-color);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.operation-constraints {
  margin: 12px 0 0;
  display: grid;
  gap: 6px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.operation-constraints > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2px 12px;
}
.operation-constraints dt { color: var(--text-color-secondary); }
.operation-constraints dd {
  margin: 0;
  color: var(--text-color);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.operation-diagnostic {
  margin-top: 8px;
  font-size: 13px;
}
.operation-diagnostic summary {
  cursor: pointer;
  color: var(--primary-color);
  padding-block: 12px;
}
@container dialog-body (max-width: 410px) {
  .operation-constraints > div { flex-direction: column; }
}
.operation-progress-panel {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}
.operation-progress-panel progress { display:block; width:100%; height:10px; accent-color:var(--palette-focus); }
.progress-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: .875rem;
}
.progress-stage-label {
  font-weight: 600;
  color: var(--text-color);
}
.progress-percent {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--text-color-secondary);
}

.operation-steps {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.operation-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-color-secondary);
  transition: color 0.16s ease;
}
.step-marker {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  border: 1.5px solid var(--border-color);
  color: var(--text-color-secondary);
  background: var(--card-bg, var(--bg-color));
}
.step-done {
  color: var(--text-color);
}
.step-done .step-marker {
  border-color: currentColor;
  color: var(--success-color);
}
.step-active {
  color: var(--text-color);
  font-weight: 600;
}
.step-active .step-marker {
  border-color: var(--primary-color);
  background: var(--palette-tint);
  color: var(--primary-color);
}
.step-warning {
  color: var(--text-color);
}
.step-warning .step-marker {
  border-color: currentColor;
  color: var(--warning-color);
}
.step-error {
  color: var(--danger-color);
  font-weight: 600;
}
.step-error .step-marker {
  border-color: currentColor;
  color: var(--danger-color);
}
.step-text {
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.step-detail {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}
</style>
