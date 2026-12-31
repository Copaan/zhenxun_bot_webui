import { restartChangeText } from "@/store/restart-status"

export const pluginOperationKey = "zhenxun_plugin_operation"
export const buildConfirmation = "source_build_confirmation_required"
export const storeActionLabels = { install: "安装", update: "更新", reinstall: "重新拉取", remove: "卸载", reload: "热重载" }

const OPERATION_STEP_TEMPLATES = {
  "zhenxun:install": [
    { key: "download", label: "下载源码" },
    { key: "dependencies", label: "预检依赖" },
    { key: "deploy", label: "部署文件" },
    { key: "runtime", label: "加载生效" },
  ],
  "zhenxun:update": [
    { key: "download", label: "下载源码" },
    { key: "dependencies", label: "预检依赖" },
    { key: "deploy", label: "部署文件" },
    { key: "runtime", label: "加载生效" },
  ],
  "zhenxun:reinstall": [
    { key: "download", label: "下载源码" },
    { key: "dependencies", label: "预检依赖" },
    { key: "deploy", label: "部署文件" },
    { key: "runtime", label: "加载生效" },
  ],
  "zhenxun:remove": [
    { key: "unload", label: "卸载运行时" },
    { key: "cleanup", label: "清理文件与记录" },
  ],
  "nonebot:install": [
    { key: "prepare", label: "准备事务" },
    { key: "build", label: "构建依赖层" },
    { key: "verify", label: "检查与验证" },
    { key: "runtime", label: "应用并生效" },
  ],
  "nonebot:update": [
    { key: "prepare", label: "准备事务" },
    { key: "build", label: "构建依赖层" },
    { key: "verify", label: "检查与验证" },
    { key: "runtime", label: "应用并生效" },
  ],
  "nonebot:uninstall": [
    { key: "prepare", label: "准备事务" },
    { key: "build", label: "重建依赖层" },
    { key: "runtime", label: "卸载并生效" },
  ],
  "nonebot:repair": [
    { key: "prepare", label: "分析依赖状态" },
    { key: "build", label: "重建依赖层" },
  ],
  "archive:install": [
    { key: "dependencies", label: "处理依赖" },
    { key: "deploy", label: "写入插件文件" },
    { key: "runtime", label: "加载生效" },
  ],
}

export function createInitialProgress(store = "zhenxun", action = "install", detail = "") {
  const normalizedStore = store || "zhenxun"
  const normalizedAction = action === "remove" && normalizedStore === "nonebot" ? "uninstall" : action
  const template = OPERATION_STEP_TEMPLATES[`${normalizedStore}:${normalizedAction}`]
  if (!template) return null
  const steps = template.map((item, index) => ({
    key: item.key,
    label: item.label,
    status: index === 0 ? "active" : "pending",
  }))
  return {
    stage: steps[0].key,
    label: steps[0].label,
    percent: 6,
    initial: true,
    detail: detail || "",
    steps,
  }
}

export function finalizeOperationProgress(progress, status, applyMode = "", failedStage = "") {
  if (applyMode === "unknown") return null
  if (!progress || !Array.isArray(progress.steps) || !progress.steps.length) return progress
  const steps = progress.steps.map(step => ({ ...step }))
  const activeIndex = steps.findIndex(step => step.status === "active")
  if (status === "success") {
    return {
      ...progress,
      percent: 100,
      detail: "",
      steps: steps.map(step => ({ ...step, status: "done" })),
    }
  }
  if (applyMode === "restart_pending") {
    return {
      ...progress,
      percent: 100,
      detail: "已暂存，等待重启后生效",
      steps: steps.map((step, index) => ({
        ...step,
        status: index === steps.length - 1 ? "warning" : "done",
      })),
    }
  }
  if (status === "pending") {
    return {
      ...progress,
      percent: 100,
      detail: "",
      steps: steps.map((step, index) => ({
        ...step,
        status: index === steps.length - 1 ? "warning" : "done",
      })),
    }
  }
  const reportedIndex = steps.findIndex(step => step.key === failedStage)
  const failIndex = reportedIndex >= 0 ? reportedIndex : activeIndex
  if (failIndex < 0 || (reportedIndex < 0 && progress.initial)) return null
  return {
    ...progress,
    stage: steps[failIndex].key,
    label: steps[failIndex].label,
    detail: "",
    steps: steps.map((step, index) => ({
      ...step,
      status: index < failIndex ? "done" : index === failIndex ? "error" : "pending",
    })),
  }
}

