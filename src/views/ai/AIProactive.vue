<template>
  <div class="ai-proactive" :class="pane">
    <div class="task-actions">
      <div class="pane-switch" role="group" aria-label="主动对话分区">
        <button type="button" :aria-pressed="pane === 'groups'" @click="pane = 'groups'">按群设置</button>
        <button type="button" :aria-pressed="pane === 'tasks'" @click="pane = 'tasks'">主动任务</button>
      </div>
      <el-button size="small" type="primary" icon="el-icon-plus" :disabled="tasksLoading || !!tasksError" @click="openTask()">新建任务</el-button>
    </div>
    <div class="group-pane" v-loading="loading">
      <div class="zx-section-heading">
        <div>
          <h2>按群主动对话</h2>
          <p>概率按消息抽样，监听攒够消息再判断。限额留空继承全局，0 为不限。<template v-if="overview && !stateError">今日消耗 {{ overview.used_tokens }} tokens，偷表情判断 {{ overview.steal_judges }} 次。</template></p>
        </div>
        <div class="heading-actions">
          <el-input v-model="search" size="small" clearable placeholder="搜索群号或群名" class="search" />
          <el-button size="small" icon="el-icon-refresh" @click="refreshGroups">刷新</el-button>
        </div>
      </div>
      <el-alert v-if="stateError" :title="stateError" type="warning" :closable="false" show-icon />
      <p v-if="statesLoading" class="muted">正在读取当前页的运行状态，群设置可先编辑。</p>
      <el-table data-adaptive="proactive" :cell-style="$tableLabel" :data="pagedRows" size="small" row-key="group_id" empty-text="暂无群">
        <el-table-column label="群" min-width="160"><template #default="{ row }"><div>{{ row.group_name || "未命名" }}</div><small class="muted">{{ row.group_id }}<template v-if="!row.enabled"> · AI 已关闭</template></small></template></el-table-column>
        <el-table-column label="插话" width="110"><template #default="{ row }"><el-select v-model="row.form.mode" size="mini" clearable placeholder="全局"><el-option v-for="(label, value) in modeNames" :key="value" :label="label" :value="value" /></el-select></template></el-table-column>
        <el-table-column label="冷却（秒）" width="110"><template #default="{ row }"><el-input-number v-model="row.form.cooldown" size="mini" :min="0" :max="86400" :controls="false" placeholder="全局" /></template></el-table-column>
        <el-table-column label="每日次数" width="110"><template #default="{ row }"><el-input-number v-model="row.form.daily_count" size="mini" :min="0" :controls="false" placeholder="全局" /></template></el-table-column>
        <el-table-column label="本群日预算" width="110"><template #default="{ row }"><el-input-number v-model="row.form.daily_tokens" size="mini" :min="0" :controls="false" placeholder="不限" /></template></el-table-column>
        <el-table-column label="偷表情" width="110"><template #default="{ row }"><el-select v-model="row.form.steal" size="mini" clearable placeholder="全局"><el-option v-for="(label, value) in modeNames" :key="value" :label="label" :value="value" /></el-select></template></el-table-column>
        <el-table-column class-name="group-status" label="生效策略与运行状态" min-width="260"><template #default="{ row }">
          <template v-if="!row.states.length"><div>{{ row.policy }}</div><small class="muted">{{ statesLoading ? "正在读取运行状态…" : stateError ? "状态暂不可确认" : "本次运行以来该群还没有消息" }}</small></template>
          <div v-for="item in row.states" :key="item.bot_id"><div>Bot {{ item.bot_id }} · {{ item.summary || modeNames[item.mode] }}</div><small>今日插话 {{ item.count }} 次、{{ item.used_tokens }} tokens<template v-if="item.stolen"> · 偷了 {{ item.stolen }} 张表情</template><template v-if="item.mode === 'listen'"> · 待判断 {{ item.pending }} 条</template><template v-if="item.unanswered"> · 连续 {{ item.unanswered }} 次没人理</template><template v-if="item.last_proactive_at"> · 上次插话 {{ formatTime(item.last_proactive_at * 1000) }}</template><template v-if="item.cooldown_left"> · 冷却剩 {{ item.cooldown_left }} 秒</template></small></div>
        </template></el-table-column>
        <el-table-column class-name="group-save" label="操作" width="80"><template #default="{ row }"><el-button type="text" size="mini" :loading="row.saving" @click="save(row)">保存</el-button><small role="status">{{ row.feedback }}</small></template></el-table-column>
      </el-table>

      <el-pagination v-if="filteredRows.length > 20" :current-page.sync="page" :page-size="20" :total="filteredRows.length" layout="total, prev, pager, next" />
    </div>
    <div class="zx-section-heading tasks-heading">
      <div>
        <h2>主动任务</h2>
        <p>任务以创建者身份执行并计量，在此创建归当前管理账号。关闭 Bot 会中断执行，错过不补跑。</p>
      </div>
      <el-button size="small" :loading="tasksLoading" icon="el-icon-refresh" @click="loadTasks">刷新任务</el-button>
    </div>
    <div class="task-pane" v-loading="tasksLoading">
      <el-alert v-if="tasksError" :title="tasksError" type="error" :closable="false" />
      <el-table v-else data-adaptive="proactive" :cell-style="$tableLabel" :data="tasks" size="small" row-key="id" empty-text="暂无主动任务">
        <el-table-column label="任务" min-width="200">
          <template #default="{ row }">
            <button class="task-read" type="button" aria-haspopup="dialog" @click="showTask(row, $event)">
              <span>#{{ row.id }} {{ row.name }}</span><i class="el-icon-arrow-right" aria-hidden="true"></i>
            </button>
            <small class="muted ellipsis">{{ row.prompt }}</small>
            <div class="muted task-owner">{{ row.source === "management" ? "管理账号" : row.source === "legacy" ? "历史来源" : "聊天创建者" }}：{{ String(row.creator || "").replace(/^webui:/, "") }}</div>
          </template>
        </el-table-column>
        <el-table-column label="触发" min-width="130"><template #default="{ row }">{{ row.trigger }}</template></el-table-column>
        <el-table-column label="发到" min-width="130"><template #default="{ row }"><div>{{ row.group_id ? `群 ${row.group_id}` : `私聊 ${row.user_id}` }}</div><small class="muted">Bot {{ row.bot_id }}</small></template></el-table-column>
        <el-table-column label="状态" width="96"><template #default="{ row }"><el-tag size="mini" :type="row.finished ? runTypes[runKey(row.last_run_status)] || 'info' : row.enabled ? 'success' : 'info'">{{ row.finished ? (runNames[runKey(row.last_run_status)] || "已结束") : row.enabled ? "启用" : "暂停" }}</el-tag></template></el-table-column>
        <el-table-column label="最近执行" min-width="200"><template #default="{ row }"><template v-if="row.last_run"><el-tag size="mini" :type="runTypes[runKey(row.last_run.status)]">{{ lastStatus(row) }}</el-tag> <small class="muted">{{ formatTime(row.last_run.at) }}</small><div class="ellipsis">{{ row.last_run.output }}</div></template><span v-else class="muted">{{ lastStatus(row) }}</span><div v-if="row.active_run" class="muted">{{ row.active_run.phase === "stopping" ? "停止中" : row.active_run.phase === "queued" ? "排队中" : "执行中" }}</div><div v-if="row.last_run_reason && row.last_run_reason !== row.last_run?.output" class="muted task-owner">{{ row.last_run_reason }}</div></template></el-table-column>
        <el-table-column label="操作" width="260"><template #default="{ row }">
          <el-button type="text" size="mini" :disabled="row.finished || Boolean(row.active_run) || taskBusy.includes(row.id)" @click="taskAction(row, 'run')">立即执行</el-button>
          <el-button type="text" size="mini" :disabled="row.finished || taskBusy.includes(row.id)" @click="taskAction(row, row.enabled ? 'pause' : 'resume')">{{ row.enabled ? "暂停" : "恢复" }}</el-button>
          <el-button type="text" size="mini" :disabled="row.finished" @click="openTask(row)">编辑</el-button>
          <el-button v-if="row.active_run" type="text" size="mini" :loading="taskBusy.includes(row.id)" @click="taskAction(row, 'stop')">停止本次</el-button>
          <el-button type="text" size="mini" class="danger" @click="removeTask(row)">删除</el-button>
        </template></el-table-column>
      </el-table>
    </div>

    <el-dialog title="主动任务详情" :visible.sync="detailVisible" width="min(620px, 96vw)" append-to-body @closed="detailTask = null">
      <div v-if="detailTask" class="task-detail">
        <strong>#{{ detailTask.id }} {{ detailTask.name }}</strong>
        <dl>
          <dt>发送目标</dt>
          <dd>Bot {{ detailTask.bot_id }} · {{ detailTask.group_id ? '群 ' + detailTask.group_id : '私聊 ' + detailTask.user_id }} · {{ detailTask.trigger }}</dd>
          <dt>任务说明</dt>
          <dd>{{ detailTask.prompt }}</dd>
          <dt>最近执行</dt>
          <dd>{{ lastStatus(detailTask) }} {{ formatTime(detailTask.last_run?.at) }}</dd>
          <dd v-if="detailTask.last_run_reason && detailTask.last_run_reason !== detailTask.last_run?.output">{{ detailTask.last_run_reason }}</dd>
          <dd v-if="detailTask.last_run?.output">{{ detailTask.last_run.output }}</dd>
        </dl>
      </div>
    </el-dialog>
    <el-dialog :title="taskForm.id ? `编辑任务 #${taskForm.id}` : '新建主动任务'" :visible.sync="taskForm.visible" width="min(560px, 96vw)" append-to-body :close-on-click-modal="false" :close-on-press-escape="!taskForm.saving" :show-close="!taskForm.saving">
      <el-form label-width="80px" size="small">
        <el-form-item label="名称" :error="taskFields.name"><el-input v-model="taskForm.name" maxlength="64" placeholder="留空取任务说明开头" /></el-form-item>
        <el-form-item label="任务说明" :error="taskFields.prompt"><el-input v-model="taskForm.prompt" type="textarea" :rows="4" maxlength="4000" placeholder="写清楚要做什么、发什么，运行时看不到其它对话" /></el-form-item>
        <el-form-item label="触发方式">
          <el-radio-group v-model="taskForm.kind" @change="taskForm.value = ''; taskFields = {}; taskError = ''"><el-radio-button label="cron">cron</el-radio-button><el-radio-button label="interval">间隔</el-radio-button><el-radio-button label="date">一次</el-radio-button></el-radio-group>
        </el-form-item>
        <el-form-item :error="taskFields.value" :label="taskForm.kind === 'date' ? '执行时间' : taskForm.kind === 'interval' ? '间隔分钟' : '表达式'">
          <template v-if="taskForm.kind === 'date'">
            <el-date-picker v-model="taskForm.value" type="datetime" format="yyyy-MM-dd HH:mm" value-format="yyyy-MM-dd HH:mm" placeholder="按 Bot 时区选择" class="value-input" />
            <small class="task-timezone">Bot 时区：{{ timezone || "未报告" }}</small>
          </template>
          <el-input v-if="taskForm.kind !== 'date'" v-model="taskForm.value" :type="taskForm.kind === 'interval' ? 'number' : 'text'" :placeholder="valueHints[taskForm.kind]" class="value-input" />
        </el-form-item>
        <el-form-item label="机器人" :error="taskFields.bot_id">
          <el-select v-model="taskForm.bot_id" :disabled="!!taskForm.id" placeholder="选择机器人" class="bot-select"><el-option v-for="bot in bots" :key="bot" :label="bot" :value="bot" /></el-select>
        </el-form-item>
        <el-form-item label="发到"><el-radio-group v-model="taskForm.target" :disabled="!!taskForm.id"><el-radio label="group">群</el-radio><el-radio label="user">私聊</el-radio></el-radio-group>
        </el-form-item>
        <el-form-item :error="taskFields.target" :label="taskForm.target === 'group' ? '群号' : '用户 ID'"><el-input v-model="taskForm.target_id" :disabled="!!taskForm.id" :placeholder="taskForm.target === 'group' ? '群号' : 'QQ 号'" class="value-input" />
        </el-form-item>
        <el-alert v-if="taskError" :title="taskError" type="error" :closable="false" />
      </el-form>
      <template #footer><el-button size="small" :disabled="taskForm.saving" @click="taskForm.visible = false">取消</el-button><el-button size="small" type="primary" :loading="taskForm.saving" @click="saveTask">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script>
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { apiErrorDetail } from "@/utils/api-error"
import { businessNetworkEpoch } from "@/utils/restart-network"
import { hasValidAuthToken } from "@/utils/auth-token"
import { focusAction } from "@/utils/panel-focus"

