<template>
  <section class="store-shell" @click.capture="focusAction">
    <store-toolbar v-model.trim="search" placeholder="搜索名称、模块或作者"
      :total="filteredPlugins.length" :count="activeFilterCount" :loading="loading" :error="error"
      @refresh="loadPlugins(true)" @clear="clearFilters">
      <el-select v-model="statusFilter" aria-label="安装状态">
        <el-option label="全部状态" value="all" />
        <el-option label="未安装" value="uninstalled" />
        <el-option label="已安装" value="installed" />
        <el-option label="可更新" value="updatable" />
      </el-select>
      <el-select v-model="typeFilter" aria-label="插件类型">
        <el-option label="全部类型" value="all" />
        <el-option v-for="type in pluginTypes" :key="type" :label="type" :value="type" />
      </el-select>
      <el-select v-model="sortBy" aria-label="排序方式">
        <el-option label="默认排序" value="default" />
        <el-option label="名称" value="name" />
        <el-option label="作者" value="author" />
        <el-option label="版本号（从新到旧）" value="version" />
      </el-select>
      <el-select id="store-download-source" v-model="downloadSource" class="download-source"
        :disabled="pluginOperation.active" @change="saveDownloadSource">
        <template #prefix><label for="store-download-source">下载源：</label></template>
        <el-option label="自动" value="auto">自动：阿里优先，GitHub 后备</el-option>
        <el-option label="仅阿里" value="ali" />
        <el-option label="仅 GitHub" value="git" />
      </el-select>
      <template v-if="downloadSource !== 'auto'" #meta>
        <span>下载源：{{ downloadSource === 'ali' ? '仅阿里' : '仅 GitHub' }}</span>
      </template>
    </store-toolbar>

    <el-alert v-if="error" title="插件商店加载失败" type="error" :closable="false" show-icon>
      {{ error }}
      <el-button size="small" @click="loadPlugins(false)">重新加载</el-button>
    </el-alert>

    <div v-loading="loading && plugins.length > 0" class="store-content">
      <div v-if="loading && !plugins.length" class="plugin-grid" aria-busy="true" aria-label="正在加载插件">
        <div v-for="index in 6" :key="index" class="plugin-card is-skeleton">
          <div class="skeleton-head">
            <span class="zx-skeleton skeleton-avatar"></span>
            <div><span class="zx-skeleton skeleton-title"></span><span class="zx-skeleton skeleton-module"></span></div>
          </div>
          <span class="zx-skeleton skeleton-line"></span>
          <span class="zx-skeleton skeleton-line is-short"></span>
          <div class="skeleton-meta"><span v-for="cell in 4" :key="cell" class="zx-skeleton"></span></div>
          <span class="zx-skeleton skeleton-action"></span>
        </div>
      </div>
      <div v-else-if="pagedPlugins.length" class="plugin-grid">
        <article v-for="plugin in pagedPlugins" :key="plugin.store_key || plugin.id" class="plugin-card">
          <div class="plugin-card__head">
            <span class="plugin-avatar" :style="{ '--hue': avatarHue(plugin) }" aria-hidden="true">
              <palette-icon :name="coverIcon(plugin)" :size="30" />
            </span>
            <div class="plugin-title">
              <el-tooltip :content="plugin.name" placement="top"><h2>{{ plugin.name }}</h2></el-tooltip>
              <span>{{ plugin.module }}</span>
            </div>
            <el-tag v-if="plugin.pending_action" size="mini" :type="plugin.apply_mode === 'failed' ? 'danger' : 'warning'">{{ plugin.apply_mode === 'failed' ? '操作失败' : '等待重启' }}</el-tag>
            <el-tag v-else-if="plugin.install_state === 'locally_modified'" size="mini" type="warning" effect="plain">本地已修改</el-tag>
            <el-tag v-else-if="plugin.update_available" size="mini" type="warning" effect="plain">可更新</el-tag>
            <el-tag v-else-if="plugin.install_state === 'local_ahead'" size="mini" type="info" effect="plain">本地版本较新</el-tag>
            <el-tag v-else-if="plugin.install_state === 'version_unknown'" size="mini" type="info" effect="plain">版本未知</el-tag>
            <el-tag v-else-if="plugin.installed" size="mini" type="success">已安装</el-tag>
          </div>
          <p class="plugin-description">{{ plugin.description || "暂无简介" }}</p>
          <div class="plugin-meta">
            <span class="meta-version">{{ plugin.version ? 'v' + plugin.version : '版本未知' }}</span>
            <span class="meta-chip" title="插件类型">{{ plugin.plugin_type || "其他" }}</span>
            <span class="meta-chip" title="来源">{{ { official: "官方", community: "社区", local: "本地" }[plugin.source] || "社区" }}</span>
          </div>
          <p
            v-if="plugin.installed && !plugin.local && !plugin.pending_action"
            class="reload-state"
            :class="plugin.stopped ? 'is-warning' : plugin.reload_support === 'hot_reloadable' ? 'is-success' : 'is-info'"
          >
            {{ reloadLabel(plugin) }}
          </p>
          <div v-else-if="plugin.catalog_status === 'missing'" class="catalog-blocked">
            目录中的插件路径已失效，暂时不能安装
          </div>
          <p v-if="plugin.pending_action && plugin.apply_mode === 'failed'" class="catalog-blocked">
            {{ (plugin.failure_reasons || []).map(item => reasonText(item.code)).join('；') || '待重启事务已失败' }}
          </p>
          <footer class="plugin-actions">
            <el-button type="text" @click="showDetails(plugin)">详情</el-button>
            <span class="action-spacer"></span>
            <template v-if="plugin.pending_action">
              <el-button size="small" type="text" class="danger-text" :loading="pendingActionKey === (plugin.store_key || plugin.id)" :disabled="Boolean(pendingActionKey) || pluginOperation.active" @click="cancelPending(plugin)">{{ plugin.apply_mode === "failed" ? "清除记录" : "撤销" }}</el-button>
            </template>
            <template v-else>
              <el-tooltip v-if="!plugin.installed" :disabled="plugin.catalog_status !== 'missing'" content="仓库中找不到目录声明的插件文件" placement="top">
                <span><el-button type="primary" size="small" :disabled="plugin.catalog_status === 'missing' || Boolean(actionId) || pluginOperation.active" :loading="actionId === (plugin.store_key || plugin.id)" @click="runAction('install', plugin)">安装</el-button></span>
              </el-tooltip>
              <el-button v-if="plugin.installed && plugin.update_available" type="primary" size="small" :loading="actionId === (plugin.store_key || plugin.id) && actionType === 'update'" :disabled="Boolean(actionId) || pluginOperation.active" @click="runAction('update', plugin)">更新插件</el-button>
              <el-dropdown v-if="plugin.installed && (!plugin.local || plugin.reload_support === 'hot_reloadable')" trigger="click"
                :disabled="Boolean(actionId) || pluginOperation.active" @command="runAction($event, plugin)">
                <el-button size="small" :aria-label="plugin.name + ' 更多操作'" :disabled="Boolean(actionId) || pluginOperation.active">
                  更多<i class="el-icon-arrow-down el-icon--right" />
                </el-button>
                <el-dropdown-menu slot="dropdown">
                  <el-dropdown-item v-if="plugin.reload_support === 'hot_reloadable'" icon="el-icon-refresh" command="reload">热重载插件</el-dropdown-item>
                  <el-dropdown-item v-if="!plugin.local && !plugin.update_available" command="reinstall">重新拉取</el-dropdown-item>
                  <el-dropdown-item v-if="!plugin.local" command="remove" divided>卸载插件</el-dropdown-item>
                </el-dropdown-menu>
              </el-dropdown>
            </template>
          </footer>
        </article>
      </div>
      <div v-else-if="!loading && !error" class="empty-state" role="status">
        <img :src="searchIcon" alt="" class="empty-art"><h2>{{ plugins.length ? "没有符合条件的插件" : "暂无插件" }}</h2>
      </div>
    </div>

    <el-pagination v-if="filteredPlugins.length > pageSize" class="store-pagination" :pager-count="5" background layout="prev, pager, next" :current-page.sync="page" :page-size="pageSize" :total="filteredPlugins.length" @current-change="$emit('page-change')" />

    <el-drawer :visible.sync="drawerVisible" :title="selectedPlugin ? selectedPlugin.name : '插件详情'" size="min(520px, 92vw)" append-to-body>
      <div v-if="selectedPlugin" class="detail-drawer">
        <div class="detail-module">{{ selectedPlugin.module }}</div>
        <p>作者：{{ selectedPlugin.author || '未知' }} · 版本：{{ selectedPlugin.version || '未知' }}</p>
        <h3>简介</h3><p>{{ selectedPlugin.description || "暂无简介" }}</p>
        <h3>使用说明</h3><pre>{{ selectedPlugin.usage || "暂无使用说明" }}</pre>
        <h3>仓库</h3>
        <a v-if="repositoryUrl(selectedPlugin)" :href="repositoryUrl(selectedPlugin)" target="_blank" rel="noopener noreferrer">{{ repositoryUrl(selectedPlugin) }}</a>
        <span v-else>未提供仓库地址</span>
      </div>
    </el-drawer>
    <el-dialog v-if="conflict" :visible="true" :title="conflict.plugin.name + ' · 依赖调整'" width="min(620px, 96vw)" append-to-body
      :close-on-click-modal="false" :show-close="!actionId" :close-on-press-escape="!actionId" @close="conflict = null">
      <dependency-conflict-resolver v-model="conflict.draft" :blockers="conflict.details.conflict_blockers"
        :constraints="conflict.details.constraints" :plan="conflict.plan" :busy="!!actionId"
        @preview="runAction(conflict.action, conflict.plugin, $event)" @edit="conflict.plan = null" />
      <p v-if="conflict.error" role="alert">{{ conflict.error }}</p>
      <template #footer>
        <el-button :disabled="!!actionId" @click="conflict = null">取消</el-button>
        <el-button v-if="conflict.plan" type="primary" :loading="!!actionId" @click="runAction(conflict.action, conflict.plugin)">确认应用并{{ conflict.action === 'install' ? '安装' : '更新' }}</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"