export const reasonLabels = {
  registry_module_invalid: "Registry 中的模块名不是有效的 Python 导入路径。",
  registry_plugin_invalid: "NoneBot 官方商店的自动加载测试未通过此插件，可能已过时或缺少配置。",
  registry_plugin_untested: "NoneBot 官方商店未测试此版本能否正常加载。",
  adapter_incompatible: "插件声明的适配器与当前启用适配器不匹配。",
  nonebot1_plugin: "该插件依赖 NoneBot 1，无法用于当前 NoneBot 2。",
  python_version_incompatible: "当前 Python 版本不在插件支持范围内。",
  nonebot2_version_incompatible: "插件要求的 NoneBot 2 版本与当前环境冲突。",
  pydantic_version_incompatible: "插件要求的 Pydantic 版本与当前环境冲突。",
  core_dependency_conflict: "安装会改变真寻核心依赖，已阻止操作。",
  third_party_dependency_conflict: "新插件与现有依赖的版本要求冲突。请在「依赖管理」核对相关包的使用情况。",
  plugin_dependency_invalid: "插件自身的依赖声明无法得到一致解。",
  dependency_layer_state_mismatch: "依赖层记录与实际安装内容不一致，请先“预览依赖修复”，按记录重建依赖层后再操作。",
  current_environment_dependency_conflict: "本次操作涉及的依赖存在实际冲突，请查看具体包和使用者。",
  orm_dependency_console_required: "会改变已安装的 ORM 包（nonebot-plugin-orm、SQLAlchemy、Alembic）版本，请在控制台调整后重试；新增的 ORM 包可以直接安装。",
  environment_drift: "当前运行环境与 uv.lock 不一致，请先同步项目依赖。",
  interpreter_mismatch: "当前解释器与实例绑定的虚拟环境不一致，请从该环境通过 uv run zx run 启动。",
  project_dependency_conflict: "插件依赖超出真寻声明的兼容范围。",
  project_lock_stale: "pyproject.toml与uv.lock不一致，请先更新锁文件。",
  source_build_required: "缺少兼容 Wheel，需要确认源码构建并重启。",
  [buildConfirmation]: "尚未授权源码构建，插件和依赖均未修改。如需继续，请重新发起操作。",
  dependency_source_metadata_unavailable: "源码包需要执行构建才能读取依赖信息，允许源码构建后可重新分析。",
  dependency_source_build_failed: "依赖源码构建失败，本次操作未保存任何改动。请安装编译工具或改用提供 Wheel 的版本后重试。",
  dependency_requirement_unsupported: "依赖需要 pip、uv 等安装工具，只能在控制台安装。",
  dependency_source_hash_mismatch: "源码归档与索引声明的校验值不一致，请检查包源后重新分析。",
  dependency_resolution_failed: "依赖求解失败，无法生成一致的安装方案。",
  dependency_base_repair_required: "冲突涉及真寻核心依赖，需要先同步项目依赖。",
  dependency_python_incompatible: "相关包不支持当前 Python 版本。",
  dependency_repair_scope_changed: "修复会连带改变插件或其他分组的包，已停止。",
  dependency_environment_not_repairable: "没有找到能消除冲突的版本调整。",
  dependency_restore_failed: "备份中的依赖及其相近版本都无法安装，可勾选“依赖无法安装时跳过对应插件继续恢复”后重试。",
  dependency_network: "无法连接依赖索引，请检查网络与代理后重新分析。",
  dependency_proxy_auth: "代理认证失败，请检查代理凭据后重新分析。",
  dependency_index_auth: "依赖索引认证失败，请检查索引访问权限。",
  dependency_tls: "依赖索引 TLS 校验失败，请检查证书与代理设置。",
  dependency_python: "依赖不支持当前 Python 版本。",
  dependency_disk_full: "磁盘空间不足，请检查实例目录和临时目录所在磁盘。",
  dependency_permission: "没有读写依赖文件的权限，请检查实例目录和 uv 缓存目录的权限。",
  dependency_file_locked: "依赖文件正被占用，请关闭使用该文件的程序后重试。",
  dependency_lock_timeout: "等待 uv 文件锁超时，请确认是否还有其他安装任务在运行。",
  dependency_layer_build_busy: "已有任务正在构建依赖层，请等待它完成后重试。",
  dependency_resolve_timeout: "依赖求解超时，请检查软件源和网络后重新分析。",
  environment_preflight_timeout: "依赖环境预检超时，请检查软件源和网络后重新检测。",
  dependency_prebuild_timeout: "依赖预构建超时，请检查编译工具、网络和可用磁盘空间。",
  dependency_layer_build_timeout: "安装依赖超时，请查看启动日志中的构建阶段和磁盘读写情况。",
  dependency_maintenance_timeout: "重启时准备插件变更超时，已中止本次准备。请检查启动日志和事务状态。",
  dependency_operation_interrupted: "依赖操作已中断，请先核对事务状态。",
  dependency_tool_cleanup_unconfirmed: "无法确认依赖工具已退出，请先检查残留进程，暂勿重复安装。",
  dependency_tool_child_incomplete: "依赖工具退出后仍有未完成的子进程，请检查构建日志。",
  dependency_resolver_configuration: "依赖解析器参数配置异常，未执行版本放宽。",
  dependency_tool_unavailable: "找不到或无法加载 uv 可执行程序，请检查 Bot 进程的安装工具路径后重试。",
  dependency_working_directory_missing: "依赖操作的实例工作目录不存在，请检查实例目录后重试。",
  dependency_process_start_failed: "依赖工具未能启动，请检查执行权限和操作诊断。",
  dependency_source_missing: "依赖声明文件已缺失，请重新获取完整插件源码后重试。",
  dependency_source_unreadable: "无法读取依赖声明文件，请检查文件权限。",
  plugin_source_missing: "插件下载或复制的源文件缺失，请重新下载完整源码后重试。",
  plugin_candidate_missing: "待发布的插件候选文件已缺失，请重新准备更新。",
  plugin_publish_failed: "插件候选发布失败，请查看发布阶段与恢复诊断。",
  plugin_file_access_failed: "无法复制插件文件，请检查目录权限和可用空间。",
  plugin_download_failed: "插件源码下载失败，请检查下载源与网络；这不表示依赖版本冲突。",
  external_install_not_managed: "同名包在 WebUI 之外安装，不能自动接管。",
  dependency_repair_requires_launcher: "需通过 launcher（uv run zx）启动后才能准备依赖。",
  plugin_not_managed: "该插件不由 WebUI 管理。",
  plugin_configuration_required: "插件缺少启动所需配置。请在系统设置的运行配置中补齐，保存并重启后重试。",
  plugin_configuration_invalid: "插件启动配置无效。请在系统设置的运行配置中修正，保存并重启后重试。",
  plugin_import_failed: "插件导入失败，请查看事务与回滚状态。",
  plugin_startup_verification_failed: "插件未通过启动验证，请查看回滚结果。",
  worker_startup_failed: "依赖生效后 Bot 未能完成启动，已自动回滚依赖层，请查看本地日志中的启动错误。",
  nonebot_plugin_apply_failed: "插件应用失败，请查看具体阶段和事务状态。",
  external_database_manual_migration_required: "外部数据库未完成迁移，请停止实例并备份，使用页面提供的候选环境控制台命令处理后重启。",
  database_migration_failed: "数据库迁移失败，请查看数据库回滚结果。",
  plugin_operation_in_progress: "已有插件操作正在进行，请等待完成后重试。",
  dependency_transaction_pending: "已有依赖事务等待处理，请先重启或撤销后再操作。",
  catalog_source_missing: "目录中的插件路径已失效，请等待目录维护者修复。",
  plugin_reload_failed: "插件热重载失败，请查看运行日志。",
  plugin_store_key_required: "缺少插件商店标识，无法定位插件。",
  plugin_operation_input_changed: "同一操作编号的请求内容已变化，请刷新后重试。",
  plugin_operation_not_found: "未找到该插件操作记录。",
  plugin_transaction_not_mutable: "待重启事务已失败或正在处理，请先清除记录后再操作。",
  plugin_transaction_not_cancelable: "该事务当前不能撤销。",
  plugin_transaction_operation_not_found: "待重启事务中没有该操作。",
  nonebot_transaction_not_cancelable: "该事务正在构建或验证，当前不能撤销。",
  nonebot_transaction_operation_not_found: "待重启事务中没有该操作。",
  nonebot_transaction_not_found: "没有待处理的 NoneBot 插件事务。",
  dependency_request_invalid: "调整选项无效，请重新选择需要处理的包或插件。",
  dependency_requirement_invalid: "依赖格式无效，请检查包名或版本范围。",
  dependency_core_protected: "所选包由本体或插件管理，不能在这里直接调整。",
  dependency_in_use_blocked: "其他插件或包仍需要这项依赖，请检查关联项或改选兼容版本。",
  dependency_manual_layer_required: "仅可移除单独登记在插件依赖层的手动包，请到依赖管理核对安装来源。",
  dependency_environment_repair_required: "依赖层存在其他异常，请先修复依赖环境。",
  dependency_layer_build_failed: "依赖层构建失败，请核对安装器返回的诊断。",
  dependency_preview_changed: "源码、环境或变更清单已变化，请重新预演。",
  dependency_base_uninstall_failed: "卸载基础环境中的非核心包失败，请查看诊断信息。",
  dependency_build_interrupted: "上次依赖构建未完成，已自动回退到原依赖层。",
  nonebot_transaction_cancel_failed: "撤销 NoneBot 插件事务失败，请查看运行日志。",
}

