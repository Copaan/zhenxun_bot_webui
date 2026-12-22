<template>
  <section class="zx-panel ai-mcp">
    <div class="zx-section-heading">
      <div>
        <h2>服务列表</h2>
        <p>仅共享 Agent 可用。点击服务名查看工具。</p>
      </div>
      <div class="heading-actions">
        <el-button size="small" icon="el-icon-upload2" @click="importVisible = true">导入 JSON</el-button>
        <el-button size="small" type="primary" icon="el-icon-plus" @click="edit(null)">添加服务</el-button>
      </div>
    </div>
    <el-alert v-if="loadError" title="MCP 服务加载失败" type="error" :closable="false" show-icon>
      {{ loadError }}
      <el-button size="small" :loading="loading" @click="load">重试</el-button>
    </el-alert>
    <el-table v-else ref="serverTable" class="record-details" data-adaptive="mcp" :cell-style="$tableLabel" v-loading="loading" :data="servers" size="small" row-key="name" :empty-text="loading ? '正在加载…' : '还没有 MCP 服务'">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="server-tools">
            <strong>工具列表</strong>
            <p v-if="!row.tools" class="muted">尚未连接，点击“测试连接”获取工具列表。</p>
            <p v-else-if="!row.tools.length" class="muted">该服务没有提供工具。</p>
            <div v-for="tool in row.tools || []" :key="tool.name" class="tool"><span class="mono">{{ tool.name }}</span><small class="muted">{{ tool.description }}</small></div>
          </div>
        </template>
      </el-table-column>
      <el-table-column class-name="record-title" label="服务" min-width="170">
        <template #default="{ row, isExpanded }">
          <button type="button" class="server-toggle" :aria-label="`${row.name} 的工具列表`" :aria-expanded="String(isExpanded)" @click="$refs.serverTable.toggleRowExpansion(row)">
            <strong>{{ row.name }}</strong>
            <i :class="isExpanded ? 'el-icon-arrow-down' : 'el-icon-arrow-right'" aria-hidden="true"></i>
          </button>
          <small v-if="row.description" class="muted">{{ row.description }}</small>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="130"><template #default="{ row }"><el-tag size="mini" type="info">{{ row.transport }}</el-tag></template></el-table-column>
      <el-table-column label="命令 / 地址" min-width="240"><template #default="{ row }"><span class="mono ellipsis">{{ target(row) }}</span></template></el-table-column>
      <el-table-column class-name="tool-count" label="工具" width="90">
        <template #default="{ row }">
          <b v-if="row.tools">{{ row.tools.length }} 个</b>
          <span v-else class="muted">未连接</span>
        </template>
      </el-table-column>
      <el-table-column class-name="server-enabled" label="启用" width="80"><template #default="{ row }"><el-switch :aria-label="`启用 ${row.name}`" :value="row.enabled" :disabled="busy === `toggle-${row.name}`" @change="toggle(row, $event)" /></template></el-table-column>
      <el-table-column class-name="record-actions" label="操作" width="250">
        <template #default="{ row }">
          <el-button size="mini" type="primary" plain :loading="busy === `test-${row.name}`" @click="testRow(row)">测试连接</el-button>
          <el-button size="mini" @click="edit(row)">编辑</el-button>
          <el-button size="mini" type="danger" plain @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog :title="original ? `编辑 ${original}` : '添加 MCP 服务'" :visible.sync="editVisible" width="640px" append-to-body :close-on-click-modal="false">
      <el-form ref="editor" :model="form" :rules="rules" class="mcp-form" @validate="markField" label-position="top" size="small" @submit.native.prevent>
        <el-form-item label="服务名" for="mcp-name" prop="name" key="name">
          <el-input id="mcp-name" v-model="form.name" aria-required="true" :aria-invalid="String(invalid.name)"
            :aria-describedby="invalid.name ? 'mcp-name-error' : null" placeholder="字母、数字、下划线或短横线" maxlength="40" />
          <small class="muted">工具前缀 mcp_{{ form.name.replace(/[^a-zA-Z0-9]/g, "_") }}_</small>
          <div slot="error" slot-scope="{ error }" id="mcp-name-error" class="el-form-item__error" role="alert">{{ error }}</div>
        </el-form-item>
        <el-form-item label="说明" for="mcp-description"><el-input id="mcp-description" v-model="form.description" maxlength="500" /></el-form-item>
        <el-form-item label="类型">
          <el-radio-group v-model="form.transport" class="transport" aria-label="服务类型">
            <el-radio-button label="stdio">本地命令 stdio</el-radio-button>
            <el-radio-button label="streamable-http">Streamable HTTP</el-radio-button>
            <el-radio-button label="sse">SSE</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template v-if="form.transport === 'stdio'">
          <el-form-item label="启动命令" for="mcp-command" prop="command" key="command">
            <el-input id="mcp-command" v-model="form.command" aria-required="true" :aria-invalid="String(invalid.command)"
              :aria-describedby="invalid.command ? 'mcp-command-error' : null" placeholder="npx / uvx / python" />
            <div slot="error" slot-scope="{ error }" id="mcp-command-error" class="el-form-item__error" role="alert">{{ error }}</div>
          </el-form-item>
          <el-form-item label="参数" for="mcp-args"><el-input id="mcp-args" v-model="form.args" type="textarea" :rows="4" :placeholder="'每行一个参数，如\n-y\n@modelcontextprotocol/server-everything'" /></el-form-item>
          <el-form-item label="环境变量" for="mcp-env"><el-input id="mcp-env" v-model="form.env" type="textarea" :rows="3" placeholder="每行一个 KEY=VALUE" /></el-form-item>
          <el-form-item label="工作目录" for="mcp-cwd"><el-input id="mcp-cwd" v-model="form.cwd" placeholder="可留空" /></el-form-item>
          <el-form-item label="安装命令" for="mcp-install_command"><el-input id="mcp-install_command" v-model="form.install_command" placeholder="首次启动前在工作目录执行，可留空" /></el-form-item>
        </template>
        <template v-else>
          <el-form-item label="地址" for="mcp-url" prop="url" key="url">
            <el-input id="mcp-url" v-model="form.url" aria-required="true" :aria-invalid="String(invalid.url)"
              :aria-describedby="invalid.url ? 'mcp-url-error' : null" placeholder="https://example.com/mcp" />
            <div slot="error" slot-scope="{ error }" id="mcp-url-error" class="el-form-item__error" role="alert">{{ error }}</div>
          </el-form-item>
          <el-form-item label="请求头" for="mcp-headers"><el-input id="mcp-headers" v-model="form.headers" type="textarea" :rows="3" placeholder="每行一个 Name: Value，如 Authorization: Bearer xxx" /></el-form-item>
        </template>
        <div class="form-row">
          <el-form-item label="超时（秒）" for="mcp-timeout"><el-input-number id="mcp-timeout" v-model="form.timeout" :min="1" :max="600" /></el-form-item>
          <el-form-item label="所需群管等级" for="mcp-admin_level"><el-input-number id="mcp-admin_level" v-model="form.admin_level" :min="0" :max="9" /></el-form-item>
          <el-form-item label="启用" for="mcp-enabled"><el-switch id="mcp-enabled" v-model="form.enabled" /></el-form-item>
        </div>
      </el-form>
      <div v-if="testResult" ref="testResult" class="test-result" role="status">
        <strong>{{ testResult.error ? "连接失败" : `连接成功，${testResult.tools.length} 个工具` }}</strong>
        <div v-if="testResult.error" class="danger wrap">{{ testResult.error }}</div>
        <div v-for="tool in testResult.tools || []" :key="tool.name" class="tool"><span class="mono">{{ tool.name }}</span><small class="muted">{{ tool.description }}</small></div>
      </div>
      <span slot="footer">
        <el-button size="small" :loading="busy === 'test-form'" @click="testForm">测试连接</el-button>
        <el-button size="small" @click="editVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="busy === 'save'" @click="save">保存</el-button>
      </span>
    </el-dialog>

    <el-dialog title="导入 MCP 服务" :visible.sync="importVisible" width="600px" append-to-body>
      <p class="muted">需包含 "mcpServers" 字段；同名服务将被覆盖。</p>
      <el-input label="MCP 服务 JSON" v-model="importText" type="textarea" :rows="12" class="mono" placeholder='{"mcpServers": {"fetch": {"command": "uvx", "args": ["mcp-server-fetch"]}}}' />
      <span slot="footer">
        <el-button size="small" @click="importVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="busy === 'import'" :disabled="!importText.trim()" @click="importServers">导入</el-button>
      </span>
    </el-dialog>
  </section>
