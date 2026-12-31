<template>
  <el-dialog title="切换数据库" :visible="visible" custom-class="backup-dialog" append-to-body width="min(560px, 94vw)" :close-on-click-modal="false" :close-on-press-escape="!submitting" :show-close="!submitting" @close="$emit('close')">
    <p class="backup-hint">仅复制已加载插件的数据表；原数据库保持不变，失败自动切回。</p>
    <el-form label-position="top" size="small" @submit.native.prevent>
      <el-form-item label="数据库类型">
        <el-radio-group v-model="database.mode" @change="changeMode">
          <el-radio-button label="sqlite">SQLite</el-radio-button>
          <el-radio-button label="mysql">MySQL</el-radio-button>
          <el-radio-button label="postgres">PostgreSQL</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <DatabaseFields v-model="database" />
    </el-form>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <p class="backup-warning">目标数据库必须为空；预检通过后自动停写并重启切换，无需手动重启。</p>
    <span slot="footer">
      <el-button :disabled="submitting" @click="$emit('close')">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">复制数据并切换</el-button>
    </span>
  </el-dialog>
</template>

<script>
import { isAuthenticationExpired } from "@/utils/auth-session"
import { uncertainSubmission } from "@/utils/migrationRestore"
import { newOperationId } from "@/utils/plugin-operation"
import DatabaseFields from "@/components/system/DatabaseFields.vue"

const initial = () => ({ mode: "sqlite", path: "data/db/zhenxun-new.db", host: "127.0.0.1", port: null, username: "", password: "", database: "" })

export default {
  name: "BackupSwitchDialog",
  components: { DatabaseFields },
  props: { visible: { type: Boolean, default: false } },
  data() { return { operationId: "", operationInput: "", database: initial(), submitting: false, error: "" } },
  watch: {
    visible(value) { this.requestGeneration += 1; this.submitting = false; if (value) { this.database = initial(); this.error = ""; this.operationId = "" } },
  },
  created() { this.requestGeneration = 0; this.expired = () => { this.requestGeneration += 1; this.submitting = false; this.loading = false }; window.addEventListener("zhenxun-auth-expired", this.expired) },
  beforeDestroy() { this.requestGeneration += 1; this.disposed = true; window.removeEventListener("zhenxun-auth-expired", this.expired) },
  methods: {
    changeMode(mode) {
      this.database.port = { mysql: 3306, postgres: 5432 }[mode] || null
      if (mode === "postgres" && !this.database.username) this.database.username = "postgres"
      if (mode === "mysql" && !this.database.username) this.database.username = "root"
    },
    async submit() {
      if (this.submitting) return
      if (this.disposed || !this.visible || isAuthenticationExpired()) return
      const generation = this.requestGeneration
      const input = JSON.stringify(this.database)
      if (input !== this.operationInput) { this.operationId = ""; this.operationInput = input }
      this.operationId = this.operationId || newOperationId()
      sessionStorage.setItem("zhenxun_restore_operation", this.operationId)
      this.submitting = true; this.error = ""
      try {
        const response = await this.postRequest(`${this.$root.prefix}/backup/switch`, { ...this.database, operation_id: this.operationId }, { timeout: 30000, suppressErrorToast: true })
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        if (!response?.suc) throw new Error(response?.info)
        this.$emit("submitted", response.data)
      } catch (error) {
        if (this.disposed || generation !== this.requestGeneration || isAuthenticationExpired()) return
        if (uncertainSubmission(error)) this.$emit("uncertain", this.operationId)
        else {
          sessionStorage.removeItem("zhenxun_restore_operation")
          this.error = error.message || "切换失败"
        }
      }
      finally { if (!this.disposed && generation === this.requestGeneration) this.submitting = false }
    },
  },
}
</script>

<style scoped>
.backup-hint { color: var(--text-color-secondary); font-size: 13px; margin: 0 0 12px; line-height: 1.6; }
.backup-warning { color: var(--warning-color); font-size: 13px; margin-top: 12px; }
</style>
