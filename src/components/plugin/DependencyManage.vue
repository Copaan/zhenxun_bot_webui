<template>
  <div class="zx-page dep-manage-page">
    <header class="zx-page-header">
      <div>
        <h1>依赖管理</h1>
      </div>
      <div class="zx-page-actions">
        <el-button
          size="small"
          type="primary"
          icon="el-icon-plus"
          :disabled="busy || frozen || expired"
          @click="openInstallDialog()"
        >
          安装或调整版本
        </el-button>
        <el-button
          size="small"
          icon="el-icon-document"
          :disabled="!inventory || loading"
          @click="exportExtraRequirements"
        >
          导出非核心清单
        </el-button>
        <el-button
          size="small"
          icon="el-icon-refresh"
          :loading="loading"
          :disabled="busy || frozen || expired"
          @click="loadInventory"
        >
          刷新
        </el-button>
      </div>
    </header>

    <el-alert v-if="error" type="error" :title="error" :closable="false" class="dep-banner" />
    <el-alert
      v-if="lastMessage"
      type="success"
      :title="lastMessage"
      show-icon
      class="dep-banner"
      @close="lastMessage = ''"
    />

    <!-- 顶部 4 格可点击摘要卡 -->
    <section v-if="inventory" class="dep-stat-grid">
      <button
        type="button"
        class="dep-stat-card"
        :class="{ 'is-active': filterType === 'in_use_warning' }"
        @click="toggleCardFilter('in_use_warning')"
      >
        <span class="stat-label">活跃非核心（源码导入·已加载）</span>
        <strong class="stat-value is-warn">{{ counts.in_use_warning }}</strong>
      </button>
      <button
        type="button"
        class="dep-stat-card"
        :class="{ 'is-active': filterType === 'unreferenced' }"
        @click="toggleCardFilter('unreferenced')"
      >
        <span class="stat-label">未检测到引用（可安全清理）</span>
        <strong class="stat-value is-clean">{{ counts.unreferenced }}</strong>
      </button>
      <button
        type="button"
        class="dep-stat-card"
        :class="{ 'is-active': filterType === 'has_conflict', 'is-alert': counts.has_conflict > 0 }"
        @click="toggleCardFilter('has_conflict')"
      >
        <span class="stat-label">存在版本冲突</span>
        <strong class="stat-value is-danger">{{ counts.has_conflict }}</strong>
      </button>
      <button
        type="button"
        class="dep-stat-card"
        :class="{ 'is-active': filterType === 'protected' }"
        @click="toggleCardFilter('protected')"
      >
        <span class="stat-label">核心受保护 / 总包数</span>
        <strong class="stat-value is-core">{{ counts.core_protected }} <small>/ {{ inventory.total }}</small></strong>
      </button>
    </section>

    <!-- 筛选与批量操作栏 -->
    <section class="zx-panel dep-toolbar">
      <div class="toolbar-row">
        <el-input
          v-model.trim="search"
          size="small"
          clearable
          prefix-icon="el-icon-search"
          placeholder="搜索包名、模块名或导入文件"
          class="toolbar-search"
        />
        <el-select v-model="filterType" size="small" class="toolbar-select" aria-label="状态筛选">
          <el-option label="可卸载（全部非核心）" value="removable" />
          <el-option label="未检测到引用" value="unreferenced" />
          <el-option label="使用中（含源码导入/已加载）" value="in_use_warning" />
          <el-option label="存在版本冲突" value="has_conflict" />
          <el-option label="开发工具链" value="dev_only" />
          <el-option label="核心受保护" value="protected" />
          <el-option label="全部依赖包" value="all" />
        </el-select>
        <el-select v-model="locationFilter" size="small" class="toolbar-layer" aria-label="所在层筛选">
          <el-option label="全部环境层" value="all" />
          <el-option label="插件依赖层" value="layer" />
          <el-option label="基础环境 (.venv)" value="base" />
        </el-select>
      </div>
      <div class="toolbar-actions">
        <div class="quick-select">
          <el-button
            size="mini"
            plain
            :disabled="!visibleRemovableNames.length || busy"
            @click="selectAllVisible"
          >
            全选当前可卸载（{{ visibleRemovableNames.length }}）
          </el-button>
          <el-button
            v-if="unreferencedConflictNames.length"
            size="mini"
            type="warning"
            plain
            :disabled="busy"
            @click="selectUnreferencedConflicts"
          >
            选中未引用冲突包（{{ unreferencedConflictNames.length }}）
          </el-button>
          <el-button
            v-if="selectedPackages.length"
            size="mini"
            type="text"
            :disabled="busy"
            @click="selectedPackages = []"
          >
            清空已选
          </el-button>
        </div>
        <div class="bulk-right">
          <span class="selected-hint">已选 {{ selectedPackages.length }} 项</span>
          <el-button
            size="small"
            type="danger"
            icon="el-icon-delete"
            :loading="busy"
            :disabled="!selectedPackages.length || frozen || expired"
            @click="confirmUninstall(selectedPackages)"
          >
            卸载选中包
          </el-button>
        </div>
      </div>
    </section>

    <!-- 主工作区：包列表 + 宽屏右侧详情 -->
    <section class="dep-workspace">
      <div v-loading="loading" class="zx-panel dep-list-panel">
        <div v-if="!loading && !filteredItems.length" class="dep-empty">
          没有匹配的依赖包
        </div>
        <div
          v-for="item in filteredItems"
          :key="item.name"
          class="dep-row"
          :class="{
            'is-core': item.core_protected,
            'is-selected': selectedPackages.includes(item.name),
            'is-active': activePackage && activePackage.name === item.name,
          }"
          @click="openDetail(item)"
        >
          <div class="dep-row-head">
            <div class="dep-row-left" @click.stop>
              <el-checkbox
                v-model="selectedPackages"
                :label="item.name"
                :disabled="!item.removable || busy"
                class="dep-checkbox"
              >
                <span class="sr-only">{{ item.name }}</span>
              </el-checkbox>
              <button type="button" class="pkg-title-btn" @click="openDetail(item)">
                <code>{{ item.name }}</code>
                <span class="pkg-ver">{{ item.version }}</span>
              </button>
            </div>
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
          <div v-if="usageSummary(item)" class="pkg-usage">{{ usageSummary(item) }}</div>
        </div>
      </div>

      <!-- 宽屏常驻详情面板 -->
      <aside v-if="activePackage" class="zx-panel dep-detail-pane">
        <div class="detail-head">
          <div>
            <h2><code>{{ activePackage.name }}</code></h2>
            <span class="detail-sub">版本 {{ activePackage.version }} · {{ locationLabel(activePackage.location) }}</span>
          </div>
          <el-button type="text" icon="el-icon-close" aria-label="关闭详情" @click="activePackage = null" />
        </div>

        <div class="detail-tags">
          <el-tag size="small" :type="riskTagType(activePackage.risk)" effect="plain">
            {{ riskLabel(activePackage.risk) }}
          </el-tag>
          <el-tag v-if="(activePackage.tags || []).includes('has_conflict')" size="small" type="danger" effect="plain">
            存在版本冲突
          </el-tag>
        </div>

        <div v-if="(activePackage.conflicts || []).length" class="detail-section is-danger">
          <h3>版本冲突明细</h3>
          <div v-for="(c, idx) in activePackage.conflicts" :key="idx" class="conflict-line">
            <code>{{ c.owner }}</code> 要求 <code>{{ c.requirement }}</code>，实际 <code>{{ c.actual || '缺失' }}</code>
          </div>
        </div>

        <div class="detail-section">
          <h3>顶层模块</h3>
          <div class="chip-wrap">
            <code v-for="m in activePackage.modules || []" :key="m" class="mini-chip">{{ m }}</code>
            <span v-if="!(activePackage.modules || []).length" class="muted">无</span>
          </div>
        </div>

        <div class="detail-section">
          <h3>源码静态导入</h3>
          <div v-if="Object.keys(activePackage.imported_files || {}).length" class="file-list">
            <div v-for="(files, mod) in activePackage.imported_files" :key="mod" class="file-group">
              <strong>{{ mod }}</strong>
              <div v-for="f in files" :key="f" class="file-path">{{ f }}</div>
            </div>
          </div>
          <span v-else class="muted">未扫描到源码静态导入</span>
        </div>

        <div class="detail-section">
          <h3>运行时已加载模块</h3>
          <div v-if="(activePackage.loaded_modules || []).length" class="chip-wrap">
            <code v-for="m in activePackage.loaded_modules" :key="m" class="mini-chip">{{ m }}</code>
          </div>
          <span v-else class="muted">当前进程未加载</span>
        </div>

        <div class="detail-section">
          <h3>被哪些活跃包依赖（{{ (activePackage.dependents || []).length }}）</h3>
          <div v-if="(activePackage.dependents || []).length" class="chip-wrap">
            <button
              v-for="dep in activePackage.dependents"
              :key="dep"
              type="button"
              class="link-chip"
              @click="jumpToPackage(dep)"
            >
              {{ dep }}
            </button>
          </div>
          <span v-else class="muted">无</span>
        </div>

        <div class="detail-section">
          <h3>直接依赖（{{ (activePackage.requires || []).length }}）</h3>
          <div v-if="(activePackage.requires || []).length" class="chip-wrap">
            <button
              v-for="req in activePackage.requires"
              :key="req"
              type="button"
              class="link-chip"
              @click="jumpToPackage(req)"
            >
              {{ req }}
            </button>
          </div>
          <span v-else class="muted">无</span>
        </div>

        <div v-if="activePackage.location_path" class="detail-section">
          <h3>安装目录</h3>
          <div class="file-path">{{ activePackage.location_path }}</div>
        </div>

        <div class="detail-actions">
          <el-button
            size="small"
            plain
            :disabled="busy || activePackage.core_protected"
            @click="openInstallDialog([`${activePackage.name}==${activePackage.version}`])"
          >
            调整版本
          </el-button>
          <el-button
            size="small"
            type="danger"
            :loading="busy"
            :disabled="!activePackage.removable || frozen || expired"
            @click="confirmUninstall([activePackage.name])"
          >
            卸载此包
          </el-button>
        </div>
      </aside>
    </section>

    <ManualDependencyDialog
      :visible.sync="installDialogVisible"
      :packages="installDialogPackages"
      initial-mode="install"
      @changed="onDialogChanged"
    />
  </div>
