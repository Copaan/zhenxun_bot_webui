<template>
  <div class="plugin-list-container" v-loading="loading">
    <el-alert v-if="listError" title="插件列表加载失败" type="error" :closable="false" show-icon>
      {{ listError }}
      <el-button size="small" @click="getPluginList">重新加载</el-button>
    </el-alert>
    <el-alert v-if="dataList.length && !rangeSupported" title="本体未提供范围设置接口，请先更新本体。仍可查看插件和管理分类。" type="warning" :closable="false" />
    <div class="plugin-grid" ref="grid">
      <article
        v-for="data in visiblePlugins"
        :key="data.id"
        class="plugin-card"
        :class="{ 'is-selected': isSelected(data.module) }"
        @click="toggleSelection(data)"
      >
        <div class="card-head">
          <label class="select-plugin" @click.stop>
            <input type="checkbox" :checked="isSelected(data.module)"
              :disabled="!data.allow_switch || !data.allow_setting"
              :aria-label="'选择 ' + (data.plugin_name || data.module)" @change="toggleSelection(data)">
          </label>
          <div class="card-title">
            <h3>{{ data.plugin_name || data.module }}</h3>
            <span v-if="data.version" class="version">v{{ data.version }}</span>
          </div>
          <div class="plugin-switch" @click.stop>
            <el-switch
              :value="runState(data) === 'on'"
              :disabled="!rangeSupported || !data.allow_switch || data.switching || bulkSaving"
              :title="data.parked ? '开启前会先恢复加载' : '全局关闭不等于停止加载；重新开启需选择可用范围'"
              :aria-label="`${data.plugin_name || data.module} 插件开关`"
              @change="onStateChange(data, $event ? 'on' : 'off')"
            />
          </div>
        </div>

        <p class="card-module" :title="data.module">
          <span>{{ data.module }}</span>
        </p>

        <div class="card-tags">
          <span v-if="data.menu_type" class="tag">{{ data.menu_type }}</span>
          <span class="tag state" :class="switchStateClass(data)">{{ data.ambiguous ? "同名模块，暂不可编辑" : switchLabel(data) }}</span>
        </div>

        <div class="card-actions" @click.stop>
          <el-button type="text" size="small" icon="el-icon-reading" @click="openUsage(data)">帮助</el-button>
          <el-button type="primary" size="small" plain icon="el-icon-setting" :disabled="!data.allow_setting" @click="openSetting(data)">配置</el-button>
          <el-dropdown trigger="click" @command="handleAction($event, data)">
            <el-button size="small" :aria-label="data.plugin_name + ' 更多操作'">更多<i class="el-icon-arrow-down el-icon--right" /></el-button>
            <el-dropdown-menu slot="dropdown">
              <el-dropdown-item v-if="rangeSupported && data.allow_switch && menuAvailable('/plugin-policy')" command="groups"
                :disabled="data.switching || bulkSaving" icon="el-icon-location-outline" class="range-entry">启用范围</el-dropdown-item>
              <el-dropdown-item command="park" :icon="data.parked ? 'el-icon-video-play' : 'el-icon-video-pause'"
                :title="parkTitle(data)" :disabled="!rangeSupported || !data.allow_switch || data.is_builtin || data.switching">
                {{ data.parked ? '恢复加载（保持关闭）' : '停止加载' }}
              </el-dropdown-item>
              <el-dropdown-item v-if="data.management_source === 'nonebot_store'" command="store" icon="el-icon-goods"
                :disabled="!data.management_route">前往 NoneBot 商店管理</el-dropdown-item>
              <el-dropdown-item v-else command="remove" icon="el-icon-delete" :disabled="!data.uninstall_supported"
                :title="data.uninstall_reason || '卸载插件'" class="remove-plugin">卸载插件</el-dropdown-item>
            </el-dropdown-menu>
          </el-dropdown>
        </div>
      </article>
    </div>
    <el-empty v-if="!loading && !listError && !visiblePlugins.length" :description="keyword || menuType ? '没有匹配的插件' : '当前分类下没有插件'" :image="searchIcon" :image-size="44" role="status">
      <el-button v-if="keyword || menuType" @click="$emit('clear')">清除筛选</el-button>
    </el-empty>
    <nav v-if="pages > 1" class="plugin-pages" aria-label="插件翻页">
      <el-button size="small" icon="el-icon-arrow-left" aria-label="上一页" :disabled="page === 1" @click="goPage(page - 1)" />
      <span aria-live="polite">{{ page }} / {{ pages }} · 共 {{ matches.length }} 个插件</span>
      <el-button size="small" icon="el-icon-arrow-right" aria-label="下一页" :disabled="page === pages" @click="goPage(page + 1)" />
    </nav>

    <UpdateDialog
      v-if="dialogVisible"
      :module="pluginModule"
      @close="closeSetting"
      @uninstall="handleDetailUninstall"
    />
    <el-drawer
      :visible.sync="usageVisible"
      :title="usagePlugin ? `${usagePlugin.plugin_name} · 使用帮助` : '使用帮助'"
      size="min(520px, 96vw)"
      append-to-body
    >
      <div class="usage-drawer">
        <div class="usage-module">{{ usagePlugin && usagePlugin.module }}</div>
        <p v-if="usagePlugin && usagePlugin.author">作者：{{ usagePlugin.author }}</p>
        <pre>{{ usagePlugin && usagePlugin.usage ? usagePlugin.usage : "暂无使用说明" }}</pre>
        <el-button
          v-if="usagePlugin && usagePlugin.homepage"
          type="primary"
          plain
          icon="el-icon-link"
          @click="openHomepage(usagePlugin.homepage)"
        >打开插件主页</el-button>
      </div>
    </el-drawer>
    <PluginRangeDialog ref="rangeDialog" />
    <FeatureGroups v-if="rangeFeature" :feature="rangeFeature" :initial-bot="$store.state.botInfo?.storage_bot_id"
      @close="rangeFeature = null" />
  </div>
