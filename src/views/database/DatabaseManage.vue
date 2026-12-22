<template>
  <div class="data-page" v-loading="loading">
    <header class="ops-heading">
      <h1><palette-icon :name="section === 'history' ? 'msg' : 'data'" :size="29" />{{ section === 'history' ? '聊天记录' : '数据库与缓存' }}</h1>
      <div v-if="section === 'runtime'" class="zx-page-actions">
        <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="loadRuntime">刷新运行状态</el-button>
      </div>
    </header>

    <HistoryMaintenance v-if="section === 'history'" />
    <el-alert v-else-if="pageError && !draftsInitialized" :title="pageError" type="error" :closable="false" show-icon />
    <template v-else-if="draftsInitialized">
      <DatabaseConnectionStatus class="runtime-summary" :result="{ runtime: runtime.database?.connection }" :checking="loading" />
      <div class="service-grid">
        <section class="settings-band">
          <div class="zx-section-heading">
            <h2>数据库配置</h2>
            <span class="status-pill" :class="`is-${databaseStatus.status || 'unknown'}`">
              <i></i>{{ statusLabel(databaseStatus.status) }}
              <em v-if="databaseStatus.latency_ms != null">{{ databaseStatus.latency_ms }} ms</em>
            </span>
          </div>
          <p class="service-note">修改连接不会迁移数据。搬迁数据请前往「备份与迁移」。</p>
          <el-radio-group v-model="databaseMode" class="ops-modes database-modes" aria-label="数据库类型">
            <el-radio-button v-for="tab in databaseTabs" :key="tab.name" :label="tab.name">{{ tab.label }}</el-radio-button>
          </el-radio-group>
          <el-form label-position="top"><DatabaseFields :key="databaseMode" v-model="databaseDrafts[databaseMode]" /></el-form>
        </section>

        <section class="settings-band">
          <div class="zx-section-heading">
            <h2>缓存配置</h2>
            <span class="status-pill" :class="`is-${cacheStatus.status || 'unknown'}`">
              <i></i>{{ statusLabel(cacheStatus.status) }}
              <em v-if="cacheStatus.latency_ms != null">{{ cacheStatus.latency_ms }} ms</em>
            </span>
          </div>
          <p class="service-note">内存缓存适合单实例；Redis 可共享普通业务缓存。</p>
          <el-radio-group v-model="cache.mode" class="ops-modes" aria-label="缓存模式">
            <el-radio-button label="NONE">关闭</el-radio-button>
            <el-radio-button label="MEMORY">内存</el-radio-button>
            <el-radio-button label="REDIS">Redis</el-radio-button>
          </el-radio-group>
          <el-form v-if="cache.mode === 'REDIS'" label-position="top" class="form-grid redis-form">
            <el-form-item label="Redis 主机"><el-input v-model="cache.host" label="Redis 主机" /></el-form-item>
            <el-form-item label="端口"><el-input-number v-model="cache.port" label="Redis 端口" :min="1" :max="65535" controls-position="right" /></el-form-item>
            <el-form-item label="密码" class="wide"><el-input v-model="cache.password" label="Redis 密码" autocomplete="new-password" placeholder="无密码可留空" show-password /></el-form-item>
          </el-form>
        </section>
      </div>

      <section class="settings-band cache-panel">
        <div class="zx-section-heading">
          <h2>运行时缓存</h2>
          <el-tag size="small" type="info">当前模式：{{ runtimeCacheMode || "暂未获取" }}</el-tag>
        </div>
        <p class="service-note">权限与限制快照只能刷新，不允许直接清空。</p>
        <div v-if="runtimeCacheMode === 'REDIS' && runtime.cache.redis" class="metric-row">
          <el-tag v-if="runtime.cache.redis.status" size="small" :type="runtime.cache.redis.status === 'ok' ? 'success' : runtime.cache.redis.status === 'error' ? 'danger' : 'info'">
            Redis {{ statusLabel(runtime.cache.redis.status) }}
            <template v-if="runtime.cache.redis.latency_ms != null"> · {{ runtime.cache.redis.latency_ms }} ms</template>
          </el-tag>
          <span>Redis 键数 <strong>{{ formatNumber(runtime.cache.redis.dbsize) }}</strong></span>
          <span>内存使用 <strong>{{ formatBytes(runtime.cache.redis.used_memory) }}</strong></span>
        </div>
        <div class="metrics-grid">
          <div class="metric"><span>运行时条目</span><strong>{{ runtime.cache?.runtime ? formatNumber(runtimeEntryCount) : "—" }}</strong></div>
          <div v-for="(label, key) in metricLabels" :key="key" class="metric">
            <span>{{ label }}</span><strong>{{ runtime.cache?.bounded ? formatNumber(boundedTotals[key]) : "—" }}</strong>
          </div>
        </div>
        <el-table data-adaptive="" :cell-style="$tableLabel" :data="runtimeCacheRows" size="small" class="runtime-table">
          <el-table-column prop="name" label="缓存" min-width="120" />
          <el-table-column prop="entry_count" label="条目" width="90" />
          <el-table-column label="状态" width="100"><template slot-scope="scope"><el-tag size="mini" :type="scope.row.has_error ? 'danger' : scope.row.loaded ? 'success' : 'info'">{{ scope.row.has_error ? "异常" : scope.row.loaded ? "已加载" : "未加载" }}</el-tag></template></el-table-column>
        </el-table>
        <div class="cache-actions">
          <el-button :loading="cacheAction === 'refresh'" @click="refreshRuntime">刷新运行时缓存</el-button>
          <el-button :loading="cacheAction === 'local'" @click="clearLocal">清理本地临时缓存</el-button>
          <el-button v-if="runtimeCacheMode === 'REDIS'" type="danger" plain :loading="cacheAction === 'redis'" @click="clearRedis">清理真寻 Redis 命名空间</el-button>
        </div>
      </section>

      <footer class="save-bar ops-footer">
        <el-alert v-if="pageError" :title="pageError" type="error" :closable="false" show-icon />
        <span>{{ launcherManaged ? "保存后可确认重启" : "保存后需手动重启" }}</span>
        <el-button :loading="probing" @click="probe">测试连接</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存配置</el-button>
      </footer>
    </template>
  </div>
