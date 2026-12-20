<template>
  <el-dialog
    title="依赖管理"
    :visible="visible"
    width="min(880px, 95vw)"
    custom-class="manual-dep-dialog"
    append-to-body
    :before-close="close"
  >
    <div class="dep-mode-bar">
      <el-radio-group v-model="mode" size="small" :disabled="busy || pending">
        <el-radio-button label="inventory">已安装依赖</el-radio-button>
        <el-radio-button label="install">安装或调整版本</el-radio-button>
      </el-radio-group>
      <div v-if="mode === 'inventory' && inventory" class="dep-summary-pills">
        <span class="dep-pill">共 {{ inventory.total }}</span>
        <span class="dep-pill is-core">核心 {{ inventory.counts.core_protected }}</span>
        <span class="dep-pill is-warn">使用中 {{ inventory.counts.in_use_warning }}</span>
        <span class="dep-pill is-clean">未引用 {{ inventory.counts.unreferenced }}</span>
      </div>
    </div>

    <el-alert v-if="error" type="error" :title="error" :closable="false" class="dep-alert" />

    <!-- 冲突非核心包联动卸载面板 -->
    <div v-if="conflictBlockers.length" class="conflict-panel">
      <div class="conflict-panel-head">
        <strong>检测到 {{ conflictBlockers.length }} 个可卸载的非核心冲突包</strong>
        <el-button
          type="warning"
          size="mini"
          :loading="busy"
          :disabled="!selectedBlockers.length || frozen || expired"
          @click="retryWithRemovedConflicts"
        >
          卸载选中冲突包并继续安装（{{ selectedBlockers.length }}）
        </el-button>
      </div>
      <div class="conflict-list">
        <label v-for="item in conflictBlockers" :key="item.name" class="conflict-item">
          <el-checkbox v-model="selectedBlockers" :label="item.name">
            <code>{{ item.name }}</code>
            <span class="pkg-ver">{{ item.version }}</span>
          </el-checkbox>
          <div class="pkg-tags">
            <el-tag size="mini" :type="riskTagType(item.risk)" effect="plain">{{ riskLabel(item.risk) }}</el-tag>
            <el-tag size="mini" type="info" effect="plain">{{ locationLabel(item.location) }}</el-tag>
          </div>
          <div v-if="usageSummary(item)" class="pkg-usage">{{ usageSummary(item) }}</div>
        </label>
      </div>
    </div>

    <!-- 视图 1：已安装依赖可视化框选清单 -->
    <div v-if="mode === 'inventory'" class="inventory-view">
      <div class="inventory-toolbar">
        <el-input
          v-model.trim="search"
          size="small"
          clearable
          prefix-icon="el-icon-search"
          placeholder="搜索包名、模块名或导入文件"
          class="toolbar-search"
        />
        <el-select v-model="filterType" size="small" class="toolbar-filter" aria-label="筛选状态">
          <el-option label="可卸载（非核心）" value="removable" />
          <el-option label="未检测到引用" value="unreferenced" />
          <el-option label="使用中（含源码导入/已加载）" value="in_use_warning" />
          <el-option label="有版本冲突" value="has_conflict" />
          <el-option label="仅插件依赖层" value="layer" />
          <el-option label="开发工具链" value="dev_only" />
          <el-option label="全部包（含核心）" value="all" />
        </el-select>
        <el-button
          size="small"
          icon="el-icon-refresh"
          :loading="inventoryLoading"
          :disabled="busy || frozen || expired"
          @click="loadInventory"
        >
          刷新
        </el-button>
      </div>

      <div class="selection-bar">
        <div class="selection-actions">
          <el-button
            type="text"
            size="mini"
            :disabled="!visibleRemovableNames.length || busy"
            @click="selectAllVisible"
          >
            全选当前可卸载（{{ visibleRemovableNames.length }}）
          </el-button>
          <el-button
            v-if="selectedPackages.length"
            type="text"
            size="mini"
            :disabled="busy"
            @click="selectedPackages = []"
          >
            清空已选
          </el-button>
        </div>
        <span class="selection-count">已选 {{ selectedPackages.length }} 项</span>
      </div>

      <div v-loading="inventoryLoading" class="pkg-list">
        <div v-if="!inventoryLoading && !filteredItems.length" class="pkg-empty">
          没有匹配的依赖包
        </div>
        <div
          v-for="item in filteredItems"
          :key="item.name"
          class="pkg-row"
          :class="{
            'is-core': item.core_protected,
            'is-selected': selectedPackages.includes(item.name),
          }"
        >
          <div class="pkg-row-main">
            <el-checkbox
              v-model="selectedPackages"
              :label="item.name"
              :disabled="!item.removable || busy || pending"
              class="pkg-check"
            >
              <code class="pkg-name">{{ item.name }}</code>
              <span class="pkg-ver">{{ item.version }}</span>
            </el-checkbox>
            <div class="pkg-tags">
              <el-tag size="mini" :type="riskTagType(item.risk)" effect="plain">
                {{ riskLabel(item.risk) }}
              </el-tag>
              <el-tag size="mini" type="info" effect="plain">
                {{ locationLabel(item.location) }}
              </el-tag>
              <el-tag
                v-if="(item.tags || []).includes('has_conflict')"
                size="mini"
                type="danger"
                effect="plain"
              >
                有冲突
              </el-tag>
              <el-tag
                v-if="(item.tags || []).includes('manual')"
                size="mini"
                effect="plain"
              >
                手动托管
              </el-tag>
            </div>
          </div>
          <div v-if="usageSummary(item)" class="pkg-usage" :title="usageSummary(item)">
            {{ usageSummary(item) }}
          </div>
        </div>
      </div>
    </div>

    <!-- 视图 2：安装 / 调整版本 -->
    <div v-else class="install-view">
      <el-input
        v-model="input"
        type="textarea"
        :rows="4"
        :disabled="pending"
        placeholder="每行一个包要求，例如 httpx>=0.27 或 example-package[extra]==1.2.0"
        @input="invalidate"
      />
      <div v-if="preview" class="preview-box">
        <p v-if="preview.no_change">依赖及声明无需变更。</p>
        <p v-else-if="preview.declaration_only">依赖版本无需变化，仅保存托管声明，无需重启。</p>
        <div v-for="change in preview.changes" :key="change.name" class="dependency-row">
          <code>{{ change.name }}</code>
          <span>{{ change.from || '未安装' }} → {{ change.to || '卸载' }}</span>
        </div>
        <div v-if="(preview.base_uninstall || []).length" class="preview-note">
          将从基础环境卸载非核心包：<code>{{ preview.base_uninstall.join('、') }}</code>
        </div>
        <div v-if="(preview.impact_warnings || []).length" class="impact-box">
          <strong>以下包仍被检测到使用，卸载可能影响对应插件：</strong>
          <div v-for="warn in preview.impact_warnings" :key="warn.name" class="impact-row">
            <code>{{ warn.name }}</code>
            <span>{{ usageSummary(warn) }}</span>
          </div>
        </div>
        <el-alert
          v-if="preview.source_build_required"
          title="包含需要源码构建的包，构建过程在隔离目录完成，失败不影响当前环境。"
          type="info"
          :closable="false"
        />
      </div>
    </div>

    <div v-if="result" class="dep-result-box">
      <p class="dependency-result">{{ resultMessage }}</p>
      <p v-if="operationId" class="op-id">操作编号：<code>{{ operationId }}</code></p>
    </div>

    <template #footer>
      <el-button @click="close">关闭</el-button>
      <el-button
        v-if="operationId && pending"
        :disabled="frozen || expired || busy"
        @click="refreshOperation"
      >
        刷新状态
      </el-button>
      <el-button
        v-if="operationId && result?.apply_mode === 'restart_pending' && result?.transaction_revision"
        type="warning"
        plain
        :disabled="frozen || expired || busy"
        @click="cancelOperation"
      >
        撤销待重启操作
      </el-button>
      <el-button
        v-if="readyToAppend"
        type="warning"
        @click="showOperation"
      >
        前往重启
      </el-button>
      <template v-if="mode === 'inventory'">
        <el-button
          type="danger"
          :loading="busy"
          :disabled="!selectedPackages.length || pending || frozen || expired"
          @click="confirmUninstallSelected"
        >
          卸载选中包（{{ selectedPackages.length }}）
        </el-button>
      </template>
      <template v-else>
        <el-button
          v-if="!pending && !preview"
          type="primary"
          :loading="busy"
          :disabled="frozen || expired || !values().length"
          @click="analyze"
        >
          分析变更
        </el-button>
        <el-button
          v-if="!pending && preview && !preview.no_change"
          type="primary"
          :loading="busy"
          :disabled="frozen || expired"
          @click="submitInstall"
        >
          确认安装
        </el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script>
