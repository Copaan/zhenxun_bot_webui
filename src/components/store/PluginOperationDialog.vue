<template>
  <el-dialog
    append-to-body
    :visible="operation.visible"
    :show-close="!operation.active"
    :close-on-click-modal="false"
    :close-on-press-escape="!operation.active"
    :before-close="close"
    width="min(460px, 94vw)"
    custom-class="plugin-operation-dialog"
  >
    <div class="operation-content" :class="`is-${operation.status}`">
      <i :class="iconClass" class="operation-status-icon"></i>
      <div class="operation-body">
        <div class="operation-heading">
          <h3>{{ operation.title }}</h3>
          <span v-if="operation.pluginName" class="operation-target">{{ operation.pluginName }}</span>
        </div>
        <p v-if="operation.message" class="operation-message">{{ operation.message }}</p>
      </div>
    </div>

    <div v-if="steps.length" class="operation-progress-panel">
      <div class="progress-meta">
        <span class="progress-stage-label">{{ currentStageText }}</span>
        <span class="progress-percent">{{ progressPercent }}%</span>
      </div>
      <el-progress
        :percentage="progressPercent"
        :status="progressBarStatus"
        :show-text="false"
        :stroke-width="6"
      />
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

    <span v-if="!operation.active" slot="footer">
      <template v-if="canApplyRestart">
        <el-button @click="close">稍后处理</el-button>
        <el-button v-if="operation.restartAvailable" type="primary" :loading="restarting" @click="restart">立即重启</el-button>
      </template>
      <el-button v-else type="primary" @click="close">完成</el-button>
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
      const val = Number(this.progress?.percent || 0)
      return Math.max(0, Math.min(100, Math.round(val)))
    },
    progressDetail() {
      return this.progress?.detail || ""
    },
    currentStageText() {
      if (!this.operation.active) {
        if (this.operation.status === "success") return "全部步骤已完成"
        if (this.operation.applyMode === "restart_pending") return "等待重启生效"
        if (this.operation.status === "error") return "执行中断"
        return "待后续处理"
      }
      const active = this.steps.find(item => item.status === "active")
      return active ? `当前步骤：${active.label}` : "正在执行…"
    },
    progressBarStatus() {
      if (this.operation.active) return undefined
      if (this.operation.status === "success") return "success"
      if (this.operation.status === "error") return "exception"
      return "warning"
    },
    iconClass() {
      if (this.operation.active) return "el-icon-loading"
      if (this.operation.applyMode === "restart_pending") return "el-icon-time"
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

<style scoped>
.operation-content {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  color: var(--text-color);
}
.operation-status-icon {
  margin-top: 2px;
  color: var(--primary-color);
  font-size: 30px;
  flex-shrink: 0;
}
.operation-content.is-success .operation-status-icon { color: var(--success-color); }
.operation-content.is-error .operation-status-icon { color: var(--danger-color); }
.operation-content.is-pending .operation-status-icon { color: var(--warning-color); }
.operation-body {
  flex: 1;
  min-width: 0;
}
.operation-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
}
.operation-heading h3 {
  margin: 0;
  font-size: 17px;
  line-height: 1.35;
}
.operation-target {
  display: inline-block;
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
  font-size: 13px;
  color: var(--text-color-secondary);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.operation-progress-panel {
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}
.progress-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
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
  border-color: var(--success-color);
  background: var(--success-color);
  color: #ffffff;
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
  border-color: var(--warning-color);
  background: var(--warning-color);
  color: #ffffff;
}
.step-error {
  color: var(--danger-color);
  font-weight: 600;
}
.step-error .step-marker {
  border-color: var(--danger-color);
  background: var(--danger-color);
  color: #ffffff;
}
.step-text {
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