export function reasonText(code) {
  const value = String(code || "")
  if (reasonLabels[value]) return reasonLabels[value]
  const config = /^(plugin_configuration_(?:required|invalid)):(.+)$/.exec(value)
  if (config) return `配置项 ${config[2]}：${reasonLabels[config[1]]}`
  const index = value.lastIndexOf(": ")
  if (index >= 0 && reasonLabels[value.slice(index + 2)]) return `${value.slice(0, index)}：${reasonLabels[value.slice(index + 2)]}`
  return value
}

export function newOperationId() {
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("")
}

/** 提交请求前用同一个编号登记页面恢复信息和进度弹窗。 */
export function startPluginOperation(vuex, { operationId = newOperationId(), action, pluginName, store = "zhenxun", title, message }) {
  window.sessionStorage.setItem(pluginOperationKey, JSON.stringify({ operationId, action, pluginName, store }))
  vuex.commit("START_PLUGIN_OPERATION", { operationId, action, pluginName, store, title, message, submitting: true })
  return operationId
}

/** 只结束指定操作的跟踪；待重启和待核验的事务仍可在页面恢复时查询。 */
export function clearPluginOperation(vuex, operationId) {
  const current = vuex.state.pluginOperation
  if (!operationId || operationId !== current.operationId) return false
  let saved
  try { saved = JSON.parse(window.sessionStorage.getItem(pluginOperationKey)) } catch (error) { saved = null }
  if (saved?.operationId && saved.operationId !== operationId) return false
  if (saved && current.applyMode === "restart_pending") {
    window.sessionStorage.setItem(pluginOperationKey, JSON.stringify({ ...saved, dismissed: true }))
  } else if (current.reason === buildConfirmation || !["restart_requested", "preparing", "applying", "verifying", "attention_required", "unknown", "recovery_required"].includes(current.applyMode)) {
    window.sessionStorage.removeItem(pluginOperationKey)
  }
  vuex.commit("CLEAR_PLUGIN_OPERATION", operationId)
  return true
}