</template>

<script>
import ManualDependencyDialog from '@/components/plugin/ManualDependencyDialog.vue'
import { notifyRestartStatusChanged } from '@/utils/apply-result'
import { newOperationId, reasonText } from '@/utils/plugin-operation'
import { isBusinessNetworkFrozen, onBusinessNetworkChange } from '@/utils/restart-network'

export default {
  name: 'DependencyManage',
  components: { ManualDependencyDialog },
  data: () => ({
    inventory: null,
    loading: false,
    busy: false,
    error: '',
    lastMessage: '',
    search: '',
    filterType: 'removable',
    locationFilter: 'all',
    selectedPackages: [],
    activePackage: null,
    installDialogVisible: false,
    installDialogPackages: [],
    frozen: isBusinessNetworkFrozen(),
    expired: false,
  }),
  computed: {
    counts() {
      return (
        this.inventory?.counts || {
          core_protected: 0,
          in_use_warning: 0,
          dev_only: 0,
          unreferenced: 0,
          has_conflict: 0,
          layer: 0,
        }
      )
    },
    filteredItems() {
      const items = this.inventory?.items || []
      const kw = this.search.trim().toLowerCase()
      return items.filter(item => {
        if (this.filterType === 'removable' && !item.removable) return false
        if (this.filterType === 'protected' && !item.core_protected) return false
        if (this.filterType === 'unreferenced' && item.risk !== 'unreferenced') return false
        if (this.filterType === 'in_use_warning' && item.risk !== 'in_use_warning') return false
        if (this.filterType === 'dev_only' && item.risk !== 'dev_only') return false
        if (this.filterType === 'has_conflict' && !(item.tags || []).includes('has_conflict')) return false
        if (this.locationFilter === 'layer' && item.location === 'base') return false
        if (this.locationFilter === 'base' && item.location === 'layer') return false
        if (!kw) return true
        const hay = [
          item.name,
          item.version,
          ...(item.modules || []),
          ...Object.keys(item.imported_by || {}),
          ...Object.values(item.imported_by || {}),
          ...(item.dependents || []),
        ]
          .join(' ')
          .toLowerCase()
        return hay.includes(kw)
      })
    },
    visibleRemovableNames() {
      return this.filteredItems.filter(item => item.removable).map(item => item.name)
    },
    unreferencedConflictNames() {
      return (this.inventory?.items || [])
        .filter(
          item =>
            item.removable &&
            item.risk === 'unreferenced' &&
            (item.tags || []).includes('has_conflict')
        )
        .map(item => item.name)
    },
  },
  created() {
    this.onExpired = () => {
      this.expired = true
    }
    window.addEventListener('zhenxun-auth-expired', this.onExpired)
    this.unsubscribe = onBusinessNetworkChange(value => {
      this.frozen = value
    })
  },
  mounted() {
    if (this.$route.query.filter) {
      this.filterType = String(this.$route.query.filter)
    }
    this.loadInventory()
  },
  beforeDestroy() {
    this.unsubscribe?.()
    window.removeEventListener('zhenxun-auth-expired', this.onExpired)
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
    locationLabel(loc) {
      return { base: '基础环境', layer: '依赖层', both: '双层' }[loc] || loc
    },
    usageSummary(item) {
      const parts = []
      const imported = Object.entries(item.imported_by || {})
      if (imported.length) {
        parts.push(
          '源码导入：' +
            imported
              .slice(0, 2)
              .map(([m, f]) => `${m} (${f})`)
              .join('、')
        )
      }
      if ((item.loaded_modules || []).length) {
        parts.push('已加载：' + item.loaded_modules.slice(0, 3).join('、'))
      }
      if ((item.dependents || []).length) {
        parts.push('被依赖：' + item.dependents.slice(0, 3).join('、'))
      }
      return parts.join(' ｜ ')
    },
    toggleCardFilter(next) {
      this.filterType = this.filterType === next ? 'removable' : next
    },
    async loadInventory() {
      if (this.frozen || this.expired) return
      this.loading = true
      this.error = ''
      try {
        const res = await this.getRequest(`${this.$root.prefix}/plugin/dependencies/inventory`, {}, { suppressErrorToast: true })
        if (!res?.suc) throw new Error(res?.info || '获取依赖清单失败')
        this.inventory = res.data
        const valid = new Set((res.data.items || []).filter(i => i.removable).map(i => i.name))
        this.selectedPackages = this.selectedPackages.filter(n => valid.has(n))
        if (this.activePackage) {
          this.activePackage = (res.data.items || []).find(i => i.name === this.activePackage.name) || null
        }
      } catch (err) {
        this.error = err?.response?.data?.info || err?.message || '依赖清单加载失败'
      } finally {
        this.loading = false
      }
    },
    selectAllVisible() {
      this.selectedPackages = Array.from(new Set([...this.selectedPackages, ...this.visibleRemovableNames]))
    },
    selectUnreferencedConflicts() {
      this.filterType = 'has_conflict'
      this.selectedPackages = Array.from(new Set([...this.selectedPackages, ...this.unreferencedConflictNames]))
    },
    openDetail(item) {
      this.activePackage = item
    },
    jumpToPackage(name) {
      const found = (this.inventory?.items || []).find(i => i.name === name)
      if (found) {
        this.activePackage = found
      }
    },
    openInstallDialog(packages = []) {
      this.installDialogPackages = Array.isArray(packages) ? packages : []
      this.installDialogVisible = true
    },
    onDialogChanged() {
      this.loadInventory()
    },
    exportExtraRequirements() {
      const lines = (this.inventory?.items || [])
        .filter(item => item.removable && item.risk !== 'dev_only')
        .map(item => `${item.name}==${item.version}`)
      const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'zhenxun-extra-requirements.txt'
      link.click()
      URL.revokeObjectURL(url)
    },
    async confirmUninstall(names) {
      if (!names.length || this.busy || this.frozen || this.expired) return
      const byName = new Map((this.inventory?.items || []).map(i => [i.name, i]))
      const targets = names.map(n => byName.get(n)).filter(Boolean)
      const inUse = targets.filter(i => i.risk === 'in_use_warning')
      const baseCount = targets.filter(i => i.location !== 'layer').length
      const lines = [`确认卸载选中的 ${targets.length} 个非核心依赖包？`]
      if (baseCount) lines.push(`其中 ${baseCount} 个位于基础环境，卸载后需重启 Bot 完全生效。`)
      if (inUse.length) {
        lines.push(`风险提示：以下 ${inUse.length} 个包当前检测到仍被插件使用，强制卸载可能影响对应插件：`)
        for (const item of inUse.slice(0, 6)) {
          lines.push(`• ${item.name}（${this.usageSummary(item) || '活跃依赖'}）`)
        }
      }
      try {
        await this.$confirm(lines.join('\n'), inUse.length ? '风险确认：卸载使用中的非核心包' : '确认卸载非核心包', {
          type: inUse.length ? 'warning' : 'info',
          confirmButtonText: inUse.length ? '确认强制卸载' : '确认卸载',
          cancelButtonText: '取消',
        })
      } catch (_) {
        return
      }
      this.busy = true
      this.error = ''
      try {
        const res = await this.postRequest(
          `${this.$root.prefix}/plugin/install_dependencies`,
          {
            dependencies: [...names],
            handle_type: 'uninstall',
            operation_id: newOperationId(),
            confirmed: true,
            confirm_source_build: true,
          },
          { suppressErrorToast: true }
        )
        if (!res?.suc) throw new Error(reasonText(res?.info) || '卸载失败')
        this.selectedPackages = this.selectedPackages.filter(n => !names.includes(n))
        this.lastMessage = res.info || `已处理 ${names.length} 个非核心依赖的卸载，重启后完全生效。`
        notifyRestartStatusChanged()
        await this.loadInventory()
      } catch (err) {
        this.error = reasonText(err?.response?.data?.info || err?.message || '卸载失败')
      } finally {
        this.busy = false
      }
    },
  },
}
</script>