import { newOperationId, reasonText, startPluginOperation } from '@/utils/plugin-operation'
import { isBusinessNetworkFrozen, onBusinessNetworkChange } from '@/utils/restart-network'

const storageKey = 'zhenxun_manual_dependency_operation'

export default {
  name: 'ManualDependencyDialog',
  props: {
    visible: Boolean,
    packages: { type: Array, default: () => [] },
    componentKey: { type: String, default: '' },
    operationIds: { type: Array, default: () => [] },
    initialFilter: { type: String, default: 'removable' },
    initialMode: { type: String, default: '' },
  },
  data: () => ({
    mode: 'inventory',
    inventory: null,
    inventoryLoading: false,
    search: '',
    filterType: 'removable',
    selectedPackages: [],
    input: '',
    preview: null,
    conflictBlockers: [],
    selectedBlockers: [],
    removeConflicts: [],
    result: null,
    error: '',
    busy: false,
    operationId: '',
    expired: false,
    frozen: isBusinessNetworkFrozen(),
  }),
  computed: {
    trackingKey() {
      return this.componentKey ? `${storageKey}:${this.componentKey}` : storageKey
    },
    readyToAppend() {
      return (
        this.result?.apply_mode === 'restart_pending' &&
        ['pending', 'completed'].includes(this.result?.status)
      )
    },
    pending() {
      return Boolean(
        this.operationId &&
          !this.readyToAppend &&
          (['preparing', 'verification_pending', 'verifying', 'recovery_required', 'attention_required'].includes(
            this.result?.apply_mode
          ) ||
            !['completed', 'failed', 'interrupted', 'rolled_back', 'not_found'].includes(
              this.result?.status
            ))
      )
    },
    filteredItems() {
      const items = this.inventory?.items || []
      const kw = this.search.trim().toLowerCase()
      return items.filter(item => {
        if (this.filterType === 'removable' && !item.removable) return false
        if (this.filterType === 'unreferenced' && item.risk !== 'unreferenced') return false
        if (this.filterType === 'in_use_warning' && item.risk !== 'in_use_warning') return false
        if (this.filterType === 'dev_only' && item.risk !== 'dev_only') return false
        if (this.filterType === 'layer' && item.location === 'base') return false
        if (this.filterType === 'has_conflict' && !(item.tags || []).includes('has_conflict')) return false
        if (!kw) return true
        const haystack = [
          item.name,
          item.version,
          ...(item.modules || []),
          ...Object.keys(item.imported_by || {}),
          ...Object.values(item.imported_by || {}),
          ...(item.dependents || []),
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(kw)
      })
    },
    visibleRemovableNames() {
      return this.filteredItems.filter(item => item.removable).map(item => item.name)
    },
    resultMessage() {
      if (this.result?.reason_codes?.includes('declaration_updated')) {
        return '托管声明已保存，依赖未改变，无需重启。'
      }
      if ((this.result?.base_uninstalled || []).length && this.result?.status === 'completed') {
        return `已从基础环境卸载：${this.result.base_uninstalled.join('、')}，重启后完全生效。`
      }
      const messages = {
        restart_pending: '变更已准备就绪，重启后验证并生效。',
        preparing: '正在处理依赖变更，请稍候。',
        applied: '依赖变更已生效。',
        no_change: '依赖及声明无需变更。',
        rolled_back: '操作已撤销或回滚，原环境保持不变。',
        recovery_required: '回滚尚未确认，请查看诊断信息。',
        failed: '本次依赖操作失败，当前环境未切换。',
      }
      return messages[this.result?.apply_mode] || '操作结果待核对，请刷新状态。'
    },
  },
  created() {
    this.epoch = 0
    this.readEpoch = 0
    this.requests = new Set()
    this.onVisibility = () => {
      if (document.hidden) this.pause()
      else if (this.visible) this.resume()
    }
    this.onExpired = () => {
      this.expired = true
      this.pause()
      this.error = '登录已过期，请重新登录后查看。'
    }
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('zhenxun-auth-expired', this.onExpired)
    this.unsubscribe = onBusinessNetworkChange(value => {
      this.frozen = value
      if (value) this.pause()
      else if (this.visible) this.resume()
    })
  },
  beforeDestroy() {
    this.pause()
    this.unsubscribe?.()
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('zhenxun-auth-expired', this.onExpired)
  },
  mounted() {
    if (this.visible) this.open()
  },
  watch: {
    visible(value) {
      if (value) this.open()
      else this.pause()
    },
    componentKey() {
      this.pause()
      this.operationId = ''
      this.result = null
      this.preview = null
      if (this.visible) this.open()
    },
  },
  methods: {
    riskLabel(risk) {
      return (
        {
          protected: '核心受保护',
          in_use_warning: '使用中',
          dev_only: '开发组',
          unreferenced: '未检测到引用',
        }[risk] || risk
      )
    },
    riskTagType(risk) {
      return (
        {
          protected: 'info',
          in_use_warning: 'warning',
          dev_only: '',
          unreferenced: 'success',
        }[risk] || 'info'
      )
    },
    locationLabel(location) {
      return { base: '基础环境', layer: '依赖层', both: '双层' }[location] || location
    },
    usageSummary(item) {
      const parts = []
      const imported = Object.entries(item.imported_by || {})
      if (imported.length) {
        parts.push(
          '源码导入：' +
            imported
              .slice(0, 3)
              .map(([mod, file]) => `${mod} (${file})`)
              .join('、')
        )
      }
      if ((item.loaded_modules || []).length) {
        parts.push('已加载：' + item.loaded_modules.slice(0, 4).join('、'))
      }
      if ((item.dependents || []).length) {
        parts.push('被依赖：' + item.dependents.slice(0, 4).join('、'))
      }
      return parts.join(' ｜ ')
    },
    async open() {
      this.pause()
      this.preview = null
      this.error = ''
      this.conflictBlockers = []
      this.selectedBlockers = []
      this.removeConflicts = []
      this.selectedPackages = []
      this.filterType = this.initialFilter || 'removable'
      this.mode = this.initialMode || (this.packages.length ? 'install' : 'inventory')
      this.operationId = sessionStorage.getItem(this.trackingKey) || this.operationIds[this.operationIds.length - 1] || ''
      this.result = null
      const epoch = this.epoch
      if (this.operationId) {
        await this.refreshOperation()
      }
      if (epoch === this.epoch && this.visible) {
        if (this.packages.length && !this.pending) {
          this.input = this.packages.join('\n')
        }
        await this.loadInventory()
      }
    },
    async loadInventory() {
      if (this.frozen || this.expired) return
      const epoch = this.epoch
      this.inventoryLoading = true
      try {
        const data = await this.request('get', '/plugin/dependencies/inventory')
        if (epoch === this.epoch) {
          this.inventory = data
          const valid = new Set((data.items || []).filter(x => x.removable).map(x => x.name))
          this.selectedPackages = this.selectedPackages.filter(name => valid.has(name))
        }
      } catch (error) {
        if (epoch === this.epoch) this.error = this.diagnostic(error)
      } finally {
        if (epoch === this.epoch) this.inventoryLoading = false
      }
    },
    selectAllVisible() {
      const merged = new Set([...this.selectedPackages, ...this.visibleRemovableNames])
      this.selectedPackages = Array.from(merged)
    },
    notifyChange() {
      this.$emit('changed')
      this.$store
        .dispatch('restartStatus/refresh', {
          request: config => this.getRequest(this.$root.prefix + '/system/restart/status', {}, config),
          alive: () => this.visible && !this.expired && !this.frozen,
          force: true,
        })
        .catch(() => undefined)
    },
    pause() {
      this.epoch++
      clearTimeout(this.timer)
      clearTimeout(this.analysisTimer)
      for (const controller of this.requests) controller.abort()
      this.requests.clear()
      this.busy = false
    },
    resume() {
      if (!this.expired && !this.frozen && !document.hidden && this.operationId) {
        this.refreshOperation()
      }
    },
    close() {
      this.$emit('update:visible', false)
    },
    invalidate() {
      if (!this.pending) this.pause()
      this.preview = null
      this.error = ''
      this.conflictBlockers = []
      this.selectedBlockers = []
      this.removeConflicts = []
      if (!this.pending && this.result?.status !== 'not_found') {
        this.operationId = ''
        this.result = null
        sessionStorage.removeItem(this.trackingKey)
      }
    },
    values() {
      return this.input
        .split(/\n/)
        .map(item => item.trim())
        .filter(Boolean)
    },
    diagnostic(error) {
      const body = error?.response?.data || error || {}
      const detail = body.detail || body.details
      const code = typeof detail === 'string' ? detail : detail?.code || body.info || body.message
      const blockers = detail?.conflict_blockers || detail?.issues?.conflict_blockers
      if (Array.isArray(blockers) && blockers.length) {
        this.conflictBlockers = blockers
        this.selectedBlockers = blockers.filter(item => item.risk === 'unreferenced').map(item => item.name)
      }
      const label = reasonText(code)
      return [label || '依赖操作失败', detail?.diagnostic && detail.diagnostic !== code ? detail.diagnostic : '']
        .filter(Boolean)
        .join('：')
    },
    async request(method, path, data) {
      const controller = new AbortController()
      this.requests.add(controller)
      try {
        const fn = { post: 'postRequest', get: 'getRequest', delete: 'deleteRequest' }[method]
        const response = await this[fn](`${this.$root.prefix}${path}`, data || {}, {
          signal: controller.signal,
          suppressErrorToast: true,
        })
        if (!response?.suc) throw response || new Error('无效响应')
        return response.data
      } finally {
        this.requests.delete(controller)
      }
    },
    async confirmUninstallSelected() {
      if (!this.selectedPackages.length || this.busy || this.pending) return
      const byName = new Map((this.inventory?.items || []).map(item => [item.name, item]))
      const selectedItems = this.selectedPackages.map(name => byName.get(name)).filter(Boolean)
      const inUse = selectedItems.filter(item => item.risk === 'in_use_warning')
      const baseCount = selectedItems.filter(item => item.location === 'base' || item.location === 'both').length
      const lines = [`确认卸载选中的 ${selectedItems.length} 个非核心包？`]
      if (baseCount) lines.push(`其中 ${baseCount} 个位于基础环境，卸载后需重启 Bot 完全生效。`)
      if (inUse.length) {
        lines.push(
          `风险提示：以下 ${inUse.length} 个包当前检测到仍被插件使用，强制卸载可能导致对应插件不可用：`
        )
        for (const item of inUse.slice(0, 6)) {
          lines.push(`• ${item.name}（${this.usageSummary(item) || '活跃依赖'}）`)
        }
      }
      try {
        await this.$confirm(lines.join('\n'), inUse.length ? '风险确认：卸载使用中的非核心包' : '确认卸载非核心包', {
          type: inUse.length ? 'warning' : 'info',
          confirmButtonText: inUse.length ? '确认强制卸载' : '确认卸载',
          cancelButtonText: '取消',
          customClass: 'dep-confirm-box',
        })
      } catch (_) {
        return
      }
      await this.executeOperation('uninstall', [...this.selectedPackages])
    },
    async analyze() {
      clearTimeout(this.analysisTimer)
      if (this.busy || this.pending || this.frozen || this.expired) return
      if (!this.values().length) {
        this.error = '请输入至少一个包名'
        return
      }
      const epoch = ++this.epoch
      this.busy = true
      this.error = ''
      this.conflictBlockers = []
      try {
        const result = await this.request('post', '/plugin/dependencies/preview', {
          dependencies: this.values(),
          handle_type: 'install',
          remove_conflicts: this.removeConflicts,
        })
        if (epoch === this.epoch) this.preview = result
      } catch (error) {
        if (epoch === this.epoch) this.error = this.diagnostic(error)
      } finally {
        if (epoch === this.epoch) this.busy = false
      }
    },
    async retryWithRemovedConflicts() {
      if (!this.selectedBlockers.length || this.busy) return
      const byName = new Map(this.conflictBlockers.map(item => [item.name, item]))
      const inUse = this.selectedBlockers.map(name => byName.get(name)).filter(item => item && item.risk === 'in_use_warning')
      if (inUse.length) {
        try {
          await this.$confirm(
            `选中的冲突包中包含正在使用的包：${inUse.map(i => i.name).join('、')}，卸载后对应插件可能失效。是否继续？`,
            '确认移除冲突包',
            { type: 'warning', confirmButtonText: '继续移除并分析', cancelButtonText: '取消' }
          )
        } catch (_) {
          return
        }
      }
      this.removeConflicts = [...this.selectedBlockers]
      this.conflictBlockers = []
      await this.analyze()
    },
    async submitInstall() {
      if (this.busy || this.pending || !this.preview || this.frozen || this.expired) return
      await this.executeOperation('install', this.values(), {
        preview_id: this.preview.preview_id,
        expected_fingerprint: this.preview.fingerprint,
        summary_revision: this.preview.summary_revision,
        remove_conflicts: this.removeConflicts,
      })
    },
    async executeOperation(handleType, dependencies, extra = {}) {
      this.operationId = newOperationId()
      sessionStorage.setItem(this.trackingKey, this.operationId)
      const epoch = ++this.epoch
      this.busy = true
      this.error = ''
      this.result = { status: 'running', apply_mode: 'preparing' }
      try {
        const result = await this.request('post', '/plugin/install_dependencies', {
          dependencies,
          handle_type: handleType,
          operation_id: this.operationId,
          confirmed: true,
          confirm_source_build: true,
          ...extra,
        })
        if (epoch !== this.epoch) return
        this.result = result
        this.preview = null
        this.conflictBlockers = []
        this.removeConflicts = []
        if (handleType === 'uninstall') {
          this.selectedPackages = []
        }
        this.notifyChange()
        await this.loadInventory()
      } catch (error) {
        if (epoch !== this.epoch) return
        this.result = null
        this.operationId = ''
        sessionStorage.removeItem(this.trackingKey)
        this.error = this.diagnostic(error)
      } finally {
        if (epoch === this.epoch) this.busy = false
      }
    },
    async refreshOperation() {
      clearTimeout(this.timer)
      if (!this.operationId || !this.visible || this.frozen || this.expired || document.hidden) return
      const epoch = this.epoch
      const readEpoch = ++this.readEpoch
      try {
        const record = await this.request('get', `/store/operations/${this.operationId}`)
        if (epoch !== this.epoch || readEpoch !== this.readEpoch) return
        const changed = this.result?.status !== record.status || this.result?.apply_mode !== record.result?.apply_mode
        this.result = { ...record.result, status: record.status }
        if (changed) this.notifyChange()
        if (this.result.diagnostic) this.error = this.result.diagnostic
        if (record.status === 'running') this.timer = setTimeout(() => this.refreshOperation(), 1000)
      } catch (error) {
        if (epoch === this.epoch && readEpoch === this.readEpoch) {
          if (error?.info === 'plugin_operation_not_found') {
            this.operationId = ''
            sessionStorage.removeItem(this.trackingKey)
          } else {
            this.error = this.diagnostic(error)
          }
        }
      }
    },
    async cancelOperation() {
      if (this.busy || this.frozen || this.expired || !this.operationId) return
      const identity = this.operationId
      try {
        await this.$confirm('将撤销本次待重启的依赖变更，已生效的环境保持不变。', '撤销待重启操作', {
          type: 'warning',
          confirmButtonText: '确认撤销',
          cancelButtonText: '保留',
        })
      } catch (_) {
        return
      }
      const epoch = ++this.epoch
      this.busy = true
      this.error = ''
      try {
        await this.request('delete', `/store/transactions/pending/${identity}`)
        if (epoch !== this.epoch) return
        this.preview = null
        await this.refreshOperation()
        this.notifyChange()
      } catch (error) {
        if (epoch === this.epoch) this.error = this.diagnostic(error)
      } finally {
        if (epoch === this.epoch) this.busy = false
      }
    },
    showOperation() {
      if (!this.operationId || this.$store.state.pluginOperation.active) return
      const operationId = startPluginOperation(this.$store, {
        operationId: this.operationId,
        action: this.mode === 'inventory' ? 'uninstall' : 'install',
        pluginName: '依赖管理',
        store: 'nonebot',
      })
      this.$store.commit('FINISH_PLUGIN_OPERATION', {
        operationId,
        status: 'pending',
        title: '依赖变更等待重启',
        message: '重启并通过启动验证后生效。',
        applyMode: 'restart_pending',
        restartAvailable: this.result?.restart_available,
        accessUrls: this.result?.access_urls || [],
        accessTargets: this.result?.access_targets || [],
      })
    },
  },
}
</script>

<style scoped>
.dep-mode-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.dep-summary-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dep-pill {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--bg-color);
  color: var(--text-color-secondary);
  border: 1px solid var(--border-color-light);
}