/** 首次响应和恢复查询共用后端报告的阶段，不用轮询到的旧百分比猜测失败位置。 */
export function storeFailureResult(result, action) {
  const reason = result.reason || "插件操作失败"
  const stages = {
    source_download: "download", download_validation: "download",
    environment_preflight: "dependencies", dependency_preflight: "dependencies", dependency_resolve: "dependencies",
    dependency_build: "dependencies", dependency_prebuild: "dependencies",
    candidate_prepare: "deploy",
    candidate_publish: "deploy", source_copy: "deploy", publish_directory: "deploy",
  }
  const failedStage = stages[result.stage] || (/^(third_party_dependency_conflict|project_dependency_conflict|core_dependency_conflict)$/.test(reason) ? "dependencies" : "")
  const constraints = Array.isArray(result.constraints) ? result.constraints.filter(item => item?.owner && item.requirement) : []
  const diagnostic = typeof result.diagnostic === "string" ? result.diagnostic : ""
  const blockers = result.conflict_blockers || result.diagnostic?.conflict_blockers
  const hints = Array.isArray(blockers) ? blockers.slice(0, 6).map(item => item.name).filter(Boolean) : []
  const message = [reasonText(reason)]
  if (!constraints.length && diagnostic) message.push(diagnostic)
  if (!constraints.length && hints.length) message.push(`相关包：${hints.join("、")}。`)
  const dependencyTitle = ["dependency_build", "dependency_prebuild"].includes(result.stage) ? "依赖构建失败" : "依赖预检失败"
  return {
    status: "error", applyMode: "failed", reason, failedStage,
    title: failedStage === "dependencies" ? dependencyTitle : `插件${storeActionLabels[action] || "操作"}失败`,
    message: message.join("\n"),
    constraints,
    diagnostic: constraints.length ? diagnostic : "",
  }
}

