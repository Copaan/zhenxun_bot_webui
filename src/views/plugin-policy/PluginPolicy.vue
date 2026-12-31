<template>
  <main class="policy-page" v-loading="loading">
    <header class="page-header">
      <h1>启用策略</h1>
      <div class="policy-tools">
        <el-button v-if="chatPlugin && chatTarget" size="small" :disabled="saving || loading" @click="proactiveVisible = true">主动对话</el-button>
        <el-dropdown trigger="click" :disabled="saving || loading" @command="manage">
          <el-button size="small" :disabled="saving || loading">更多管理 <i class="el-icon-arrow-down" /></el-button>
          <el-dropdown-menu slot="dropdown">
            <el-dropdown-item command="tasks">被动新群默认</el-dropdown-item>
            <el-dropdown-item v-if="policyScope === 'account'" command="policies">共享策略管理</el-dropdown-item>
            <el-dropdown-item v-if="account && !editingPolicy" command="copy">复制账号设置</el-dropdown-item>
            <el-dropdown-item v-if="account && !editingPolicy" command="create">新建共享策略</el-dropdown-item>
            <el-dropdown-item command="transfer">迁移与导入导出</el-dropdown-item>
          </el-dropdown-menu>
        </el-dropdown>
      </div>
    </header>
    <nav class="scope-nav" aria-label="启用策略作用域">
      <button v-for="scope in scopes" :key="scope.value" type="button" :disabled="saving"
        :aria-current="policyScope === scope.value ? 'page' : null" @click="openScope(scope.value)">
        {{ scope.label }}
      </button>
    </nav>
    <el-alert v-if="loadError" :title="loadError" type="error" show-icon :closable="false">
      <el-button slot="default" size="mini" @click="loadAll">重新加载</el-button>
    </el-alert>

    <div v-if="!instanceScope && accounts.length" class="mobile-account-select">
      <el-select :value="selectedBotId" filterable @change="selectAccount" placeholder="选择机器人账号" :disabled="saving">
        <el-option v-for="item in accounts" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id">
          <div class="identity-option"><el-avatar :size="24" :src="accountAvatar(item)" icon="el-icon-user-solid" /><span>{{ accountLabel(item) }}</span></div>
        </el-option>
      </el-select>
    </div>

    <div v-if="instanceScope || accounts.length || editingPolicy" class="policy-workbench" :class="{ 'template-only': instanceScope || !accounts.length }">
      <aside v-if="!instanceScope && accounts.length" class="account-pane">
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
            <el-avatar :size="36" :src="groupAvatar(group)" icon="el-icon-chat-dot-round" /><span :title="groupLabel(group)"><strong>{{ group.group_name || '群名未同步' }}</strong><small>{{ groupLabel(group) }}</small></span>
          </button>
          </div>
        </div>
      </aside>

      <section v-if="instanceScope || account || editingPolicy" class="editor-pane">
        <div v-if="instanceScope" class="scope-note">
          <i :class="policyScope === 'global' ? 'el-icon-switch-button' : 'el-icon-office-building'" aria-hidden="true" />
          <p v-if="policyScope === 'global'">所有账号共用。选择插件可用范围或切换被动技能，保存后仍受账号和群设置限制。</p>
          <p v-else>仅用于首次初始化群策略，不改已初始化的群、私聊或全局开关。旧群有历史设置时优先沿用。</p>
          <el-button type="text" icon="el-icon-refresh" :disabled="saving || loading" @click="loadAll">刷新</el-button>
        </div>
        <template v-else>
        <div v-if="policyScope === 'group' || policyScope === 'private'" class="scope-toolbar">
          <el-select v-if="policyScope === 'group'" :value="selectedGroupKey" @change="selectGroup" filterable placeholder="选择该 Bot 的已知群" :disabled="saving">
            <el-option v-for="group in groups" :key="groupKey(group)" :value="groupKey(group)" :label="groupLabel(group) + ' · ' + (group.group_name || '群名未同步')">
              <div class="identity-option"><el-avatar :size="24" :src="groupAvatar(group)" icon="el-icon-chat-dot-round" /><span>{{ groupLabel(group) }} · {{ group.group_name || '群名未同步' }}</span></div>
            </el-option>
          </el-select>
          <span v-if="policyScope === 'private'" class="scope-label">所有私聊</span>
        </div>
        <el-alert v-if="policyScope === 'group' && !groupAccount" title="请先在上方选择群（仅显示已同步或收到过消息的群）。" type="info" :closable="false" />
        <div class="editor-heading">
          <div>
            <button v-if="editingPolicy" type="button" class="back-button" :disabled="saving" @click="leavePolicyEditor" title="返回账号设置">
              <i class="el-icon-back"></i>
            </button>
            <div class="editor-identity"><el-avatar v-if="!editingPolicy" :size="40" :src="editorAvatar" :icon="policyScope === 'group' ? 'el-icon-chat-dot-round' : 'el-icon-user-solid'" /><h2 :title="editorTitle">{{ editorTitle }}</h2></div>
            <p v-if="editingPolicy">修改将影响 {{ editingPolicy.bound_bot_ids.length }} 个绑定账号：{{ boundAccountNames(editingPolicy) || '暂无绑定' }}</p>
            <p v-else-if="groupAccount">{{ accountLabel(account) }} · {{ groupLabel(groupAccount.editable_scope) }}</p>
            <p v-else>{{ accountLabel(account) }} · {{ account.platform }} · {{ account.connected ? "在线" : "离线" }}</p>
          </div>
          <div class="editor-status">
            <el-tag v-if="editingPolicy" size="small">共享策略</el-tag>
            <el-tag v-else-if="policyScope === 'group'" size="small" type="info">Bot 独立群设置</el-tag>
            <el-tag v-else-if="policyScope === 'private'" size="small" type="info">账号私聊设置</el-tag>
            <el-button v-else-if="account.mode === 'linked'" size="small" type="text" :disabled="saving"
              @click="editBoundPolicy">共享 · {{ account.policy.name }}</el-button>
            <el-tag v-else size="small" type="info">独立设置</el-tag>
            <el-button v-if="!editingPolicy" type="text" icon="el-icon-refresh" :disabled="saving || loading" @click="loadAll">刷新</el-button>
            <el-tooltip v-if="!editingPolicy && policyScope === 'account'" :disabled="!account.connected" content="在线账号不能删除" placement="top">
              <span><el-button size="small" type="danger" plain icon="el-icon-delete" :disabled="account.connected || saving" :loading="deletingAccount" @click="deleteAccount">删除账号</el-button></span>
            </el-tooltip>
          </div>
        </div>
        <el-alert v-if="botDisabled" class="bot-off-alert" type="warning" show-icon :closable="false" title="机器人已关闭，普通功能暂停响应。请在机器人控制台核对。" />
        <el-alert v-if="groupAccount && groupAccount.pause_unknown" type="warning" :closable="false"
          title="自动暂停记录异常，无法判断关闭来源。已保留原记录，请核对后再修改。" />
        <p v-if="groupAccount" class="known-groups-hint">
          按普通成员说明 · {{ groupAccount.group_context ? (groupAccount.group_context.is_super ? '超级群' : '普通群') + ' · 群等级 ' + groupAccount.group_context.level : '群资料待核验' }}。本群开启不会解除其他限制。
          <el-button v-if="groupDetail" type="text" :disabled="saving || loading" @click="$router.push(groupDetail)">群详情</el-button>
        </p>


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

        </template>
        <policy-features v-if="canEdit" :key="editorKey" :scope="policyScope" :layer="layerName" :items="features"
          :kind="activeKind" :saving="saving || loading" :allow-settings="menuAvailable('/plugin')"
          :focus-module="editingPolicy ? '' : focusModule" @locate="locateFeature" @manual="keepPaused" @groups="rangeFeature = $event"
          @kind="changeKind" @change="applyFeatures" @range="changeRange" @lock="toggleLock" @settings="settingsModule = $event.module">
          <template #business="{ item }">
            <template v-if="chatPlugin && item.kind === 'plugins' && item.module === chatPlugin.module">
              <template v-if="chatTarget">
                <el-button type="text" :disabled="saving || loading" @click="$router.push(chatTarget)">{{ selectedProactiveGroup ? '本群聊天设置' : '聊天设置' }}</el-button>
                <el-button type="text" :disabled="saving || loading" @click="proactiveVisible = true">主动对话</el-button>
              </template>
              <span v-else>无法确认该平台或频道的 AI 群身份，请在 AI 工作台核对。</span>
            </template>
          </template>
        </policy-features>
      </section>
      <section v-else class="empty-editor">请选择机器人账号</section>
    </div>
    <section v-else-if="!loading && !loadError" class="empty-policy" role="status">
      <palette-icon name="bot" :size="44" />
      <strong>暂无机器人账号</strong>
      <el-button v-if="menuAvailable('/protocol')" type="primary" size="small" @click="$router.push('/protocol')">接入机器人</el-button>
    </section>

    <plugin-range-dialog ref="rangeDialog" />
    <feature-groups v-if="rangeFeature" :feature="rangeFeature" :initial-bot="selectedBotId"
      @changed="markGroupChanged" @close="closeFeatureGroups" />
    <update-dialog v-if="settingsModule" :module="settingsModule" :allow-uninstall="false" @close="closeSettings" />
    <el-dialog append-to-body title="主动对话 · 按群设置" :visible.sync="proactiveVisible"
      :before-close="closeProactive" :close-on-click-modal="false" width="min(1220px, 96vw)" top="5vh">
      <div class="proactive-editor">
        <AIProactive v-if="proactiveVisible" ref="proactive" groups-only
          :initial-group-id="selectedProactiveGroup" />
      </div>
    </el-dialog>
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
      <el-select v-model="bindTargets" :disabled="dialogSaving" multiple filterable class="full-control" placeholder="选择机器人账号" @change="loadBindImpacts">
        <el-option v-for="item in bindCandidates" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id" />
      </el-select>
      <div v-if="bindingPolicy" class="impact-line">将应用“{{ bindingPolicy.name }}”：禁用 {{ bindingPolicy.block_plugins.length }} 个插件、{{ bindingPolicy.block_tasks.length }} 个被动技能</div>
      <div v-if="bindImpacts.length" class="impact-list">
        <div v-for="item in bindImpacts" :key="item.bot_id">
          <strong>{{ item.name }}</strong>
          <span>插件：禁用 {{ item.pluginsDisabled }} / 启用 {{ item.pluginsEnabled }}；被动：禁用 {{ item.tasksDisabled }} / 启用 {{ item.tasksEnabled }}</span>
        </div>
      </div>
      <p v-if="bindTargets.length && !bindReady" role="status" class="dialog-note">{{ impactStatus }}</p>
      <span slot="footer"><el-button @click="bindDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" :disabled="!bindReady" @click="bindPolicy">确认分配</el-button></span>
    </el-dialog>

    <el-dialog append-to-body title="复制账号设置" :visible.sync="copyDialogVisible" width="560px" custom-class="policy-dialog">
      <p class="dialog-copy">源账号：{{ account ? account.nickname : "" }}。目标账号已有共享策略时将转为独立设置。</p>
      <el-select v-model="copyTargets" :disabled="dialogSaving" multiple filterable class="full-control" placeholder="选择目标账号" @change="loadCopyImpacts">
        <el-option v-for="item in copyCandidates" :key="item.bot_id" :label="accountLabel(item)" :value="item.bot_id" />
      </el-select>
      <div v-if="copyTargets.length" class="impact-line">将覆盖 {{ copyTargets.length }} 个账号的账号层插件与被动技能设置，群聊和私聊设置不受影响</div>
      <div v-if="copyImpacts.length" class="impact-list">
        <div v-for="item in copyImpacts" :key="item.bot_id">
          <strong>{{ item.name }}</strong>
          <span>插件：禁用 {{ item.pluginsDisabled }} / 启用 {{ item.pluginsEnabled }}；被动：禁用 {{ item.tasksDisabled }} / 启用 {{ item.tasksEnabled }}</span>
        </div>
      </div>
      <p v-if="copyTargets.length && !copyReady" role="status" class="dialog-note">{{ impactStatus }}</p>
      <span slot="footer"><el-button @click="copyDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" :disabled="!copyReady" @click="copyAccount">确认复制</el-button></span>
    </el-dialog>
    <el-dialog append-to-body title="策略迁移与导入导出" :visible.sync="transferVisible" width="85%" custom-class="policy-dialog" :close-on-click-modal="false">
      <div class="transfer-editor">
        <p>仅支持本实例导出的策略。修改共享策略会影响所有绑定账号；导入的群会按文档接管自动暂停项，不再自动恢复。</p>
        <el-button size="small" :disabled="transferBusy" @click="loadTransfer">重新读取数据库策略</el-button>
        <el-input v-model="transferText" type="textarea" :rows="12" :disabled="transferBusy" aria-label="策略 JSON" />
      </div>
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
import { chatGroupId } from "@/views/ai/chatGroups"
import PluginRangeDialog from "@/components/plugin/PluginRangeDialog.vue"
import UpdateDialog from "@/components/plugin/UpdateDialog.vue"
import { isPartial, rangeError, rangeWarning, switchPlugins } from "@/utils/plugin-range"
import { accountLabel, accountName, effect, identityIndex, scopeName } from "./effect"
import PolicyFeatures from "./PolicyFeatures.vue"
import FeatureGroups from "./FeatureGroups.vue"

