<template>
  <el-dialog
    :visible.sync="visible"
    :before-close="confirmClose"
    :close-on-click-modal="!saving"
    :close-on-press-escape="!saving"
    :show-close="!saving"
    @closed="handleClosed"
    append-to-body
    class="plugin-settings"
    :width="hasPluginConfigs ? 'min(94vw, 1100px)' : 'min(94vw, 760px)'"
    top="5vh"
  >
    <div slot="title" class="plugin-header">
      <palette-icon name="box" :size="30" />
      <div class="plugin-info">
        <h2 class="plugin-title">
          {{ configTitle || updateData.plugin_name }}
          <span v-if="!configSections" class="plugin-version">v{{ updateData.version }}</span>
        </h2>
        <div v-if="!configSections" class="plugin-meta">
          <span class="plugin-module">{{ updateData.module }}</span>
          <span class="plugin-author" v-if="updateData.author">
            <i class="el-icon-user"></i> {{ updateData.author }}
          </span>
        </div>
      </div>
    </div>

    <!-- 内容区域 -->
    <div class="plugin-content" v-loading="loadingDetails || saving" :element-loading-text="saving ? '正在保存配置，请稍候…' : '正在读取插件配置…'">
      <div :inert="saving || loadingDetails ? '' : null">
      <el-tabs v-if="hasPluginConfigs && !configSections" v-model="activeTab" class="plugin-tabs">
        <el-tab-pane label="基础设置" name="basic" />
        <el-tab-pane :label="`插件配置 · ${configFieldCount} 项`" name="config" />
      </el-tabs>
      <!-- 基础配置区域 -->
      <div v-if="!configSections" v-show="activeTab === 'basic'" class="settings-container">
        <div class="settings-section">
          <div v-if="!hasPluginConfigs" class="section-header">
            <i class="el-icon-setting"></i>
            <h3>基础设置</h3>
          </div>

          <el-form
            :model="updateData"
            :rules="rules"
            ref="form"
            class="settings-form"
          >
            <!-- 第一行设置 -->
            <div class="settings-row">
              <div class="setting-card">
                <div class="setting-icon">
                  <i class="el-icon-switch-button"></i>
                </div>
                <div class="setting-content">
                  <div class="setting-label" title="仅决定加入新群时的初始状态，不改变现有群或私聊的启用状态">新群默认启用</div>
                  <div class="setting-control">
                    <el-switch v-model="updateData.default_status" />
                  </div>
                </div>
              </div>

              <div class="setting-card">
                <div class="setting-icon">
                  <i class="el-icon-user"></i>
                </div>
                <div class="setting-content">
                  <label
                    class="setting-label"
                    for="plugin-superuser-only"
                    title="开启后只有超级用户可以调用，群主和群管理员也不例外。关闭后按插件原有权限判断。"
                  >仅限超级用户</label>
                  <div class="setting-control">
                    <el-switch
                      id="plugin-superuser-only"
                      v-model="updateData.limit_superuser"
                      aria-label="仅限超级用户"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="typeof updateData.ignore_statistics === 'boolean'"
              class="settings-row"
            >
              <div class="setting-card">
                <div class="setting-icon">
                  <i class="el-icon-data-analysis"></i>
                </div>
                <div class="setting-content">
                  <div class="setting-label">调用统计</div>
                  <div class="setting-control">
                    <el-switch
                      v-model="updateData.ignore_statistics"
                      :active-value="false"
                      :inactive-value="true"
                      active-text="开启"
                      inactive-text="关闭"
                    />
                  </div>
                  <div class="setting-description">
                    仅影响后续统计，保留历史记录。
                  </div>
                </div>
              </div>
            </div>

            <!-- 真寻特有设置 -->
            <template v-if="this.$store.state.botType == 'zhenxun'">
              <div class="settings-row">
                <div class="setting-card">
                  <div class="setting-icon">
                    <i class="el-icon-coin"></i>
                  </div>
                  <div class="setting-content">
                    <div class="setting-label">花费金币</div>
                    <div class="setting-control">
                      <neon-input
                        v-model="updateData.cost_gold"
                        placeholder="0"
                        class="neon-input"
                      />
                    </div>
                  </div>
                </div>

                <div class="setting-card">
                  <div class="setting-icon">
                    <i class="el-icon-menu"></i>
                  </div>
                  <div class="setting-content">
                    <div class="setting-label">菜单分类</div>
                    <div class="setting-control">
                      <el-select
                        v-model="updateData.menu_type"
                        placeholder="选择类型"
                        class="neko-select"
                      >
                        <el-option v-for="item in menuTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
                      </el-select>
                    </div>
                  </div>
                </div>
              </div>
            </template>

            <!-- 最后一行设置 -->
            <div class="settings-row">
              <div
                class="setting-card"
                v-if="this.$store.state.botType == 'zhenxun'"
              >
                <div class="setting-icon">
                  <i class="el-icon-lock"></i>
                </div>
                <div class="setting-content">
                  <div class="setting-label">所需群等级</div>
                  <div class="setting-control">
                    <el-select
                      v-model="updateData.level"
                      placeholder="选择等级"
                      class="neko-select"
                    >
                      <el-option v-for="item in levelOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                  </div>
                </div>
              </div>

              <div class="setting-card">
                <div class="setting-icon">
                  <i class="el-icon-remove"></i>
                </div>
                <div class="setting-content">
                  <div class="setting-label">可用范围</div>
                  <div class="setting-control">
                    <el-select
                      :value="updateData.block_type || 'BOTH'"
                      aria-label="可用范围"
                      class="neko-select"
                      @change="updateData.block_type = $event === 'BOTH' ? null : $event"
                    >
                      <el-option v-for="item in blockTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                    <div v-if="updateData.block_type === 'ALL'" class="setting-description">{{ rangeWarning }}</div>
                  </div>
                </div>
              </div>
            </div>
          </el-form>
        </div>
      </div>

      <!-- 插件配置区域 -->
      <div v-if="hasPluginConfigs" v-show="activeTab === 'config'" class="config-panel">
        <el-input v-if="configFieldCount > 6" v-model="configSearch" clearable prefix-icon="el-icon-search" label="搜索配置项或说明" placeholder="搜索配置项或说明" class="config-search" />
        <ConfigGroupEditor v-for="group in configGroups" v-show="groupMatches(group, configSearch)" :key="group.module" :group="group" :hide-title="configGroups.length === 1 && !envFields.length && group.module === updateData.module" :issues="configIssues" :query="fieldQuery(group)" @change="configIssues = []" />
        <section v-if="envFields.length" v-show="envFields.some(envMatches)" class="env-config-section">
          <header class="env-group-heading">
            <div>
              <h3>环境配置</h3>
              <p>{{ envSourceFile || '.env.dev' }} · {{ envFields.length }} 个配置项 · 保存后需重启 Bot 生效</p>
            </div>
            <el-button size="small" :disabled="!canResetEnv" @click="resetEnvDefaults">恢复可选项默认值</el-button>
          </header>
          <template v-for="field in envFields">
            <SchemaField
              v-show="envMatches(field)"
              :key="field.key"
              presentation="settings"
              :value="envValues[field.key]"
              :schema="field.schema"
              :root-schema="field.schema['x-root-schema'] || field.schema"
              :label="envLabel(field)"
              :path="field.key"
              :ui="envFieldUi(field)"
              :query="envFieldQuery(field)"
              :required="Boolean(field.required)"
              :readonly-reason="field.readonly_reason || ''"
              :issues="envIssues"
              @input="setEnvField(field.key, $event)"
            >
              <template #meta>
                <div v-if="field.overridden" class="env-overridden">当前受进程环境变量覆盖，生效值以启动环境为准</div>
                <div v-if="envFieldChanged(field.key)" class="env-changed">未保存修改</div>
              </template>
            </SchemaField>
          </template>
        </section>
        <div v-if="!hasMatchingConfigs" class="config-empty">没有匹配的配置项</div>
      </div>
    </div>
    </div>

    <!-- 底部操作区 -->
    <div slot="footer" class="dialog-footer">
      <div class="action-buttons">
        <button
          v-if="allowUninstall && !configSections && canUninstall"
          class="cancel-button uninstall-button"
          :disabled="saving || loadingDetails"
          @click="requestUninstall"
        >
          <i class="el-icon-delete"></i>
          <span>{{ updateData.management_source === "nonebot_store" ? "前往卸载" : "卸载插件" }}</span>
        </button>
        <span v-else-if="allowUninstall && !configSections && updateData.uninstall_reason">{{ updateData.uninstall_reason }}</span>
        <button class="cancel-button" :disabled="saving" @click="close">
          <i class="el-icon-close"></i>
          <span>取消</span>
        </button>
        <button class="confirm-button" :disabled="saving || loadingDetails" :aria-busy="saving" @click="commit">
          <i :class="saving ? 'el-icon-loading' : 'el-icon-check'"></i>
          <span>{{ saving ? '保存中…' : '保存' }}</span>
        </button>
      </div>
    </div>
  </el-dialog>