const QUIET = { suppressErrorToast: true, timeout: 15000 }
const number = (value) => (value === undefined || value === null || value === "" ? null : value)
const FIELDS = ["mode", "cooldown", "daily_count", "daily_tokens", "steal"]
/**
 * 群设置转为表单，未设置的项为 undefined 以显示占位
 * @param {object} proactive 群的主动对话设置
 * @returns {object} 表单
 */
const formOf = (proactive) => Object.fromEntries(FIELDS.map((key) => [key, proactive[key] ?? undefined]))

export default {
  name: "AIProactive",
  data() {
    return {
      loading: false, search: "", page: 1, rows: [], tasks: [], bots: [], overview: null,
      detailVisible: false, detailTask: null,
      pane: "groups", tasksLoading: false, tasksError: "", taskRequest: 0,
      statesLoading: false, stateError: "", disposed: false, loadRequest: 0, stateRequest: 0,
      modeNames: { off: "关闭", probability: "概率", listen: "监听" },
      taskForm: { visible: false, saving: false, id: null, name: "", prompt: "", kind: "cron", value: "", bot_id: "", target: "group", target_id: "" },
      taskBaseline: "", timezone: "", taskBusy: [], taskError: "", taskFields: {},
      runNames: { completed: "执行完成", success: "执行完成", failed: "失败", failure: "失败", interrupted: "已中断", cancelled: "已取消", timeout: "已超时", exhausted: "预算耗尽", unknown: "结果待核验", queued: "排队中", running: "执行中", stopping: "停止中", missed: "已错过", skipped: "已跳过", ok: "已发送", silent: "无内容", partial: "已发送，后续中断", error: "出错", stopped: "已停止" },
      runTypes: { completed: "success", success: "success", failed: "danger", failure: "danger", interrupted: "warning", cancelled: "info", timeout: "warning", exhausted: "warning", unknown: "warning", missed: "info", skipped: "info", ok: "success", silent: "info", partial: "warning", error: "danger", stopped: "info" },
      valueHints: { cron: "分 时 日 月 周，如 0 8 * * *", interval: "间隔分钟，至少 10", date: "YYYY-MM-DD HH:MM" },
    }
  },
  computed: {
    groupsDirty() { return this.rows.some(row => FIELDS.some(key => number(row.form[key]) !== number(row.saved[key]))) },
    dirty() { return this.groupsDirty || (this.taskForm.visible && JSON.stringify(this.taskForm) !== this.taskBaseline) },
    pagedRows() { return this.filteredRows.slice((this.page - 1) * 20, this.page * 20) },
    filteredRows() {
      const keyword = this.search.trim()
      return keyword ? this.rows.filter((row) => row.group_id.includes(keyword) || (row.group_name || "").includes(keyword)) : this.rows
    },
  },
  watch: {
    dirty(value) { setDirtyState("proactive-edits", value) },
    search() { this.page = 1 },
    pagedRows(rows, before) {
      if (rows.length !== before.length || rows.some((row, i) => row !== before[i])) this.loadStates()
    },
  },
  mounted() { this.loadGroups(); this.loadTasks() },
  beforeDestroy() { clearDirtyState("proactive-edits"); this.disposed = true; this.loadRequest++; this.stateRequest++ },
  methods: {
    async request(method, url, data) {
      const response = await this[`${method}Request`](`${this.$root.prefix}/ai${url}`, data, QUIET)
      if (!response.suc) throw new Error(response.info)
      return response
    },
    fail(error, fallback) { this.$message.error(apiErrorDetail(error, fallback)) },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
    async refreshGroups() {
      if (this.groupsDirty) {
        try { await this.$confirm("刷新会放弃未保存的群设置。", "刷新群设置？", { confirmButtonText: "放弃并刷新" }) } catch { return }
      }
      this.loadGroups()
    },
    async loadGroups() {
      if (this.loading || this.disposed || this.rows.some(row => row.saving)) return
      const request = ++this.loadRequest, epoch = businessNetworkEpoch()
      const current = () => !this.disposed && request === this.loadRequest && epoch === businessNetworkEpoch() && hasValidAuthToken()
      this.loading = true
      try {
        const groups = await this.request("get", "/chat/groups", { proactive_only: true })
        if (!current()) return
        this.rows = groups.data.map((item) => ({
          group_id: item.group_id, group_name: item.group_name, enabled: item.enabled, saving: false, feedback: "",
          form: formOf(item.proactive || {}), saved: formOf(item.proactive || {}), policy: "",
          states: [],
        }))
      } catch (error) { if (current()) this.fail(error, "群设置加载失败，请刷新。") }
      finally { if (!this.disposed && request === this.loadRequest) this.loading = false }
    },
    async loadTasks() {
      if (this.disposed) return
      const request = ++this.taskRequest, epoch = businessNetworkEpoch()
      const current = () => !this.disposed && request === this.taskRequest && epoch === businessNetworkEpoch() && hasValidAuthToken()
      this.tasksLoading = true
      try {
        const tasks = await this.request("get", "/chat/tasks")
        if (!current()) return
        this.tasksError = ""
        this.tasks = tasks.data.tasks
        this.timezone = tasks.data.timezone || ""
        this.bots = tasks.data.bots
      } catch (error) { if (current()) this.tasksError = apiErrorDetail(error, "主动任务加载失败，请刷新。") }
      finally { if (!this.disposed && request === this.taskRequest) this.tasksLoading = false }
    },
    async loadStates() {
      const request = ++this.stateRequest, epoch = businessNetworkEpoch(), ids = this.pagedRows.map(row => row.group_id)
      if (this.disposed || !ids.length || !hasValidAuthToken()) { this.statesLoading = false; return }
      const current = () => !this.disposed && request === this.stateRequest && epoch === businessNetworkEpoch() && hasValidAuthToken()
      this.statesLoading = true; this.stateError = ""
      try {
        const { data } = await this.request("get", "/chat/proactive", { group_ids: ids })
        if (!current()) return
        this.overview = data
        const states = new Map()
        for (const item of data.groups || []) { const items = states.get(item.group_id) || []; items.push(item); states.set(item.group_id, items) }
        for (const row of this.pagedRows) {
          row.states = states.get(row.group_id) || []
          row.policy = data.policies?.[row.group_id]?.summary || ""
        }
      } catch (error) { if (current()) this.stateError = apiErrorDetail(error, "当前页运行状态暂不可确认，请刷新重试。") }
      finally { if (!this.disposed && request === this.stateRequest) this.statesLoading = false }
    },
    /**
     * 保存本次调整的群设置；清空某项时仅移除该项覆盖
     * @param {object} row 群
     */
    async save(row) {
      if (this.loading || this.disposed || row.saving) return
      const saved = { ...row.form }
      const payload = Object.fromEntries(FIELDS.filter(key => number(saved[key]) !== number(row.saved[key])).map(key => [key, number(saved[key])]))
      if (!Object.keys(payload).length) { row.feedback = "没有修改"; return }
      row.saving = true
      try {
        const response = await this.request("put", `/chat/groups/${encodeURIComponent(row.group_id)}/proactive`, payload)
        row.saved = saved
        row.policy = response.data?.summary || ""
        row.feedback = "已保存"
        this.loadStates()
      }
      catch (error) { row.feedback = apiErrorDetail(error, "主动对话设置保存失败。") } finally { row.saving = false }
    },
    /**
     * 打开任务编辑框，不传任务时新建
     * @param {object} [task] 任务
     */
    openTask(task) {
      this.taskError = ""; this.taskFields = {}
      this.taskForm = task
        ? { visible: true, saving: false, id: task.id, name: task.name, prompt: task.prompt, kind: task.kind, value: task.value, bot_id: task.bot_id, target: task.group_id ? "group" : "user", target_id: task.group_id || task.user_id }
        : { visible: true, saving: false, id: null, name: "", prompt: "", kind: "cron", value: "", bot_id: this.bots[0] || "", target: "group", target_id: "" }
      this.taskBaseline = JSON.stringify(this.taskForm)
    },
    async saveTask() {
      const form = this.taskForm
      if (form.saving) return
      const value = String(form.value || "").trim()
      const errors = {}
      if (!form.prompt.trim()) errors.prompt = "请填写任务说明。"
      if (!form.bot_id) errors.bot_id = "请选择机器人。"
      if (!form.target_id.trim()) errors.target = "请填写目标号码。"
      if (!value) errors.value = "请填写触发时间或表达式。"
      else if (form.kind === "interval" && (!/^\d+$/.test(value) || Number(value) < 10)) errors.value = "间隔至少为 10 个整分钟。"
      else if (form.kind === "cron" && value.split(/\s+/).length !== 5) errors.value = "cron 表达式需要五段。"
      this.taskFields = errors; this.taskError = ""
      if (Object.keys(errors).length) return
      const payload = { name: form.name, prompt: form.prompt, kind: form.kind, value, bot_id: form.bot_id || null, group_id: form.target === "group" ? form.target_id : null, user_id: form.target === "user" ? form.target_id : null }
      form.saving = true
      try {
        const response = form.id ? await this.request("put", `/chat/tasks/${form.id}`, payload) : await this.request("post", "/chat/tasks", payload)
        this.$message.success(response.info)
        form.visible = false
        this.pane = "tasks"
        await this.loadTasks()
      } catch (error) {
        const issues = error?.response?.data?.detail
        if (Array.isArray(issues)) {
          const fields = { name: "name", prompt: "prompt", value: "value", bot_id: "bot_id", group_id: "target", user_id: "target" }
          for (const issue of issues) {
            const field = fields[issue.loc?.slice(-1)[0]]
            if (field) this.$set(this.taskFields, field, issue.msg || "格式不正确")
          }
        }
        if (!Object.keys(this.taskFields).length) this.taskError = apiErrorDetail(error, "任务保存失败。")
      } finally { form.saving = false }
    },
    showTask(row, event) {
      focusAction(event)
      this.detailTask = row
      this.detailVisible = true
    },
    runKey(status) { return String(status || "").toLowerCase() },
    lastStatus(task) {
      const status = task.last_run?.status || task.last_run_status
      return this.runNames[this.runKey(status)] || status || "尚未执行"
    },
    async taskAction(task, action) {
      if (this.disposed || this.taskBusy.includes(task.id)) return
      const runId = task.active_run?.run_id
      if (action === "stop" && !runId) return
      this.taskBusy.push(task.id)
      try {
        this.$message.success((await this.request("post", "/chat/tasks/" + task.id + "/" + action + (action === "stop" ? "?run_id=" + encodeURIComponent(runId) : ""))).info || "已完成。")
        await this.loadTasks()
      } catch (error) { this.fail(error, "操作失败。") } finally { this.taskBusy = this.taskBusy.filter((id) => id !== task.id) }
    },
    async removeTask(task) {
      try { await this.$confirm(`删除主动任务 #${task.id}？`, "删除任务", { type: "warning" }) } catch (error) { return }
      try {
        this.$message.success((await this.request("delete", `/chat/tasks/${task.id}`)).info)
        await this.loadTasks()
      } catch (error) { this.fail(error, "删除失败。") }
    },
  },
}
</script>

