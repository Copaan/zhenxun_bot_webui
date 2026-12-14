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
    :width="configGroups.length ? 'min(94vw, 1100px)' : 'min(94vw, 760px)'"
    top="5vh"
  >
    <div slot="title" class="plugin-header">
      <palette-icon name="box" :size="30" />
      <div class="plugin-info">
        <h2 class="plugin-title">
          {{ updateData.plugin_name }}
          <span class="plugin-version">v{{ updateData.version }}</span>
        </h2>
        <div class="plugin-meta">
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
      <el-tabs v-if="configGroups.length" v-model="activeTab" class="plugin-tabs">
        <el-tab-pane label="基础设置" name="basic" />
        <el-tab-pane :label="`插件配置 · ${configFieldCount} 项`" name="config" />
      </el-tabs>
      <!-- 基础配置区域 -->
      <div v-show="activeTab === 'basic'" class="settings-container">
        <div class="settings-section">
          <div v-if="!configGroups.length" class="section-header">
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
                  <div class="setting-label" title="开启后超级用户同样受全局、群聊和私聊开关限制；关闭时只受账号禁用限制">限制超级用户</div>
                  <div class="setting-control">
                    <el-switch v-model="updateData.limit_superuser" />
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
                  <div class="setting-label">禁用类型</div>
                  <div class="setting-control">
                    <el-select
                      v-model="updateData.block_type"
                      placeholder="选择类型"
                      class="neko-select"
                      clearable
                    >
                      <el-option v-for="item in blockTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                  </div>
                </div>
              </div>
            </div>
          </el-form>
        </div>
      </div>

      <!-- 插件配置区域 -->
      <div v-if="configGroups.length" v-show="activeTab === 'config'" class="config-panel">
        <el-input v-if="configFieldCount > 6" v-model="configSearch" clearable prefix-icon="el-icon-search" placeholder="搜索配置项或说明" class="config-search" />
        <ConfigGroupEditor v-for="group in configGroups" v-show="groupMatches(group, configSearch)" :key="group.module" :group="group" :hide-title="configGroups.length === 1 && group.module === updateData.module" :issues="configIssues" :query="fieldQuery(group)" @change="configIssues = []" />
        <div v-if="!configGroups.some(group => groupMatches(group, configSearch))" class="config-empty">没有匹配的配置项</div>
      </div>
    </div>
    </div>

    <!-- 底部操作区 -->
    <div slot="footer" class="dialog-footer">
      <div class="action-buttons">
        <button
          v-if="canUninstall"
          class="cancel-button uninstall-button"
          :disabled="saving || loadingDetails"
          @click="requestUninstall"
        >
          <i class="el-icon-delete"></i>
          <span>{{ updateData.management_source === "nonebot_store" ? "前往卸载" : "卸载插件" }}</span>
        </button>
        <span v-else-if="updateData.uninstall_reason">{{ updateData.uninstall_reason }}</span>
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
import { changeIssues, collectChanges, groupMatches, markSaved, normalizeGroups, saveSimpleConfig } from "@/components/config/simple-config"
import { apiErrorDetail, apiErrorIssues } from "@/utils/api-error"
import { handleApplyResult } from "@/utils/apply-result"
import { clearDirtyState, setDirtyState } from "@/utils/dirty-state"
import NeonInput from "@/components/ui/NeonInput.vue"
import { checkConfig } from "@/utils/check"

