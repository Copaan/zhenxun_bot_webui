<template>
  <el-dialog
    title="导入插件包"
    :visible="visible"
    width="min(700px, 95vw)"
    append-to-body
    :before-close="close"
  >
    <!-- 拖拽上传区 -->
    <div
      v-if="!analysis"
      class="drop-zone"
      :class="{ 'is-dragging': dragging, 'is-busy': uploading }"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
      @click="triggerPick"
    >
      <input
        ref="fileInput"
        type="file"
        accept=".zip,.tar.gz,.tgz,.tar,.py"
        class="hidden-input"
        @change="onFilePicked"
      />
      <i :class="uploading ? 'el-icon-loading' : 'el-icon-upload'" class="drop-icon"></i>
      <strong>{{ uploading ? '正在安全解压并静态分析…' : '拖入插件压缩包到此处，或点击选择文件' }}</strong>
      <span>支持 .zip、.tar.gz、.tgz 或单文件 .py（最大 50 MB）</span>
    </div>

    <el-alert v-if="error" type="error" :title="error" :closable="false" class="archive-alert" />

    <!-- 分析预览区 -->
    <div v-if="analysis" class="analysis-body">
      <div class="archive-meta-card">
        <div class="meta-top">
          <div>
            <strong>{{ analysis.plugin_meta?.name || analysis.module_name }}</strong>
            <el-tag v-if="analysis.plugin_meta?.version" size="mini" effect="plain">
              {{ analysis.plugin_meta.version }}
            </el-tag>
            <el-tag size="mini" type="info" effect="plain">
              {{ analysis.kind === 'file' ? '单文件插件' : '包插件' }} · {{ analysis.file_count }} 个文件
            </el-tag>
          </div>
          <el-button type="text" size="mini" :disabled="installing" @click="reset">重新选择</el-button>
        </div>
        <p v-if="analysis.plugin_meta?.description" class="meta-desc">
          {{ analysis.plugin_meta.description }}
        </p>
        <div class="meta-sub">
          <span>源文件：{{ analysis.filename }}</span>
          <span v-if="analysis.plugin_meta?.author">作者：{{ analysis.plugin_meta.author }}</span>
        </div>
      </div>

      <div class="form-row">
        <label class="field-label">目标模块名（装入 zhenxun/plugins/）</label>
        <el-input
          v-model.trim="moduleName"
          size="small"
          :disabled="installing"
          placeholder="仅限字母、数字与下划线"
        />
      </div>

      <el-alert
        v-if="analysis.builtin_conflict"
        type="error"
        title="该模块名与内置插件冲突，请修改上方目标模块名后再安装。"
        :closable="false"
        class="archive-alert"
      />

      <div v-if="targetExists" class="overwrite-row">
        <el-checkbox v-model="overwrite" :disabled="installing">
          本地已存在同名插件「{{ moduleName }}」，确认覆盖更新
        </el-checkbox>
      </div>

      <el-alert
        v-if="(analysis.requirement_warnings || []).length"
        type="warning"
        :title="`存在 ${analysis.requirement_warnings.length} 条未自动解析的依赖声明`"
        :description="analysis.requirement_warnings.join('；')"
        :closable="false"
        class="archive-alert"
      />

      <!-- 声明依赖与预检变化 -->
      <div v-if="(analysis.declared_requirements || []).length" class="section-box">
        <h3>识别到的依赖声明（{{ analysis.declared_requirements.length }}）</h3>
        <div class="chip-list">
          <code v-for="req in analysis.declared_requirements" :key="req" class="req-chip">{{ req }}</code>
        </div>
        <div v-if="depChangesList.length" class="change-list">
          <div v-for="item in depChangesList" :key="item.name" class="change-row">
            <code>{{ item.name }}</code>
            <span>{{ item.from ? `${item.from} → ${item.to}` : `新增 ${item.version || item.to}` }}</span>
          </div>
        </div>
      </div>

      <!-- 源码导入检测到缺失的第三方模块 -->
      <div v-if="(analysis.missing_imports || []).length" class="section-box is-warn">
        <h3>源码导入了当前环境缺失的模块（勾选可随插件一起安装）</h3>
        <div v-for="miss in analysis.missing_imports" :key="miss.module" class="missing-row">
          <el-checkbox v-model="selectedExtraPackages" :label="miss.suggested_package" :disabled="installing">
            <code>{{ miss.suggested_package }}</code>
            <span class="missing-note">（模块 {{ miss.module }} · 见 {{ (miss.files || []).join('、') }}）</span>
          </el-checkbox>
        </div>
      </div>

      <template v-if="!installResult && analysis.dependency_error">
        <p v-if="!plan" class="err-text">{{ analysis.dependency_error.message }}</p>
        <dependency-conflict-resolver v-model="draft" :blockers="analysis.conflict_blockers"
          :constraints="constraints" :plan="plan" :busy="installing"
          @preview="submitInstall($event)" @edit="plan = null" />
      </template>
      <details v-if="(analysis.sample_files || []).length" class="file-preview">
        <summary>查看文件列表（前 {{ analysis.sample_files.length }} 项）</summary>
        <div v-for="f in analysis.sample_files" :key="f" class="sample-file">{{ f }}</div>
      </details>
    </div>

    <div v-if="installProgress && (installProgress.steps || []).length" class="archive-progress-box">
      <div class="archive-progress-head">
        <span>{{ installing ? (installProgress.label ? `当前步骤：${installProgress.label}` : '正在安装插件…') : (error ? '安装未完成' : '安装步骤') }}</span>
        <span class="archive-progress-pct">{{ Math.round(installProgress.percent || 0) }}%</span>
      </div>
      <el-progress
        :percentage="Math.max(0, Math.min(100, Math.round(installProgress.percent || 0)))"
        :status="installing ? undefined : (error || installResult?.rolled_back ? 'exception' : (installResult?.apply_mode === 'restart_pending' ? 'warning' : 'success'))"
        :show-text="false"
        :stroke-width="6"
      />
      <ol class="archive-steps">
        <li
          v-for="(step, idx) in installProgress.steps"
          :key="step.key || idx"
          class="archive-step"
          :class="`step-${step.status}`"
        >
          <span class="archive-step-dot" aria-hidden="true">
            <i v-if="step.status === 'done'" class="el-icon-check"></i>
            <i v-else-if="step.status === 'active'" class="el-icon-loading"></i>
            <i v-else-if="step.status === 'error'" class="el-icon-close"></i>
            <i v-else-if="step.status === 'warning'" class="el-icon-time"></i>
            <span v-else>{{ idx + 1 }}</span>
          </span>
          <div class="archive-step-text">
            <span>{{ step.label }}</span>
            <small v-if="step.status === 'active' && installProgress.detail">{{ installProgress.detail }}</small>
          </div>
        </li>
      </ol>
    </div>

    <el-alert
      v-if="installResult"
      :type="installResult.rolled_back ? 'error' : 'success'"
      :title="installResultText"
      show-icon
      :closable="false"
      class="archive-alert"
    />

    <template #footer>
      <el-button @click="close">关闭</el-button>
      <el-button
        v-if="analysis && !installResult"
        type="primary"
        :loading="installing"
        :disabled="!canInstall"
        @click="submitInstall()"
      >
        {{ analysis.exists ? '覆盖并安装' : '确认安装插件' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script>
import DependencyConflictResolver from "../plugin/DependencyConflictResolver.vue"
import { notifyRestartStatusChanged } from '@/utils/apply-result'
import { createInitialProgress, finalizeOperationProgress, newOperationId, reasonText } from '@/utils/plugin-operation'

export default {
  components: { DependencyConflictResolver },
  name: 'PluginArchiveImportDialog',
  props: {
    visible: Boolean,
  },
  data: () => ({
    dragging: false,
    uploading: false,
    installing: false,
    error: '',
    analysis: null,
    moduleName: '',
    overwrite: false,
    selectedExtraPackages: [],
    draft: {}, plan: null,
    installResult: null,
    installProgress: null,
    installPollTimer: null,
  }),
  computed: {
    depChangesList() {
      const pc = this.analysis?.dependency_plan?.package_changes || {}
      return [...(pc.added || []), ...(pc.changed || [])]
    },
    targetExists() {
      if (!this.analysis || !this.moduleName) return false
      const list = this.analysis.existing_modules
      if (Array.isArray(list)) return list.includes(this.moduleName)
      return Boolean(this.analysis.exists && this.moduleName === this.analysis.module_name)
    },
    constraints() { return this.analysis?.dependency_error?.details?.constraints || [] },
    canInstall() {
      if (!this.analysis || this.installing) return false
      if (!this.moduleName || !/^[A-Za-z][A-Za-z0-9_]*$/.test(this.moduleName)) return false
      if (this.analysis.builtin_conflict && this.moduleName === this.analysis.module_name) return false
      if (this.targetExists && !this.overwrite) return false
      if (this.analysis.dependency_error && !this.plan) return false
      return true
    },
    installResultText() {
      if (!this.installResult) return ''
      if (this.installResult.rolled_back) {
        return `插件加载失败已自动撤销：${reasonText(this.installResult.reason || '')}`
      }
      if (this.installResult.apply_mode === 'hot_reloaded') {
        return `插件「${this.installResult.module_name}」已安装并热加载生效。`
      }
      return `插件「${this.installResult.module_name}」及依赖已准备就绪，重启 Bot 后生效。`
    },
  },
  watch: {
    moduleName() { this.plan = null },
    selectedExtraPackages() { this.plan = null },
    overwrite() { this.plan = null },
    visible(val) {
      if (!val) this.reset()
    },
  },
  beforeDestroy() {
    this.stopInstallPoll()
  },
  methods: {
    stopInstallPoll() {
      if (this.installPollTimer) {
        clearTimeout(this.installPollTimer)
        this.installPollTimer = null
      }
    },
    scheduleInstallPoll(operationId) {
      this.stopInstallPoll()
      if (!this.installing || this._isDestroyed) return
      this.installPollTimer = setTimeout(async () => {
        if (!this.installing || this._isDestroyed) return
        try {
          const res = await this.getRequest(
            `${this.$root.prefix}/store/operations/${operationId}`,
            {},
            { suppressErrorToast: true }
          )
          const live = res?.data?.progress || res?.data?.result?.progress
          if (live && this.installing) {
            const prev = Number(this.installProgress?.percent || 0)
            this.installProgress = { ...live, percent: Math.max(prev, Number(live.percent || 0)) }
          }
        } catch (err) {
          // 轮询出错不中断主安装请求
        }
        if (this.installing && !this._isDestroyed) this.scheduleInstallPoll(operationId)
      }, 650)
    },
    reset() {
      this.stopInstallPoll()
      this.dragging = false
      this.uploading = false
      this.installing = false
      this.error = ''
      this.analysis = null
      this.moduleName = ''
      this.overwrite = false
      this.selectedExtraPackages = []
      this.draft = {}; this.plan = null
      this.installResult = null
      this.installProgress = null
      if (this.$refs.fileInput) this.$refs.fileInput.value = ''
    },
    close() {
      if (this.uploading || this.installing) return
      this.$emit('update:visible', false)
    },
    triggerPick() {
      if (this.uploading) return
      this.$refs.fileInput?.click()
    },
    onFilePicked(event) {
      const file = event.target.files?.[0]
      if (file) this.analyzeFile(file)
    },
    onDrop(event) {
      this.dragging = false
      const file = event.dataTransfer?.files?.[0]
      if (file) this.analyzeFile(file)
    },
    async analyzeFile(file) {
      this.uploading = true
      this.error = ''
      this.installResult = null
      try {
        const form = new FormData()
        form.append('file', file)
        const res = await this.postRequest(`${this.$root.prefix}/plugin/archive/analyze`, form, {
          suppressErrorToast: true,
        })
        if (!res?.suc) {
          throw new Error(res?.details?.message || reasonText(res?.info) || '分析插件包失败')
        }
        this.analysis = res.data
        this.moduleName = res.data.module_name || ''
        this.overwrite = false
        this.selectedExtraPackages = (res.data.missing_imports || []).map(item => item.suggested_package)
        this.draft = {}; this.plan = null
      } catch (err) {
        this.error = err?.response?.data?.details?.message || err?.message || '上传分析失败'
      } finally {
        this.uploading = false
      }
    },
    async submitInstall(resolution = null) {
      if (this.installing || (!resolution && !this.canInstall)) return
      this.installing = true
      this.error = ''
      const operationId = newOperationId()
      if (!resolution) {
        this.installProgress = createInitialProgress('archive', 'install', '正在准备安装插件包…')
        this.scheduleInstallPoll(operationId)
      }
      try {
        const res = await this.postRequest(
          `${this.$root.prefix}/plugin/archive/${resolution ? 'preview' : 'install'}`,
          {
            upload_id: this.analysis.upload_id,
            module_name: this.moduleName,
            extra_requirements: [...this.selectedExtraPackages],
            resolution: resolution || this.plan?.resolution,
            resolution_revision: this.plan?.resolution_revision,
            overwrite: this.overwrite,
            operation_id: operationId,
          },
          { suppressErrorToast: true }
        )
        if (!res?.suc) {
          const blockers = res?.details?.conflict_blockers
          if (Array.isArray(blockers) && blockers.length) {
            this.plan = null
            this.analysis = { ...this.analysis, conflict_blockers: blockers, dependency_error: { message: res.details.message, details: res.details.issues } }
          }
          throw new Error(res?.details?.message || reasonText(res?.info) || '安装失败')
        }
        if (resolution) {
          this.plan = res.data.resolution_preview
          return
        }
        this.installResult = res.data
        const finalStatus = res.data?.rolled_back ? 'error' : res.data?.apply_mode === 'restart_pending' ? 'pending' : 'success'
        this.installProgress = finalizeOperationProgress(this.installProgress, finalStatus, res.data?.apply_mode)
        notifyRestartStatusChanged()
        this.$emit('installed', res.data)
      } catch (err) {
        this.plan = null
        this.error = err?.response?.data?.details?.message || err?.message || '插件安装失败'
        if (!resolution) this.installProgress = finalizeOperationProgress(this.installProgress, 'error', 'failed')
      } finally {
        this.stopInstallPoll()
        this.installing = false
      }
    },
  },
}
</script>

<style scoped>
.drop-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 180px;
  padding: 28px 20px;
  border: 2px dashed var(--border-color);
  border-radius: 14px;
  background: var(--bg-color);
  color: var(--text-color);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.drop-zone:hover,
.drop-zone.is-dragging {
  border-color: var(--primary-color);
  background: var(--palette-tint);
}

.drop-zone span {
  font-size: 12px;
  color: var(--text-color-secondary);
}

.drop-icon {
  font-size: 36px;
  color: var(--primary-color);
}

.hidden-input {
  display: none;
}

.archive-alert {
  margin-top: 12px;
}

.archive-meta-card {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
  margin-bottom: 12px;
}

.meta-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-top > div {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-desc {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-color-secondary);
}

.meta-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.form-row {
  margin-bottom: 10px;
}

.field-label {
  display: block;
  margin-bottom: 5px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.overwrite-row {
  margin-bottom: 10px;
}

.section-box {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}

.section-box h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--text-color);
}

.section-box.is-warn {
  border-color: var(--el-color-warning);
}

.section-box.is-danger {
  border-color: var(--el-color-danger);
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.req-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
}

.change-list {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px dashed var(--border-color-light);
}

.change-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 0;
  font-size: 12px;
}