<style scoped>
.heading-actions { display: flex; gap: 8px; align-items: center; }
.search { width: 180px; }
.el-input-number, .el-select { width: 90px; }
.ai-proactive { display:grid; grid-template-columns:minmax(0,1fr) auto; column-gap:10px; }
.group-pane,.task-pane { min-width:0; grid-column:1/-1; }
.group-pane { grid-row:1; }
.tasks-heading { grid-column:1; grid-row:2; margin-top:24px; }
.task-actions { grid-column:2; grid-row:2; margin-top:24px; }
.pane-switch { display:none; }
@container fields (max-width:1050px) {
  .group-pane ::v-deep .el-table__row { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 12px; }
  .group-pane ::v-deep td.el-table__cell { flex-direction:column; align-items:stretch; gap:2px; }
  .group-pane ::v-deep td::before { max-width:none; }
  .group-pane ::v-deep td .cell { flex:auto; }
  .group-pane ::v-deep td:first-child .cell { font-weight:600; }
  .group-pane ::v-deep td .muted { font-weight:400; }
  .group-pane ::v-deep td.group-status { grid-column:1/-2; }
  .group-pane ::v-deep td.group-status::before { content:"生效策略"; }
  .group-pane ::v-deep td.group-save:last-child { grid-column:-2/-1; text-align:right; justify-content:flex-end; }
  .group-pane ::v-deep td.group-save::before { display:none; }
  .group-pane ::v-deep .group-save .cell { display:flex; flex-flow:row-reverse wrap; align-items:center; gap:4px; }
  .group-pane ::v-deep .group-save button { padding-inline:14px; background:var(--palette-tint); margin:0; }
  .group-pane :is(.el-input-number,.el-select) { width:100%; }
}
@container fields (min-width:540px) and (max-width:1050px) {
  .group-pane ::v-deep .el-table__row { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .group-pane ::v-deep td.group-status::before { content:var(--field-label); }
}
@container workspace (max-width:820px) {
  .ai-proactive { display:block; }
  .task-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin:0 0 14px; }
  .pane-switch { display:flex; flex:1; gap:4px; }
  .pane-switch button { flex:1; min-height:44px; min-width:72px; font-size:13px; border-radius:10px; background:var(--bg-color); color:var(--text-color-secondary); }
  .pane-switch button[aria-pressed=true] { background:var(--palette-stamp); color:var(--palette-on-stamp); }
  .tasks .group-pane,.groups .tasks-heading,.groups .task-pane,#app .ai-proactive .zx-section-heading h2 { display:none; }
  .tasks-heading { margin-top:0; }
  .heading-actions { width:100%; }
  .heading-actions .search { min-width:0; flex:1; }
}
.value-input, .bot-select, .el-date-editor.value-input { width: 100%; }
.task-timezone { display:block; color:var(--text-color-secondary); font-size:13px; line-height:1.5; margin-top:4px; }
.ellipsis { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.muted { color: var(--text-color-secondary, #909399); }
.task-owner { font-size: 12px; }
.task-read { display:inline-flex; align-items:center; gap:6px; max-width:100%; padding:0; background:none; color:var(--primary-color); font-weight:600; text-align:left; line-height:1.5; }
.task-read span,.task-detail { overflow-wrap:anywhere; }
.task-detail { line-height:1.7; color:var(--text-color); }
.task-detail dl { margin:0; }
.task-detail dt { margin-top:16px; font-size:13px; color:var(--text-color-secondary); }
.task-detail dd { white-space:pre-wrap; margin:4px 0 0; }
@media (pointer:coarse),(max-width:820px) { .task-read { min-height:44px; } }
.danger { color: var(--danger-color); }
</style>