</template>

<script>
import { paletteAsset } from "@/utils/workspaces"
import { apiErrorDetail } from "@/utils/api-error"
import UpdateDialog from "./UpdateDialog"
import PluginRangeDialog from "./PluginRangeDialog.vue"
import { isPartial, rangeError, rangeName, rangeWarning, switchPlugins } from "@/utils/plugin-range"
import { notifyRestartStatusChanged } from "@/utils/apply-result"
import { reasonText, startPluginOperation, storeOperationResult } from "@/utils/plugin-operation"

const PLUGIN_TYPE_GROUPS = {
  ADMIN: ["ADMIN", "ADMIN_SUPER"],
  SUPERUSER: ["SUPERUSER", "ADMIN_SUPER"],
  HIDDEN: ["HIDDEN", "DEPENDANT"],
}
const PAGE_SIZE = 24

export default {
  name: "PluginListTemplate",
  inject: { extensionHost: { default: null }, menuAvailable: { default: () => () => false } },
  props: { pluginType: String, menuType: String, keyword: String, exactModule: String },
  components: { UpdateDialog, PluginRangeDialog, FeatureGroups: () => import("@/views/plugin-policy/FeatureGroups.vue") },
  data() {
    return {
      dataList: [],
      pluginModule: null,
      rangeFeature: null,
      dialogVisible: false,
      selectedPlugins: [], bulkSaving: false,
      usageVisible: false,
      usagePlugin: null,
      page: 1,
      loading: false,
      listRequest: 0,
      listError: "", searchIcon: paletteAsset("search.svg"),
    }
  },
  computed: {
    rangeSupported() { return !!this.dataList[0]?.supports_plugin_range },
    matches() {
      const term = this.keyword?.trim().toLowerCase()
      return this.dataList.filter(plugin => {
        if (this.menuType && this.menuType !== plugin.menu_type) return false
        if (this.exactModule) return plugin.module === this.exactModule
        return !term || [plugin.plugin_name, plugin.module, plugin.author].some(value =>
          String(value || "").toLowerCase().includes(term))
      })
    },
    pages() { return Math.ceil(this.matches.length / PAGE_SIZE) },
    visiblePlugins() {
      const start = (this.page - 1) * PAGE_SIZE
      return this.matches.slice(start, start + PAGE_SIZE)
    },
  },
  watch: {
    keyword: "resetFilter",
    menuType: "resetFilter",
  },
  mounted() {
    this.getPluginList()
  },
  methods: {
    resetFilter() {
      this.clearSelection()
      this.page = 1
      this.$refs.grid.scrollTop = 0
    },
    goPage(page) {
      this.clearSelection()
      this.page = page
      this.$nextTick(() => {
        const grid = this.$refs.grid
        if (!grid) return
        grid.scrollTop = 0
        if (grid.scrollHeight <= grid.clientHeight) grid.scrollIntoView({ block: "start" })
        grid.querySelector("input[type=checkbox]:not(:disabled), button:not(:disabled)")?.focus({ preventScroll: true })
      })
    },
    async getPluginList() {
      if (this._isDestroyed) return
      this.clearSelection()
      this.loading = true
      this.listError = ""
      const request = ++this.listRequest
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin/get_plugin_list`, {
          plugin_type: PLUGIN_TYPE_GROUPS[this.pluginType] || [this.pluginType],
        }, { suppressErrorToast: true })
        if (request !== this.listRequest || this._isDestroyed) return
        if (!resp?.suc) throw new Error(resp?.info || "获取插件列表失败")
        this.dataList = Array.isArray(resp.data) ? resp.data : []
        this.page = Math.min(this.page, this.pages || 1)
        if (resp.warning) this.$message.warning(resp.warning)
      } catch (error) {
        if (request !== this.listRequest || this._isDestroyed) return
        this.listError = apiErrorDetail(error, "请检查服务状态。")
        this.dataList = []
      } finally {
        if (request === this.listRequest) this.loading = false
      }
    },
    runState(data) {
      if (data.parked) return "unloaded"
      return data.status || isPartial(data.block_type) ? "on" : "off"
    },
    async postState(path, payload) {
      const resp = await this.postRequest(`${this.$root.prefix}/plugin/${path}`, payload, { suppressErrorToast: true })
      if (!resp?.suc) throw new Error(resp?.info || "插件状态更新失败")
      return resp
    },
    async bulkToggleSwitch(enable) {
      if (this.bulkSaving || this.loading) return
      const rows = this.visiblePlugins.filter(row => this.isSelected(row.module) && row.allow_switch &&
        this.runState(row) === (enable ? "off" : "on"))
      if (!rows.length) return this.$message.info("没有需要切换的插件。已停止加载的插件请单独恢复。")
      const skipped = this.selectedPlugins.length - rows.length
      const note = skipped ? `跳过 ${skipped} 项（状态相同或已停止加载）。` : ""
      this.bulkSaving = true
      try {
        let range = "ALL"
        if (enable) {
          range = await this.$refs.rangeDialog.choose(`开启 ${rows.length} 个已关闭的插件。${note}已开启项保留原范围。`)
          if (!range) return
        } else {
          const warning = rows.some(item => isPartial(item.block_type)) ? rangeWarning : ""
          try { await this.$confirm(`全局关闭 ${rows.length} 个插件。${note}${warning}`, "批量关闭", { type: "warning" }) }
          catch { return }
        }
        if (this._isDestroyed) return
        const result = await switchPlugins(this, rows.map(row => row.module), range, rows[0].policy_revision)
        if (!result.publication_pending) this.$message.success(`${rows.length} 个插件已设为${rangeName(range)}。${note}`)
      } catch (error) {
        this.$message.error(rangeError(error))
      } finally {
        this.bulkSaving = false
      }
      this.extensionHost?.refresh()
      await this.getPluginList()
    },
    async onStateChange(data, state) {
      if (this.bulkSaving || data.switching || state === this.runState(data)) return
      const name = data.plugin_name || data.module
      let range = "ALL"
      if (state === "on") {
        range = await this.$refs.rangeDialog.choose(`开启「${name}」${data.parked ? "前会先恢复加载" : ""}，适用于所有账号。`)
        if (!range) return
      } else if (state === "off" && !data.parked && isPartial(data.block_type)) {
        try { await this.$confirm(`「${name}」当前为${rangeName(data.block_type)}。${rangeWarning}`, "全局关闭", { type: "warning" }) }
        catch { return }
      }
      if (this._isDestroyed) return
      this.$set(data, "switching", true)
      let completed = ""
      try {
        if (data.parked) {
          await this.postState("unload", { module: data.module, unloaded: false })
          completed = "已恢复加载，仍保持关闭。"
        }
        if (state === "on" || this.runState(data) === "on") {
          const result = await switchPlugins(this, [data.module], range, data.policy_revision)
          if (result.publication_pending) {
            if (state === "unloaded") this.$message.info("未继续停止加载，请核对关闭状态后再操作。")
            return
          }
          completed = "插件已设为" + rangeName(range) + "。"
        }
        if (state === "unloaded") {
          await this.postState("unload", { module: data.module, unloaded: true })
          completed = "插件已停止加载，安装文件已保留。"
        }
        this.$message.success(completed)
      } catch (error) {
        this.$message.error(completed + rangeError(error))
      } finally {
        this.$set(data, "switching", false)
        this.extensionHost?.refresh()
        await this.getPluginList()
      }
    },
    handleAction(action, data) {
      if (action === "groups") this.rangeFeature = { kind: "plugins", module: data.module, name: data.plugin_name || data.module }
      if (action === "park") return this.togglePark(data)
      if (action === "store") return this.goToManagement(data)
      if (action === "remove") return this.uninstallPlugin(data)
    },
    parkTitle(data) {
      if (data.is_builtin) return "内置插件不可停止加载"
      if (data.parked) return "重新加载插件代码，加载后保持关闭"
      return "关闭并停止加载插件代码，保留安装文件"
    },
    async togglePark(data) {
      if (data.parked) return this.onStateChange(data, "off")
      try {
        const warning = isPartial(data.block_type) ? rangeWarning : ""
        await this.$confirm(`将关闭「${data.plugin_name}」并停止加载代码，超级群与超级用户也无法使用。安装文件会保留。${warning}`, "停止加载插件", { type: "warning", confirmButtonText: "停止加载" })
      } catch { return }
      return this.onStateChange(data, "unloaded")
    },
    openSetting(data) {
      this.pluginModule = data.module
      this.dialogVisible = true
    },
    openUsage(data) {
      this.usagePlugin = data
      this.usageVisible = true
    },
    openHomepage(url) {
      if (/^https?:\/\//i.test(String(url || ""))) {
        window.open(url, "_blank", "noopener,noreferrer")
      }
    },
    goToManagement(data) {
      if (!data.management_route) return
      this.$router.push(data.management_route).catch(() => {})
    },
    closeSetting(isRefresh) {
      this.dialogVisible = false
      if (isRefresh) this.getPluginList()
    },
    handleDetailUninstall(data) {
      this.dialogVisible = false
      if (data.management_source === "zhenxun_store") {
        return this.uninstallPlugin(data)
      }
      if (data.management_source === "nonebot_store") {
        const project = String(data.management_key || "").replace(/^nonebot:/, "")
        if (!project) return this.$message.error("未找到 NoneBot 商店项目标识")
        return this.$router.push({
          path: "/store",
          query: { source: "nonebot", search: project, action: "uninstall" },
        }).catch(() => {})
      }
      return null
    },
    async uninstallPlugin(data) {
      const result = await this.$confirmAction({
        title: "卸载确认",
        message: `确定要卸载插件 "${data.plugin_name}" 吗?`,
        cancelButtonText: "取消",
        confirmButtonText: "确认卸载",
      })

      if (result && !this.$store.state.pluginOperation.active) {
        const operationId = startPluginOperation(this.$store, { action: "remove", pluginName: data.plugin_name, title: "正在卸载插件", message: "正在卸载，请勿刷新页面。" })
        try {
          const resp = await this.postRequest(`${this.$root.prefix}/store/remove_plugin`, {
            store_key: data.store_key,
            operation_id: operationId,
          }, { suppressErrorToast: true })
          if (resp.suc) {
            notifyRestartStatusChanged()
            this.$store.commit("FINISH_PLUGIN_OPERATION", { operationId, ...storeOperationResult(resp, "remove") })
            await this.getPluginList()
          } else {
            throw new Error(resp.info || "卸载失败")
          }
        } catch (error) {
          this.$store.commit("FINISH_PLUGIN_OPERATION", { operationId, status: "error", title: "插件卸载失败", message: reasonText(error.response?.data?.info || error.response?.data?.detail || error.message || "卸载失败") })
        }
      }
    },
    switchStateClass(data) {
      if (this.runState(data) !== "on") return "is-off"
      return data.block_type ? "is-partial" : "is-on"
    },
    switchLabel(data) {
      if (data.parked) return "已停止加载"
      if (!data.allow_switch) return "不可切换"
      return this.runState(data) === "on" ? rangeName(data.block_type) : "全局关闭"
    },
    isSelected(module) {
      return this.selectedPlugins.includes(module)
    },
    toggleSelection(data) {
      const module = data.module
      if (!data.allow_switch || !data.allow_setting) {
        this.$message.warning("该插件不支持切换或配置")
        return
      }

      const index = this.selectedPlugins.indexOf(module)
      if (index > -1) {
        this.selectedPlugins.splice(index, 1)
      } else {
        this.selectedPlugins.push(module)
      }
      this.$emit("update:selection", [...this.selectedPlugins], this.rangeSupported)
    },
    clearSelection() {
      if (this.selectedPlugins.length > 0) {
        this.selectedPlugins = []
        this.$emit("update:selection", [])
      }
    },
  },
}
</script>

<style scoped>
.plugin-list-container {
  display:flex;
  flex-direction:column;
  min-height:0;
  flex:1;
}
.plugin-pages { display:flex; justify-content:center; align-items:center; gap:14px; padding:6px; border-top:1px solid var(--border-color-light); font-size:13px; color:var(--text-color-secondary); }
.plugin-pages .el-button { min-width:44px; }
.plugin-list-container .el-empty { margin:auto; }
.plugin-grid:empty { display:none; }


.plugin-grid {
  display:grid; align-content:start; overflow:auto; flex:1; min-height:0;
  grid-template-columns:minmax(0,1fr);
}
.plugin-card {
  display:flex; flex-direction:column; min-width:0; padding:8px 14px;
  border:1px solid transparent; border-bottom-color:var(--border-color-light);
  background:var(--palette-paper); cursor:pointer; overflow-wrap:anywhere;
  transition:background-color var(--ui-transition),border-color var(--ui-transition);
}
.plugin-card:hover { background:var(--field-fill); }
.plugin-card.is-selected { background:var(--palette-tint); border-color:var(--primary-color); }
.card-head,.card-title,.card-tags,.card-actions,.select-plugin,.plugin-switch { display:flex; align-items:center; gap:8px; }
.select-plugin,.plugin-switch { justify-content:center; flex:none; width:44px; height:44px; }
.select-plugin { margin-left:-12px; cursor:pointer; }
.select-plugin input { appearance:auto; width:17px; height:17px; cursor:inherit; accent-color:var(--palette-stamp); }
.select-plugin input:disabled { cursor:not-allowed; opacity:.5; }
.card-title { flex:1; min-width:0; flex-wrap:wrap; gap:2px 8px; }
.card-title h3 { margin:0; color:var(--text-color); font-size:1rem; line-height:1.4; font-weight:650; }
.version,.card-module,.tag { color:var(--text-color-secondary); font-size:.8125rem; }
.card-module { font-family:Consolas,monospace; margin:0 0 12px; }
.card-tags { flex-wrap:wrap; margin-bottom:10px; }
.tag { background:var(--bg-color-hover); padding:3px 8px; border-radius:var(--radius-tag); }
.tag.state.is-on { color:var(--success-color); background:color-mix(in srgb,var(--success-color) 9%,var(--palette-paper)); }
.tag.state.is-partial { color:var(--warning-color); background:color-mix(in srgb,var(--warning-color) 9%,var(--palette-paper)); }
.card-actions { flex-wrap:wrap; margin-top:auto; justify-content:space-between; border-top:1px solid var(--border-color-light); padding-top:6px; cursor:default; }
.range-entry { line-height:44px; }
.card-actions .el-button + .el-button { margin-left:0; }
.card-actions .el-button { padding-inline:10px; }
.card-actions > .el-button--text { margin-right:auto; color:var(--text-color-secondary); }
.remove-plugin:not(.is-disabled) { color:var(--danger-color); }
.usage-drawer {
  padding: 0 22px 32px;
  color: var(--text-color);
}

.usage-module {
  margin-bottom: 14px;
  color: var(--text-color-secondary);
  font-family: Consolas, monospace;
  overflow-wrap: anywhere;
}

.usage-drawer pre {
  margin: 0 0 18px;
  padding: 16px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  color: var(--text-color);
  background: var(--bg-color-secondary);
  font-family: inherit;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

@container workspace (max-width: 800px) {
  .plugin-grid { overflow:visible; flex:none; scroll-margin-top:var(--bulk-offset,0); }
  .plugin-pages { position:sticky; bottom:0; background:var(--palette-paper); z-index:2; }
  .plugin-card { scroll-margin-block:var(--bulk-offset,0) 64px; }
}
@container workspace (max-height:480px) { .plugin-pages { position:static; } }

@container workspace (max-width:720px) {
  .card-module { margin:0 0 8px 40px; }
  .card-actions .el-button { min-height:44px; }
}
@container workspace (min-width:721px) {
  .plugin-grid { padding:4px 12px; }
  .plugin-card {
    display:grid; grid-template-columns:minmax(0,1fr) minmax(120px,.54fr) auto;
    align-items:center; gap:0 clamp(10px,1.7cqi,24px); padding:8px 14px 12px;
    border-radius:var(--radius-control);
  }
  .card-module { grid-area:2/1; margin:-4px 52px 0 40px; }
  .card-tags { grid-area:1/2/3/3; margin:0; }
  .card-actions { grid-area:1/3/3/4; margin:0; padding:0; border:none; gap:8px; }
}
@container workspace (min-width:1020px) {
  .plugin-card {
    grid-template-columns:44px minmax(0,1fr) minmax(0,1.2fr) minmax(0,.85fr) 44px 84px auto;
    grid-template-areas:"pick title module category toggle state actions";
    gap:10px;
    padding:4px 12px 4px 6px;
  }
  .card-head,.card-tags { display:contents; }
  .select-plugin { grid-area:pick; margin:0; }
  .card-title { grid-area:title; }
  .card-module { grid-area:module; margin:0; }
  .tag { grid-area:category; justify-self:start; min-width:0; max-width:100%; }
  .tag.state { grid-area:state; }
  .plugin-switch { grid-area:toggle; }
  .card-actions { grid-area:actions; }
}
@container workspace (min-width:1360px) {
  .plugin-grid { grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:16px; padding-block:8px; }
  .plugin-card {
    grid-template-columns:44px minmax(0,1fr) auto 44px auto;
    grid-template-areas:
      "pick title  tags toggle actions"
      "pick module tags toggle actions";
    align-content:center;
    gap:2px 12px;
    padding-block:10px;
  }
  .card-tags { display:flex; grid-area:tags; max-width:156px; }
  .plugin-card:nth-child(even):not(.is-selected) { border-left-color:var(--border-color-light); }
}
</style>