import StoreToolbar from "./StoreToolbar.vue"
import DependencyConflictResolver from "../plugin/DependencyConflictResolver.vue"
import { notifyRestartStatusChanged } from "@/utils/apply-result"
import { buildConfirmation, clearPluginOperation, reasonText, startPluginOperation, storeActionLabels, storeFailureResult, storeOperationResult } from "@/utils/plugin-operation"
import { paletteAsset } from "@/utils/workspaces"
import { focusAction } from "@/utils/panel-focus"

const compareVersion = (left, right) => {
  const parts = (value) => String(value || "").split(/[.+-]/).map((item) => (/^\d+$/.test(item) ? Number(item) : item))
  const a = parts(left)
  const b = parts(right)
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const x = a[index] ?? 0
    const y = b[index] ?? 0
    if (x === y) continue
    if (typeof x === "number" && typeof y === "number") return x - y
    return String(x).localeCompare(String(y))
  }
  return 0
}

export default {
  components: { DependencyConflictResolver, StoreToolbar },
  name: "StoreTemplate",
  data() {
    let source = "auto"
    try { source = localStorage.getItem("zhenxun_plugin_download_source") || "auto" } catch (_) { /* Storage may be disabled. */ }
    return { conflict: null, searchIcon: paletteAsset("search.svg"), downloadSource: ["auto", "ali", "git"].includes(source) ? source : "auto", plugins: [], loading: false, error: "", search: "", statusFilter: "all", typeFilter: "all", sortBy: "default", page: 1, pageSize: 24, actionId: null, actionType: "", pendingActionKey: "", drawerVisible: false, selectedPlugin: null }
  },
  computed: {
    pluginOperation() { return this.$store.state.pluginOperation },
    pluginTypes() { return [...new Set(this.plugins.map((item) => item.plugin_type).filter(Boolean))].sort() },
    filteredPlugins() {
      const keyword = this.search.toLowerCase()
      const result = this.plugins.filter((plugin) => {
        const matchesSearch = !keyword || `${plugin.name} ${plugin.module} ${plugin.author}`.toLowerCase().includes(keyword)
        const matchesType = this.typeFilter === "all" || plugin.plugin_type === this.typeFilter
        const matchesStatus = this.statusFilter === "all" || (this.statusFilter === "uninstalled" && !plugin.installed) || (this.statusFilter === "installed" && plugin.installed) || (this.statusFilter === "updatable" && plugin.update_available)
        return matchesSearch && matchesType && matchesStatus
      })
      if (this.sortBy === "default") return result
      if (this.sortBy === "version") return [...result].sort((left, right) => compareVersion(right.version, left.version))
      return [...result].sort((left, right) => String(left[this.sortBy] || "").localeCompare(String(right[this.sortBy] || ""), "zh-CN"))
    },
    /**
     * 统计偏离默认值的筛选项数量
     * @returns {number} 已启用的筛选项数量
     */
    activeFilterCount() { return [this.statusFilter !== "all", this.typeFilter !== "all", this.sortBy !== "default"].filter(Boolean).length },
    pagedPlugins() { const start = (this.page - 1) * this.pageSize; return this.filteredPlugins.slice(start, start + this.pageSize) },
  },
  watch: { search() { this.page = 1 }, statusFilter() { this.page = 1 }, typeFilter() { this.page = 1 }, sortBy() { this.page = 1 } },
  mounted() { this.loadPlugins() },
  methods: {
    focusAction,
    clearFilters() {
      this.search = ""
      this.statusFilter = "all"
      this.typeFilter = "all"
      this.sortBy = "default"
    },
    reasonText,
    saveDownloadSource() {
      try { localStorage.setItem("zhenxun_plugin_download_source", this.downloadSource) } catch (_) { /* Optional preference. */ }
      this.loadPlugins()
    },
    /**
     * 根据模块名生成固定的图标色相，同一插件每次颜色一致
     * @param {object} plugin 插件信息
     * @returns {number} 0-359 的色相
     */
    avatarHue(plugin) {
      const text = String(plugin.module || plugin.name || "")
      let hash = 0
      for (let index = 0; index < text.length; index++) hash = (hash * 31 + text.charCodeAt(index)) % 360
      return hash
    },
    coverIcon(plugin) {
      const icons = ["box", "plug", "ai", "bot", "book", "msg", "chart", "terminal"]
      return icons[this.avatarHue(plugin) % icons.length]
    },
    repositoryUrl(plugin) { return plugin.github_url || plugin.ali_url || "" },
    showDetails(plugin) { this.selectedPlugin = plugin; this.drawerVisible = true },
    reloadLabel(plugin) {
      if (plugin.stopped) {
        if ((plugin.reload_reasons || []).includes("dependency_missing")) return "缺少依赖已停用，安装依赖后重启"
        return plugin.reload_support === "hot_reloadable" ? "加载失败已停用，修复后可热重载" : "加载失败已停用，修复后需重启生效"
      }
      if (plugin.parked) return "已停止加载"
      if (plugin.reload_support === "hot_reloadable") return "支持热加载"
      if ((plugin.reload_reasons || []).includes("not_loaded")) return "尚未加载"
      return "变更后需要重启"
    },
    async loadPlugins(refresh = false) {
      this.loading = true; this.error = ""
      try {
        const response = await this.getRequest(`${this.$root.prefix}/store/get_plugin_store`, { refresh, download_source: this.downloadSource }, { suppressErrorToast: true })
        if (!response.suc) throw new Error(response.info || "插件商店加载失败")
        this.plugins = Array.isArray(response.data.plugin_list) ? response.data.plugin_list : []
        this.page = Math.min(this.page, Math.ceil(this.filteredPlugins.length / this.pageSize) || 1)
      } catch (error) {
        this.plugins = []
        this.error = apiErrorDetail(error, "插件商店暂时不可用。")
      } finally { this.loading = false }
    },
    async runAction(action, plugin, resolution = null) {
      const plan = this.conflict?.plan
      const forceUpdate = action === "reinstall"
      const apiAction = forceUpdate ? "update" : action
      const label = storeActionLabels[action] || storeActionLabels[apiAction]
      const downloads = ["install", "update"].includes(apiAction)
      const actionKey = plugin.store_key || plugin.id
      if (this.pluginOperation.active || this.actionId) {
        this.$message.warning("已有插件操作正在进行，请等待完成。")
        return
      }
      if (apiAction === "install" && plugin.catalog_status === "missing") {
        this.$message.error("目录中的插件路径已失效，请等待目录维护者修复。")
        return
      }
      this.actionId = actionKey
      this.actionType = apiAction
      const requestedSource = this.downloadSource
      const sourceLabel = { auto: "自动（阿里优先，GitHub 后备）", ali: "仅阿里", git: "仅 GitHub" }[requestedSource]
      const overwrite = apiAction === "update" && (forceUpdate || plugin.install_state === "locally_modified") ? " 将覆盖插件目录内的全部文件，保存在 configs/ 与 data/ 中的配置和数据不受影响。" : ""
      const canSubmit = () => !this._isDestroyed && !this._isBeingDestroyed && !this.pluginOperation.operationId
      let operationId
      const submit = (confirmBuild = false) => {
        if (!resolution) operationId = startPluginOperation(this.$store, {
          action: apiAction,
          pluginName: plugin.name,
          title: `正在${downloads ? "下载并" : ""}${label}插件`,
          message: "操作进行中，请勿刷新页面。",
        })
        const payload = apiAction === "reload"
          ? { store_key: plugin.store_key, module: plugin.runtime_module || plugin.module, operation_id: operationId }
          : { store_key: plugin.store_key, id: plugin.id, operation_id: operationId }
        if (downloads) payload.download_source = requestedSource
        if (forceUpdate) payload.force = true
        if (confirmBuild) payload.confirm_source_build = true
        if (resolution || plan) {
          payload.resolution = resolution || plan.resolution
          payload.resolution_revision = plan?.resolution_revision
        }
        const endpoint = resolution ? 'preview_' + apiAction : apiAction + '_plugin'
        return this.postRequest(`${this.$root.prefix}/store/${endpoint}`, payload, { suppressErrorToast: true })
      }
      try {
        const confirmed = this.conflict || await this.$confirmAction({ title: `${label}插件`, message: `确认${label}“${plugin.name}”？${downloads ? ` 下载源：${sourceLabel}` : ""}${overwrite}`, confirmButtonText: "确认", cancelButtonText: "取消", type: apiAction === "remove" || overwrite ? "warning" : "info" })
        if (!confirmed || !canSubmit()) return
        let response = await submit(!!plan?.source_build_required)
        if (!response.suc && downloads && response.info === buildConfirmation) {
          if (!clearPluginOperation(this.$store, operationId) || !canSubmit()) return
          const sourceConfirmed = await this.$confirmAction({
            title: "确认源码构建风险",
            message: `“${plugin.name}”的依赖需要从源码构建，可能执行第三方代码。请仅在信任来源时继续。构建成功后仍需重启生效。`,
            confirmButtonText: "接受风险并继续",
            cancelButtonText: "取消",
            type: "warning",
          })
          if (!canSubmit()) return
          if (!sourceConfirmed) {
            this.$message.info(`已取消插件${label}，插件和依赖均未修改。`)
            return
          }
          response = await submit(true)
        }
        if (!response.suc) {
          const err = new Error(response.info || `${label}失败`)
          err.details = response.details
          throw err
        }
        if (resolution) {
          this.conflict.plan = response.data.resolution_preview
          this.conflict.error = ""
          return
        }
        this.conflict = null
        const operation = storeOperationResult(response, apiAction)
        notifyRestartStatusChanged()
        this.$store.commit("FINISH_PLUGIN_OPERATION", {
          operationId,
          ...operation,
          message: [operation.message, response.data?.actual_download_source ? `下载源：${sourceLabel}；实际来源：${response.data.actual_download_source}` : ""].filter(Boolean).join("\n"),
        })
        if (!this._isDestroyed) await this.loadPlugins(false)
      } catch (error) {
        const data = error.response?.data
        const details = data?.details || error.details || {}
        const reason = details.reason || data?.info || data?.detail || error.message || `${label}失败`
        if (downloads && (details.conflict_blockers?.length || this.conflict)) {
          if (operationId) clearPluginOperation(this.$store, operationId)
          this.conflict = { action, plugin, draft: this.conflict?.draft || {}, plan: null,
            details: details.conflict_blockers?.length ? details : this.conflict.details,
            error: details.conflict_blockers?.length ? "" : reasonText(reason) }
          return
        }
        this.$store.commit("FINISH_PLUGIN_OPERATION", {
          operationId,
          ...storeFailureResult({ ...details, reason }, action),
        })
      }
      finally { this.actionId = null; this.actionType = "" }
    },
    async cancelPending(plugin) {
      if (!plugin.pending_operation_id) return
      const actionKey = plugin.store_key || plugin.id
      if (this.pendingActionKey || this.actionId || this.pluginOperation.active) return
      this.pendingActionKey = actionKey
      const failed = plugin.apply_mode === "failed"
      const confirmed = await this.$confirmAction({ title: failed ? "清除失败事务" : "撤销待重启操作", message: failed ? `清除“${plugin.name}”所在的失败事务记录？清除后可以重新操作。` : `撤销“${plugin.name}”的待应用修改？`, confirmButtonText: failed ? "清除" : "撤销", cancelButtonText: "保留", type: "warning" })
      if (!confirmed) { this.pendingActionKey = ""; return }
      try {
        const response = await this.deleteRequest(`${this.$root.prefix}/store/transactions/pending/${encodeURIComponent(plugin.pending_operation_id)}`, {}, { suppressErrorToast: true })
        if (!response.suc) throw new Error(response.info || "撤销失败")
        this.$message.success(response.info || "待重启插件操作已撤销")
        notifyRestartStatusChanged()
        await this.loadPlugins(false)
      } catch (error) {
        this.$message.error(reasonText(error.response?.data?.info || error.response?.data?.detail || error.message || "撤销失败"))
      } finally {
        this.pendingActionKey = ""
      }
    },
  },
}
</script>