<style scoped>
.dep-manage-page {
  padding-bottom: 28px;
}

.dep-banner {
  margin-bottom: 14px;
}

.dep-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.dep-stat-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--border-color-light);
  background: var(--bg-color-secondary);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.dep-stat-card:hover {
  border-color: var(--primary-color-light);
}

.dep-stat-card.is-active {
  border-color: var(--primary-color);
  background: var(--palette-tint);
}

.dep-stat-card.is-alert {
  border-color: var(--el-color-danger);
}

.stat-label {
  font-size: 12px;
  color: var(--text-color-secondary);
}

.stat-value {
  font-size: 24px;
  line-height: 1.1;
  color: var(--text-color);
}

.stat-value small {
  font-size: 13px;
  font-weight: 400;
  color: var(--text-color-secondary);
}

.stat-value.is-warn { color: var(--warning-color); }
.stat-value.is-clean { color: var(--success-color); }
.stat-value.is-danger { color: var(--danger-color); }
.stat-value.is-core { color: var(--info-color); }

.dep-toolbar {
  margin-bottom: 14px;
  padding: 14px 16px;
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.toolbar-search { flex: 1 1 240px; }
.toolbar-select { flex: 0 1 220px; }
.toolbar-layer { flex: 0 1 170px; }

.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.quick-select,
.bulk-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.selected-hint {
  font-size: 12px;
  color: var(--text-color-secondary);
}

.dep-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
  gap: 14px;
  align-items: start;
}

