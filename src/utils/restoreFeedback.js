import { reasonLabels } from "@/utils/plugin-operation"

const verification = {
  worker: "Bot 进程未通过启动健康检查",
  plugin: "插件未通过启动验证",
  unknown: "启动验证未通过，具体原因待核验",
}

const labels = {
  migration_worker_verification_failed: verification.unknown,
  migration_dependency_not_applied: "依赖候选未按计划生效",
  migration_import_outcome_unconfirmed: "数据导入结果尚未确认",
  migration_dependency_rollback_unconfirmed: "依赖回退结果尚未确认",
  rollback_worker_verification_failed: "原实例未通过启动验证",
  worker_startup_failed: verification.worker,
  plugin_startup_verification_failed: verification.plugin,
  database_migration_failed: "插件数据库迁移失败",
  migration_canceled: "迁移已取消",
}

const clean = text => String(text || "").trim().replace(/[。；]+$/, "")
const explain = (code, detail) => [clean(labels[code] || reasonLabels[code] || code), clean(detail)]
  .filter((part, index, all) => part && all.indexOf(part) === index).join("：")

// 首因与回退结果独立展示，不能用后一次失败替换前一次失败。
export function restoreCause(task) {
  if (task.verification_failure) return verification[task.verification_failure]
  if (task.error_code === "migration_restore_models_unavailable") return clean(task.error) || "目标实例缺少所选表对应的模型"
  if (task.error_code && (labels[task.error_code] || reasonLabels[task.error_code])) {
    return explain(task.error_code, task.error_detail || (task.error !== task.error_code && task.error))
  }
  return clean(labels[task.error] || task.error || task.error_detail || task.error_code)
}

export function rollbackCause(task) {
  const error = task.rollback_error || task.recovery_reason
  if (error?.startsWith("migration_file_rollback_target_changed:")) return "文件在迁移后发生变化，回滚已暂停"
  return clean(labels[error] || error)
}

export function recoveryNotes(task) {
  const notes = []
  const report = task.dependencies || {}
  const layer = report.layer || {}
  const kind = layer.failure_kind
  const add = (type, text) => notes.push({ type, text })
  const cause = restoreCause(task)
  if (kind) {
    const hint = { ...verification, orm: "插件数据库迁移未完成", dependency: "依赖处理失败", unknown: "依赖异常原因待核验" }[kind]
    const description = kind === "dependency" ? explain(layer.error_code, layer.detail) : clean(layer.detail)
    const same = kind === task.verification_failure || (layer.error_code && layer.error_code === task.error_code)
    const message = [!same && hint, description && !cause.includes(description) && description].filter(Boolean).join("：")
    if (message) add("warning", message)
  }
  if (layer.state === "pending") {
    add("info", task.state === "preparing" ? "依赖候选尚未生效，原实例仍使用当前依赖。" : "插件依赖正在应用或等待启动验证。")
  } else if (layer.state === "done" && layer.warnings?.length) {
    add("warning", "依赖层已生效，仍有警告：" + layer.warnings.join("；"))
  } else if (["failed", "unknown"].includes(layer.state)) {
    // 旧接口的 failed 也可能是父任务回滚撤回了候选。
    const detail = layer.state === "failed" && !["plugin_startup_verification_failed", "nonebot_plugin_apply_failed"].includes(layer.error_code)
      ? explain(layer.error_code, layer.detail) : ""
    add("warning", "依赖事务结果待核验" + (detail && detail !== cause ? "：" + detail : ""))
  }
  if (task.state === "recovery_required") {
    for (const [name, reason] of Object.entries(report.skip_reasons || {})) {
      add("warning", "已跳过 " + name + "：" + reason)
    }
  }
  const components = { ...task.rollback_components }
  if (layer.state === "rolled_back") components.dependencies = "confirmed"
  if (layer.state === "unconfirmed") components.dependencies = "unconfirmed"
  const names = { target_database: "目标数据库", original_instance: "原实例启动", dependencies: "依赖候选", files: "文件", orm: "插件 ORM" }
  const completed = [], outstanding = []
  for (const [key, state] of Object.entries(components)) {
    if (state === "not_applicable") continue
    if (state === "confirmed") completed.push(names[key] || key)
    else outstanding.push(names[key] || key)
  }
  if (completed.length) add("info", "回退已确认：" + completed.join("、"))
  if (outstanding.length) add("warning", "尚待核验：" + outstanding.join("、"))
  const blocked = rollbackCause(task)
  if (blocked && blocked !== cause && !task.recovery_pending) add("error", "回滚中断：" + blocked)
  return notes
}