<style scoped>
.download-source ::v-deep .el-input__prefix {
  left:var(--space-3); display:flex; align-items:center; pointer-events:none;
  font-size:var(--font-size-sm); color:var(--text-color-secondary);
}
.download-source ::v-deep .el-input__inner { padding-left:calc(var(--space-3) + 4em); }
.store-content { min-height:240px; }
.plugin-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,304px),1fr)); gap:var(--space-4); }
.plugin-card {
  display:flex; flex-direction:column; min-width:0; gap:10px; padding:16px 16px 10px;
  background:var(--palette-paper); border:1px solid var(--border-color-light);
  border-radius:var(--palette-radius); box-shadow:var(--palette-shadow);
}
.plugin-card:focus-within,.plugin-card:hover { border-color:var(--border-color); }
.plugin-card.is-skeleton { gap: 10px; }.skeleton-head { display: flex; align-items: center; gap: 12px; }.skeleton-head > div { display: flex; flex: 1; flex-direction: column; gap: 6px; }.skeleton-avatar { width: 40px; height: 40px; border-radius: 10px; }.skeleton-title { width: 45%; height: 16px; }.skeleton-module { width: 30%; }.skeleton-line { width: 92%; }.skeleton-line.is-short { width: 60%; }
.skeleton-meta { display: flex; gap: 10px; }.skeleton-meta .zx-skeleton { width: 56px; }.skeleton-action { width: 72px; height: 28px; margin-top: 4px; margin-left: auto; }
.plugin-card__head { display: flex; min-width: 0; align-items: center; gap: 12px; }.plugin-title { flex: 1; min-width: 0; }
.plugin-card__head .el-tag { flex: none; align-self: flex-start; }
.plugin-avatar {
  display:grid; place-items:center; flex:none; width:44px; aspect-ratio:1; border-radius:var(--radius-control);
  --wash:hsl(var(--hue) 74% 72%); color:var(--text-color);
  background:radial-gradient(circle at 85% 18%,var(--wash) 2px,transparent 3px),linear-gradient(135deg,hsl(var(--hue) 85% 68% / .28),var(--bg-color));
}
.plugin-title h2 { margin:0; font-size:1rem; line-height:1.4; font-weight:700; }
.plugin-title span,.detail-module,.meta-version { color:var(--text-color-secondary); font:.8125rem/1.5 Consolas,monospace; }
.plugin-title span { display:block; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
.plugin-description {
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
  overflow:hidden; margin:0; font-size:.875rem; line-height:1.55;
}
.plugin-meta,.plugin-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.plugin-meta { font-size:.8125rem; color:var(--text-color-secondary); }
.meta-chip { padding:2px 7px; border-radius:var(--radius-tag); background:var(--bg-color-hover); }
.reload-state,.catalog-blocked { margin:0; font-size:.8125rem; color:var(--text-color-secondary); }
.reload-state.is-success { color:var(--success-color); }
.reload-state.is-warning { color:var(--warning-color); }
.catalog-blocked,.danger-text { color:var(--danger-color); }
.plugin-actions { margin-top:auto; padding-top:8px; border-top:1px solid var(--border-color-light); }
.action-spacer { flex:1; }
.plugin-actions .el-button + .el-button { margin-left:0; }
.detail-drawer { padding: 0 22px 24px; color: var(--text-color); }.detail-drawer h3 { margin: 22px 0 8px; font-size: 14px; }.detail-drawer p, .detail-drawer pre { margin: 0; color: var(--text-color-secondary); line-height: 1.7; white-space: pre-wrap; word-break: break-word; }.detail-drawer a { word-break: break-all; }
</style>
