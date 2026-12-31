<template>
  <DependencyManage v-if="isDependencySection" />
  <div v-else class="zx-page plugin-page" :class="{ 'has-selection': selectedPluginModules.length > 0 }">
    <header class="zx-page-header">
      <h1><palette-icon name="box" :size="28" />已安装插件</h1>
      <div class="zx-page-actions">
        <el-button size="small" type="primary" icon="el-icon-upload2" @click="showArchiveImportDialog = true">导入插件包</el-button>
        <el-button size="small" icon="el-icon-box" @click="openDependencyPage">依赖管理</el-button>
      </div>
    </header>

    <section v-if="pluginCount.paused_plugins && pluginCount.paused_plugins.length" class="zx-panel paused-plugins">
      <strong>因依赖冲突暂停加载</strong>
      <div v-for="name in pluginCount.paused_plugins" :key="name">
        <code>{{ name }}</code>
        <el-button type="text" @click="resumePlugin = name">预演恢复加载</el-button>
      </div>
    </section>
    <ManualDependencyDialog v-if="resumePlugin" :visible="true" :resume-plugin="resumePlugin" @update:visible="resumePlugin = ''" @changed="getPluginCount" />

    <section class="zx-panel plugin-toolbar" :class="{ expanded: filtersOpen }">
      <div class="type-search">
        <el-input v-model="pluginSearch" clearable prefix-icon="el-icon-search" size="small" label="搜索名称、模块或作者" placeholder="名称 / 模块 / 作者" />
        <el-button size="small" class="toggle-filters" icon="el-icon-s-operation" :aria-expanded="String(filtersOpen)" @click="filtersOpen = !filtersOpen">筛选</el-button>
        <div class="active-filter">
          <span>{{ filterName }}</span>
          <button v-if="pluginSearch || searchMenuType" type="button" @click="resetSearch">清除筛选</button>
        </div>
        <el-radio-group aria-label="插件权限分类" v-model="activeBtn" size="small" class="type-tabs" @change="clickPluginType">
          <el-radio-button v-for="type in pluginTypes" :key="type.value" :label="type.value">
            {{ type.label }}<span class="type-count">{{ pluginCount[type.countKey] ?? "—" }}</span>
          </el-radio-button>
        </el-radio-group>
      </div>

      <div class="menu-row">
        <el-select :placeholder="menuError ? '分类加载失败' : '全部菜单分类'" v-model="searchMenuType" size="small" clearable filterable aria-label="菜单分类">
          <el-option label="全部菜单分类" value="" />
          <el-option v-for="tag in sortedMenuTypeList" :key="tag" :label="tag" :value="tag" />
        </el-select>
        <div class="menu-actions">
          <el-button size="mini" icon="el-icon-plus" @click="showAddDialogFlag = true">新增分类</el-button>
          <el-button size="mini" icon="el-icon-setting" aria-label="管理分类" @click="manageTypesDialogVisible = true">管理分类</el-button>
        </div>
      </div>
    </section>

    <transition name="el-fade-in-linear">
      <section v-if="selectedPluginModules.length > 0" class="zx-panel bulk-actions">
        <span class="bulk-count" aria-live="polite"><i class="el-icon-circle-check"></i>已选 {{ selectedPluginModules.length }} 项</span>
        <el-button v-if="rangeSupported" size="mini" type="success" plain icon="el-icon-open" @click="bulkToggleSwitch(true)">启用</el-button>
        <el-button v-if="rangeSupported" size="mini" type="danger" plain icon="el-icon-turn-off" @click="bulkToggleSwitch(false)">禁用</el-button>
        <el-select v-model="targetMenuTypeBulk" size="mini" placeholder="选择菜单分类" class="bulk-select" aria-label="批量设置菜单分类" clearable>
          <el-option v-for="item in sortedMenuTypeList" :key="item" :label="item" :value="item" />
        </el-select>
        <el-button size="mini" type="primary" :disabled="!targetMenuTypeBulk" @click="bulkUpdateMenuType">应用分类</el-button>
        <el-button size="mini" class="bulk-cancel" @click="cancelSelection">取消选择</el-button>
      </section>
    </transition>

    <section class="zx-panel plugin-list-panel">
      <PluginListTemplate
        ref="pluginListRef"
        :pluginType="activeBtn"
        :menuType="searchMenuType"
        :keyword="pluginSearch"
        :exact-module="pluginSearch === locatedModule ? locatedModule : ''"
        :key="pltKey"
        @update:selection="handleSelectionUpdate"
        @clear="resetSearch"
      />
    </section>

    <el-dialog title="管理菜单分类" :visible.sync="manageTypesDialogVisible" width="420px" append-to-body custom-class="plugin-type-dialog">
      <el-alert v-if="menuError" title="菜单分类加载失败" type="error" :closable="false" show-icon>
        {{ menuError }}
        <el-button size="small" :loading="menuLoading" @click="getPluginMenuType">重试</el-button>
      </el-alert>
      <p v-else-if="menuLoading" role="status">正在加载分类…</p>
      <el-empty v-else-if="!sortedMenuTypeList.length" description="暂无菜单分类" :image="menuIcon" :image-size="44" role="status" />
      <ul v-else class="type-list">
        <li v-for="type in sortedMenuTypeList" :key="type">
          <span>{{ type }}</span>
          <el-button type="text" size="mini" icon="el-icon-edit" :aria-label="`重命名分类：${type}`" @click="startRenameType(type)">重命名</el-button>
        </li>
      </ul>
      <span slot="footer"><el-button size="small" @click="manageTypesDialogVisible = false">关闭</el-button></span>
    </el-dialog>

    <el-dialog title="新增菜单分类" :visible.sync="showAddDialogFlag" width="420px" append-to-body custom-class="plugin-type-dialog">
      <el-input label="新分类名称" v-model="newMenuTypeName" placeholder="请输入新的菜单分类名称" maxlength="20" show-word-limit @keyup.enter.native="addNewMenuType" />
      <p class="dialog-hint">新分类需要通过批量“应用分类”分配给插件后才会保存。</p>
      <span slot="footer">
        <el-button size="small" @click="showAddDialogFlag = false">取消</el-button>
        <el-button size="small" type="primary" @click="addNewMenuType">添加</el-button>
      </span>
    </el-dialog>

    <el-dialog title="重命名菜单分类" :visible.sync="showRenameDialogFlag" width="420px" append-to-body custom-class="plugin-type-dialog rename-type-dialog">
      <el-input label="重命名后的分类名称" v-model="renameMenuTypeName" placeholder="请输入新的菜单分类名称" maxlength="20" show-word-limit @keyup.enter.native="triggerRenameType" />
      <span slot="footer">
        <el-button size="small" @click="showRenameDialogFlag = false">取消</el-button>
        <el-button size="small" type="primary" @click="triggerRenameType">确定</el-button>
      </span>
    </el-dialog>

    <PluginArchiveImportDialog :visible.sync="showArchiveImportDialog" @installed="onArchiveInstalled" />
  </div>