</template>

<script>
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { apiErrorDetail } from "@/utils/api-error"

const QUIET = { suppressErrorToast: true }
const EMPTY = { name: "", description: "", transport: "stdio", command: "", args: "", env: "", cwd: "", install_command: "", url: "", headers: "", timeout: 30, admin_level: 0, enabled: true }

/**
 * 把每行一个 KEY=VALUE（或 Name: Value）的文本解析为对象
 * @param {string} text 文本
 * @param {string} separator 分隔符
 * @returns {object|null} 键值对，没有内容时为 null
 */
function parsePairs(text, separator) {
  const result = {}
  for (const line of text.split("\n")) {
    const index = line.indexOf(separator)
    if (index > 0) result[line.slice(0, index).trim()] = line.slice(index + 1).trim()
  }
  return Object.keys(result).length ? result : null
}

/**
 * 把键值对格式化为每行一项的文本
 * @param {object|null} pairs 键值对
 * @param {string} separator 分隔符
 * @returns {string} 文本
 */
function formatPairs(pairs, separator) {
  return Object.entries(pairs || {}).map(([key, value]) => `${key}${separator}${value}`).join("\n")
}

export default {
  name: "AIMcp",
  data() {
    return {
      rules: {
        name: [{ required: true, pattern: /^[A-Za-z0-9_-]{1,40}$/, transform: value => value.trim(), message: "请输入服务名，仅使用字母、数字、下划线或短横线", trigger: "blur" }],
        command: [{ required: true, whitespace: true, message: "请输入启动命令", trigger: "blur" }],
        url: [{ required: true, whitespace: true, message: "请输入服务地址", trigger: "blur" }],
      },
      invalid: { name: false, command: false, url: false },
      loadError: "", formBaseline: "", servers: [], loading: false, busy: "", editVisible: false, importVisible: false, importText: "", original: null, form: { ...EMPTY }, testResult: null,
    }
  },
  computed: { dirty() { return (this.editVisible && JSON.stringify(this.form) !== this.formBaseline) || (this.importVisible && Boolean(this.importText.trim())) } },
  watch: {
    dirty(value) { setDirtyState("mcp-editor", value) },
    "form.transport"(value, previous) {
      if ((value === "stdio") !== (previous === "stdio")) {
        this.invalid.command = false
        this.invalid.url = false
      }
    },
  },
  beforeDestroy() { clearDirtyState("mcp-editor") },
  mounted() { this.load() },
  methods: {
    async request(method, url, data, config = {}) {
      const response = await this[`${method}Request`](`${this.$root.prefix}/ai${url}`, data, { ...QUIET, ...config })
      if (!response.suc) throw new Error(response.info)
      return response
    },
    fail(error, fallback) { this.$message.error(apiErrorDetail(error, fallback)) },
    target(row) { return row.transport === "stdio" ? [row.command, ...(row.args || [])].join(" ") : row.url },
    /**
     * 更新服务列表，并通知父页面刷新 Agent 状态
     * @param {object} data 接口返回的 {servers}
     */
    apply(data) {
      this.loadError = ""
      this.servers = data.servers
      this.$emit("changed")
    },
    async load() {
      this.loading = true
      try {
        this.servers = (await this.request("get", "/mcp/servers")).data.servers
        this.loadError = ""
      } catch (error) {
        this.loadError = apiErrorDetail(error, "请检查服务状态。")
      } finally { this.loading = false }
    },
    edit(row) {
      this.original = row ? row.name : null
      this.testResult = row && row.tools ? { tools: row.tools } : null
      this.form = row
        ? { ...EMPTY, ...row, description: row.description || "", command: row.command || "", args: (row.args || []).join("\n"), env: formatPairs(row.env, "="), cwd: row.cwd || "", install_command: row.install_command || "", url: row.url || "", headers: formatPairs(row.headers, ": ") }
        : { ...EMPTY }
      this.formBaseline = JSON.stringify(this.form)
      this.invalid = { name: false, command: false, url: false }
      this.editVisible = true
      this.$nextTick(() => this.$refs.editor?.clearValidate())
    },
    /**
     * 表单转为接口的服务配置
     * @returns {object} 服务配置
     */
    payload() {
      const f = this.form
      const blank = (value) => (value && value.trim() ? value.trim() : null)
      return {
        transport: f.transport, description: blank(f.description), timeout: f.timeout, admin_level: f.admin_level, enabled: f.enabled,
        command: blank(f.command), args: f.args.split("\n").map((s) => s.trim()).filter(Boolean), env: parsePairs(f.env, "="), cwd: blank(f.cwd), install_command: blank(f.install_command),
        url: blank(f.url), headers: parsePairs(f.headers, ":"),
      }
    },
    markField(key, valid) {
      this.invalid[key] = !valid
    },
    /** 保存和测试连接共用校验，失败时定位到首个错误字段。 */
    async validateEditor() {
      const editor = this.$refs.editor
      try { return await editor.validate() } catch {
        await this.$nextTick()
        editor.$el.querySelector(".is-error input")?.focus()
        return false
      }
    },
    async save() {
      if (!await this.validateEditor()) return
      const name = this.form.name.trim()
      this.busy = "save"
      try {
        const response = await this.request("put", `/mcp/servers/${name}`, { ...this.payload(), original: this.original })
        this.$message.success(response.info)
        this.apply(response.data)
        this.editVisible = false
      } catch (error) { this.fail(error, "保存失败。") } finally { this.busy = "" }
    },
    async test(name, config, busy) {
      this.busy = busy
      try {
        const response = await this.request("post", "/mcp/test", { name, config }, { timeout: 0 })
        this.$message.success(response.info)
        this.apply(response.data)
        return { tools: response.data.tools }
      } catch (error) { return { error: apiErrorDetail(error, "连接失败。") } } finally { this.busy = "" }
    },
    async testForm() {
      if (!await this.validateEditor()) return
      this.testResult = await this.test(this.form.name.trim(), this.payload(), "test-form")
      this.$nextTick(() => this.$refs.testResult?.scrollIntoView({ block: "nearest" }))
    },
    async testRow(row) {
      const { name, tools, prefix, ...config } = row
      const result = await this.test(name, config, `test-${name}`)
      if (result.error) this.$message.error(result.error)
    },
    async toggle(row, enabled) {
      this.busy = `toggle-${row.name}`
      try {
        const response = await this.request("post", `/mcp/servers/${row.name}/toggle`, { enabled })
        this.$message.success(response.info)
        this.apply(response.data)
      } catch (error) { this.fail(error, "切换失败。") } finally { this.busy = "" }
    },
    async remove(row) {
      try { await this.$confirm(`删除 MCP 服务 ${row.name}？`, "删除服务", { type: "warning" }) } catch (error) { return }
      try {
        const response = await this.request("delete", `/mcp/servers/${row.name}`)
        this.$message.success(response.info)
        this.apply(response.data)
      } catch (error) { this.fail(error, "删除失败。") }
    },
    async importServers() {
      this.busy = "import"
      try {
        const response = await this.request("post", "/mcp/import", { text: this.importText })
        this.$message.success(response.info)
        this.apply(response.data)
        this.importVisible = false
        this.importText = ""
      } catch (error) { this.fail(error, "导入失败。") } finally { this.busy = "" }
    },
  },
}
</script>