const sorted = (values) => [...new Set(values || [])].sort()
const scopes = [
  { value: "global", label: "全局设置" }, { value: "defaults", label: "新群默认" },
  { value: "account", label: "机器人账号" }, { value: "group", label: "群聊设置" },
  { value: "private", label: "私聊设置" },
]
const kinds = ["plugins", "tasks"]

export default {
  name: "PluginPolicy",
  components: { PolicyFeatures, FeatureGroups, PluginRangeDialog, UpdateDialog, AIProactive: () => import("@/views/ai/AIProactive.vue") },
  inject: ["menuAvailable"],
  data() {
    return {
      loading: false, saving: false, dialogSaving: false, deleteConfirming: false, deletingPolicyId: null, loadError: "",
      transferVisible: false, transferBusy: false, transferText: "", migrationPreview: [],
      scopes, settingsModule: "", proactiveVisible: false,
      rangeFeature: null, changedGroup: null,
      accounts: [], policies: [], catalog: { plugins: [], tasks: [] },
      selectedBotId: "", account: null, editingPolicy: null,
      policyScope: "global", groups: [], groupAccount: null, selectedGroupKey: "", privateAccount: null, selectionRequest: 0, listRequest: 0, destroyed: false,
      draft: { plugins: [], tasks: [] },
      activeKind: "all", accountSearch: "", focusModule: "",
      deletingAccount: false, createDialogVisible: false, policyDialogVisible: false, bindDialogVisible: false, copyDialogVisible: false,
      createForm: { name: "", description: "", bindCurrent: true },
      bindingPolicy: null, bindTargets: [], copyTargets: [], bindImpacts: [], copyImpacts: [], impactRequest: 0, impactStatus: "",
    }
  },
  computed: {
    bindReady() { return this.impactsReady(this.bindTargets, this.bindImpacts) },
    copyReady() { return this.impactsReady(this.copyTargets, this.copyImpacts) },
    layerName() { return this.editingPolicy ? "共享策略" : { global: "全局", defaults: "新群默认", account: "账号", group: "本群", private: "私聊" }[this.policyScope] },
    instanceScope() { return ["global", "defaults"].includes(this.policyScope) },
    groupDetail() {
      const bot = this.$store.state.botInfo
      const target = this.groupAccount?.editable_scope
      if (!bot?.self_id || target?.platform_scope !== "qq_client" || target.channel_id ||
        bot.storage_bot_id !== target.bot_id || !this.menuAvailable("/manage")) return null
      if (this.groups.some(g => g.group_id === target.group_id && !g.channel_id && g.platform_scope !== target.platform_scope)) return null
      return { path: "/manage", query: { bot_id: target.bot_id, group_id: target.group_id } }
    },
    editorKey() { return JSON.stringify([this.policyScope, this.selectedBotId, this.selectedGroupKey, this.editingPolicy?.id]) },
    canEdit() {
      if (this.instanceScope) return !!this.catalog.revisions && !this.loadError
      return !!(this.editingPolicy || (this.policyScope === "account" ? this.account : this.privateAccount || this.groupAccount))
    },
    chatPlugin() {
      return this.menuAvailable("/ai/chat") && this.catalog.plugins.find(item =>
        item.module === "ai_chat" && item.is_builtin && !item.ambiguous && item.load_status && !item.parked)
    },
    selectedProactiveGroup() {
      return this.policyScope === "group" ? chatGroupId(this.groupAccount?.editable_scope) : ""
    },
    chatTarget() {
      if (this.policyScope === "group" && !this.selectedProactiveGroup) return null
      const query = this.selectedProactiveGroup
        ? { tab: "groups", group_id: this.selectedProactiveGroup }
        : { tab: "start", settings: "ai_chat" }
      return { path: "/ai/chat", query }
    },
    accountIdentities() { return identityIndex(this.$store.state.botIdentities) },
    editorTitle() {
      if (this.editingPolicy) return this.editingPolicy.name
      if (this.policyScope === "private") return "所有私聊"
      if (this.policyScope === "group") return this.groupAccount?.group_name || this.groupAccount?.group_id || "请选择群"
      return this.accountName(this.account) || "账号设置"
    },
    locationQuery() {
      const focus = this.focusModule ? { module: this.focusModule } : {}
      if (this.instanceScope) return { scope: this.policyScope, kind: this.activeKind, ...focus }
      if (!this.account || this.editingPolicy) return null
      return { bot_id: this.account.bot_id, scope: this.policyScope, kind: this.activeKind, ...this.groupAccount?.editable_scope, ...focus }
    },
    editorAvatar() { return this.policyScope === "group" ? this.groupAvatar(this.groupAccount) : this.accountAvatar(this.account) },
    filteredAccounts() { const q = this.accountSearch.trim().toLowerCase(); return q ? this.accounts.filter((x) => `${this.accountName(x)} ${x.bot_id} ${x.runtime_bot_id}`.toLowerCase().includes(q)) : this.accounts },
    features() {
      const target = this.editingPolicy || this.groupAccount || this.privateAccount || this.account
      const parked = new Map(this.catalog.plugins.filter(p => p.parked && p.load_status && !p.ambiguous).map(p => [p.module, p]))
      return kinds.flatMap(kind => {
        const known = this.catalog[kind]
        const modules = new Set(known.map(item => item.module))
        const missing = (target?.["missing_" + kind] || []).filter(module => !modules.has(module))
          .map(module => ({ module, name: "已缺失模块", feature_type: "MISSING", missing: true }))
        const blocked = new Set(this.draft[kind])
        const forced = new Set(target?.["forced_" + kind])
        const decisions = new Map((target?.effective?.[kind] || []).map(row => [row.module, row]))
        const paused = new Set(kind === "tasks" ? target?.auto_paused_tasks : [])
        return [...known, ...missing].map(item => {
          const type = this.typeLabel(item)
          const enabled = this.instanceScope
            ? (this.policyScope === "global" ? item.global_status : item.default_status)
            : !blocked.has(item.module)
          const reason = item.ambiguous ? "模块标识不唯一" : this.policyScope === "global" ? item.readonly : ""
          const feature = {
            ...item, kind, key: kind + ":" + item.module, type, title: type + " " + item.name,
            enabled, reason, locked: forced.has(item.module), paused: paused.has(item.module),
            installed: parked.get(kind === "tasks" ? item.unloaded_owner : item.module),
          }
          if (this.editingPolicy) return { ...feature, templateOnly: true, summary: enabled ? "模板允许" : "模板禁用" }
          const pending = item.publication_pending || (this.instanceScope ? this.catalog.publication_pending?.[kind] : target?.publication_pending)
          const info = effect(feature, this.policyScope, decisions.get(item.module), pending)
          return { ...feature, ...info, pending }
        })
      })
    },
    botDisabled() { return !this.editingPolicy && (this.groupAccount || this.privateAccount || this.account)?.bot_enabled === false },
    copyCandidates() { return this.accounts.filter((x) => x.bot_id !== this.selectedBotId) },
    bindCandidates() { return this.accounts.filter((x) => !this.bindingPolicy?.bound_bot_ids.includes(x.bot_id)) },
  },
  async mounted() { await this.loadAll() },
  beforeRouteUpdate(to, from, next) {
    // 自己写回的定位不重复请求；同页打开其它链接仍需重新核对目标。
    const query = this.locationQuery
    if (this.deletingAccount || (query && this.$router.resolve({ path: to.path, query }).route.fullPath === to.fullPath)) return next()
    if (this.saving || this.proactiveVisible || this.rangeFeature) return next(false)
    next()
    this.$nextTick(() => { if (!this.destroyed && this.$route === to) this.loadAll() })
  },
  beforeDestroy() { this.destroyed = true; this.selectionRequest++; this.listRequest++; this.impactRequest++ },
  methods: {
    async closeProactive(done) {
      const panel = this.$refs.proactive
      if (panel?.groupsSaving) return this.$message.info("正在保存群设置，请稍候")
      if (panel?.groupsDirty) {
        try {
          await this.$confirm("还有未保存的群设置。", "关闭主动对话？", { confirmButtonText: "放弃修改", cancelButtonText: "继续编辑" })
        } catch { return }
      }
      done()
    },
    scopeName,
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
      } catch (error) { this.$message.error(apiErrorDetail(error, "策略读取失败")) }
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
        if (response.data?.publication_pending) this.$message.warning("策略已导入，运行态待核验。请刷新确认，不要重复提交。")
        else this.$message.success("策略已导入。")
        await this.loadAll()
        await this.loadTransfer()
      } catch (error) { if (error !== "cancel" && error !== "close") this.$message.error(error?.response?.status === 409 ? "策略已变化，导入草稿保留，请核对后重新读取。" : apiErrorDetail(error, "导入失败")) }
      finally { this.transferBusy = false }
    },
    syncLocation() {
      const query = this.locationQuery
      if (!query) return
      this.$router.replace({ path: "/plugin-policy", query }, () => {}, (error) => {
        if (error instanceof Error && error.name !== "NavigationDuplicated") this.$message.error(error.message || "页面导航失败")
      })
    },
    groupLabel(group) { return this.scopeName(group.platform_scope) + " · " + group.group_id + (group.channel_id ? "/" + group.channel_id : "") },
    groupKey(group) { return JSON.stringify([group.platform_scope, group.group_id, group.channel_id || ""]) },
    groupUrl(group) { return `${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}/groups/${encodeURIComponent(group.group_id)}?platform_scope=${encodeURIComponent(group.platform_scope)}&channel_id=${encodeURIComponent(group.channel_id || "")}` },
    setDraft(record) { this.draft = { plugins: sorted(record.block_plugins), tasks: sorted(record.block_tasks) } },
    targetRevisions(impacts) { return Object.fromEntries(impacts.map(item => [item.bot_id, item.revision])) },
    async selectScope(scope, target = {}) {
      if (scope === this.policyScope) return
      this.selectionRequest++; this.policyScope = scope; this.groups = []; this.groupAccount = null; this.privateAccount = null; this.selectedGroupKey = ""; this.setDraft(this.account)
      this.loadError = ""
      if (scope === "account") { this.syncLocation(); this.loading = false; return }
      if (scope === "private") return this.loadPrivatePolicy()
      const request = ++this.selectionRequest
      this.loading = true
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}/groups`)
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        this.groups = resp.data.groups || []
        if (target.group_id === undefined) {
          this.syncLocation()
          if (this.groups.length === 1) await this.selectGroup(this.groupKey(this.groups[0]))
          return
        }
        const matches = this.groups.filter(group => group.group_id === target.group_id &&
          (target.platform_scope === undefined || group.platform_scope === target.platform_scope) &&
          (target.channel_id === undefined || (group.channel_id || "") === target.channel_id))
        if (matches.length !== 1) {
          this.loadError = matches.length ? "群号对应多个平台或频道，请明确选择目标群。" : "未找到指定群，请检查账号或同步后重试。"
          return
        }
        await this.selectGroup(this.groupKey(matches[0]))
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
        if (resp.data.editable_scope?.bot_id !== this.account.bot_id || resp.data.editable_scope.platform_scope !== "private") throw new Error("私聊身份不匹配，请重新选择。")
        this.privateAccount = resp.data; this.setDraft(resp.data); this.syncLocation()
      } catch (error) { if (request === this.selectionRequest) this.loadError = error.message || "私聊设置读取失败" }
      finally { if (request === this.selectionRequest) this.loading = false }
    },
    async selectGroup(key, refresh = false) {
      if (!refresh && key === this.selectedGroupKey) return
      const group = this.groups.find((item) => this.groupKey(item) === key)
      if (!group) return
      const request = ++this.selectionRequest
      if (!refresh) { this.groupAccount = null; this.selectedGroupKey = "" }
      this.loadError = ""
      this.loading = true
      try {
        const resp = await this.getRequest(this.groupUrl(group))
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        if (this.groupKey(resp.data.editable_scope) !== key || resp.data.editable_scope.bot_id !== this.account.bot_id) throw new Error("群身份不匹配，请重新选择。")
        this.groupAccount = resp.data; this.selectedGroupKey = key; this.setDraft(resp.data); this.syncLocation()
      } catch (error) {
        if (request === this.selectionRequest) {
          this.groupAccount = null; this.selectedGroupKey = ""
          this.loadError = error.message || "群设置读取失败"
        }
      }
      finally { if (request === this.selectionRequest) this.loading = false }
    },
    clearTarget() {
      this.focusModule = ""
      this.account = null; this.selectedBotId = ""; this.editingPolicy = null
      this.groups = []; this.groupAccount = null; this.privateAccount = null; this.selectedGroupKey = ""
      this.loading = true; this.loadError = ""
    },
    async readGlobal() {
      const resp = await this.getRequest(this.$root.prefix + "/plugin-policy/global", null, { suppressErrorToast: true })
      if (!resp.suc || !resp.data?.revisions) throw new Error(resp.info || "读取全局设置失败")
      return resp.data
    },
    async loadAll() {
      const request = ++this.listRequest
      this.selectionRequest++
      this.clearTarget()
      this.accounts = []; this.policies = []; this.catalog = { plugins: [], tasks: [] }
      try {
        const target = this.$route.query
        const hasGroup = target.group_id !== undefined
        const scope = target.scope === undefined ? (hasGroup ? "group" : target.bot_id !== undefined ? "account" : "global") : target.scope
        if (!scopes.some(x => x.value === scope) || (hasGroup && scope !== "group") ||
          (!hasGroup && (target.platform_scope !== undefined || target.channel_id !== undefined)) ||
          (["global", "defaults"].includes(scope) && target.bot_id !== undefined)) {
          throw new Error("策略地址不完整，请重新选择作用域。")
        }
        this.policyScope = scope
        if (target.kind !== undefined && !["all", ...kinds].includes(target.kind)) throw new Error("功能类型无效，请重新选择。")
        this.activeKind = target.kind || "all"
        if (target.module !== undefined && (typeof target.module !== "string" || !target.module ||
          !kinds.includes(this.activeKind) || !["account", "global"].includes(scope) ||
          (scope === "account" && !target.bot_id))) throw new Error("功能定位不完整，请重新选择。")
        if (this.instanceScope) {
          this.focusModule = target.module || ""
          const catalog = await this.readGlobal()
          if (request === this.listRequest && !this.destroyed) this.catalog = catalog
          return
        }
        const base = this.$root.prefix + "/plugin-policy/"
        const [catalog, accounts, policies] = await Promise.all([
          this.getRequest(base + "catalog"), this.getRequest(base + "accounts"),
          scope === "account" ? this.getRequest(base + "policies") : { suc: true, data: [] },
        ])
        if (request !== this.listRequest || this.destroyed) return
        if (!catalog.suc || !accounts.suc || !policies.suc) throw new Error("插件策略数据读取失败")
        this.catalog = catalog.data; this.accounts = accounts.data; this.policies = policies.data
        if (target.bot_id === undefined && !hasGroup && this.accounts.length !== 1) return
        const botId = target.bot_id === undefined && !hasGroup ? this.accounts[0].bot_id : target.bot_id
        const exact = this.accounts.find(item => item.bot_id === botId)
        const matches = exact ? [exact] : this.accounts.filter(item => botId && item.runtime_bot_id === botId)
        if (matches.length !== 1) throw new Error(matches.length ? "机器人标识不唯一，请重新选择账号。" : "未找到指定机器人，请重新选择账号。")
        await this.loadAccount(matches[0].bot_id, scope, target)
      } catch (error) {
        if (request === this.listRequest && !this.destroyed) this.loadError = error.response?.status === 404 && this.instanceScope
          ? "本体未提供全局设置接口，请先更新本体。" : apiErrorDetail(error, "插件策略数据读取失败")
      } finally { if (request === this.listRequest && !this.destroyed) this.loading = false }
    },
    async loadAccount(botId, scope = this.policyScope, target = {}) {
      const request = ++this.selectionRequest
      this.clearTarget()
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(botId)}`)
        if (request !== this.selectionRequest || this.destroyed) return
        if (!resp.suc) throw new Error(resp.info)
        if (resp.data.bot_id !== botId) throw new Error("机器人身份不匹配，请重新选择。")
        this.selectedBotId = botId; this.account = resp.data; this.policyScope = "account"
        this.focusModule = target.module || ""
        this.setDraft(resp.data)
        if (scope !== "account") await this.selectScope(scope, target)
        else this.syncLocation()
      } catch (error) {
        if (request === this.selectionRequest && !this.destroyed) this.loadError = error.message || "账号设置读取失败"
      } finally { if (request === this.selectionRequest && !this.destroyed) this.loading = false }
    },
    async selectAccount(botId) {
      if (this.saving || !botId || botId === this.account?.bot_id && !this.editingPolicy) return
      this.listRequest++
      await this.loadAccount(botId)
    },
    accountName(item) { return accountName(item, this.accountIdentities) },
    accountAvatar(item) {
      if (!item) return ""
      const avatar = this.accountIdentities[item.bot_id]?.ava_url || item.avatar_url
      if (avatar) return avatar
      return item.platform === "qq" && /^[1-9][0-9]*$/.test(item.bot_id) ? `https://q1.qlogo.cn/g?b=qq&nk=${item.bot_id}&s=100` : ""
    },
    groupAvatar(group) { return group?.platform_scope === "qq_client" && /^[1-9][0-9]*$/.test(group.group_id) ? `https://p.qlogo.cn/gh/${group.group_id}/${group.group_id}/100/` : "" },
    accountLabel(item) { return accountLabel(item, this.accountIdentities) },
    boundAccountNames(policy) { return policy.bound_bot_ids.map((id) => this.accountName(this.accounts.find((item) => item.bot_id === id)) || id).join("、") },
    changeKind(kind) { this.focusModule = ""; this.activeKind = kind; this.syncLocation() },
    locateFeature(scope, item) {
      if (this.saving || this.loading) return
      const query = { scope, kind: item.kind, module: item.module }
      if (scope === "account") query.bot_id = this.account.bot_id
      this.$router.push({ path: "/plugin-policy", query })
    },
    openScope(scope, kind = this.activeKind) {
      if (this.saving) return
      if (scope === this.policyScope && !this.loadError && !this.editingPolicy) return this.changeKind(kind)
      const query = { scope, kind }
      if (this.account && !["global", "defaults"].includes(scope)) query.bot_id = this.account.bot_id
      const location = { path: "/plugin-policy", query }
      if (this.$router.resolve(location).route.fullPath === this.$route.fullPath) return this.loadAll()
      this.$router.replace(location)
    },
    manage(action) {
      if (action === "tasks") this.openScope("defaults", "tasks")
      if (action === "policies") this.policyDialogVisible = true
      if (action === "copy") this.openCopyDialog()
      if (action === "create") this.openCreatePolicy()
      if (action === "transfer") this.openTransfer()
    },
    editBoundPolicy() {
      const policy = this.policies.find(item => item.id === this.account.policy.id)
      if (policy) this.editPolicy(policy)
      else this.$message.warning("共享策略已变化，请重新读取。")
    },
    closeSettings(saved) {
      this.settingsModule = ""
      if (saved) this.loadAll()
    },
    markGroupChanged(keys) {
      const scope = this.groupAccount?.editable_scope
      if (scope && keys.includes(JSON.stringify([scope.bot_id, scope.platform_scope, scope.group_id, scope.channel_id]))) {
        this.changedGroup = this.groupAccount
      }
    },
    closeFeatureGroups() {
      this.rangeFeature = null
      const refresh = this.changedGroup && this.changedGroup === this.groupAccount
      this.changedGroup = null
      if (refresh) this.selectGroup(this.selectedGroupKey, true)
    },
    async keepPaused(item) {
      const target = this.groupAccount
      if (!target || !item.paused || this.saving || this.loading) return
      try {
        await this.$confirm(`「${item.name}」将保持关闭，群恢复活跃后也不会自动开启。其他被动和超管锁定不变。`, "改为手动管理", { confirmButtonText: "保持关闭", type: "warning" })
      } catch { return }
      if (this.destroyed || this.saving || this.loading || target !== this.groupAccount) return
      await this.saveTarget([item.module])
    },
    async toggleLock({ kind, module }) {
      if (this.saving || !this.groupAccount) return
      const field = "forced_" + kind
      const values = new Set(this.groupAccount[field] || [])
      if (values.has(module)) values.delete(module)
      else values.add(module)
      await this.saveTarget([], { [field]: sorted(values) })
    },
    async applyFeatures(items, enabled) {
      if (this.saving || this.loading) return
      const changed = items.filter(item => item.enabled !== enabled && !item.reason)
      if (!changed.length) return this.$message.info("所选功能已是目标状态")
      if (this.instanceScope) return this.saveGlobal(changed, enabled)
      if (!this.editingPolicy && this.policyScope === "account" && this.account?.mode === "linked") {
        const account = this.account
        try { await this.$confirm(`此账号正在使用共享策略「${account.policy.name}」，修改后将解除共享并转为独立设置。`, "解除共享策略", { type: "warning" }) } catch (_) { return }
        if (this.destroyed || account !== this.account || this.policyScope !== "account") return
      }
      const sets = { plugins: new Set(this.draft.plugins), tasks: new Set(this.draft.tasks) }
      for (const item of changed) {
        if (enabled) sets[item.kind].delete(item.module)
        else sets[item.kind].add(item.module)
      }
      const next = { plugins: sorted(sets.plugins), tasks: sorted(sets.tasks) }
      if (this.editingPolicy) await this.savePolicy(next)
      else await this.saveTarget(changed.filter(item => item.kind === "tasks").map(item => item.module), {}, next)
    },
    changeRange(item, range) {
      if (!this.saving && !this.loading && !item.reason) return this.saveGlobal([item], range !== "ALL", range)
    },
    async saveGlobal(items, enabled, explicitRange) {
      const defaults = this.policyScope === "defaults"
      const groups = kinds.map(kind => ({ kind, rows: items.filter(item => item.kind === kind) })).filter(group => group.rows.length)
      if (groups.some(group => group.rows.length > 256)) return this.$message.warning("每类最多修改 256 项，请先筛选或分批选择。")
      const plugins = !defaults && groups.find(group => group.kind === "plugins")?.rows
      let range = explicitRange || "ALL"
      this.saving = true
      try {
        if (plugins && enabled && !explicitRange) {
          range = await this.$refs.rangeDialog.choose(`将开启 ${plugins.length} 个插件，已开启的插件保留原范围。被动技能不区分群聊和私聊。`)
          if (!range) return
        }
        if (plugins && !enabled && plugins.some(row => isPartial(row.block_type))) {
          try { await this.$confirm(rangeWarning, "全局关闭插件", { type: "warning" }) } catch { return }
        }
        if (this.destroyed) return
        const results = []
        let failed = false
        let pending = false
        for (const { kind, rows } of groups) {
          const label = kind === "tasks" ? "被动技能" : "插件"
          const modules = rows.map(row => row.module)
          const revision = this.catalog.revisions[kind]
          try {
            let result
            if (kind === "plugins" && !defaults) {
              result = await switchPlugins(this, modules, range, revision, { setRange: !!explicitRange, notify: false })
            } else {
              const target = defaults ? (kind === "tasks" ? "task_defaults" : "plugin_defaults") : "tasks"
              const resp = await this.putRequest(this.$root.prefix + "/plugin-policy/global", {
                target, modules, enabled, expected_revision: revision,
              }, { suppressErrorToast: true })
              if (!resp.suc) throw new Error(resp.info)
              result = resp.data
            }
            pending = pending || result.publication_pending
            results.push(label + " " + modules.length + " 项已保存" + (result.publication_pending ? "，运行态待核验" : ""))
          } catch (error) {
            failed = true
            results.push(label + "：" + rangeError(error))
          }
        }
        if (this.destroyed) return
        const message = results.join("；")
        this.showResult(message, failed || pending)
        try { this.catalog = await this.readGlobal() }
        catch { this.loadError = "保存结果已提示，但无法重新读取最新状态。请刷新核对，勿重复提交。" }
      } finally { this.saving = false }
    },
    typeLabel(item) { const map = { NORMAL: "普通", DEPENDANT: "依赖", ADMIN: "管理员", SUPERUSER: "超级用户", ADMIN_SUPER: "管理/超管", TASK: "被动", MISSING: "缺失" }; return map[item.feature_type] || item.feature_type },
    showResult(message, warning) {
      this.lastSuccess?.close()
      if (warning) this.$message.warning(message)
      else this.lastSuccess = this.$message.success(message)
    },
    notifySaved(resp) { this.showResult(resp.info, resp.data?.publication_pending) },
    async saveTarget(touchedTasks, locks = {}, draft = this.draft) {
      const target = this.groupAccount || this.privateAccount || (this.policyScope === "account" ? this.account : null)
      if (!target) return false
      const base = `${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(this.account.bot_id)}`
      const url = this.groupAccount ? this.groupUrl(target) : this.privateAccount ? `${base}/private` : base
      this.saving = true
      try {
        const resp = await this.putRequest(url, { expected_revision: target.revision, block_plugins: draft.plugins, block_tasks: draft.tasks, ...(this.groupAccount ? { touched_tasks: sorted(touchedTasks), ...locks } : {}) }, { suppressErrorToast: true })
        if (this.destroyed) return false
        if (!resp.suc) throw new Error(resp.info)
        this.notifySaved(resp)
        if (this.groupAccount) this.groupAccount = { group_name: target.group_name, ...resp.data }
        else if (this.privateAccount) this.privateAccount = resp.data
        else {
          const detached = this.account.mode === "linked"
          this.account = resp.data
          if (detached) await this.refreshSavedLists()
          else this.accounts = this.accounts.map((item) => item.bot_id === resp.data.bot_id ? { ...item, revision: resp.data.revision } : item)
        }
        this.setDraft(resp.data)
        return true
      } catch (error) {
        await this.handleWriteError(error)
        return false
      } finally { this.saving = false }
    },
    async savePolicy(draft = this.draft) {
      const policy = this.editingPolicy
      if (!policy.name.trim()) { this.$message.warning("策略名称不能为空"); policy.name = policy.originalName; return false }
      this.saving = true
      try {
        const resp = await this.putRequest(`${this.$root.prefix}/plugin-policy/policies/${policy.id}`, { expected_revision: policy.revision, name: policy.name, description: policy.description, block_plugins: draft.plugins, block_tasks: draft.tasks }, { suppressErrorToast: true })
        if (this.destroyed) return false
        if (!resp.suc) throw new Error(resp.info)
        this.notifySaved(resp)
        this.editingPolicy = { ...resp.data, originalName: resp.data.name, originalDescription: resp.data.description }
        this.policies = this.policies.map((item) => item.id === resp.data.id ? resp.data : item)
        this.setDraft(resp.data)
        await this.refreshSavedLists()
        return true
      } catch (error) {
        await this.handleWriteError(error)
        return false
      } finally { this.saving = false }
    },
    async savePolicyMeta() {
      const policy = this.editingPolicy
      if (!policy || this.saving || (policy.name === policy.originalName && policy.description === policy.originalDescription)) return
      if (!await this.savePolicy()) { policy.name = policy.originalName; policy.description = policy.originalDescription }
    },
    async refreshSavedLists() {
      try { await this.refreshLists() }
      catch { this.$message.warning("已保存，但策略列表刷新失败，请重新读取。") }
    },
    async refreshLists() {
      const [accounts, policies] = await Promise.all([
        this.getRequest(`${this.$root.prefix}/plugin-policy/accounts`),
        this.getRequest(`${this.$root.prefix}/plugin-policy/policies`),
      ])
      if (this.destroyed) return
      if (!accounts.suc || !policies.suc) throw new Error("策略列表读取失败")
      this.accounts = accounts.data
      this.policies = policies.data
    },
    async handleWriteError(error) {
      const code = error?.response?.data?.detail?.code
      if (code === "runtime_mutation_busy") return this.$message.warning("系统正在执行其他操作，本次未保存，请稍后重试。")
      if (code !== "plugin_policy_revision_conflict") return this.$message.error(apiErrorDetail(error, "保存失败"))
      this.$message.warning("策略已变化，本次未保存，正在重新读取该目标。")
      if (!this.editingPolicy) return this.loadAll()
      const id = this.editingPolicy.id
      try {
        await this.refreshLists()
        const policy = this.policies.find(item => item.id === id)
        if (!policy) throw new Error("共享策略已不存在")
        this.editingPolicy = { ...policy, originalName: policy.name, originalDescription: policy.description }
        this.setDraft(policy)
      } catch (refreshError) {
        this.loadError = apiErrorDetail(refreshError, "策略重新读取失败")
      }
    },
    async openCreatePolicy() { if (!this.account || this.saving) return; this.createForm = { name: "", description: "", bindCurrent: true }; this.createDialogVisible = true },
    async createPolicy() { if (!this.createForm.name.trim()) return this.$message.warning("请输入策略名称"); this.dialogSaving = true; try { const bind = this.createForm.bindCurrent ? [this.account.bot_id] : []; const resp = await this.postRequest(`${this.$root.prefix}/plugin-policy/policies`, { name: this.createForm.name, description: this.createForm.description, source_bot_id: this.account.bot_id, source_revision: this.account.revision, bind_bot_ids: bind, expected_revisions: bind.length ? { [this.account.bot_id]: this.account.revision } : {} }); if (resp.suc) { this.notifySaved(resp); this.createDialogVisible = false; await this.loadAll() } } finally { this.dialogSaving = false } },
    async editPolicy(policy) { if (this.saving) return; this.policyDialogVisible = false; this.editingPolicy = { ...policy, originalName: policy.name, originalDescription: policy.description }; this.setDraft(policy) },
    async leavePolicyEditor() {
      if (this.selectedBotId) await this.loadAccount(this.selectedBotId)
      else this.editingPolicy = null
    },
    openBindDialog(policy) { this.bindingPolicy = policy; this.bindTargets = []; this.bindImpacts = []; this.policyDialogVisible = false; this.bindDialogVisible = true },
    impactsReady(targets, impacts) {
      return targets.length > 0 && targets.length === impacts.length && targets.every((id, index) => impacts[index].bot_id === id)
    },
    impactFor(target, source) {
      const difference = (a, b) => {
        const excluded = new Set(b)
        return a.filter(x => !excluded.has(x)).length
      }
      return {
        bot_id: target.bot_id, revision: target.revision, name: target.nickname || target.runtime_bot_id || target.bot_id,
        pluginsDisabled: difference(source.block_plugins, target.block_plugins),
        pluginsEnabled: difference(target.block_plugins, source.block_plugins),
        tasksDisabled: difference(source.block_tasks, target.block_tasks),
        tasksEnabled: difference(target.block_tasks, source.block_tasks)
      }
    },
    async loadImpacts(targets, source, field) {
      const request = ++this.impactRequest
      this[field] = []
      if (!targets.length) return
      this.impactStatus = "正在核对目标账号的设置…"
      try {
        const details = await Promise.all(targets.map(async botId => {
          const resp = await this.getRequest(`${this.$root.prefix}/plugin-policy/accounts/${encodeURIComponent(botId)}`, {}, { suppressErrorToast: true })
          if (!resp.suc || resp.data?.bot_id !== botId || !resp.data.revision) throw new Error()
          return this.impactFor(resp.data, source)
        }))
        if (!this.destroyed && request === this.impactRequest) this[field] = details
      } catch (_) {
        if (!this.destroyed && request === this.impactRequest) this.impactStatus = "差异读取失败，请重新选择目标账号。"
      }
    },
    loadBindImpacts() { if (this.bindingPolicy) this.loadImpacts(this.bindTargets, this.bindingPolicy, "bindImpacts") },
    async openCopyDialog() { if (this.saving || this.policyScope !== "account") return; this.copyTargets = []; this.copyImpacts = []; this.copyDialogVisible = true },
    loadCopyImpacts() { if (this.account) this.loadImpacts(this.copyTargets, this.account, "copyImpacts") },
    bindPolicy() { return this.submitImpact(true) },
    copyAccount() { return this.submitImpact(false) },
    async submitImpact(bind) {
      if (this.dialogSaving || !(bind ? this.bindReady : this.copyReady)) return
      this.dialogSaving = true
      const url = `${this.$root.prefix}/plugin-policy`
      const dialog = bind ? "bindDialogVisible" : "copyDialogVisible"
      try {
        const resp = bind
          ? await this.putRequest(`${url}/bindings`, {
            policy_id: this.bindingPolicy.id, expected_policy_revision: this.bindingPolicy.revision,
            bot_ids: this.bindTargets, expected_revisions: this.targetRevisions(this.bindImpacts)
          }, { suppressErrorToast: true })
          : await this.postRequest(`${url}/copy`, {
            source_bot_id: this.account.bot_id, source_revision: this.account.revision,
            target_bot_ids: this.copyTargets, expected_revisions: this.targetRevisions(this.copyImpacts)
          }, { suppressErrorToast: true })
        if (!resp.suc) return this.$message.error(resp.info || "保存失败")
        this.notifySaved(resp)
        this[dialog] = false
        await this.loadAll()
      } catch (error) {
        if (error?.response?.data?.detail?.code !== "plugin_policy_revision_conflict") return this.handleWriteError(error)
        this[dialog] = false
        this.$message.warning("策略或账号设置已变化，未保存。请重新选择并核对差异。")
        await this.loadAll()
      } finally {
        this.dialogSaving = false
      }
    },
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
          if (this.$route.query.bot_id) await this.$router.replace({ path: "/plugin-policy" })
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
.page-header, .editor-heading, .editor-heading > div, .policy-list-row, .policy-list-row > div { display:flex; align-items:center; }
.page-header { justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:12px; }
.policy-tools { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.policy-tools .el-button { min-height:44px; }
.scope-nav { display:flex; gap:4px; flex-wrap:wrap; margin-bottom:16px; border-bottom:1px solid var(--border-color); }
.scope-nav button { min-height:46px; padding:0 18px; font:inherit; font-weight:600; font-size:14px; border:0; border-bottom:3px solid transparent; background:transparent; color:var(--text-color-secondary); cursor:pointer; }
.scope-nav button:hover { background:var(--bg-color-hover); }
.scope-nav button[aria-current] { color:var(--primary-color); border-bottom-color:currentColor; }
.scope-nav button:focus-visible { outline:2px solid var(--primary-color); outline-offset:-3px; }
.scope-note { display:flex; align-items:center; gap:12px; color:var(--text-color-secondary); font-size:14px; line-height:1.6; }
.scope-note i { color:var(--primary-color); font-size:20px; }
.scope-note p { margin:0; flex:1; }
.scope-note .el-button { min-height:44px; }
.proactive-editor { container:workspace / inline-size; }
.page-header h1, .editor-heading h2 { margin: 0; letter-spacing: 0; }
.page-header h1 { font-size: 24px; }.page-header p, .editor-heading p { margin: 5px 0 0; color: var(--text-color-secondary); font-size: 13px; }
.policy-workbench { display:grid; grid-template-columns: minmax(210px,22%) minmax(0,1fr); border:1px solid var(--border-color); border-radius:var(--palette-radius, 12px); background:var(--bg-color-secondary); }
.account-pane { min-width: 0; padding: 16px; border-right: 1px solid var(--border-color); }.pane-heading { display: flex; justify-content: space-between; margin-bottom: 12px; }.pane-heading span { color: var(--text-color-secondary); }
.account-list { display: flex; max-height: 610px; flex-direction: column; gap: 4px; margin-top: 10px; overflow-y: auto; }.account-list button { display: grid; width: 100%; min-height: 66px; grid-template-columns: 10px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 8px 10px; border: 1px solid transparent; border-radius: 6px; color: var(--text-color); background: transparent; text-align: left; cursor: pointer; }.account-list button:hover { background: var(--bg-color-hover); }.account-list .bot-off { color: var(--danger-color); }.bot-off-alert { margin-bottom: 12px; }.account-list button.active { border-color: var(--primary-color); background: var(--bg-color-hover); }.account-list span, .policy-list-row > span { display: flex; min-width: 0; flex-direction: column; gap: 4px; }.account-list strong, .account-list small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.account-list small, .account-list em, .policy-list-row small { color: var(--text-color-secondary); font-size: 11px; font-style: normal; }.connection-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-color-disabled); }.connection-dot.online { background: var(--success-color); }
.editor-pane { min-width: 0; padding: 20px 22px 24px; container-type: inline-size; }.editor-heading { min-height: 46px; justify-content: space-between; gap: 12px; }.editor-heading > div:first-child { min-width: 0; }.back-button { width: 34px; height: 34px; margin-right: 10px; border: 0; border-radius: 4px; color: var(--text-color); background: var(--bg-color-hover); cursor: pointer; }.editor-status { display: flex; flex: none; align-items: center; gap: 8px; }
.policy-meta-form { display: grid; grid-template-columns: minmax(180px, 0.8fr) minmax(240px, 1.2fr); gap: 12px; margin-top: 16px; }.policy-meta-form .el-form-item { margin-bottom: 0; }
.empty-editor { display:grid; min-height:160px; place-items:center; color:var(--text-color-secondary); }
.editor-heading, .editor-status { flex-wrap:wrap; overflow-wrap:anywhere; }
.editor-status .el-button { max-width:100%; white-space:normal; }
.editor-heading > div { max-width:100%; }
.editor-heading .back-button { min-width:44px; min-height:44px; }
.policy-list { border-top: 1px solid var(--border-color-light); }.policy-list-row { min-height: 70px; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--border-color-light); }.policy-list-row > div { gap: 6px; flex: none; }.dialog-copy, .impact-line { color: var(--text-color-secondary); font-size: 13px; }.impact-line { margin-top: 14px; padding: 10px 12px; border-left: 3px solid var(--warning-color); background: var(--bg-color-hover); }.full-control { width: 100%; }.mobile-account-select { display: none; margin-bottom: 10px; }.mobile-account-select .el-select { width: 100%; }
.impact-list { max-height: 190px; margin-top: 10px; overflow-y: auto; border-top: 1px solid var(--border-color-light); }.impact-list > div { display: flex; flex-direction: column; gap: 3px; padding: 8px 2px; border-bottom: 1px solid var(--border-color-light); font-size: 12px; }.impact-list span { color: var(--text-color-secondary); }
@media (max-width: 960px) {
  .policy-page { padding:12px; }
  .mobile-account-select { display:block; }
  .policy-workbench { grid-template-columns:minmax(0,1fr); }
  .account-pane { display:none; }
  .editor-pane { padding:14px; }
  .policy-meta-form { grid-template-columns:minmax(0,1fr); }
  .policy-list-row { align-items:flex-start; flex-direction:column; padding:12px 0; }
  .policy-list-row > div { flex-wrap:wrap; }
}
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
.editor-identity h2 {
  width:auto; min-width:0; font-size:18px; font-weight:700; line-height:1.4;
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden;
}
.policy-list-row > span, .dialog-copy, .impact-line, .impact-list { overflow-wrap:anywhere; }
.dialog-copy { margin-bottom:12px; }
.impact-line + .dialog-note { margin-top:10px; }
.policy-list-row > div .el-button { margin-left:0; }
.transfer-editor { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; justify-items:start; margin-bottom:16px; }
.transfer-editor ::v-deep textarea { font-family:monospace; line-height:1.5; max-height:36vh; }
@media (max-width: 620px) {
  .scope-nav { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:2px; border:0; }
  .scope-nav button { grid-column:span 2; padding:0 3px; font-size:13px; background:var(--bg-color-secondary); }
  .scope-nav button:nth-child(-n+2) { grid-column:span 3; }
  .page-header h1 { font-size:20px; }
  .scope-note { align-items:flex-start; font-size:13px; gap:6px; }
  .scope-note i { display:none; }
  .scope-note .el-button { padding:0; }
  .editor-pane { padding:12px; }
  .page-header .el-button { padding:8px; }
}
.migration-preview { max-height:280px; overflow:auto; }
.policy-workbench.template-only { grid-template-columns:minmax(0,1fr); }
.empty-policy {
  display:flex; flex-direction:column; align-items:center; gap:14px; padding:36px 12px;
  border:1px solid var(--border-color-light); border-radius:var(--palette-radius); background:var(--palette-paper);
}
</style>