</template>

<script>
import { paletteAsset } from "@/utils/workspaces"
import { apiErrorDetail } from "@/utils/api-error"
import PluginListTemplate from "@/components/plugin/PluginListTemplate.vue"
import DependencyManage from "@/components/plugin/DependencyManage.vue"
import ManualDependencyDialog from "@/components/plugin/ManualDependencyDialog.vue"
import PluginArchiveImportDialog from "@/components/plugin/PluginArchiveImportDialog.vue"

export default {
  name: "PluginList",
  inject: { extensionHost: { default: null } },
  components: {
    PluginListTemplate,
    DependencyManage,
    PluginArchiveImportDialog,
    ManualDependencyDialog,
  },
  data() {
    const { module, type } = this.$route.query
    const tab = { NORMAL: "NORMAL", ADMIN: "ADMIN", ADMIN_SUPER: "ADMIN", SUPERUSER: "SUPERUSER", DEPENDANT: "HIDDEN" }[type]
    const locatedModule = typeof tab === "string" && typeof module === "string" ? module : ""
    return {
      pluginTypes: [
        { value: "NORMAL", label: "普通插件", countKey: "normal" },
        { value: "ADMIN", label: "管理员插件", countKey: "admin" },
        { value: "SUPERUSER", label: "超级用户插件", countKey: "superuser" },
        { value: "HIDDEN", label: "其他插件", countKey: "other" },
      ],
      pluginCount: {},
      activeBtn: locatedModule ? tab : "NORMAL",
      pltKey: 0,
      menuTypeList: [], menuIcon: paletteAsset("records.svg"), menuLoading: false, menuError: "",
      searchMenuType: null, pluginSearch: locatedModule, locatedModule, filtersOpen: false,
      selectedPluginModules: [],
      rangeSupported: false,
      targetMenuTypeBulk: null,
      manageTypesDialogVisible: false,
      showAddDialogFlag: false,
      showRenameDialogFlag: false,
      newMenuTypeName: "",
      renameMenuTypeName: "",
      oldRenameMenuTypeName: "",
      showArchiveImportDialog: false,
      resumePlugin: "",
    }
  },
  computed: {
    isDependencySection() {
      return this.$route.query.section === "dependencies"
    },
    filterName() {
      const type = this.pluginTypes.find(item => item.value === this.activeBtn)
      return [type.label, this.searchMenuType].filter(Boolean).join(" · ")
    },
    sortedMenuTypeList() {
      return [...this.menuTypeList].sort((a, b) => a.localeCompare(b))
    },
  },
  mounted() {
    if (!this.isDependencySection) {
      this.getPluginCount()
      this.getPluginMenuType()
    }
  },
  watch: {
    pluginSearch() { this.locatedModule = "" },
    isDependencySection(isDep) {
      if (!isDep) {
        this.getPluginCount()
        this.getPluginMenuType()
      }
    },
  },
  methods: {
    resetSearch() {
      this.pluginSearch = ""
      this.searchMenuType = null
    },
    openDependencyPage() {
      this.$router.push({ path: "/plugin", query: { section: "dependencies" } }, () => {}, () => {})
    },
    onArchiveInstalled() {
      this.getPluginCount()
      this.pltKey++
    },
    clickPluginType(pluginType) {
      this.cancelSelection()
      this.activeBtn = pluginType
      this.searchMenuType = null
      this.pltKey++
    },
    getPluginCount() {
      this.getRequest(`${this.$root.prefix}/plugin/get_plugin_count`)
        .then((resp) => {
          if (!resp) {
            this.$message.error("获取插件数量失败：无效的响应")
            return
          }
          if (resp.suc) {
            if (resp.warning) {
              this.$message.warning(resp.warning)
            } else {
              this.pluginCount = resp.data
            }
          } else {
            this.$message.error(resp.info || "获取插件数量失败")
          }
        })
        .catch((error) => {
          this.$message.error("请求插件数量失败: " + error)
        })
    },
    async getPluginMenuType() {
      if (this.menuLoading) return
      this.menuLoading = true
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin/get_plugin_menu_type`, null, { suppressErrorToast: true })
        if (!resp?.suc || resp.warning) throw new Error(resp?.warning || resp?.info)
        this.menuTypeList = Array.isArray(resp.data) ? resp.data.filter(Boolean) : []
        this.menuError = ""
      } catch (error) {
        this.menuError = apiErrorDetail(error, "请检查服务状态。")
      } finally { this.menuLoading = false }
    },
    handleSelectionUpdate(selectedModules, rangeSupported = false) {
      this.rangeSupported = rangeSupported
      this.selectedPluginModules = selectedModules || []
    },

    cancelSelection() {
      this.selectedPluginModules = []
      this.$refs.pluginListRef?.clearSelection()
    },

    async bulkUpdate(fields, actionText) {
      if (this.selectedPluginModules.length === 0) return false
      const loading = this.getLoading(".bulk-actions")
      try {
        const resp = await this.putRequest(`${this.$root.prefix}/plugin/plugins/batch_update`, {
          updates: this.selectedPluginModules.map((module) => ({ module, ...fields })),
        })
        if (!resp.suc) {
          this.$message.error(resp.info || `${actionText}失败`)
          return false
        }
        if (resp.warning) {
          this.$message.warning(resp.warning)
          return false
        }
        const result = resp.data
        const errors = result.errors || []
        this.extensionHost?.refresh()
        if (!result.success) {
          this.$message.error(`${actionText}失败` + (errors.length ? `: ${errors.map((e) => `${e.module}(${e.error})`).join(", ")}` : ""))
          return false
        }
        this.$message.success(`${actionText}成功，共 ${result.updated_count} 个插件`)
        errors.forEach((err) => this.$message.warning(`插件 ${err.module}: ${err.error}`))
        this.cancelSelection()
        this.pltKey++
        return true
      } catch (error) {
        this.$message.error(`${actionText}失败: ${error.message || error}`)
        return false
      } finally {
        loading.close()
      }
    },

    bulkToggleSwitch(enable) {
      return this.$refs.pluginListRef.bulkToggleSwitch(enable)
    },

    async bulkUpdateMenuType() {
      if (!this.targetMenuTypeBulk) {
        this.$message.warning("请先在上方选择目标菜单类型")
        return
      }
      if (await this.bulkUpdate({ menu_type: this.targetMenuTypeBulk }, "批量修改菜单类型")) {
        this.targetMenuTypeBulk = null
      }
    },

    addNewMenuType() {
      const newType = this.newMenuTypeName.trim()
      if (!newType) {
        this.$message.warning("菜单类型名称不能为空")
        return
      }
      const exists = this.menuTypeList.some(
        (type) => type.toLowerCase() === newType.toLowerCase()
      )
      if (exists) {
        this.$message.warning(`菜单类型 "${newType}" 已存在`)
      } else {
        this.menuTypeList.push(newType)
        this.$message.success(
          `菜单类型 "${newType}" 已临时添加，通过批量“应用分类”分配给插件后才会保存`
        )
        this.newMenuTypeName = ""
      }
      this.showAddDialogFlag = false
    },
    startRenameType(type) {
      this.showRenameDialogFlag = true
      this.oldRenameMenuTypeName = type
      this.renameMenuTypeName = type
    },
    triggerRenameType() {
      const newName = (this.renameMenuTypeName || "").trim()
      if (!newName) {
        this.$message.warning("菜单类型名称不能为空")
        return
      }
      if (newName === this.oldRenameMenuTypeName) {
        this.$message.info("名称未改变")
        return
      }

      const exists = this.menuTypeList.some(
        (type) =>
          type.toLowerCase() === newName.toLowerCase() &&
          type.toLowerCase() !== this.oldRenameMenuTypeName.toLowerCase()
      )
      if (exists) {
        this.$message.warning(`菜单类型名称 "${newName}" 已存在`)
        return
      }

      const loading = this.getLoading(".rename-type-dialog")
      this.putRequest(`${this.$root.prefix}/plugin/menu_type/rename`, {
        old_name: this.oldRenameMenuTypeName,
        new_name: newName,
      })
        .then((resp) => {
          loading.close()
          if (!resp) {
            this.$message.error("重命名失败：无效的响应")
            return
          }
          if (resp.suc) {
            this.$message.success(resp.info || "重命名成功！")
            const index = this.menuTypeList.findIndex(
              (type) => type === this.oldRenameMenuTypeName
            )
            if (index !== -1) {
              this.menuTypeList.splice(index, 1, newName)
            }
            if (this.searchMenuType === this.oldRenameMenuTypeName) {
              this.searchMenuType = newName
            }
            this.cancelSelection()
            this.pltKey++
            this.manageTypesDialogVisible = false
            this.showRenameDialogFlag = false
          } else {
            this.$message.error(resp.info || "重命名失败")
          }
        })
        .catch((error) => {
          loading.close()
          this.$message.error(`请求失败: ${error}`)
        })
    },

  },
}
</script>

<style scoped>
.paused-plugins { padding: 14px 18px; margin-bottom: 14px; }
.paused-plugins > div { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; overflow-wrap: anywhere; }
.paused-plugins .el-button { min-height: 44px; }

.plugin-page {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.plugin-page h1 { display:flex; align-items:center; gap:10px; }
.plugin-toolbar,.type-search,.menu-row,.type-tabs,.active-filter { display:flex; align-items:center; gap:12px; }
.plugin-toolbar { flex-direction:column; padding:14px 16px; }
.type-search,.menu-row { justify-content:space-between; width:100%; }
.type-search .el-input { flex:1; max-width:360px; min-width:150px; order:1; }
.toggle-filters,.active-filter { display:none; }
.type-tabs { flex-wrap:wrap; gap:0; }
.type-count { margin-left:6px; font-size:.8125rem; font-variant-numeric:tabular-nums; }
.menu-row .el-select { min-width:0; width:210px; }
@container workspace (min-width:1320px) {
  .plugin-toolbar { flex-direction:row; }
  .type-search { flex:1; min-width:0; }
  .menu-row { width:auto; }
  .menu-row .el-select { width:168px; }
}
.menu-actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}

.menu-actions .el-button + .el-button,
.bulk-actions .el-button + .el-button {
  margin-left: 0;
}

.bulk-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-color: var(--primary-color-light-5);
  background: var(--primary-color-light-9);
}

.bulk-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 6px;
  color: var(--primary-color);
  font-size: 13px;
  font-weight: 600;
}

.bulk-select {
  width: 160px;
}

.bulk-actions .bulk-cancel {
  margin-left: auto;
}

.plugin-list-panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height:min(320px,60dvh);
  margin-bottom: 0;
  padding: 0;
  overflow: hidden;
}

.type-list {
  max-height: 360px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.type-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 2px;
  border-bottom: 1px solid var(--border-color-light);
  color: var(--text-color);
}

.type-list li:last-child {
  border-bottom: none;
}

.dialog-hint {
  margin: 10px 0 0;
  color: var(--text-color-secondary);
  font-size: 12px;
}

@container workspace (max-width:800px) {
  .has-selection { --bulk-offset:122px; }
  .plugin-page {
    display: block;
    padding: 14px 12px 24px;
  }

  .plugin-toolbar {
    gap: 8px;
    padding: 12px;
  }
  .type-search { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px; }
  .toggle-filters { display:block; min-height:44px; }
  .active-filter { grid-column:1/-1; font-size:.8125rem; color:var(--text-color-secondary); overflow-wrap:anywhere; justify-content:space-between; }
  .active-filter button { min-height:44px; flex:none; color:var(--primary-color); }
  .plugin-toolbar:not(.expanded) .active-filter { display:flex; }
  .type-search .el-input { max-width:none; min-width:0; order:0; width:100%; }
  .type-search ::v-deep .el-input__inner { height:44px; }
  .plugin-toolbar:not(.expanded) :is(.menu-row,.type-tabs) { display:none; }

  .type-tabs {
    display:grid;
    grid-column:1/-1;
    grid-template-columns:repeat(2,minmax(0,1fr));
    gap:5px;
  }
  .type-tabs ::v-deep .el-radio-button__inner {
    min-height:44px;
    width:100%;
    padding:13px 3px;
    border:1px solid var(--border-color-light);
    border-radius:12px;
    white-space:normal;
  }

  .menu-row {
    flex-wrap: wrap;
    gap: 8px;
  }

  .menu-row .el-select { flex:1 1 146px; }
  .menu-actions .el-button { min-height:44px; }
  .menu-actions { margin-left:auto; }
  .bulk-actions {
    position: sticky;
    top: 0;
    z-index: 30;
    margin: 0;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
  }

  .bulk-actions { padding:9px; gap:6px; margin-bottom:8px; }
  .bulk-actions .el-button { min-height:44px; }
  .bulk-select { flex:1 0 150px; width:auto; }

  .plugin-list-panel {
    min-height: 0;
    overflow: visible;
    overflow: clip;
  }
}
@container workspace (max-width:640px) {
  .bulk-actions { display:grid; grid-template-columns:minmax(0,1fr) auto auto auto; }
  .bulk-count { margin-right:0; }
  .bulk-select { grid-column:span 3; min-width:0; }
  .bulk-actions .bulk-cancel { grid-column:4; grid-row:1; margin:0; }
  .bulk-actions .el-button { min-width:44px; padding-inline:8px; }
  .zx-page-actions { flex:1 1 100%; }
  .zx-page-actions .el-button { flex:1; min-height:44px; }
  .menu-actions { width:100%; }
  .menu-actions .el-button { flex:1; }
}
@container workspace (max-width:374px) {
  .bulk-count i,.bulk-actions ::v-deep .el-button i { display:none; }
  .bulk-actions ::v-deep .el-button span { margin:0; }
}
@container workspace (max-height:420px) {
  .bulk-actions { position:static; padding:8px; }
  .plugin-page { --bulk-offset:0; }
}
</style>