export default {
  name: "NekoPluginDialog",
  props: {
    module: String,
    tab: { type: String, default: "basic" },
  },
  components: {
    ConfigGroupEditor,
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
      activeTab: this.tab, configSearch:"", configIssues: [], configGroups: [], configRevision: "",
      visible: false,
      saving: false, loadingDetails: false, disposed: false,
      menuTypeList: [],
      menuTypeOptions: [],
      levelOptions: Array.from({ length: 10 }, (_, i) => ({
        value: i + 1,
        label: `等级 ${i + 1}`,
      })),
      blockTypeOptions: [
        { value: "ALL", label: "全部" },
        { value: "GROUP", label: "群聊" },
        { value: "PRIVATE", label: "私聊" },
      ],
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
    this.getPluginMenuType()
  },
  beforeDestroy() {
    this.disposed = true
    clearDirtyState(this.dirtySource)
  },
  watch: {
    updateData: { deep: true, handler() { setDirtyState(this.dirtySource, this.isDirty()) } },
    configChanges() { setDirtyState(this.dirtySource, this.isDirty()) },
  },
  computed: {
    canUninstall() {
      return ["zhenxun_store", "nonebot_store"].includes(
        this.updateData.management_source
      ) && this.updateData.uninstall_supported && !this.updateData.is_builtin
    },
    configChanges() { return collectChanges(this.configGroups) },
    configFieldCount() { return this.configGroups.reduce((sum, group) => sum + group.fields.length, 0) },
  },
  methods: {
    groupMatches,
    fieldQuery(group) { return groupMatches({ ...group, fields: [] }, this.configSearch) ? "" : this.configSearch },
    baseChanged() { return Boolean(this.initialData) && JSON.stringify(this.updateData) !== this.initialData },
    isDirty() { return this.baseChanged() || Object.keys(this.configChanges).length > 0 },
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
          const { config_groups: groups, config_revision: revision, ...plugin } = resp.data
          this.updateData = plugin
          this.initialData = JSON.stringify(plugin)
          this.configGroups = normalizeGroups(groups)
          this.configRevision = revision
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
      const baseChanged = this.baseChanged()
      if (!baseChanged && !Object.keys(changes).length) {
        clearDirtyState(this.dirtySource)
        this.$emit("close")
        return
      }
      this.configIssues = changeIssues(this.configGroups, changes)
      if (this.configIssues.length) {
        this.focusConfigIssue()
        return this.$message.warning("请修正配置项中的错误")
      }
      if (baseChanged && !(await this.validateForm())) {
        this.activeTab = "basic"
        return
      }
      let configResponse = null
      let baseResponse = null
      try {
        if (Object.keys(changes).length) {
          configResponse = await saveSimpleConfig(this, this.configRevision, changes)
          if (configResponse.data?.apply_mode === "failed") {
            await handleApplyResult(this, configResponse)
            return
          }
          this.configRevision = configResponse.data.revision
          markSaved(this.configGroups, changes)
        }
        if (baseChanged) {
          const data = JSON.parse(JSON.stringify(this.updateData))
          data.expected_revision = data.policy_revision
          data.block_type = data.block_type || null
          baseResponse = await this.postRequest(`${this.$root.prefix}/plugin/update_plugin`, data)
          if (!baseResponse.suc || baseResponse.warning) throw new Error(baseResponse.warning || baseResponse.info)
          this.initialData = JSON.stringify(this.updateData)
        }
      } catch (error) {
        this.configIssues = apiErrorIssues(error)
        const prefix = configResponse ? "插件配置已保存，但基础设置保存失败：" : ""
        this.$message.error(prefix + apiErrorDetail(error, "保存失败"))
        if (this.configIssues.length) this.focusConfigIssue()
        return
      }
      clearDirtyState(this.dirtySource)
      await handleApplyResult(this, configResponse || baseResponse, {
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
.plugin-title { font-size:18px; font-weight:700; }
.plugin-meta, .plugin-version, .setting-description { font-size:12px; color:var(--text-color-secondary); font-weight:400; }
.plugin-meta { flex-wrap:wrap; gap:4px 12px; }
.plugin-content { min-height:80px; container:settings / inline-size; }
.section-header { padding:4px 0; font-weight:650; }
.settings-row { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr)); gap:0 24px; }
.setting-card { border-bottom:1px solid var(--border-color-light); padding-block:12px; }
.setting-content { flex:1; min-width:0; }
.setting-icon { display:grid; place-items:center; width:32px; height:32px; color:var(--primary-color); background:var(--palette-tint); border-radius:11px; }
.setting-label { color:var(--text-color); margin-bottom:5px; font-weight:600; }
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
.config-empty { padding:40px 0; color:var(--text-color-secondary); text-align:center; font-size:13px; }
@media(max-width:699px), (pointer:coarse) {
  .action-buttons { gap:5px; }
  .action-buttons button { padding:6px 10px; min-height:44px; }
}
@container settings (max-width:560px) {
  .setting-content:has(.el-switch) { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; }
  .setting-label { margin:0; }
}
</style>
