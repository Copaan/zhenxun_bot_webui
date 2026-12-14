<template>
  <main class="policy-page" v-loading="loading">
    <header class="page-header">
      <div>
        <h1>启用策略</h1>
        <el-button size="small" :disabled="saving" @click="openTransfer">导入 / 导出</el-button>
      </div>
      <div class="header-actions" v-if="policyScope === 'account'">
        <el-button v-if="account && !editingPolicy" icon="el-icon-document-copy" @click="openCopyDialog">复制账号设置</el-button>
        <el-button icon="el-icon-collection" @click="policyDialogVisible = true">策略管理</el-button>
        <el-button v-if="account" type="primary" icon="el-icon-plus" @click="openCreatePolicy">新建策略</el-button>
      </div>
    </header>

    <el-alert v-if="loadError" :title="loadError" type="error" show-icon :closable="false">
      <el-button slot="default" size="mini" @click="loadAll">重新加载</el-button>
    </el-alert>

    <div v-if="accounts.length" class="mobile-account-select">
      <el-select :value="selectedBotId" filterable @change="selectAccount" placeholder="选择机器人账号" :disabled="saving">
        <el-option v-for="item in accounts" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id">
          <div class="identity-option"><el-avatar :size="24" :src="accountAvatar(item)" icon="el-icon-user-solid" /><span>{{ accountLabel(item) }}</span></div>
        </el-option>
      </el-select>
    </div>

    <div v-if="accounts.length || editingPolicy" class="policy-workbench" :class="{ 'template-only': !accounts.length }">
      <aside v-if="accounts.length" class="account-pane">
        <div class="pane-heading">
          <strong>机器人账号</strong>
          <span>{{ accounts.length }}</span>
        </div>
        <el-input v-model="accountSearch" size="small" clearable prefix-icon="el-icon-search" placeholder="搜索账号" />
        <div class="account-list">
          <button
            v-for="item in filteredAccounts"
            :key="item.bot_id"
            type="button"
            :disabled="saving"
            :class="{ active: item.bot_id === selectedBotId }"
            @click="selectAccount(item.bot_id)"
          >
            <div class="account-avatar"><el-avatar :size="36" :src="accountAvatar(item)" icon="el-icon-user-solid" /><i class="connection-dot" :class="{ online: item.connected }"></i></div>
            <span :title="accountLabel(item)">
              <strong>{{ accountName(item) }}</strong>
              <small>{{ item.bot_id }}</small>
              <small v-if="item.bot_enabled === false" class="bot-off">全局开关已关闭</small>
            </span>
            <em>{{ item.policy ? item.policy.name : "独立" }}</em>
          </button>
        </div>
        <div v-if="policyScope === 'group'" class="group-pane">
          <strong>已记录群 · {{ groups.length }}</strong>
          <p class="known-groups-hint">仅含已同步或收到过消息的群，非实时列表。</p>
          <p v-if="!groups.length" class="known-groups-hint">{{ loading ? "正在读取此 Bot 的群列表…" : "此 Bot 暂无已记录群，连接同步或收到群消息后会更新。" }}</p>
          <div class="account-list group-list">
          <button v-for="group in groups" :key="groupKey(group)" type="button" :disabled="saving" :class="{ active: groupKey(group) === selectedGroupKey }" @click="selectGroup(groupKey(group))">
            <el-avatar :size="36" :src="groupAvatar(group)" icon="el-icon-chat-dot-round" /><span :title="group.group_name || '该群名称尚未同步，不代表数据库损坏'"><strong>{{ group.group_name || '群名未同步' }}</strong><small>{{ group.group_id }}{{ group.channel_id ? '/' + group.channel_id : '' }}</small></span>
          </button>
          </div>
        </div>
      </aside>

      <section v-if="account || editingPolicy" class="editor-pane">
        <div v-if="!editingPolicy" class="scope-toolbar">
          <el-radio-group :value="policyScope" @input="selectScope" size="small" :disabled="saving">
            <el-radio-button label="account">账号设置</el-radio-button>
            <el-radio-button label="group">群聊设置</el-radio-button>
            <el-radio-button label="private">私聊设置</el-radio-button>
          </el-radio-group>
          <el-select v-if="policyScope === 'group'" :value="selectedGroupKey" @change="selectGroup" filterable placeholder="选择该 Bot 的已知群" :disabled="saving">
            <el-option v-for="group in groups" :key="groupKey(group)" :value="groupKey(group)" :label="`${group.group_name || '群名未同步'} (${group.group_id}${group.channel_id ? '/' + group.channel_id : ''})`">
              <div class="identity-option"><el-avatar :size="24" :src="groupAvatar(group)" icon="el-icon-chat-dot-round" /><span>{{ group.group_name || '群名未同步' }} ({{ group.group_id }})</span></div>
            </el-option>
          </el-select>
          <span v-if="policyScope === 'private'" class="scope-label">所有私聊</span>
        </div>
        <el-alert v-if="policyScope === 'group' && !groupAccount" title="请先在上方选择群（仅显示已同步或收到过消息的群）。" type="info" :closable="false" />
        <div class="editor-heading">
          <div>
            <button v-if="editingPolicy" type="button" class="back-button" @click="leavePolicyEditor" title="返回账号设置">
              <i class="el-icon-back"></i>
            </button>
            <div class="editor-identity"><el-avatar v-if="!editingPolicy" :size="40" :src="editorAvatar" :icon="policyScope === 'group' ? 'el-icon-chat-dot-round' : 'el-icon-user-solid'" /><h2>{{ editorTitle }}</h2></div>
            <p v-if="editingPolicy">修改立即生效，同步影响 {{ editingPolicy.bound_bot_ids.length }} 个绑定账号</p>
            <p v-else>{{ account.platform }} · {{ account.connected ? "在线" : "离线" }}</p>
          </div>
          <div class="editor-status">
            <el-tag v-if="editingPolicy" size="small">共享策略</el-tag>
            <el-tag v-else-if="policyScope === 'group'" size="small" type="info">Bot 独立群设置</el-tag>
            <el-tag v-else-if="account.mode === 'linked'" size="small" type="warning">{{ account.policy.name }}</el-tag>
            <el-tag v-else size="small" type="info">独立设置</el-tag>
            <el-tooltip v-if="!editingPolicy && policyScope === 'account'" :disabled="!account.connected" content="在线账号不能删除" placement="top">
              <span><el-button size="small" type="danger" plain icon="el-icon-delete" :disabled="account.connected || saving" :loading="deletingAccount" @click="deleteAccount">删除账号</el-button></span>
            </el-tooltip>
          </div>
        </div>
        <el-alert v-if="botDisabled" class="bot-off-alert" type="warning" show-icon :closable="false" title="全局开关已关闭，普通功能暂停响应（超管不受影响），请在机器人控制台重新开启。" />


        <el-form
          v-if="editingPolicy"
          class="policy-meta-form"
          label-position="top"
        >
          <el-form-item label="策略名称">
            <el-input v-model="editingPolicy.name" maxlength="80" :disabled="saving" @change="savePolicyMeta" />
          </el-form-item>
          <el-form-item label="说明">
            <el-input
              v-model="editingPolicy.description"
              maxlength="255"
              placeholder="可选"
              :disabled="saving"
              @change="savePolicyMeta"
            />
          </el-form-item>
        </el-form>

        <template v-if="policyScope === 'account' || groupAccount || privateAccount">
        <div class="feature-sticky">
        <div class="feature-toolbar">
          <el-radio-group v-model="activeKind" size="small">
            <el-radio-button label="plugins">插件</el-radio-button>
            <el-radio-button label="tasks">被动技能</el-radio-button>
          </el-radio-group>
          <el-input v-model="featureSearch" size="small" clearable prefix-icon="el-icon-search" placeholder="搜索名称或模块" />
          <el-select v-model="statusFilter" size="small" placeholder="全部状态">
            <el-option label="全部状态" value="all" />
            <el-option :label="`${editingPolicy ? '策略' : policyScope === 'group' ? '本群' : '账号'}启用`" value="enabled" />
            <el-option :label="`${editingPolicy ? '策略' : policyScope === 'group' ? '本群' : '账号'}禁用`" value="disabled" />
            <el-option label="全局不可用" value="unavailable" />
          </el-select>
        </div>

        <div class="batch-toolbar">
          <el-checkbox :value="allFilteredSelected" :indeterminate="someFilteredSelected" :disabled="!filteredFeatures.length" @change="toggleFilteredSelection">全选筛选结果（{{ filteredFeatures.length }}）</el-checkbox>
          <span>{{ selectedModules.length }} 项已选择</span>
          <el-button size="mini" icon="el-icon-check" :disabled="!selectedModules.length || saving" @click="setSelectedEnabled(true)">启用所选</el-button>
          <el-button size="mini" icon="el-icon-close" :disabled="!selectedModules.length || saving" @click="setSelectedEnabled(false)">禁用所选</el-button>
        </div>
        </div>

        <div class="feature-table">
          <div class="feature-row feature-head">
            <span></span><span>功能</span><span>类型</span><span>最终状态</span><span>{{ editingPolicy ? '共享策略设置' : policyScope === 'group' ? '本群设置' : '账号设置' }}</span>
          </div>
          <div v-for="item in visibleFeatures" :key="item.module" class="feature-row">
            <el-checkbox v-model="selectedModules" :label="item.module"><span></span></el-checkbox>
            <div class="feature-name">
              <strong>{{ item.name }}</strong>
              <small>{{ item.module }}</small>
            </div>
            <span><el-tag size="mini" type="info">{{ typeLabel(item) }}</el-tag></span>
            <span>
              <el-tag size="mini" :type="effectiveType(item)">{{ effectiveLabel(item) }}</el-tag>
            </span>
            <span class="layer-cell">
              <el-switch :value="isEnabled(item.module)" :disabled="saving" @change="setFeatureEnabled(item.module, $event)" />
              <el-tooltip v-if="groupAccount && !editingPolicy" :content="isForced(item.module) ? '已被超管锁定，点击解除' : '超管锁定：本群禁用且群管理员无法开启'" placement="top">
                <el-button type="text" size="mini" :icon="isForced(item.module) ? 'el-icon-lock' : 'el-icon-unlock'" :class="{ 'is-locked': isForced(item.module) }" :disabled="saving" @click="toggleLock(item.module)" />
              </el-tooltip>
            </span>
          </div>
          <div v-if="!filteredFeatures.length" class="empty-state">没有符合条件的功能</div>
          <div v-else-if="remainingCount" class="load-more">
            <el-button size="small" @click="showMoreFeatures">加载更多（剩余 {{ remainingCount }} 条）</el-button>
          </div>
        </div>

        </template>
      </section>
      <section v-else class="empty-editor">请选择机器人账号</section>
    </div>
    <section v-else-if="!loading && !loadError" class="empty-policy" role="status">
      <palette-icon name="bot" :size="44" />
      <strong>暂无机器人账号</strong>
      <el-button v-if="menuAvailable('/protocol')" type="primary" size="small" @click="$router.push('/protocol')">接入机器人</el-button>
    </section>

    <el-dialog append-to-body title="新建共享策略" :visible.sync="createDialogVisible" width="520px" custom-class="policy-dialog">
      <el-form label-position="top">
        <el-form-item label="策略名称"><el-input v-model="createForm.name" maxlength="80" /></el-form-item>
        <el-form-item label="说明"><el-input v-model="createForm.description" maxlength="255" /></el-form-item>
        <el-form-item><el-checkbox v-model="createForm.bindCurrent">创建后绑定当前账号</el-checkbox></el-form-item>
        <p v-if="account" class="dialog-note">初始内容复制自「{{ accountLabel(account) }}」的当前设置。</p>
      </el-form>
      <span slot="footer"><el-button @click="createDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" @click="createPolicy">创建策略</el-button></span>
    </el-dialog>

    <el-dialog append-to-body title="共享策略管理" :visible.sync="policyDialogVisible" width="700px" custom-class="policy-dialog">
      <div class="policy-list">
        <div v-for="policy in policies" :key="policy.id" class="policy-list-row">
          <span>
            <strong>{{ policy.name }}</strong>
            <small>{{ policy.bound_bot_ids.length }} 个账号 · 禁用 {{ policy.block_plugins.length }} 个插件 / {{ policy.block_tasks.length }} 个被动</small>
            <small v-if="policy.bound_bot_ids.length">{{ boundAccountNames(policy) }}</small>
          </span>
          <div>
            <el-button size="mini" icon="el-icon-link" @click="openBindDialog(policy)">分配</el-button>
            <el-button size="mini" icon="el-icon-edit" @click="editPolicy(policy)">编辑</el-button>
            <el-button size="mini" type="danger" icon="el-icon-delete" :loading="deletingPolicyId === policy.id" :disabled="policy.bound_bot_ids.length > 0 || Boolean(deletingPolicyId) || deleteConfirming || saving || dialogSaving" @click="deletePolicy(policy)">删除</el-button>
          </div>
        </div>
        <div v-if="!policies.length" class="empty-state">尚未创建共享策略</div>
      </div>
    </el-dialog>

    <el-dialog append-to-body title="添加策略账号" :visible.sync="bindDialogVisible" width="560px" custom-class="policy-dialog">
      <p class="dialog-copy">已绑定的其他账号不会被解除。</p>
      <el-select v-model="bindTargets" multiple filterable class="full-control" placeholder="选择机器人账号" @change="loadBindImpacts">
        <el-option v-for="item in bindCandidates" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id" />
      </el-select>
      <div v-if="bindingPolicy" class="impact-line">将应用“{{ bindingPolicy.name }}”：禁用 {{ bindingPolicy.block_plugins.length }} 个插件、{{ bindingPolicy.block_tasks.length }} 个被动技能</div>
      <div v-if="bindImpacts.length" class="impact-list">
        <div v-for="item in bindImpacts" :key="item.bot_id">
          <strong>{{ item.name }}</strong>
          <span>插件：禁用 {{ item.pluginsDisabled }} / 启用 {{ item.pluginsEnabled }}；被动：禁用 {{ item.tasksDisabled }} / 启用 {{ item.tasksEnabled }}</span>
        </div>
      </div>
      <span slot="footer"><el-button @click="bindDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" :disabled="!bindTargets.length" @click="bindPolicy">确认分配</el-button></span>
    </el-dialog>

    <el-dialog append-to-body title="复制账号设置" :visible.sync="copyDialogVisible" width="560px" custom-class="policy-dialog">
      <p class="dialog-copy">源账号：{{ account ? account.nickname : "" }}。目标账号已有共享策略时将转为独立设置。</p>
      <el-select v-model="copyTargets" multiple filterable class="full-control" placeholder="选择目标账号" @change="loadCopyImpacts">
        <el-option v-for="item in copyCandidates" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id" />
      </el-select>
      <div v-if="copyTargets.length" class="impact-line">将覆盖 {{ copyTargets.length }} 个账号的账号层插件与被动技能设置，群聊和私聊设置不受影响</div>
      <div v-if="copyImpacts.length" class="impact-list">
        <div v-for="item in copyImpacts" :key="item.bot_id">
          <strong>{{ item.name }}</strong>
          <span>插件：禁用 {{ item.pluginsDisabled }} / 启用 {{ item.pluginsEnabled }}；被动：禁用 {{ item.tasksDisabled }} / 启用 {{ item.tasksEnabled }}</span>
        </div>
      </div>
      <span slot="footer"><el-button @click="copyDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" :disabled="!copyTargets.length" @click="copyAccount">确认复制</el-button></span>
    </el-dialog>
    <el-dialog append-to-body title="策略迁移与导入导出" :visible.sync="transferVisible" width="85%" custom-class="policy-dialog" :close-on-click-modal="false">
      <p>仅支持导入本实例导出的策略（校验修订版本）；修改共享策略会影响所有绑定账号。</p>
      <el-button size="small" :disabled="transferBusy" @click="loadTransfer">重新读取数据库策略</el-button>
      <el-input v-model="transferText" type="textarea" :rows="12" :disabled="transferBusy" aria-label="策略 JSON" />
      <div class="migration-preview">
        <el-table data-adaptive="" :cell-style="$tableLabel" :data="migrationPreview">
          <el-table-column prop="bot_id" label="Bot" />
          <el-table-column prop="platform_scope" label="平台" :formatter="(row) => scopeName(row.platform_scope)" />
          <el-table-column prop="group_id" label="群 / 场景" />
          <el-table-column prop="channel_id" label="频道" />
          <el-table-column prop="status" label="迁移状态" :formatter="(row) => migrationStatusName(row.status)" />
          <el-table-column prop="reason" label="说明" />
        </el-table>
      </div>
      <span slot="footer"><el-button :disabled="transferBusy" @click="transferVisible = false">关闭</el-button><el-button type="primary" :loading="transferBusy" @click="importTransfer">校验并导入</el-button></span>
    </el-dialog>
  </main>