</template>

<script>
import DatabaseConnectionStatus from "@/components/system/DatabaseConnectionStatus.vue"
import HistoryMaintenance from "./HistoryMaintenance.vue"
import DatabaseFields from "@/components/system/DatabaseFields.vue"
import { handleApplyResult } from "@/utils/apply-result"
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { formatBytes } from "@/utils/utils"

const createDatabaseDrafts = () => ({
  sqlite: { mode: "sqlite", path: "data/db/zhenxun.db" },
  mysql: { mode: "mysql", host: "127.0.0.1", port: 3306, username: "", password: "", database: "" },
  postgres: { mode: "postgres", host: "127.0.0.1", port: 5432, username: "", password: "", database: "" },
  url: { mode: "url", url: "" },
})
const databaseTabs = [
  { name: "sqlite", label: "SQLite" },
  { name: "mysql", label: "MySQL" },
  { name: "postgres", label: "PostgreSQL" },
  { name: "url", label: "自定义 URL 地址" },
]

export default {
  name: "DatabaseManage",
  components: { HistoryMaintenance, DatabaseConnectionStatus, DatabaseFields },
  data() {
    return {
      section: this.$route.query.section === "history" ? "history" : "runtime", loading: false, saving: false, probing: false, cacheAction: "", revision: "", launcherManaged: false, runtime: {}, operationError: "",
      databaseTabs,
      metricLabels: { items: "临时缓存条目", hits: "命中", misses: "未命中", evictions: "淘汰", expirations: "过期" },
      databaseMode: "sqlite",
      savedDatabaseMode: "sqlite",
      databaseDrafts: createDatabaseDrafts(),
      databaseBaselines: {},
      databaseProbeErrors: {},
      draftsInitialized: false,
      cache: { mode: "MEMORY", host: "127.0.0.1", port: 6379, password: "" },
      probeResults: {},
      cacheBaseline: "",
    }
  },
  computed: {
    activeDatabase() { return this.databaseDrafts[this.databaseMode] },
    activeProbeResult() { return this.probeResults[this.databaseMode] || {} },
    databaseStatus() { return this.activeProbeResult.database || {} },
    pageError() { return this.operationError || this.databaseProbeErrors[this.databaseMode] || "" },
    cacheStatus() {
      if (this.activeProbeResult.cache) return this.activeProbeResult.cache
      const mode = String(this.cache.mode || "").toUpperCase()
      return mode && mode !== "REDIS" ? { status: "skipped" } : {}
    },
    runtimeCacheMode() { return this.runtime.cache?.actual_mode || "" },
    runtimeCacheRows() { return Object.entries(this.runtime.cache?.runtime || {}).map(([name, value]) => ({ name, ...value })) },
    runtimeEntryCount() { return this.runtimeCacheRows.reduce((total, item) => total + Number(item.entry_count || 0), 0) },
    boundedTotals() {
      const totals = { items: 0, hits: 0, misses: 0, evictions: 0, expirations: 0 }
      Object.values(this.runtime.cache?.bounded || {}).forEach((item) => Object.keys(totals).forEach((key) => { totals[key] += Number(item[key] || 0) }))
      return totals
    },
  },
  mounted() { if (this.section === "runtime") this.loadRuntime() },
  beforeDestroy() { clearDirtyState("database-configuration") },
  watch: {
    databaseDrafts: { deep: true, handler() { this.probeResults = {}; this.databaseProbeErrors = {}; this.updateDirtyState() } },
    cache: { deep: true, handler() { this.probeResults = {}; this.databaseProbeErrors = {}; this.updateDirtyState() } },
  },
  methods: {
    formatBytes,
    statusLabel(status) { return { ok: "连接正常", warning: "需要注意", error: "连接异常", skipped: "无需检测" }[status] || "配置未测试" },
    formatNumber(value) { return value == null ? "-" : Number(value).toLocaleString() },
    async loadRuntime() {
      if (this.loading || this.saving) return
      this.loading = true; this.operationError = ""
      try {
        const response = await this.getRequest(`${this.$root.prefix}/database/runtime`)
        if (!response.suc) throw new Error(response.info)
        this.runtime = response.data; this.launcherManaged = response.data.launcher_managed
        if (!this.draftsInitialized) {
          this.revision = response.data.revision
          const configuration = response.data.database.configuration
          const mode = configuration.mode || "sqlite"
          this.databaseMode = mode
          this.savedDatabaseMode = mode
          this.databaseDrafts[mode] = { ...this.databaseDrafts[mode], ...configuration, mode }
          Object.keys(this.databaseDrafts).forEach((key) => { this.$set(this.databaseBaselines, key, JSON.stringify(this.databaseDrafts[key])) })
          this.draftsInitialized = true
        }
        if (!this.cacheBaseline) this.cache = { ...this.cache, ...response.data.cache.configuration }
        this.$nextTick(() => { if (!this.cacheBaseline) this.cacheBaseline = JSON.stringify(this.cache); this.updateDirtyState() })
      } catch (error) { this.operationError = error.response?.data?.detail || error.message || "数据服务状态加载失败。" }
      finally { this.loading = false }
    },
    payload() {
      return { database: { ...this.activeDatabase, port: this.activeDatabase.port || null }, cache: { ...this.cache } }
    },
    updateDirtyState() {
      if (!this.draftsInitialized || !this.cacheBaseline) return
      const databaseDirty = Object.keys(this.databaseDrafts).some((key) => JSON.stringify(this.databaseDrafts[key]) !== this.databaseBaselines[key])
      setDirtyState("database-configuration", databaseDirty || JSON.stringify(this.cache) !== this.cacheBaseline)
    },
    async probe() {
      if (this.probing || this.saving) return
      const mode = this.databaseMode
      const draft = JSON.stringify(this.databaseDrafts[mode])
      const cache = JSON.stringify(this.cache)
      this.probing = true; this.operationError = ""
      this.$delete(this.probeResults, mode)
      this.$delete(this.databaseProbeErrors, mode)
      try {
        const response = await this.postRequest(`${this.$root.prefix}/database/probe`, this.payload())
        if (!response.suc) throw new Error(response.info)
        if (draft !== JSON.stringify(this.databaseDrafts[mode]) || cache !== JSON.stringify(this.cache)) return
        this.$set(this.probeResults, mode, response.data)
        if (response.data.database.status === "error" || response.data.cache.status === "error") this.$set(this.databaseProbeErrors, mode, "连接检查未通过，请根据状态修改配置。")
        else this.$message.success("数据库与缓存检查完成。")
      } catch (error) { if (draft === JSON.stringify(this.databaseDrafts[mode])) this.$set(this.databaseProbeErrors, mode, error.response?.data?.detail || error.message || "连接检查失败。") }
      finally { this.probing = false }
    },
    async save() {
      if (this.saving || this.probing) return
      const mode = this.databaseMode
      const draft = JSON.stringify(this.databaseDrafts[mode])
      const cache = JSON.stringify(this.cache)
      this.saving = true; this.operationError = ""
      try {
        const response = await this.putRequest(`${this.$root.prefix}/database/configuration`, { expected_revision: this.revision, ...this.payload() })
        if (!response.suc) { this.$set(this.probeResults, mode, response.data || {}); throw new Error(response.info) }
        if (response.data?.apply_mode !== "failed") {
        this.revision = response.data.revision
        this.savedDatabaseMode = mode
        this.$set(this.databaseBaselines, mode, draft)
        this.cacheBaseline = cache
        this.updateDirtyState()
        }
        await handleApplyResult(this, response, {
          restartPrompt: "数据与缓存配置已保存，需要重启后生效。",
          returnRoute: "/database",
          recoveryMessage: "数据服务配置将在新进程中生效。",
        })
      } catch (error) { this.operationError = error.response?.data?.detail || error.message || "配置保存失败。" }
      finally { this.saving = false }
    },
    async refreshRuntime() { await this.cacheRequest("refresh", "/database/cache/refresh", {}) },
    async clearLocal() { await this.cacheRequest("local", "/database/cache/clear", { scope: "local" }) },
    async clearRedis() {
      try {
        const result = await this.$prompt("只会删除 ZHENXUN:* 键。请输入“清理真寻Redis缓存”确认。", "高风险操作", { confirmButtonText: "清理", cancelButtonText: "取消", inputPlaceholder: "清理真寻Redis缓存" })
        await this.cacheRequest("redis", "/database/cache/clear", { scope: "redis", confirmation: result.value })
      } catch (error) { /* User cancelled. */ }
    },
    async cacheRequest(action, path, payload) {
      if (this.cacheAction || this.saving) return
      this.cacheAction = action
      try {
        const response = await this.postRequest(`${this.$root.prefix}${path}`, payload)
        if (!response.suc) throw new Error(response.info)
        this.$message.success(response.info); await this.loadRuntime()
      } catch (error) { this.$message.error(error.response?.data?.detail || error.message || "缓存操作失败") }
      finally { this.cacheAction = "" }
    },
  },
}
</script>