.missing-row {
  padding: 4px 0;
}

.missing-note {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.err-text {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--danger-color);
  overflow-wrap: anywhere;
}


.file-preview {
  margin-top: 12px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.file-preview summary {
  cursor: pointer;
}

.sample-file {
  padding: 2px 0 0 12px;
  font-family: Consolas, monospace;
}

.archive-progress-box {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}

.archive-progress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-color);
}

.archive-progress-pct {
  font-variant-numeric: tabular-nums;
  color: var(--text-color-secondary);
}

.archive-steps {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.archive-step {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-color-secondary);
}

.archive-step-dot {
  width: 19px;
  height: 19px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  border: 1.5px solid var(--border-color);
  background: var(--card-bg, var(--bg-color));
}

.archive-step.step-done {
  color: var(--text-color);
}

.archive-step.step-done .archive-step-dot {
  border-color: var(--success-color);
  background: var(--success-color);
  color: #ffffff;
}

.archive-step.step-active {
  color: var(--text-color);
  font-weight: 600;
}

.archive-step.step-active .archive-step-dot {
  border-color: var(--primary-color);
  background: var(--palette-tint);
  color: var(--primary-color);
}

.archive-step.step-warning {
  color: var(--text-color);
}

.archive-step.step-warning .archive-step-dot {
  border-color: var(--warning-color);
  background: var(--warning-color);
  color: #ffffff;
}

.archive-step.step-error {
  color: var(--danger-color);
  font-weight: 600;
}

.archive-step.step-error .archive-step-dot {
  border-color: var(--danger-color);
  background: var(--danger-color);
  color: #ffffff;
}

.archive-step-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.archive-step-text small {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}
</style>