</template>

<script>
import { apiErrorDetail } from "@/utils/api-error"

const sorted = (values) => [...new Set(values || [])].sort()
const FEATURE_PAGE_SIZE = 30

export default {
  name: "PluginPolicy",
  inject: ["menuAvailable"],
  data() {
    return {
      loading: false, saving: false, dialogSaving: false, deleteConfirming: false, deletingPolicyId: null, loadError: "",
      transferVisible: false, transferBusy: false, transferText: "", migrationPreview: [],
      accounts: [], policies: [], catalog: { plugins: [], tasks: [] },
      selectedBotId: "", account: null, editingPolicy: null,
      policyScope: "account", groups: [], groupAccount: null, selectedGroupKey: "", privateAccount: null, selectionRequest: 0, listRequest: 0, destroyed: false,
      draft: { plugins: [], tasks: [] }, touchedTasks: [],
      activeKind: "plugins", accountSearch: "", featureSearch: "", statusFilter: "all", selectedModules: [], visibleCount: FEATURE_PAGE_SIZE,
      deletingAccount: false, createDialogVisible: false, policyDialogVisible: false, bindDialogVisible: false, copyDialogVisible: false,
      createForm: { name: "", description: "", bindCurrent: true },
        bindingPolicy: null, bindTargets: [], copyTargets: [], bindImpacts: [], copyImpacts: [], impactRequest: 0,
    }
  },
  computed: {
    accountIdentities() { return Object.fromEntries((this.$store.state.botIdentities || []).filter(item => item.storage_bot_id).map(item => [item.storage_bot_id, item])) },
    editorTitle() { return this.editingPolicy ? this.editingPolicy.name : this.policyScope === "private" ? "所有私聊" : (this.groupAccount?.group_name || this.accountName(this.account) || "账号设置") },
    editorAvatar() { return this.policyScope === "group" ? this.groupAvatar(this.groupAccount) : this.accountAvatar(this.account) },
    filteredAccounts() { const q = this.accountSearch.trim().toLowerCase(); return q ? this.accounts.filter((x) => `${this.accountName(x)} ${x.bot_id} ${x.runtime_bot_id}`.toLowerCase().includes(q)) : this.accounts },
    currentFeatures() { const known = this.catalog[this.activeKind] || []; const target = this.groupAccount || this.privateAccount || this.account; const missing = target && !this.editingPolicy ? (this.activeKind === "plugins" ? target.missing_plugins : target.missing_tasks) || [] : []; return [...known, ...missing.filter((module) => !known.some((x) => x.module === module)).map((module) => ({ module, name: "已缺失模块", feature_type: "MISSING", load_status: false, global_status: false, missing: true }))] },
    filteredFeatures() { const q = this.featureSearch.trim().toLowerCase(); return this.currentFeatures.filter((item) => { const matchText = !q || `${item.name} ${item.module} ${item.menu_type || ""}`.toLowerCase().includes(q); const enabled = this.isEnabled(item.module); const unavailable = this.globallyUnavailable(item); const matchStatus = this.statusFilter === "all" || (this.statusFilter === "enabled" && enabled) || (this.statusFilter === "disabled" && !enabled) || (this.statusFilter === "unavailable" && unavailable); return matchText && matchStatus }) },
    visibleFeatures() { return this.filteredFeatures.slice(0, this.visibleCount) },
    remainingCount() { return Math.max(this.filteredFeatures.length - this.visibleCount, 0) },
    allFilteredSelected() { return this.filteredFeatures.length > 0 && this.filteredFeatures.every((x) => this.selectedModules.includes(x.module)) },
    someFilteredSelected() { const count = this.filteredFeatures.filter((x) => this.selectedModules.includes(x.module)).length; return count > 0 && count < this.filteredFeatures.length },
    botDisabled() { return !this.editingPolicy && (this.groupAccount || this.privateAccount || this.account)?.bot_enabled === false },
    copyCandidates() { return this.accounts.filter((x) => x.bot_id !== this.selectedBotId) },
    bindCandidates() { return this.accounts.filter((x) => !this.bindingPolicy?.bound_bot_ids.includes(x.bot_id)) },
  },
  watch: {
    activeKind() { this.selectedModules = []; this.resetVisibleFeatures() },
    featureSearch: "resetVisibleFeatures",
    statusFilter: "resetVisibleFeatures",
    policyScope: "resetVisibleFeatures",
    selectedGroupKey: "resetVisibleFeatures",
    selectedBotId: "resetVisibleFeatures",
    "editingPolicy.id": "resetVisibleFeatures",
  },
  async mounted() { await this.loadAll() },
  beforeDestroy() { this.destroyed = true; this.selectionRequest++; this.listRequest++; this.impactRequest++ },
  methods: {
    scopeName(scope) {
      const names = { qq_client: "QQ 个人号", qq_api: "QQ 官方", telegram: "Telegram", private: "私聊" }
      return names[scope] || scope
    },
    migrationStatusName(status) {
      return { migrated: "已迁移", pending: "待写入", unlinked: "未关联 Bot" }[status] || status
    },
    async openTransfer() {
      this.transferVisible = true
      await this.loadTransfer()
    },
    async loadTransfer() {
      this.transferBusy = true
      try {
        const [document, preview] = await Promise.all([
          this.getRequest(`${this.$root.prefix}/plugin-policy/export`),
          this.getRequest(`${this.$root.prefix}/plugin-policy/migration/preview`),
        ])
        if (!document.suc || !preview.suc) throw new Error("策略读取失败")
        this.transferText = JSON.stringify(document.data, null, 2)
        this.migrationPreview = preview.data
      } catch (error) { this.$message.error(error.message || "策略读取失败") }
      finally { this.transferBusy = false }
    },
    async importTransfer() {
      if (this.transferBusy) return
      try {
        const document = JSON.parse(this.transferText)
        await this.$confirm("将按文档内的作用域提交策略，旧修订会被拒绝。确认导入？", "导入策略", { type: "warning" })
        this.transferBusy = true
        const response = await this.postRequest(`${this.$root.prefix}/plugin-policy/import`, document, { suppressErrorToast: true })
        if (!response.suc) throw new Error(response.info || "导入失败")
        this.$message.success("策略已提交。")
        await this.loadAll()
        await this.loadTransfer()
      } catch (error) { if (error !== "cancel" && error !== "close") this.$message.error(error?.response?.status === 409 ? "策略已变化，导入草稿保留，请核对后重新读取。" : apiErrorDetail(error, "导入失败")) }
      finally { this.transferBusy = false }
    },
    navigate(query) {
      this.$router.replace({ path: "/plugin-policy", query }, () => {}, (error) => {
        if (error instanceof Error) this.$message.error(error.message || "页面导航失败")
      })
    },
    groupKey(group) { return JSON.stringify([group.platform_scope, group.group_id, group.channel_id || ""]) },
    groupUrl(group) { return `${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}/groups/${encodeURIComponent(group.group_id)}?platform_scope=${encodeURIComponent(group.platform_scope)}&channel_id=${encodeURIComponent(group.channel_id || "")}` },
    setDraft(record) { this.draft = { plugins: sorted(record.block_plugins), tasks: sorted(record.block_tasks) }; this.selectedModules = []; this.touchedTasks = [] },
    targetRevisions(botIds) { return Object.fromEntries(botIds.map((id) => [id, this.accounts.find((x) => x.bot_id === id)?.revision || ""])) },
    async selectScope(scope, groupId = "") {
      if (this.saving || scope === this.policyScope) return
      this.selectionRequest++; this.policyScope = scope; this.groups = []; this.groupAccount = null; this.privateAccount = null; this.selectedGroupKey = ""; this.setDraft(this.account)
      this.loadError = ""
      if (scope === "account") { this.loading = false; return }
      if (scope === "private") return this.loadPrivatePolicy()
      const request = ++this.selectionRequest
      this.loading = true
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}/groups`)
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        this.groups = resp.data.groups || []
        const group = this.groups.find((item) => item.group_id === groupId) || this.groups[0]
        if (group) await this.selectGroup(this.groupKey(group))
      } catch (error) { if (request === this.selectionRequest) this.loadError = error.message || "群列表读取失败" }
      finally { if (request === this.selectionRequest && !this.destroyed) this.loading = false }
    },
    async loadPrivatePolicy() {
      if (!this.account) return
      const request = ++this.selectionRequest
      this.loading = true
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}/private`)
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        this.privateAccount = resp.data; this.setDraft(resp.data)
      } catch (error) { if (request === this.selectionRequest) this.loadError = error.message || "私聊设置读取失败" }
      finally { if (request === this.selectionRequest) this.loading = false }
    },
    async selectGroup(key) {
      if (this.saving || key === this.selectedGroupKey) return
      const group = this.groups.find((item) => this.groupKey(item) === key)
      if (!group) return
      const request = ++this.selectionRequest
      this.loading = true
      try {
        const resp = await this.getRequest(this.groupUrl(group))
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        this.groupAccount = resp.data; this.selectedGroupKey = key; this.setDraft(resp.data)
      } catch (error) { if (request === this.selectionRequest) this.loadError = error.message || "群设置读取失败" }
      finally { if (request === this.selectionRequest) this.loading = false }
    },
    async loadAll() {
      const request = ++this.listRequest
      this.loading = true; this.loadError = ""
      try {
        const [catalog, accounts, policies] = await Promise.all([
          this.getRequest(`${this.$root.prefix}/plugin-policy/catalog`),
          this.getRequest(`${this.$root.prefix}/plugin-policy/accounts`),
          this.getRequest(`${this.$root.prefix}/plugin-policy/policies`),
        ])
        if (request !== this.listRequest || this.destroyed) return
        if (!catalog.suc || !accounts.suc || !policies.suc) throw new Error("插件策略数据读取失败")
        this.catalog = catalog.data; this.accounts = accounts.data; this.policies = policies.data
        const { bot_id: requested, group_id: groupId } = this.$route.query
        const next = this.accounts.some((x) => x.bot_id === requested) ? requested : (this.selectedBotId || this.accounts[0]?.bot_id || "")
        if (next) await this.loadAccount(next, next === requested && groupId ? "group" : this.policyScope, next === requested ? groupId : "")
      } catch (error) { if (request === this.listRequest && !this.destroyed) this.loadError = error?.response?.data?.detail?.message || error.message || "插件策略数据读取失败" }
      finally { if (request === this.listRequest && !this.destroyed) this.loading = false }
    },
    async loadAccount(botId, scope = this.policyScope, groupId = "") {
      const request = ++this.selectionRequest
      this.loading = true; this.loadError = ""
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(botId)}`)
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        this.selectedBotId = botId; this.account = resp.data; this.editingPolicy = null
        this.policyScope = "account"; this.groups = []; this.groupAccount = null; this.privateAccount = null; this.selectedGroupKey = ""
        this.setDraft(resp.data)
        if (this.$route.query.bot_id !== botId) this.navigate({ bot_id: botId })
        if (scope !== "account") await this.selectScope(scope, groupId)
      } catch (error) {
        if (request === this.selectionRequest && !this.destroyed) this.loadError = error.message || "账号设置读取失败"
      } finally { if (request === this.selectionRequest && !this.destroyed) this.loading = false }
    },
    async selectAccount(botId) {
      if (this.saving || !botId || botId === this.account?.bot_id && !this.editingPolicy) return
      this.listRequest++
      await this.loadAccount(botId)
    },
    accountName(item) { return item ? this.accountIdentities[item.bot_id]?.nickname || item.nickname || item.runtime_bot_id || item.bot_id : "" },
    accountAvatar(item) {
      if (!item) return ""
      const avatar = this.accountIdentities[item.bot_id]?.ava_url || item.avatar_url
      if (avatar) return avatar
      return item.platform === "qq" && /^[1-9][0-9]*$/.test(item.bot_id) ? `https://q1.qlogo.cn/g?b=qq&nk=${item.bot_id}&s=100` : ""
    },
    groupAvatar(group) { return group?.platform_scope === "qq_client" && /^[1-9][0-9]*$/.test(group.group_id) ? `https://p.qlogo.cn/gh/${group.group_id}/${group.group_id}/100/` : "" },
    accountLabel(item) { return `${this.accountName(item)} (${item.bot_id})` },
    boundAccountNames(policy) { return policy.bound_bot_ids.map((id) => this.accountName(this.accounts.find((item) => item.bot_id === id)) || id).join("、") },
    isEnabled(module) { return !this.draft[this.activeKind].includes(module) },
    /**
     * 当前群是否已由超管锁定该功能
     */
    isForced(module) { return (this.groupAccount?.[`forced_${this.activeKind}`] || []).includes(module) },
    /**
     * 功能在当前作用域是否因未加载或全局开关而不可用
     */
    globallyUnavailable(item) {
      if (!item.load_status) return true
      const target = this.groupAccount || this.privateAccount || (!this.editingPolicy && this.account)
      const decision = target?.effective?.[this.activeKind]?.find(row => row.module === item.module)
      if (decision) return (decision.blocked_by || []).some(reason => reason.startsWith("global_") || reason === "bot_disabled")
      return !item.global_status
    },
    /**
     * 切换当前群对该功能的超管锁定
     */
    async toggleLock(module) {
      const target = this.groupAccount
      if (this.saving || !target) return
      const field = `forced_${this.activeKind}`
      const values = new Set(target[field] || [])
      if (values.has(module)) values.delete(module)
      else values.add(module)
      this.saving = true
      try {
        const resp = await this.putRequest(this.groupUrl(target), { expected_revision: target.revision, block_plugins: this.draft.plugins, block_tasks: this.draft.tasks, [field]: sorted(values), touched_tasks: [] }, { suppressErrorToast: true })
        if (this.destroyed || !resp.suc) return
        this.$message.success(resp.info)
        this.groupAccount = resp.data
        this.setDraft(resp.data)
      } catch (error) {
        if (error?.response?.status === 409) { this.$message.warning("设置已被其他操作修改，已重新读取最新设置"); this.reloadTarget(true) } else this.$message.error(apiErrorDetail(error, "保存失败"))
      } finally { this.saving = false }
    },
    setFeatureEnabled(module, enabled) { this.applyModules([module], enabled) },
    setSelectedEnabled(enabled) { const modules = this.selectedModules; this.selectedModules = []; this.applyModules(modules, enabled) },
    async applyModules(modules, enabled) {
      if (this.saving || !modules.length) return
      const touchesTasks = !this.editingPolicy && this.policyScope === "group" && this.groupAccount && this.activeKind === "tasks"
      if (touchesTasks) this.touchedTasks = sorted([...this.touchedTasks, ...modules])
      const values = new Set(this.draft[this.activeKind])
      modules.forEach((module) => enabled ? values.delete(module) : values.add(module))
      const next = { ...this.draft, [this.activeKind]: sorted(values) }
      if (JSON.stringify(next) === JSON.stringify(this.draft) && !touchesTasks) return
      if (!this.editingPolicy && this.policyScope === "account" && this.account?.mode === "linked") {
        try { await this.$confirm(`此账号正在使用共享策略「${this.account.policy.name}」，修改后将解除共享并转为独立设置。`, "解除共享策略", { type: "warning" }) } catch (_) { return }
      }
      const previous = this.draft
      this.draft = next
      if (!await (this.editingPolicy ? this.savePolicy() : this.saveTarget(touchesTasks ? this.touchedTasks : []))) this.draft = previous
    },
    /**
     * 将功能列表的显示数量恢复为首屏条数
     */
    resetVisibleFeatures() { this.visibleCount = FEATURE_PAGE_SIZE },
    /**
     * 在功能列表末尾追加显示下一批条目
     */
    showMoreFeatures() { this.visibleCount += FEATURE_PAGE_SIZE },
    toggleFilteredSelection(value) { const values = new Set(this.selectedModules); this.filteredFeatures.forEach((x) => value ? values.add(x.module) : values.delete(x.module)); this.selectedModules = [...values] },
    typeLabel(item) { const map = { NORMAL: "普通", DEPENDANT: "依赖", ADMIN: "管理员", SUPERUSER: "超级用户", ADMIN_SUPER: "管理/超管", TASK: "被动", MISSING: "缺失" }; return map[item.feature_type] || item.feature_type },
    effectiveLabel(item) {
      if (!item.load_status) return item.missing ? "模块缺失" : "未加载"
      const scoped = this.groupAccount || this.privateAccount
      const target = scoped || (!this.editingPolicy && this.account)
      if (target?.publication_pending) return "已保存，运行态待重新核验"
      const labels = { not_loaded: "未加载", bot_disabled: "全局开关已关闭", global_disabled: "全局关闭", global_group_disabled: "全局群聊关闭", global_private_disabled: "全局私聊关闭", account_disabled: scoped ? "账号禁用（本层开启不能解除）" : "账号禁用", administrator_disabled: "超管锁定", group_disabled: "本群禁用", private_disabled: "全部私聊禁用" }
      const limited = { GROUP: "仅私聊可用", PRIVATE: "仅群聊可用" }[item.block_type]
      const decision = target?.effective?.[this.activeKind]?.find(row => row.module === item.module)
      if (decision) {
        const reasons = decision.blocked_by || []
        if (reasons.includes("bot_disabled")) return labels.bot_disabled
        if (reasons.length) return reasons.map(reason => labels[reason] || reason).join("；")
      } else if (!item.global_status && !limited) return "全局关闭"
      if (!this.isEnabled(item.module)) return this.editingPolicy ? "策略禁用" : scoped ? "本层禁用" : "账号禁用"
      return !scoped && limited ? limited : "当前启用"
    },
    effectiveType(item) {
      if (!item.load_status || !item.global_status) return "info"
      const label = this.effectiveLabel(item)
      return label === "当前启用" ? "success" : label.startsWith("仅") ? "warning" : "danger"
    },
    async saveTarget(touchedTasks = this.touchedTasks) {
      const target = this.groupAccount || this.privateAccount || (this.policyScope === "account" ? this.account : null)
      if (!target) return false
      const base = `${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}`
      const url = this.groupAccount ? this.groupUrl(target) : this.privateAccount ? `${base}/private` : base
      this.saving = true
      try {
        const resp = await this.putRequest(url, { expected_revision: target.revision, block_plugins: this.draft.plugins, block_tasks: this.draft.tasks, ...(this.groupAccount ? { touched_tasks: sorted(touchedTasks) } : {}) }, { suppressErrorToast: true })
        if (this.destroyed || !resp.suc) return false
        this.$message.success(resp.info)
        if (this.groupAccount) this.groupAccount = resp.data
        else if (this.privateAccount) this.privateAccount = resp.data
        else {
          const detached = this.account.mode === "linked"
          this.account = resp.data
          if (detached) this.refreshLists()
          else this.accounts = this.accounts.map((item) => item.bot_id === resp.data.bot_id ? { ...item, revision: resp.data.revision } : item)
        }
        this.setDraft(resp.data)
        return true
      } catch (error) {
        if (error?.response?.status === 409) { this.$message.warning("设置已被其他操作修改，已重新读取最新设置"); this.reloadTarget(true) } else this.$message.error(apiErrorDetail(error, "保存失败"))
        return false
      } finally { this.saving = false }
    },
    async savePolicy() {
      const policy = this.editingPolicy
      if (!policy.name.trim()) { this.$message.warning("策略名称不能为空"); policy.name = policy.originalName; return false }
      this.saving = true
      try {
        const resp = await this.putRequest(`${this.$root.prefix}/plugin-policy/policies/${policy.id}`, { expected_revision: policy.revision, name: policy.name, description: policy.description, block_plugins: this.draft.plugins, block_tasks: this.draft.tasks }, { suppressErrorToast: true })
        if (this.destroyed || !resp.suc) return false
        this.$message.success(resp.info)
        this.editingPolicy = { ...resp.data, originalName: resp.data.name, originalDescription: resp.data.description }
        this.policies = this.policies.map((item) => item.id === resp.data.id ? resp.data : item)
        this.setDraft(resp.data)
        this.refreshLists()
        return true
      } catch (error) {
        if (error?.response?.status === 409) { this.$message.warning("共享策略已被其他操作修改，已重新读取"); this.reloadTarget() } else this.$message.error(apiErrorDetail(error, "保存失败"))
        return false
      } finally { this.saving = false }
    },
    async savePolicyMeta() {
      const policy = this.editingPolicy
      if (!policy || this.saving || (policy.name === policy.originalName && policy.description === policy.originalDescription)) return
      if (!await this.savePolicy()) { policy.name = policy.originalName; policy.description = policy.originalDescription }
    },
    async refreshLists() {
      const [accounts, policies] = await Promise.all([
        this.getRequest(`${this.$root.prefix}/plugin-policy/accounts`),
        this.getRequest(`${this.$root.prefix}/plugin-policy/policies`),
      ])
      if (this.destroyed) return
      if (accounts.suc) this.accounts = accounts.data
      if (policies.suc) this.policies = policies.data
    },
    async reloadTarget(preserveTouchedTasks = false) {
      if (this.editingPolicy) {
        await this.refreshLists()
        const policy = this.policies.find((item) => item.id === this.editingPolicy?.id)
        if (policy) { this.editingPolicy = { ...policy, originalName: policy.name, originalDescription: policy.description }; this.setDraft(policy) }
        return
      }
      if (this.groupAccount) {
        const target = this.groupAccount
        const request = this.selectionRequest
        const resp = await this.getRequest(this.groupUrl(target))
        if (resp.suc && !this.destroyed && target === this.groupAccount && request === this.selectionRequest) {
          const touchedTasks = preserveTouchedTasks ? this.touchedTasks : []
          this.groupAccount = resp.data; this.setDraft(resp.data); this.touchedTasks = touchedTasks
        }
        return
      }
      if (this.privateAccount) return this.loadPrivatePolicy()
      if (this.selectedBotId) await this.loadAccount(this.selectedBotId)
    },
    async openCreatePolicy() { if (!this.account || this.saving) return; this.createForm = { name: "", description: "", bindCurrent: true }; this.createDialogVisible = true },
    async createPolicy() { if (!this.createForm.name.trim()) return this.$message.warning("请输入策略名称"); this.dialogSaving = true; try { const bind = this.createForm.bindCurrent ? [this.account.bot_id] : []; const resp = await this.postRequest(`${this.$root.prefix}/plugin-policy/policies`, { name: this.createForm.name, description: this.createForm.description, source_bot_id: this.account.bot_id, source_revision: this.account.revision, bind_bot_ids: bind, expected_revisions: bind.length ? { [this.account.bot_id]: this.account.revision } : {} }); if (resp.suc) { this.$message.success(resp.info); this.createDialogVisible = false; await this.loadAll() } } finally { this.dialogSaving = false } },
    async editPolicy(policy) { if (this.saving) return; this.policyDialogVisible = false; this.editingPolicy = { ...policy, originalName: policy.name, originalDescription: policy.description }; this.setDraft(policy) },
    async leavePolicyEditor() { if (this.selectedBotId) await this.loadAccount(this.selectedBotId) },
    openBindDialog(policy) { this.bindingPolicy = policy; this.bindTargets = []; this.bindImpacts = []; this.policyDialogVisible = false; this.bindDialogVisible = true },
    async bindPolicy() { this.dialogSaving = true; try { const resp = await this.putRequest(`${this.$root.prefix}/plugin-policy/bindings`, { policy_id: this.bindingPolicy.id, bot_ids: this.bindTargets, expected_revisions: this.targetRevisions(this.bindTargets) }); if (resp.suc) { this.$message.success(resp.info); this.bindDialogVisible = false; await this.loadAll() } } finally { this.dialogSaving = false } },
    impactFor(target, source) { const plugins = new Set(target.block_plugins); const sourcePlugins = new Set(source.block_plugins); const tasks = new Set(target.block_tasks); const sourceTasks = new Set(source.block_tasks); return { bot_id: target.bot_id, name: target.nickname || target.runtime_bot_id || target.bot_id, pluginsDisabled: [...sourcePlugins].filter((x) => !plugins.has(x)).length, pluginsEnabled: [...plugins].filter((x) => !sourcePlugins.has(x)).length, tasksDisabled: [...sourceTasks].filter((x) => !tasks.has(x)).length, tasksEnabled: [...tasks].filter((x) => !sourceTasks.has(x)).length } },
    async loadImpacts(targets, source, field) { const request = ++this.impactRequest; try { const details = await Promise.all(targets.map(async (botId) => { const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(botId)}`); return resp.suc ? this.impactFor(resp.data, source) : null })); if (!this.destroyed && request === this.impactRequest) this[field] = details.filter(Boolean) } catch (_) { if (!this.destroyed && request === this.impactRequest) { this[field] = []; this.$message.error("覆盖差异读取失败，请重新选择目标账号。") } } },
    loadBindImpacts() { if (this.bindingPolicy) this.loadImpacts(this.bindTargets, this.bindingPolicy, "bindImpacts") },
    async openCopyDialog() { if (this.saving || this.policyScope !== "account") return; this.copyTargets = []; this.copyImpacts = []; this.copyDialogVisible = true },
    loadCopyImpacts() { if (this.account) this.loadImpacts(this.copyTargets, this.account, "copyImpacts") },
    async copyAccount() { this.dialogSaving = true; try { const resp = await this.postRequest(`${this.$root.prefix}/plugin-policy/copy`, { source_bot_id: this.account.bot_id, source_revision: this.account.revision, target_bot_ids: this.copyTargets, expected_revisions: this.targetRevisions(this.copyTargets) }); if (resp.suc) { this.$message.success(resp.info); this.copyDialogVisible = false; await this.loadAll() } } finally { this.dialogSaving = false } },
    async deleteAccount() {
      const account = this.account
      if (!account || account.connected || this.deletingAccount || this.saving) return
      try {
        await this.$confirm(`确定删除账号「${this.accountLabel(account)}」？将同时清除它的插件设置、群聊与私聊设置和已知群记录，账号重新连接后按默认设置重新创建。`, "删除账号", { type: "warning", confirmButtonText: "删除", confirmButtonClass: "el-button--danger" })
      } catch (_) { return }
      if (this.destroyed) return
      this.deletingAccount = true
      try {
        const resp = await this.deleteRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(account.bot_id)}?expected_revision=${account.revision}`, {}, { suppressErrorToast: true })
        if (resp.suc) {
          this.$message.success(resp.info)
          this.selectedBotId = ""; this.account = null
          if (this.$route.query.bot_id) this.navigate({})
          if (!this.destroyed) await this.loadAll()
        }
      } catch (error) {
        this.$message.error(error?.response?.data?.detail?.code === "plugin_policy_revision_conflict" ? "账号设置已变化，请重新加载后再试" : apiErrorDetail(error, "删除账号失败"))
      } finally {
        this.deletingAccount = false
      }
    },
    async deletePolicy(policy) {
      if (this.deletingPolicyId || this.deleteConfirming || this.saving || this.dialogSaving || policy.bound_bot_ids.length > 0) return
      this.deleteConfirming = true
      try {
        await this.$confirm(`确定删除策略“${policy.name}”？`, "删除策略", { type: "warning" })
      } catch (error) {
        if (error !== "cancel") this.$message.error("删除策略失败")
        return
      } finally {
        this.deleteConfirming = false
      }
      if (this.destroyed) return
      this.deletingPolicyId = policy.id
      try {
        const resp = await this.deleteRequest(`${this.$root.prefix}/plugin-policy/policies/${policy.id}?expected_revision=${policy.revision}`, {}, { suppressErrorToast: true })
        if (resp.suc) { this.$message.success(resp.info); if (!this.destroyed) await this.loadAll() }
      } catch (error) {
        if (error !== "cancel") this.$message.error(error?.response?.status === 409 ? "策略已变化，请重新加载后再试" : apiErrorDetail(error, "删除策略失败"))
      } finally {
        this.deletingPolicyId = null
      }
    },
  },
}
</script>