export function storeOperationResult(response, action) {
  const data = response.data || {}
  const mode = data.apply_mode
  if (mode === "failed" && data.stage && !data.load_failed) return storeFailureResult(data, action)
  if (mode === "hot_reloaded" && data.notes?.includes("plugin_cache_pending")) {
    return pluginOperationResult({ result: data, action }, false, "zhenxun")
  }
  if (data.startup_error || ['restart_pending', 'preparing', 'applying', 'verifying', 'attention_required', 'recovery_required', 'unknown', 'cleanup_pending', 'rolled_back'].includes(mode) || data.transaction_state || data.preparation_only || data.rollback_confirmed || data.verification_confirmed) {
    return pluginOperationResult({ result: data, action }, data.restart_available, 'zhenxun')
  }
  const label = storeActionLabels[action]
  const labels = {
    hot_reloaded: data.unchanged ? "" : action === "remove" ? "已卸载并清理运行时资源。" : "运行时已热加载，无需重启。",
    restart_requested: "已请求受控重启，重启完成后生效。",
    failed: data.load_failed ? "插件已安装，补全配置后热重载或重启即可启用。" : data.rolled_back ? "运行时应用失败，插件文件已自动恢复。" : "运行时应用失败，请查看运行状态。",
  }
  const loadFailed = mode === "failed" && Boolean(data.load_failed)
  return {
    status: loadFailed ? "pending" : mode === "failed" ? "error" : "success",
    title: loadFailed ? "插件已安装但未加载" : mode === "failed" ? `插件${label}后应用失败` : `插件${label}完成`,
    message: [response.info || `${label}已完成。`, labels[mode]].filter(Boolean).join("\n"),
    applyMode: mode,
    restartAvailable: Boolean(data.restart_available),
    accessUrls: data.access_urls || [],
    accessTargets: data.access_targets || [],
  }
}

function stagedMessage(result, restartAvailable) {
  const reasons = result.reason_codes || [result.reason]
  const message = reasons.includes("plugin_dependencies_changed")
    ? "重启时将安装依赖并应用插件变更。"
    : reasons.some(item => String(item).includes("orm_model"))
      ? "插件包含数据库模型，重启完成模型注册后生效。"
      : "当前运行版本尚未改变，重启后应用插件变更。"
  return restartAvailable ? message : `${message} 当前不是 launcher 托管模式，请手动重启。`
}