.dep-workspace:not(:has(.dep-detail-pane)) {
  grid-template-columns: minmax(0, 1fr);
}

.dep-list-panel {
  padding: 0;
  overflow: hidden;
  max-height: 68vh;
  overflow-y: auto;
}

.dep-empty {
  padding: 48px 16px;
  text-align: center;
  color: var(--text-color-secondary);
}

.dep-row {
  padding: 11px 14px;
  border-bottom: 1px solid var(--border-color-light);
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.dep-row:last-child {
  border-bottom: none;
}

.dep-row:hover {
  background: var(--bg-color-hover);
}

.dep-row.is-selected {
  background: var(--palette-tint);
}

.dep-row.is-active {
  box-shadow: inset 3px 0 0 var(--primary-color);
}

.dep-row.is-core {
  opacity: 0.78;
}

.dep-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dep-row-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dep-checkbox {
  margin-right: 0;
}

.pkg-title-btn {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--text-color);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
}

.pkg-title-btn:hover code {
  color: var(--primary-color);
}

.pkg-ver {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-color-secondary);
}

.pkg-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pkg-usage {
  margin-top: 5px;
  padding-left: 26px;
  font-size: 12px;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}

.dep-detail-pane {
  padding: 16px;
  position: sticky;
  top: 14px;
  max-height: 68vh;
  overflow-y: auto;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.detail-head h2 {
  margin: 0;
  font-size: 16px;
  overflow-wrap: anywhere;
}

.detail-sub {
  font-size: 12px;
  color: var(--text-color-secondary);
}

.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 12px;
}

.detail-section {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border-color-light);
}

.detail-section h3 {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--text-color-secondary);
}

.detail-section.is-danger {
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--el-color-danger);
  background: var(--bg-color);
}

.conflict-line {
  font-size: 12px;
  color: var(--danger-color);
  margin-top: 4px;
  overflow-wrap: anywhere;
}

.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mini-chip,
.link-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--bg-color);
  border: 1px solid var(--border-color-light);
  color: var(--text-color);
}

.link-chip {
  cursor: pointer;
}

.link-chip:hover {
  border-color: var(--primary-color);
  color: var(--primary-color);
}

.file-group {
  margin-bottom: 6px;
  font-size: 12px;
}

.file-path {
  font-size: 12px;
  font-family: Consolas, monospace;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
  line-height: 1.45;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--border-color-light);
}

.muted {
  font-size: 12px;
  color: var(--text-color-secondary);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 960px) {
  .dep-stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dep-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
  .dep-detail-pane {
    position: static;
    max-height: none;
  }
}
</style>