<style scoped>
.scope-toolbar { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.scope-toolbar .el-select { flex: 1; min-width: 180px; max-width: 100%; }
.editor-heading > div:first-child { flex-wrap: wrap; }
.editor-heading h2 { width: 100%; overflow-wrap: anywhere; }
.policy-page { min-height: 100%; padding: 20px 22px 32px; overflow: auto; color: var(--text-color); background: var(--bg-color); }
.page-header, .header-actions, .editor-heading, .editor-heading > div, .feature-toolbar, .batch-toolbar, .policy-list-row, .policy-list-row > div { display: flex; align-items: center; }
.page-header { justify-content: space-between; gap: 18px; margin-bottom: 14px; }
.page-header h1, .editor-heading h2 { margin: 0; letter-spacing: 0; }
.page-header h1 { font-size: 24px; }.page-header p, .editor-heading p { margin: 5px 0 0; color: var(--text-color-secondary); font-size: 13px; }
.header-actions { gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.policy-workbench { display: grid; min-height: 680px; grid-template-columns: 280px minmax(0, 1fr); border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-color-secondary); }
.account-pane { min-width: 0; padding: 16px; border-right: 1px solid var(--border-color); }.pane-heading { display: flex; justify-content: space-between; margin-bottom: 12px; }.pane-heading span { color: var(--text-color-secondary); }
.account-list { display: flex; max-height: 610px; flex-direction: column; gap: 4px; margin-top: 10px; overflow-y: auto; }.account-list button { display: grid; width: 100%; min-height: 66px; grid-template-columns: 10px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 8px 10px; border: 1px solid transparent; border-radius: 6px; color: var(--text-color); background: transparent; text-align: left; cursor: pointer; }.account-list button:hover { background: var(--bg-color-hover); }.account-list .bot-off { color: var(--danger-color); }.bot-off-alert { margin-bottom: 12px; }.account-list button.active { border-color: var(--primary-color); background: var(--bg-color-hover); }.account-list span, .policy-list-row > span { display: flex; min-width: 0; flex-direction: column; gap: 4px; }.account-list strong, .account-list small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.account-list small, .account-list em, .policy-list-row small { color: var(--text-color-secondary); font-size: 11px; font-style: normal; }.connection-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-color-disabled); }.connection-dot.online { background: var(--success-color); }
.editor-pane { min-width: 0; padding: 20px 22px 24px; container-type: inline-size; }.editor-heading { min-height: 46px; justify-content: space-between; gap: 12px; }.editor-heading > div:first-child { min-width: 0; }.back-button { width: 34px; height: 34px; margin-right: 10px; border: 0; border-radius: 4px; color: var(--text-color); background: var(--bg-color-hover); cursor: pointer; }.editor-status { display: flex; flex: none; align-items: center; gap: 8px; }
.policy-meta-form { display: grid; grid-template-columns: minmax(180px, 0.8fr) minmax(240px, 1.2fr); gap: 12px; margin-top: 16px; }.policy-meta-form .el-form-item { margin-bottom: 0; }
.feature-sticky { position: sticky; top: -20px; z-index: 5; margin-top: 8px; padding-top: 10px; background: var(--bg-color-secondary); }.feature-toolbar { gap: 10px; }.feature-toolbar .el-input { max-width: 330px; margin-left: auto; }.feature-toolbar .el-select { width: 150px; }.batch-toolbar { min-height: 48px; gap: 10px; margin-top: 12px; border-top: 1px solid var(--border-color-light); border-bottom: 1px solid var(--border-color-light); }.batch-toolbar span { margin-right: auto; color: var(--text-color-secondary); font-size: 12px; }
.feature-table { min-width: 560px; }.feature-row { display: grid; min-height: 64px; grid-template-columns: 34px minmax(160px, 1fr) 110px 110px 110px; align-items: center; gap: 10px; border-bottom: 1px solid var(--border-color-light); }.feature-head { min-height: 42px; color: var(--text-color-secondary); font-size: 12px; }.feature-name { display: flex; min-width: 0; flex-direction: column; gap: 5px; }.feature-name strong, .feature-name small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.feature-name small { color: var(--text-color-secondary); font-family: Consolas, monospace; font-size: 11px; }.feature-row .el-tag { max-width: 100%; height: auto; line-height: 1.5; white-space: normal; }.layer-cell { display: flex; align-items: center; gap: 6px; }.layer-cell .el-button { padding: 0; color: var(--text-color-secondary); font-size: 15px; }.layer-cell .el-button.is-locked { color: var(--danger-color); }.load-more { display: flex; justify-content: center; padding: 16px 0 4px; }.empty-state, .empty-editor { display: grid; min-height: 140px; place-items: center; color: var(--text-color-secondary); }
.policy-list { border-top: 1px solid var(--border-color-light); }.policy-list-row { min-height: 70px; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--border-color-light); }.policy-list-row > div { gap: 6px; flex: none; }.dialog-copy, .impact-line { color: var(--text-color-secondary); font-size: 13px; }.impact-line { margin-top: 14px; padding: 10px 12px; border-left: 3px solid var(--warning-color); background: var(--bg-color-hover); }.full-control { width: 100%; }.mobile-account-select { display: none; margin-bottom: 10px; }.mobile-account-select .el-select { width: 100%; }
.impact-list { max-height: 190px; margin-top: 10px; overflow-y: auto; border-top: 1px solid var(--border-color-light); }.impact-list > div { display: flex; flex-direction: column; gap: 3px; padding: 8px 2px; border-bottom: 1px solid var(--border-color-light); font-size: 12px; }.impact-list span { color: var(--text-color-secondary); }
@container (max-width: 580px) { .feature-table { min-width: 0; }.feature-head { display: none; }.feature-row:not(.feature-head) { grid-template-columns: 28px minmax(0, 1fr) auto; gap: 7px; padding: 10px 0; }.feature-row:not(.feature-head) > .el-checkbox { grid-row: 1 / 3; }.feature-row:not(.feature-head) > span:nth-child(3) { grid-column: 2; }.feature-row:not(.feature-head) > span:nth-child(4) { grid-column: 3; grid-row: 2; }.feature-row:not(.feature-head) > span:nth-child(5) { grid-column: 3; grid-row: 1; } }
@media (max-width: 820px) { .policy-page { padding: 12px; }.feature-sticky { top: -12px; }.page-header { align-items: flex-start; flex-direction: column; }.header-actions { width: 100%; justify-content: flex-start; }.mobile-account-select { display: block; }.policy-workbench { min-height: 560px; grid-template-columns: 1fr; }.account-pane { display: none; }.editor-pane { padding: 16px 14px 20px; overflow-x: clip; }.policy-meta-form { grid-template-columns: 1fr; }.feature-toolbar { align-items: stretch; flex-direction: column; }.feature-toolbar .el-input, .feature-toolbar .el-select { width: 100%; max-width: none; margin-left: 0; }.batch-toolbar { align-items: flex-start; flex-wrap: wrap; padding: 8px 0; }.batch-toolbar span { width: calc(100% - 130px); }.policy-list-row { align-items: flex-start; flex-direction: column; padding: 12px 0; }.policy-list-row > div { flex-wrap: wrap; } }
.dialog-note { margin: 0; color: var(--text-color-secondary); font-size: 12px; }
.account-list button { grid-template-columns: 36px minmax(0, 1fr) auto; }
.account-list .el-avatar { display: inline-block; flex: none; }
.account-avatar { position: relative; width: 36px; height: 36px; }
.account-avatar .connection-dot { position: absolute; right: -1px; bottom: 0; border: 2px solid var(--bg-color-secondary); box-sizing: content-box; }
.known-groups-hint { margin: 0 0 6px; color: var(--text-color-secondary); font-size: 11px; line-height: 1.5; }
.group-pane { margin-top: 14px; }
.identity-option { display: flex; align-items: center; gap: 8px; max-width: 100%; }
.identity-option .el-avatar, .editor-identity .el-avatar { flex: none; }
.identity-option > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.editor-heading .editor-identity { display: flex; width: 100%; min-width: 0; align-items: center; gap: 10px; }
.editor-identity h2 { width: auto; min-width: 0; }
@media (max-width: 767px) {
  .page-header { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .page-header > div, .header-actions { display: contents; }
  .page-header h1, .page-header p { grid-column: 1 / -1; }
  .page-header p { margin-bottom: 4px; }
  .page-header .el-button { width: 100%; min-height: 44px; margin-left: 0; padding: 10px 8px; font-size: 13px; white-space: normal; }
  .feature-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) 118px; gap: 8px; }
  .feature-toolbar .el-radio-group { grid-column: 1 / -1; }
  .batch-toolbar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: 4px 8px; padding: 4px 0 8px; }
  .batch-toolbar span { width: auto; margin-right: 0; text-align: right; }
  .batch-toolbar .el-checkbox { display: inline-flex; align-items: center; min-height: 44px; }
  .batch-toolbar .el-button { margin-left: 0; }
  .feature-row:not(.feature-head) { min-height: 64px; grid-template-columns: 44px minmax(0, 1fr) auto; padding: 6px 0; }
  .feature-row > .el-checkbox { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; margin-right: 0; }
  .feature-row > span:last-child { display: flex; align-items: center; min-height: 44px; }
  .feature-row .el-switch { height: auto; padding: 12px 4px; }
  .el-button--mini { min-height: 32px; padding: 8px 14px; }
  .load-more .el-button { width: 100%; min-height: 44px; }
}
.migration-preview { max-height:280px; overflow:auto; }
.policy-workbench.template-only { grid-template-columns:minmax(0,1fr); }
.empty-policy {
  display:flex; flex-direction:column; align-items:center; gap:14px; padding:36px 12px;
  border:1px solid var(--border-color-light); border-radius:var(--palette-radius); background:var(--palette-paper);
}
</style>
