export const restoreModes = [
  { value: "empty", label: "空库导入", hint: "目标没有业务数据时直接导入；非空会停止，不自动清空。" },
  { value: "replace_database", label: "完全替换", hint: "清空目标数据库的用户对象和数据，再按迁移包恢复。" },
  { value: "replace_tables", label: "仅替换包内表", hint: "包内表恢复到备份状态，删除这些表的额外记录，保留包外表。" },
  { value: "merge_upsert", label: "增量替换", hint: "按业务标识匹配，冲突采用备份值，新增缺少的数据，保留目标额外记录。" },
  { value: "merge_skip", label: "增量跳过", hint: "按业务标识匹配，冲突保留目标值，只新增缺少的数据。" },
]

export const nativeRecoveryHint = "MySQL/PostgreSQL 覆盖失败时，会在停机维护阶段用覆盖前的完整备份自动恢复原数据。"

export function restoreModeHint(mode) {
  return restoreModes.find(item => item.value === mode)?.hint || "沿用原任务的恢复方式。"
}

// 与提交范围保持一致：完全替换不使用其他模式下暂存的选表结果。
export function restorePluginScope(summary, mode, tables, categories) {
  const all = mode === "replace_database"
  const counts = summary?.database?.tables || {}
  const selected = new Set(all ? Object.keys(counts) : tables)
  const withCode = categories.includes("plugins")
  const pending = []
  const deferred = (summary?.deferred_plugins || [])
    .map(group => ({ ...group, tables: group.tables.filter(name => selected.has(name)) }))
    .filter(group => group.tables.length)
  const excluded = []
  for (const group of summary?.missing_plugins || []) {
    const included = group.tables.filter(name => selected.has(name))
    excluded.push(...group.tables.filter(name => !selected.has(name)))
    if (included.length && !(withCode && group.in_archive)) {
      pending.push({ ...group, tables: included })
    }
  }
  const affected = pending.flatMap(group => group.tables)
  const impact = names => {
    const rows = names.reduce((sum, name) => sum + counts[name], 0)
    return `${names.length} 张表、${rows.toLocaleString("zh-CN")} 行数据`
  }
  const exclusion = excluded.length ? `本次不导入 ${impact(excluded)}（缺少本地插件）。` : ""
  return {
    pending, deferred, affected, all,
    ready: !pending.length && (all || selected.size > 0),
    impact: impact(affected),
    exclusion,
    confirmation: exclusion + (withCode ? "将恢复备份中的全部插件代码，覆盖同名文件。" : ""),
  }
}

export function restoreOptions(mode, backup, tables, source) {
  return {
    restore_mode: mode, backup_before_replace: backup,
    included_tables: tables === null ? null : [...tables].sort(),
    source_binding: source.trim() || null,
  }
}

export function restoreDatabasePhase(task) {
  if (task.state !== "importing") return ""
  if (task.target_backup_status === "creating") return "备份目标数据库"
  if (task.target_mutation_state === "clearing") return "清空目标数据库"
  return ""
}

export const restorePreparationLabels = {
  extracting: "解压并校验备份文件", validating: "校验数据格式", files: "检查文件覆盖范围",
  database: "检查目标数据库", waiting_decision: "等待处理可选项",
  waiting_credentials: "等待补充备份包密码", orm_check: "核对 ORM 状态（只读）",
  checking: "校验备份和目标", dependencies: "解析目标平台依赖", building: "构建候选",
  rechecking: "切换前复核", switching: "准备切换", waiting_confirmation: "等待确认影响变化",
  blocked: "准备未完成，原实例未变更", interrupted: "准备已暂停", cleanup_pending: "候选清理待重试",
  target_backup: "备份目标数据库", clearing: "清空目标数据库", importing: "导入数据",
}

export function restoreRetryPayload(task, decision, indices) {
  const prep = task.preparation || {}
  return {
    operation_id: task.operation_id, retry: true,
    confirmation_digest: prep.confirmation_required ? prep.impact_digest : null,
    ...(prep.issue || prep.issues?.length ? { decision, decision_revision: task.revision } : {}),
    ...(decision === "skip_selected" ? { indices } : {}),
  }
}

export const restoreStateLabels = {
  preparing: "准备中", pending: "等待停写", snapshot_ready: "快照已保存", applying: "应用依赖与文件",
  awaiting_orm: "等待控制台处理插件数据库", importing: "导入中", verifying: "启动验证中",
  committing: "提交结算中", failed_import: "准备回滚", rollback_import: "回滚中",
  rollback_target: "目标数据库回退中", rollback_verifying: "回滚验证中", done: "恢复完成",
  done_partial: "部分恢复完成", rolled_back: "失败且已确认回滚", failed: "准备失败",
  recovery_required: "结果待核验", canceled: "已取消", target_backup: "备份目标数据库", clearing: "清空目标数据库",
}