export function pluginOperationResult(entry, restartAvailable = false, store = "nonebot") {
  const result = entry.result || {}
  if (store === "zhenxun" && result.reason === buildConfirmation) {
    return { status: "pending", title: "源码构建待确认", message: reasonText(result.reason), applyMode: "attention_required", reason: result.reason }
  }
  const transactionState = result.transaction_state
  const manualMigration = transactionState === 'migration_blocked' || result.reason === 'external_database_manual_migration_required'
  let mode = result.apply_mode
  if (['settling', 'committing', 'rolling_back'].includes(transactionState)) mode = 'verifying'
  else if (result.rollback_confirmed || (transactionState === 'failed' && mode === 'rolled_back')) mode = 'rolled_back'
  else if (result.verification_confirmed || ['committed', 'cleanup_pending'].includes(transactionState)) mode = result.cleanup_error || transactionState === 'cleanup_pending' ? 'cleanup_pending' : 'applied'
  else if (result.preparation_only || ['building', 'preparing'].includes(transactionState)) mode = 'preparing'
  else if (manualMigration) mode = 'attention_required'
  else if (transactionState === 'pending_restart') mode = 'restart_pending'
  else if (transactionState === 'applying') mode = 'applying'
  else if (transactionState === 'verification_pending') mode = 'verifying'
  else if (['failed', 'recovery_required'].includes(transactionState)) mode = 'recovery_required'
  const pending = mode === 'restart_pending'
  const inProgress = ['preparing', 'applying', 'verifying'].includes(mode)
  const attention = ['attention_required', 'unknown'].includes(mode)
  const recovery = mode === 'recovery_required' || entry.status === 'recovery_required'
  const loadFailed = mode === 'failed' && !result.rolled_back && Boolean(result.load_failed)
  const failed = !loadFailed && (mode === 'failed' || ['failed', 'interrupted'].includes(entry.status))
  if (store === "zhenxun" && failed && !transactionState && !recovery && (result.stage || result.reason === "third_party_dependency_conflict")) {
    return storeFailureResult(result, entry.action || result.action)
  }
  const canceled = (result.reason_codes || []).includes('transaction_canceled') || result.reason === 'transaction_canceled'
  const applied = !recovery && !failed && (canceled || ['applied', 'hot_reloaded', 'no_change', 'cleanup_pending'].includes(mode))
  const rolledBack = mode === 'rolled_back'
  if (applied && result.startup_error) {
    const cause = result.startup_error.endsWith(":TimeoutError") ? "初始化超时" : "初始化失败"
    return {
      status: "pending", title: "插件已安装，" + cause, applyMode: mode,
      message: "文件和依赖已保留，但本次启动未启用该插件。请查看启动诊断，排除问题后重载插件或重启，无需重复安装。",
      reason: result.startup_error, restartAvailable: false,
    }
  }
  if (store === "zhenxun" && applied && mode === "hot_reloaded" && result.notes?.includes("plugin_cache_pending")) {
    const action = storeActionLabels[entry.action || result.action] || "变更"
    return {
      status: "pending", title: `插件已${action}，运行时缓存待同步`, applyMode: mode,
      message: "操作已完成，部分插件状态可能暂时不可用。系统会自动重试同步，无需重复操作。",
      restartAvailable: false,
    }
  }
  const skipped = (applied && Boolean(result.load_failed)) || loadFailed
  const canRestart = pending && !manualMigration && (result.restart_available ?? restartAvailable)
  const pendingTitle = store === 'zhenxun' ? `${storeActionLabels[entry.action || result.action] || '插件变更'}已暂存，等待重启生效` : '插件事务等待重启'
  const pendingMessage = store === 'zhenxun' ? stagedMessage(result, canRestart) : '依赖已准备，重启验证后生效。'
  let message = canceled ? '待应用的插件变更已相互抵消，当前运行版本保持不变。' : pending ? pendingMessage : applied ? '插件变更已经生效。' : rolledBack ? '本次插件和依赖层变更已回滚。' : recovery ? '回滚尚未确认，请保留事务记录并处理诊断。' : failed ? '操作未完成，请查看失败阶段和诊断。' : '操作结果待确认，正在继续查询原任务。'
  if (inProgress) message = { preparing: '正在准备插件和依赖，请等待完成。', applying: '正在应用插件变更，请等待完成。', verifying: '正在等待新进程确认插件变更是否生效。' }[mode]
  if (attention || mode === 'cleanup_pending') message = restartChangeText({ state: mode, reason: manualMigration ? 'external_database_manual_migration_required' : result.reason })
  if (applied && result.remaining_conflicts?.length) message = `所选修复已生效；仍有 ${result.remaining_conflicts.length} 项依赖问题待处理。`
  if (skipped) {
    const missing = (result.reason_codes || []).find(Boolean) || result.reason
    message = missing
      ? `插件已安装，但未能加载。${reasonText(missing)}`
      : '插件已安装，但未能加载，已跳过该插件。补全配置或资源后重启即可加载。'
  }
  if (rolledBack && result.base_uninstalled?.length) message += ' 基础环境中已卸载的包需要手动恢复：' + result.base_uninstalled.join('、')
  if (result.cleanup_error && applied && mode !== 'cleanup_pending') message += ' 清理待重试，不影响已确认的生效结果。'
  if ((rolledBack || failed || recovery) && !canceled && result.reason) message += `\n${reasonText(result.reason)}`
  if (result.diagnostic) message += `\n${result.diagnostic}`
  return {
    status: skipped || pending || inProgress || attention || (!mode && !failed && !recovery) ? 'pending' : applied || (rolledBack && canceled) ? 'success' : 'error',
    title: manualMigration ? '等待手工数据库迁移' : inProgress || attention ? restartChangeText({ state: mode }) : pending ? pendingTitle : canceled ? '插件变更已抵消' : skipped ? '插件已安装但未加载' : applied ? '插件操作完成' : rolledBack ? '插件操作已回滚' : recovery ? '事务需要恢复处理' : failed ? '插件操作未完成' : '操作结果待确认',
    message, applyMode: mode || 'unknown',
    failedStage: failed ? result.failed_stage : "",
    restartAvailable: canRestart,
    accessUrls: result.access_urls || [], accessTargets: result.access_targets || [],
  }
}
