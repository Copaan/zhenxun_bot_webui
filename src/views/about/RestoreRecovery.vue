<template>
  <section v-if="!task.recovery_pending" class="recovery" aria-label="迁移回滚检查">
    <p v-if="modelFailure">回滚后请先核对插件源码和加载结果，再确认要导入的表。</p>
    <p v-if="task.recovery_notice && !review && !error" role="status">{{ task.recovery_notice }}</p>
    <p v-if="!canCheck">缺少可核验的任务记录，不能自动回滚。请保留现场，联系维护者。</p>
    <template v-else>
      <p v-if="!review && !error">请保留原备份和任务目录。检查只读取记录，不会修改文件或数据库。</p>
      <p v-if="review" role="status">
        文件日志{{ review.sqlite ? '和 SQLite 回滚点' : '' }}核验通过。
        {{ conflictText }}
      </p>
      <p v-if="review && !review.managed">当前未由启动器托管。请先停机，在本机运行 <code>uv run zx recover-restore</code> 核验并按提示操作。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="actions">
        <el-button size="small" :loading="checking" :disabled="submitting" @click="check">
          {{ review || error ? "重新检查" : "检查回滚条件" }}
        </el-button>
        <el-button v-if="review && review.managed" ref="trigger" size="small" type="primary"
          :loading="submitting" @click="visible = true">继续回滚…</el-button>
      </div>
    </template>
    <el-dialog title="确认回滚并重启？" :visible.sync="visible" append-to-body width="min(460px, 92vw)"
      :close-on-click-modal="false" @opened="$refs.cancel?.$el.focus()" @closed="returnFocus">
      <div class="confirmation">
        <p>这会撤销本次恢复，不会重新导入备份。{{ conflictText }}</p>
        <p>启动器将停机复核，通过后{{ review && review.sqlite ? '回退文件和目标 SQLite 数据库' : '只回退文件，不回退目标数据库' }}。</p>
        <p>重启期间连接会中断，可能需要重新登录。若本次恢复创建了管理员账号，回滚后可能返回首次配置。</p>
      </div>
      <div slot="footer" class="actions">
        <el-button ref="cancel" @click="visible = false">取消</el-button>
        <el-button type="danger" @click="submit">{{ review && review.conflicts.length ? '另存配置并回滚重启' : '回滚并重启' }}</el-button>
      </div>
    </el-dialog>
  </section>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"

function blockedMessage(response, fallback) {
  const { files, blocked_count: count } = response?.details || {}
  const message = response?.info || fallback
  if (!count) return message
  const names = Array.isArray(files) && files.length ? "：" + files.join("、") : ""
  return message + " 需人工核对 " + count + " 项" + names
}

export default {
  name: "RestoreRecovery",
  props: { task: { type: Object, required: true } },
  data() {
    return { checking: false, submitting: false, visible: false, review: null, error: "" }
  },
  computed: {
    url() { return this.$root.prefix + "/backup/recovery" },
    canCheck() { return this.task.record_version === 2 && this.task.operation_id && this.task.revision },
    modelFailure() { return this.task.error_code === "migration_restore_models_unavailable" || this.task.error?.includes("目标模型缺失") },
    conflictText() {
      const names = this.review?.conflicts || []
      return names.length ? "回滚前将另存当前配置：" + names.join("、") + "。" : "当前没有需另存的配置。"
    },
  },
  methods: {
    returnFocus() { this.$refs.trigger?.$el.focus() },
    async check() {
      if (this.checking || this.submitting) return
      this.checking = true
      this.error = ""
      this.review = null
      try {
        const response = await this.getRequest(this.url, {}, { suppressErrorToast: true })
        if (!response?.suc) {
          this.error = blockedMessage(response, "未通过检查，请保留现场。")
          return
        }
        const result = response.data
        if (result?.operation_id !== this.task.operation_id || result.revision !== this.task.revision) {
          this.error = "任务已变化，正在刷新状态。请重新检查。"
          this.$emit("refresh")
          return
        }
        if (!result.digest || !Array.isArray(result.conflicts) || typeof result.sqlite !== "boolean" || typeof result.managed !== "boolean") {
          this.error = "检查结果不完整，请核对前后端版本。"
          return
        }
        this.review = result
      } catch (error) {
        this.error = blockedMessage(error.response?.data, apiErrorDetail(error, "检查失败，请刷新重试。"))
      } finally { this.checking = false }
    },
    async submit() {
      if (!this.visible || this.submitting || !this.review?.managed) return
      this.visible = false
      this.submitting = true
      this.error = ""
      const { operation_id, revision, digest } = this.review
      try {
        const response = await this.postRequest(this.url, { operation_id, revision, digest, archive_config: true }, { suppressErrorToast: true })
        if (!response?.suc || !response.data?.restore) {
          this.review = null
          this.error = blockedMessage(response, "未能确认回滚请求，请先刷新状态。")
          this.$emit("refresh")
          return
        }
        this.$emit("submitted", response.data.restore)
      } catch (error) {
        this.review = null
        this.error = error.response
          ? blockedMessage(error.response.data, apiErrorDetail(error, "提交失败，请重新检查。"))
          : "连接中断，提交结果待确认。请先刷新状态。"
        this.$emit("refresh")
      } finally { this.submitting = false }
    },
  },
}
</script>

<style scoped>
.recovery, .confirmation { overflow-wrap: anywhere; line-height: 1.65; color: var(--text-color); }
.recovery { border-top: 1px solid var(--border-color); padding-top: 8px; }
.recovery [role="alert"] { color: var(--danger-color); }
.confirmation p + p { margin-top: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.recovery .actions { margin-top: 12px; justify-content: flex-start; }
.actions .el-button { margin: 0; min-height: 40px; }
@media (max-width: 480px) {
  .actions .el-button { min-height: 44px; flex: 1 1 auto; }
}
</style>