</template>

<script>
import ConfigGroupEditor from "@/components/config/ConfigGroupEditor.vue"
import SchemaField from "@/components/config/SchemaField.vue"
import { fieldMatches, validateField } from "@/components/config/schema-utils"
import { changeIssues, collectChanges, groupMatches, markSaved, normalizeGroups, saveSimpleConfig } from "@/components/config/simple-config"
import { apiErrorDetail, apiErrorIssues } from "@/utils/api-error"
import { handleApplyResult } from "@/utils/apply-result"
import { clearDirtyState, setDirtyState } from "@/utils/dirty-state"
import NeonInput from "@/components/ui/NeonInput.vue"
import { checkConfig } from "@/utils/check"
import { rangeOptions, rangeWarning } from "@/utils/plugin-range"

export default {
  name: "NekoPluginDialog",
  props: {
    module: String,
    allowUninstall: { type: Boolean, default: true },
    tab: { type: String, default: "basic" },
    configSections: Array,
    configTitle: String,
  },
  components: {
    ConfigGroupEditor,
    SchemaField,
    "neon-input": NeonInput,
  },
  data() {
    var checkCostGold = (rule, value, callback) => {
      if (!("1" + value)) {
        return callback(new Error("请输入花费金币"))
      }
      if (!checkConfig(value, "int")) {
        return callback(new Error("输入值必须为数字"))
      }
      callback()
    }
    return {
      activeTab: this.configSections ? "config" : this.tab, configSearch:"", configIssues: [], configGroups: [], configRevision: "",
      envFields: [], envValues: {}, originalEnvValues: {}, envRevision: "", envSourceFile: "", envIssues: [],
      visible: false,
      saving: false, loadingDetails: false, disposed: false,
      menuTypeList: [],
      menuTypeOptions: [],
      levelOptions: Array.from({ length: 10 }, (_, i) => ({
        value: i + 1,
        label: `等级 ${i + 1}`,
      })),
      blockTypeOptions: rangeOptions, rangeWarning,
      updateData: {
        plugin_name: "",
        version: 0,
        module: "",
        author: "",
        default_status: false,
        limit_superuser: false,
        cost_gold: 0,
        cmd: 0,
        menu_type: "normal",
        level: 0,
        block_type: null,
      },
      initialData: "",
      dirtySource: `plugin-config-${this._uid}`,
      rules: {
        cost_gold: [{ validator: checkCostGold, trigger: "blur" }],
      },
    }
  },
  mounted() {
    this.getPluginDetail()
    if (!this.configSections) this.getPluginMenuType()
  },
  beforeDestroy() {
    this.disposed = true
    clearDirtyState(this.dirtySource)
  },
  watch: {
    updateData: { deep: true, handler() { setDirtyState(this.dirtySource, this.isDirty()) } },
    configChanges() { setDirtyState(this.dirtySource, this.isDirty()) },
    envValues: { deep: true, handler() { setDirtyState(this.dirtySource, this.isDirty()) } },
  },
  computed: {
    canUninstall() {
      return ["zhenxun_store", "nonebot_store"].includes(
        this.updateData.management_source
      ) && this.updateData.uninstall_supported && !this.updateData.is_builtin
    },
    hasPluginConfigs() { return this.configGroups.length > 0 || this.envFields.length > 0 },
    canResetEnv() {
      return this.envFields.some(field => !field.required && !field.readonly_reason && this.envValues[field.key] !== undefined)
    },
    configChanges() { return collectChanges(this.configGroups) },
    changedEnvFields() {
      const changed = {}
      this.envFields.forEach(({ key, readonly_reason }) => {
        if (!readonly_reason && this.envFieldChanged(key) && this.envValues[key] !== undefined) {
          changed[key] = this.envValues[key]
        }
      })
      return changed
    },
    unsetEnvFields() {
      return Object.keys(this.originalEnvValues)
        .filter(key => !Object.prototype.hasOwnProperty.call(this.envValues, key))
        .map(key => [key])
    },
    hasEnvChanges() { return Object.keys(this.changedEnvFields).length > 0 || this.unsetEnvFields.length > 0 },
    configFieldCount() { return this.configGroups.reduce((sum, group) => sum + group.fields.length, 0) + this.envFields.length },
    hasMatchingConfigs() {
      return this.configGroups.some(group => groupMatches(group, this.configSearch))
        || this.envFields.some(field => this.envMatches(field))
    },
  },
  methods: {
    groupMatches,
    fieldQuery(group) { return groupMatches({ ...group, fields: [] }, this.configSearch) ? "" : this.configSearch },
    envLabel(field) {
      const desc = String(field.schema?.description || "").trim()
      return desc && desc.length <= 30 && !desc.includes("\n") ? desc : field.key
    },
    envFieldUi(field) {
      const desc = String(field.schema?.description || "").trim()
      const label = this.envLabel(field)
      return { description: label === desc ? "" : desc }
    },
    envFieldChanged(key) { return JSON.stringify(this.envValues[key]) !== JSON.stringify(this.originalEnvValues[key]) },
    envFieldQuery(field) {
      const query = this.configSearch.trim().toLowerCase()
      return field.input_names?.some(name => name.toLowerCase().includes(query)) ? "" : this.configSearch
    },
    envMatches(field) {
      return fieldMatches(
        this.envFieldQuery(field),
        `${field.key} ${field.schema?.title || ""} ${field.schema?.description || ""}`,
        field.schema || {},
        this.envValues[field.key],
        field.schema?.["x-root-schema"] || field.schema || {}
      ) || this.envIssues.some(issue => String(issue.path || "").startsWith(field.key))
    },
    setEnvField(key, value) {
      const field = this.envFields.find(item => item.key === key)
      if (!field || field.readonly_reason) return
      if (value === undefined) this.$delete(this.envValues, key)
      else this.$set(this.envValues, key, value)
      this.envIssues = this.envIssues.filter(issue => issue.path !== key && !String(issue.path).startsWith(key + "."))
    },
    resetEnvDefaults() {
      this.envFields.forEach(field => {
        if (!field.required && !field.readonly_reason) this.$delete(this.envValues, field.key)
      })
      this.envIssues = []
    },
    baseChanged() { return Boolean(this.initialData) && JSON.stringify(this.updateData) !== this.initialData },
    isDirty() { return this.baseChanged() || Object.keys(this.configChanges).length > 0 || this.hasEnvChanges },
    async close() {
      if (!(await this.confirmDiscard())) return
      clearDirtyState(this.dirtySource)
      this.$emit("close")
    },
    async requestUninstall() {
      if (!(await this.confirmDiscard())) return
      clearDirtyState(this.dirtySource)
      this.$emit("uninstall", this.updateData)
      this.$emit("close")
    },
    async confirmDiscard() {
      if (this.saving) return false
      if (!this.isDirty()) return true
      try {
        await this.$confirm(
          "插件配置尚未保存，确定放弃修改吗？",
          "关闭配置",
          {
            confirmButtonText: "放弃修改",
            cancelButtonText: "继续编辑",
            type: "warning",
            customClass: "configuration-confirm",
          }
        )
        return true
      } catch (error) {
        return false
      }
    },
    async confirmClose(done) {
      if (await this.confirmDiscard()) {
        clearDirtyState(this.dirtySource)
        done()
      }
    },
    handleClosed() {
      clearDirtyState(this.dirtySource)
      this.$emit("close")
    },
    getPluginDetail() {
      this.visible = true
      this.loadingDetails = true
      this.getRequest(`${this.$root.prefix}/plugin/get_plugin`, {
        module: this.module,
      }).then((resp) => {
        if (this.disposed) return
        if (resp.suc && !resp.warning) {
          const {
            config_groups: groups,
            config_revision: revision,
            env_fields: envFields,
            env_revision: envRevision,
            env_source_file: envSourceFile,
            ...plugin
          } = resp.data
          if (!plugin.status && !plugin.block_type) plugin.block_type = "ALL"
          this.updateData = plugin
          this.initialData = JSON.stringify(plugin)
          this.configGroups = normalizeGroups(groups)
          this.configRevision = revision
          if (this.configSections) {
            this.configGroups = this.configGroups
              .filter(group => group.module === this.module)
              .map(group => ({ ...group, fields: group.fields.filter(field => this.configSections.includes(field.ui?.section)) }))
              .filter(group => group.fields.length)
            if (!this.configGroups.length) {
              this.$message.warning("未找到对应配置项，请检查插件是否已加载或更新本体。")
              this.$emit("close")
            }
            return
          }
          this.envFields = envFields || []
          this.envRevision = envRevision || ""
          this.envSourceFile = envSourceFile || ""
          this.envValues = Object.fromEntries(
            this.envFields
              .filter(field => field.configured)
              .map(field => [field.key, field.value])
          )
          this.originalEnvValues = JSON.parse(JSON.stringify(this.envValues))
          this.envIssues = []
          clearDirtyState(this.dirtySource)
          this.visible = true
        } else {
          this.$message.warning(resp.warning || resp.info)
          this.$emit("close")
        }
      }).catch(() => {
        if (!this.disposed) this.$emit("close")
      }).finally(() => { if (!this.disposed) this.loadingDetails = false })
    },
    getPluginMenuType() {
      this.getRequest(`${this.$root.prefix}/plugin/get_plugin_menu_type`).then(
        (resp) => {
          if (this.disposed) return
          if (resp.suc) {
            if (resp.warning) {
              this.$message.warning(resp.warning)
            } else {
              this.menuTypeList = resp.data
              this.menuTypeOptions = resp.data.map((item) => ({
                value: item,
                label: item,
                icon: this.getMenuTypeIcon(item),
              }))
            }
          } else {
            this.$message.error(resp.info)
          }
        }
      )
    },
    getMenuTypeIcon(type) {
      const icons = {
        normal: "menu-normal",
        group: "menu-group",
        private: "menu-private",
        admin: "menu-admin",
      }
      return icons[type] || "menu-default"
    },
    validateForm() {
      return new Promise(resolve => this.$refs.form.validate(valid => resolve(valid)))
    },
    focusConfigIssue() {
      this.activeTab = "config"
      this.configSearch = ""
      this.$nextTick(() => this.$el.querySelector(".field-error")?.scrollIntoView({ block: "center" }))
    },
    async commit() {
      if (this.saving || this.loadingDetails || this.disposed) return
      this.saving = true
      try { await this.saveChanges() }
      finally { if (!this.disposed) this.saving = false }
    },
    async saveChanges() {
      const changes = this.configChanges
      const changedEnv = this.changedEnvFields
      const unsetEnv = this.unsetEnvFields
      const hasConfigChanges = Object.keys(changes).length > 0
      const hasEnvChanges = Object.keys(changedEnv).length > 0 || unsetEnv.length > 0
      const baseChanged = this.baseChanged()
      if (!baseChanged && !hasConfigChanges && !hasEnvChanges) {
        clearDirtyState(this.dirtySource)
        this.$emit("close")
        return
      }
      this.configIssues = changeIssues(this.configGroups, changes)
      this.envIssues = this.envFields
        .filter(field => !field.readonly_reason && this.envFieldChanged(field.key))
        .flatMap(field => validateField(this.envValues[field.key], field.schema || {}, field.schema?.["x-root-schema"] || field.schema || {}, field.key, field.required))
      if (this.configIssues.length || this.envIssues.length) {
        this.focusConfigIssue()
        return this.$message.warning("请修正配置项中的错误")
      }
      if (baseChanged && !(await this.validateForm())) {
        this.activeTab = "basic"
        return
      }
      let configResponse = null
      let envResponse = null
      let baseResponse = null
      let currentStage = "simple"
      try {
        if (hasConfigChanges) {
          currentStage = "simple"
          configResponse = await saveSimpleConfig(this, this.configRevision, changes)
          if (configResponse.data?.apply_mode === "failed") {
            await handleApplyResult(this, configResponse)
            return
          }
          this.configRevision = configResponse.data.revision
          markSaved(this.configGroups, changes)
        }
        if (hasEnvChanges) {
          currentStage = "env"
          envResponse = await this.putRequest(`${this.$root.prefix}/system/configuration/files/env`, {
            expected_revision: this.envRevision,
            fields: changedEnv,
            unset_fields: unsetEnv,
          }, { suppressErrorToast: true })
          if (!envResponse.suc) throw new Error(envResponse.info)
          if (envResponse.data?.apply_mode === "failed") {
            await handleApplyResult(this, envResponse)
            return
          }
          this.envRevision = envResponse.data.revision
          this.originalEnvValues = JSON.parse(JSON.stringify(this.envValues))
          this.envIssues = []
        }
        if (baseChanged) {
          currentStage = "base"
          const initial = JSON.parse(this.initialData)
          const fields = ["default_status", "limit_superuser", "level", "cost_gold", "menu_type", "block_type", "ignore_statistics"]
          const data = initial.detail_revision
            ? { module: initial.module, expected_detail_revision: initial.detail_revision }
            : { ...this.updateData, expected_revision: initial.policy_revision }
          if (initial.detail_revision) {
            for (const field of fields) {
              if (this.updateData[field] !== initial[field]) data[field] = this.updateData[field]
            }
          }
          baseResponse = await this.postRequest(`${this.$root.prefix}/plugin/update_plugin`, data, { suppressErrorToast: true })
          if (!baseResponse.suc || baseResponse.warning) throw new Error(baseResponse.warning || baseResponse.info)
          this.initialData = JSON.stringify(this.updateData)
        }
      } catch (error) {
        const issues = currentStage === "env" && Array.isArray(envResponse?.details?.issues)
          ? envResponse.details.issues : apiErrorIssues(error)
        if (currentStage === "env") this.envIssues = issues
        else this.configIssues = issues
        const savedAny = Boolean(configResponse?.suc || envResponse?.suc)
        const prefix = savedAny ? "部分配置已保存，其余项保存失败：" : ""
        this.$message.error(prefix + apiErrorDetail(error, "保存失败"))
        if (issues.length) this.focusConfigIssue()
        return
      }
      clearDirtyState(this.dirtySource)
      if (baseResponse?.data?.publication_pending) {
        this.$message.warning(baseResponse.info)
        if (!envResponse && !configResponse) return this.$emit("close", true)
      }
      const primaryResponse = [envResponse, configResponse, baseResponse].find(resp => resp?.data?.restart_required)
        || envResponse || configResponse || baseResponse
      await handleApplyResult(this, primaryResponse, {
        restartPrompt: "插件配置已保存，需要重启后生效。",
        returnRoute: this.$route.path,
      })
      this.$emit("close", true)
    },
  },
}
</script>