.dep-pill.is-core {
  color: var(--info-color);
}

.dep-pill.is-warn {
  color: var(--warning-color);
}

.dep-pill.is-clean {
  color: var(--success-color);
}

.dep-alert {
  margin-bottom: 12px;
}

.inventory-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.toolbar-search {
  flex: 1 1 220px;
}

.toolbar-filter {
  flex: 0 1 220px;
}

.selection-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 2px 8px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.selection-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pkg-list {
  max-height: min(420px, 52vh);
  overflow-y: auto;
  border: 1px solid var(--border-color-light);
  border-radius: 12px;
  background: var(--bg-color);
}

.pkg-empty {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-color-secondary);
  font-size: 13px;
}

.pkg-row {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-color-light);
  background: var(--bg-color-secondary);
  transition: background-color 0.15s ease;
}

.pkg-row:last-child {
  border-bottom: none;
}

.pkg-row:hover {
  background: var(--bg-color-hover);
}

.pkg-row.is-selected {
  background: var(--palette-tint);
}

.pkg-row.is-core {
  opacity: 0.78;
}

.pkg-row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pkg-check {
  margin-right: 0;
}

.pkg-name {
  font-weight: 600;
  color: var(--text-color);
}

.pkg-ver {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.pkg-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pkg-usage {
  margin-top: 6px;
  padding-left: 24px;
  font-size: 12px;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}

.conflict-panel {
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--border-color);
  background: var(--bg-color);
}

.conflict-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--text-color);
}

.conflict-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 200px;
  overflow-y: auto;
}

.conflict-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--bg-color-secondary);
  border: 1px solid var(--border-color-light);
}

.preview-box {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}

.dependency-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--border-color-light);
}

.dependency-row:last-of-type {
  border-bottom: none;
}

.preview-note {
  margin-top: 8px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.impact-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--bg-color-secondary);
  border: 1px solid var(--el-color-warning);
  font-size: 12px;
  color: var(--warning-color);
}

.impact-row {
  margin-top: 4px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--text-color);
}

.dep-result-box {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
}

.dependency-result {
  margin: 0;
  color: var(--text-color);
  overflow-wrap: anywhere;
}

.op-id {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-color-secondary);
}

::v-deep .el-dialog__footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

::v-deep .el-checkbox__label {
  white-space: normal;
}
</style>
