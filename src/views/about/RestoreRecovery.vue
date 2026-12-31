<template>
  <section v-if="!task.recovery_pending" class="recovery" aria-label="迁移回滚检查">
    <details v-if="task.error || task.rollback_error">
      <summary>查看迁移与回滚错误</summary>
      <p v-if="task.error">迁移失败：{{ task.error }}</p>
      <p v-if="task.rollback_error">回滚中断：{{ task.rollback_error }}</p>
    </details>
    <p v-if="modelFailure">目标实例未注册所选表的模型。回滚后请检查插件是否成功加载，或重新选择要导入的表。</p>
    <p v-if="task.recovery_notice && !review" role="status">{{ task.recovery_notice }}</p>
    <p v-if="!canCheck">缺少可核验的任务记录，不能自动回滚。请保留现场，联系维护者。</p>
    <template v-else>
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
        <p>这会撤销本次迁移，不会重新导入备份。{{ conflictText }}</p>
        <p>启动器将在停机后再次核验，再回退文件{{ review && review.sqlite ? '和目标数据库' : '' }}。重启期间连接会中断，可能需要重新登录。</p>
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
        if (!response?.suc) throw new Error(response?.info || "未通过检查，请保留现场。")
        const result = response.data
        if (result.operation_id !== this.task.operation_id || result.revision !== this.task.revision) {
          this.$emit("refresh")
          return
        }
        this.review = result
      } catch (error) {
        this.error = apiErrorDetail(error, "检查失败，请刷新重试。")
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
        if (!response?.suc) throw new Error(response?.info || "未能确认回滚请求。")
        this.$emit("submitted", response.data.restore)
      } catch (error) {
        this.review = null
        this.error = error.response || !error.isAxiosError ? apiErrorDetail(error, "提交失败") : "连接中断，提交结果待确认。请先刷新状态。"
        this.$emit("refresh")
      } finally { this.submitting = false }
    },
  },
}
</script>

<style scoped>
.recovery, .confirmation { overflow-wrap: anywhere; line-height: 1.65; color: var(--text-color); }
.recovery { border-top: 1px solid var(--border-color); padding-top: 8px; }
.recovery summary { color: var(--primary-color); padding: 8px 0; cursor: pointer; }
.recovery [role="alert"] { color: var(--danger-color); }
.confirmation p + p { margin-top: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.recovery .actions { margin-top: 12px; justify-content: flex-start; }
.actions .el-button { margin: 0; min-height: 40px; }
@media (max-width: 480px) {
  .actions .el-button { min-height: 44px; flex: 1 1 auto; }
}
</style>