export const restoreRunningStates = ["preparing", "pending", "snapshot_ready", "applying", "awaiting_orm", "importing", "verifying", "committing", "failed_import", "rollback_import", "rollback_target", "rollback_verifying", "recovery_required"]

// 提交结果不明时只续查三次。已确认运行中的任务沿用正常断线重连。
export const restoreLookupLimit = 4
export function restoreLookupStatus(misses) {
  const paused = misses >= restoreLookupLimit
  const hint = paused
    ? "仍无法确认原任务，已暂停自动查询。请核对原任务，不要重复提交。"
    : "正在查询原任务，暂时无法确认状态。请勿重复提交。"
  return { paused, hint }
}

export function migrationName(task) {
  return task.kind === "switch" ? "数据库切换" : task.supplement_of ? "补充恢复" : "备份恢复"
}

export function migrationPhase(task) {
  if (task.state === "preparing") return restorePreparationLabels[task.preparation?.phase] || "在线预检"
  if (task.progress?.stage === "snapshot" && task.state === "pending") return "保存最终快照"
  if (task.progress?.stage === "schema" && task.state === "importing") return restoreDatabasePhase(task) || "核对目标结构"
  return restoreDatabasePhase(task) || restoreStateLabels[task.state] || "等待确认任务状态"
}

export function needsRestoreHandoff(task) {
  return task.restart_info?.boot_id && (["pending", "snapshot_ready", "applying"].includes(task.state) ||
    (task.state === "preparing" && task.preparation?.phase === "switching"))
}

export function canCancelRestore(task) {
  if (!task.operation_id || task.commit_decision || task.progress?.committing) return false
  if (task.state === "preparing" && task.preparation?.phase !== "switching") return task.can_cancel !== false
  return task.can_cancel === true && task.progress?.protected === false && ["pending", "importing"].includes(task.state)
}

const units = { rows: "行", tables: "张表", files: "个文件", statements: "条语句", pages: "页", keys: "个键", packages: "项" }
function amount(value, unit) {
  if (!Number.isFinite(value) || value < 0) return ""
  if (unit === "bytes") {
    const scale = Math.min(4, Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)))
    return (value / Math.pow(1024, scale)).toLocaleString("zh-CN", { maximumFractionDigits: 1 }) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][scale]
  }
  return units[unit] ? value.toLocaleString("zh-CN") + " " + units[unit] : ""
}

export function migrationMetric(task) {
  const p = task.progress
  if (!p || !restoreRunningStates.includes(task.state)) return null
  const valid = { pending: ["snapshot", "maintenance"], snapshot_ready: ["maintenance"], applying: ["maintenance"],
    importing: ["schema"], verifying: ["schema", "importing"], rollback_import: ["schema", "importing"],
    rollback_verifying: ["schema", "importing"], rollback_target: ["maintenance"] }
  if (p.stage !== task.state && !(valid[task.state] || []).includes(p.stage) &&
    !(task.state === "preparing" && p.stage === task.preparation?.phase)) return null
  const unit = p.unit || (p.stage === "dependencies" ? "packages" : p.rows != null ? "rows" : "files")
  const value = p.index ?? p.rows
  const total = Number.isFinite(p.total) && p.total > 0 && value >= 0 && value <= p.total ? p.total : null
  const item = /[:@?=#\r\n]/.test(p.item) ? "" : String(p.item || "").split(/[\\/]/).pop()
  const action = p.action === "准备" ? "" : p.action
  return { item: [action, p.action !== "准备" && item !== action && item].filter(Boolean).join(" · "),
    value, total, count: [amount(value, unit), total && amount(total, unit)].filter(Boolean).join(" / ") }
}

export function migrationDuration(from, to) {
  const seconds = Math.floor((Date.parse(to) - Date.parse(from)) / 1000)
  if (!Number.isFinite(seconds) || seconds < 0) return ""
  const min = Math.floor(seconds / 60)
  return (min >= 60 ? Math.floor(min / 60) + " 小时 " : "") +
    (min ? min % 60 + " 分 " : "") + seconds % 60 + " 秒"
}

export function uncertainSubmission(error) {
  return error?.isAxiosError && (!error.response || error.response.status >= 500)
}

// 只查原操作；跨版本返回 idle 时再取当前任务，不回放提交参数。
export async function readRestoreTask(vm, setup, operationId) {
  const url = vm.$root.prefix + (setup ? "/configure" : "") + "/backup/restore"
  const query = id => vm.getRequest(url, id ? { operation_id: id } : null, {
    ...(setup ? vm.setupHeaders : {}), timeout: 8000, suppressErrorToast: true,
  })
  let result = await query(operationId)
  if (operationId && result?.suc && result.data?.state === "idle") result = await query()
  if (!result?.suc || !result.data?.state) throw new Error("任务状态暂不可用")
  if (operationId && (result.data.state === "idle" || result.data.operation_id !== operationId) && !(result.data.state === "recovery_required" && !result.data.operation_id)) {
    return { state: "idle", operation_id: operationId, unconfirmed: true }
  }
  return result.data
}