<style scoped>
.plugin-settings ::v-deep .el-dialog__body { padding:12px 18px; }
.plugin-header, .plugin-meta, .setting-card, .section-header, .action-buttons { display:flex; align-items:center; gap:10px; }
.plugin-header { --wash:var(--gold); }
.plugin-info { min-width:0; overflow-wrap:anywhere; }
.plugin-title { font-size:18px; font-weight:700; line-height:1.4; text-wrap:balance; }
.plugin-meta, .plugin-version, .setting-description { font-size:12px; color:var(--text-color-secondary); font-weight:400; }
.plugin-meta { flex-wrap:wrap; gap:4px 12px; }
.plugin-content { min-height:80px; container:settings / inline-size; }
.section-header { padding:4px 0; font-weight:650; }
.settings-row { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr)); gap:0 24px; }
.setting-card { border-bottom:1px solid var(--border-color-light); padding-block:12px; }
.setting-content { flex:1; min-width:0; }
.setting-icon { display:grid; place-items:center; width:32px; height:32px; color:var(--primary-color); background:var(--palette-tint); border-radius:11px; }
.setting-label { color:var(--text-color); margin-bottom:5px; font-weight:600; }
label.setting-label { display:block; cursor:pointer; }
.setting-control ::v-deep .el-form-item { margin-bottom:0; }
.setting-control ::v-deep .el-form-item__error { position:static; }
.setting-control ::v-deep .el-select { width:100%; }
.action-buttons { flex-wrap:wrap; justify-content:flex-end; }
.action-buttons > span { font-size:12px; color:var(--text-color-secondary); text-align:left; margin-right:auto; }
.action-buttons button { padding:8px 14px; border:1px solid var(--border-color); border-radius:11px; }
.action-buttons .uninstall-button { margin-right:auto; color:var(--danger-color); }
.action-buttons .confirm-button { background:var(--palette-stamp); border-color:var(--palette-stamp); color:var(--palette-on-stamp); }
.action-buttons button:disabled { opacity:.6; cursor:wait; }
.plugin-tabs ::v-deep .el-tabs__header { margin-bottom:16px; }
.config-panel { display:flex; flex-direction:column; gap:24px; min-width:0; }
.config-search { max-width:420px; }
.env-config-section { min-width:0; }
.env-group-heading { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding-bottom:12px; border-bottom:1px solid var(--border-color-light); }
.env-group-heading > div { min-width:0; }
.env-group-heading h3 { margin:0; font-size:17px; }
.env-group-heading p { margin:4px 0 0; color:var(--text-color-secondary); font-size:12px; overflow-wrap:anywhere; }
.env-changed { margin-top:8px; font-size:11px; color:var(--primary-color); }
.env-overridden { margin-top:6px; font-size:11px; color:var(--warning-color, #b7791f); }
.config-empty { padding:40px 0; color:var(--text-color-secondary); text-align:center; font-size:13px; }
@media(max-width:380px) {
  .plugin-header { gap:6px; }
  .plugin-title { font-size:16px; }
}
@media(max-width:699px), (pointer:coarse) {
  .action-buttons { gap:5px; }
  .action-buttons button { padding:6px 10px; min-height:44px; }
}
@container settings (max-width:560px) {
  .setting-content:has(.el-switch) { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; }
  .setting-label { margin:0; }
}
</style>