<style scoped>
.data-page { min-height:100%; color:var(--text-color); --reading-width:1280px; }
.data-page > .el-alert { margin-bottom:16px; overflow-wrap:anywhere; }
.data-page .runtime-summary { background:var(--ops-tint); border-color:var(--border-color-light); border-radius:var(--palette-radius); margin:0 0 16px; }
.service-grid { display:grid; gap:16px; grid-template-columns:minmax(0,1fr); }
.settings-band { min-width:0; padding:clamp(14px,1.6cqi,22px); container:service / inline-size; }
.zx-section-heading,.metric-row,.cache-actions { display:flex; flex-wrap:wrap; gap:8px; }
.service-note,.metric-row { color:var(--text-color-secondary); margin:8px 0 14px; font-size:13px; line-height:1.6; }
.ops-modes { margin-bottom:14px; }
.settings-band .ops-modes.database-modes { grid-template-columns:repeat(3,minmax(0,1fr)) minmax(132px,1.35fr); }
.form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 16px; }
.form-grid .wide { grid-column:1/-1; }
.form-grid ::v-deep .el-input-number { width:100%; }
.settings-band ::v-deep .el-form-item:last-child { margin-bottom:0; }
.status-pill { display:inline-flex; align-items:center; gap:7px; font-size:13px; color:var(--text-color-secondary); }
.status-pill i { width:7px; height:7px; border-radius:50%; background:currentColor; }
.status-pill.is-ok { color:var(--success-color); }
.status-pill.is-error { color:var(--danger-color); }
.status-pill.is-warning { color:var(--warning-color); }
.status-pill em { font-style:normal; }
.cache-panel { margin-block:16px; }
.metrics-grid { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:14px; padding:16px; background:var(--ops-tint); border-radius:14px; margin-bottom:16px; }
.metric { overflow-wrap:anywhere; }
.metric span { color:var(--text-color-secondary); font-size:13px; }
.metric strong { display:block; font-size:20px; font-variant-numeric:tabular-nums; margin-top:4px; }
.cache-actions { margin-top:14px; }
.cache-actions .el-button { margin:0; white-space:normal; line-height:1.4; }
@container workspace (min-width:1060px) { .service-grid { grid-template-columns:1.15fr 1fr; } }
@container service (max-width:760px) { .metrics-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@container service (max-width:485px) {
  .settings-band .ops-modes.database-modes,.metrics-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .form-grid { grid-template-columns:1fr; }
  .cache-actions .el-button { width:100%; }
}
</style>