<style scoped>
.ai-mcp .zx-section-heading { margin-bottom:16px; flex-wrap:wrap; }
.heading-actions { display:flex; gap:8px; }
.ai-mcp ::v-deep .tool-count b { color:var(--palette-violet-ink); }
.server-tools > strong { color:var(--palette-violet-ink); display:block; margin-bottom:6px; }
.server-tools .tool + .tool { border-top:1px dashed var(--border-color); padding-top:6px; }
.server-toggle:hover strong { text-decoration:underline; }
.mcp-form .el-input-number { width:100%; }
.mcp-form .el-form-item { min-width:0; }
.transport { display:flex; flex-wrap:wrap; gap:4px; }
.transport ::v-deep .el-radio-button__inner {
  display:grid; align-items:center; width:100%; min-height:44px;
  border:1px solid var(--border-color); border-radius:10px; box-shadow:none;
}
@media (max-width:560px) {
  .transport .el-radio-button { flex:1 0 100%; }
  .heading-actions { width:100%; justify-content:space-between; }
}
.server-toggle { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; text-align:left; color:var(--text-color); overflow-wrap:anywhere; }
.server-toggle i { display:none; }
.server-tools { overflow-wrap:anywhere; line-height:1.6; }
.server-tools p { margin:0; }
.tool { display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px; }
.form-row { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr)); gap:0 16px; }
.test-result { display: flex; flex-direction: column; gap: 6px; max-height: 260px; overflow: auto; padding: 10px; border-radius: 6px; background: var(--bg-color-hover); }
.mono { font-family: var(--font-mono, monospace); color:var(--text-color); overflow-wrap: anywhere; }
.ellipsis { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wrap { overflow-wrap: anywhere; white-space: pre-wrap; }
.muted { color: var(--text-color-secondary, #909399); }
.danger { color: var(--danger-color); }
@container fields (max-width:1050px) {
  .ai-mcp ::v-deep .el-table__row { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .ai-mcp ::v-deep td:not(.tool-count,.server-enabled) { grid-column:1/-1; }
  .ai-mcp ::v-deep td:is(.tool-count,.server-enabled) { align-items:center; }
  .ai-mcp ::v-deep td:is(.tool-count,.server-enabled)::before { flex-basis:auto; }
  .ai-mcp ::v-deep td.el-table__expand-column { display:none; }
  .server-toggle { min-height:44px; }
  .server-toggle i { display:grid; flex:none; place-items:center; width:28px; height:28px; border-radius:9px; background:var(--bg-color-hover); color:var(--palette-violet-ink); font-weight:700; }
  .ai-mcp .ellipsis { white-space:normal; word-break:normal; }
  .ai-mcp ::v-deep .el-table__row.expanded { border-bottom:none; padding-bottom:6px; }
  .ai-mcp ::v-deep .el-table__row.expanded + tr, .ai-mcp ::v-deep td.el-table__expanded-cell { display:block; }
  .ai-mcp ::v-deep td.el-table__expanded-cell { padding:0 2px 14px; border-bottom:1px solid var(--border-color); }
  .server-tools { padding:10px 12px; border-radius:12px; background:var(--bg-color); }
  .server-tools .tool:last-child { margin:0; }
}
</style>
