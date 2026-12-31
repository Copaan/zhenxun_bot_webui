const stopReasons = {
  cancelled: "收到停止请求", disconnected: "机器人连接断开", shutdown: "服务正在关闭",
  parent_finished: "上级任务已结束", network: "关联任务因通信异常中断",
}
const interruptions = {
  previous_boot: "服务重启前未完成", delivery: "消息投递中断", delivery_unknown: "未确认消息投递结果",
}
const remoteStates = {
  not_submitted: "未提交到执行器", confirmed: "已确认停止", foreground_confirmed: "已确认前台任务结束",
  foreground_idle: "已确认前台空闲", target_removed: "本次请求已移除，另有任务在运行",
  desktop_continues: "前台仍有任务在运行，请先核查会话", unknown: "未确认停止，远端可能仍在执行",
}
const recoveryReasons = {
  provider_changed: "服务商或接口地址已变更，或旧会话来源未知",
  output_filtered: "输出过滤后手动恢复可见历史",
  interjection_yielded: "上轮主动插话让位后手动恢复可见历史",
  missing: "找不到原会话历史", unreadable: "原会话历史不可读", partial_create: "原会话未完整创建",
  preset_changed: "执行预设已变更", workspace_changed: "工作目录已变更",
  context_overflow: "原会话上下文已满", context_overflow_effect_unknown: "原会话上下文已满，操作结果未确认",
  delivery_or_filter_changed: "上轮投递或内容过滤影响了会话连续性",
}

// 消息是否送达只看投递证据，不从外部工具或远端任务的状态推断。
export function deliveryLabel(delivery) {
  const { status, uncertain, attempted } = delivery
  if (status === "partial") return "部分送达"
  if (uncertain) return "结果未知"
  if (status === "failed" && attempted != null) return attempted ? "发送失败" : "未尝试发送"
  return { sent: "全部送达", failed: "未送达", unknown: "结果未知", skipped: "已跳过发送", pending: "尚未结算" }[status] || status || "未记录"
}

export function deliveryDescription(delivery, dsh) {
  if (dsh?.submission === "not_submitted" && delivery.reply_kind === "failure" &&
      delivery.status === "partial" && delivery.text && !delivery.uncertain && !delivery.effective_reply) {
    return "仅送达系统提示，未发送模型回答"
  }
  const label = deliveryLabel(delivery)
  if (!delivery.uncertain) return label
  return label + (delivery.status === "partial" ? "（其余结果未知，不自动补发）" : "（不自动补发）")
}

// done 只代表生成结束，流关闭时不能把尚未收到的 settled 当作结算成功。
export function finishConsoleStream(run) {
  const done = run?.done
  if (done?.phase && done.phase !== "finished" && done.phase !== "unconfirmed") {
    run.done = { ...done, phase: "unconfirmed" }
  }
}

function modelErrorLines(error) {
  const auth = error.status === 401 || error.code === "AUTH"
  const title = auth ? "模型服务鉴权失败" : error.code === "CONTEXT_WINDOW_EXCEEDED" ? "模型上下文已满" : "模型请求失败"
  const stage = {
    initial: "首次请求", retry: "请求重试时", follow_up: "后续请求",
    tool_started: "已发起工具调用", after_tools: "工具返回后的请求",
  }[error.stage]
  const hint = {
    invalid_key: "密钥无效", expired_key: "凭证已过期", insufficient_quota: "余额或额度不足",
    rate_limit: "请求频率受限", model_not_found: "模型不存在",
  }[error.hint]
  const status = Number.isInteger(error.status) ? `HTTP ${error.status}` : ""
  const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code || "") ? error.code : ""
  const parts = [title, status, code, stage]
  if (!status && !code && !hint) parts.push("原因未报告")
  if (hint) parts.push(`上游提示：${hint}`)
  const lines = [parts.filter(Boolean).join(" · ")]
  if (/^[a-zA-Z0-9_-]{8,96}$/.test(error.request_id || "") && !/sk[-_]|bearer|token|secret/i.test(error.request_id)) {
    lines.push(`上游请求编号：${error.request_id}`)
  }
  const counts = [["window", "上下文窗口"], ["input", "单次输入"], ["output", "预留输出"]]
    .filter(([key]) => Number.isInteger(error[key]))
    .map(([key, label]) => `${label} ${error[key]}`)
  if (counts.length) lines.push(counts.join(" · ") + " tokens")
  return lines
}

export function modelProbeSummary(probe) {
  if (!probe) return "尚未测试模型"
  const { stage, status, code } = probe
  if (stage === "done" && code === "OK") return "认证、模型流式响应和工具回传均通过"
  if (stage === "tool") return "已收到模型流式响应，未得到指定工具调用，未验证回传"
  const where = stage === "return" ? "首轮通过，工具回传后" : stage === "model" ? "模型选择" : "首次请求"
  const reason = {
    401: "认证失败，请核对当前凭据", 403: "无访问权限，请检查模型授权",
    404: "找不到模型或接口，请核对模型名与服务地址", 429: "请求受限或额度不足",
    400: "请求被拒绝，请检查接口兼容性", 402: "余额或额度不足",
  }[status] || {
    UNVERIFIED: "未读回校验码，不能确认回传成功", STREAM_CLOSED: "流式响应中断",
    TRANSPORT: "网络连接失败", TIMEOUT: "测试超时", SERVER: "上游服务异常",
    AUTH: "认证或权限异常", NO_ADAPTER: "模型适配器不可用", RATE_LIMIT: "请求受限",
    EMPTY_RESPONSE: "模型返回空内容", MODEL_MISMATCH: "SDK 解析的模型或服务商与运行配置不一致，未发送请求",
  }[code] || "未通过，未确认具体原因"
  return where + "：" + reason + (status ? `（HTTP ${status}）` : "")
}

// 同一组说明供运行记录、复制详情和控制台使用。旧记录没有原因时不推断为手动停止。
export function runFeedback(row) {
  const details = row.details || {}
  const diagnostics = row.diagnostics || {}
  const dsh = details.dsh || diagnostics.dsh || {}
  const lines = []
  if (dsh.model_error) lines.push(...modelErrorLines(dsh.model_error))
  const configured = details.configured_model || diagnostics.configured_model
  const actual = details.actual_model || diagnostics.actual_model
  const request = details.model_request || diagnostics.model_request
  if (dsh.transport === "sdk") {
    lines.push(`SDK 配置：${dsh.configured_provider || "自动选择"} / ${dsh.configured_model || "服务商默认"}（默认模型）`)
  } else if (!Object.keys(dsh).length && (configured || actual || request)) {
    if (configured) lines.push("配置目标：" + configured)
    if (request?.target) {
      const result = { completed: "已收到模型响应", failed: "请求失败，请核对模型、凭据和接口", pending: "结果待确认" }[request.status]
      lines.push(`最近请求：${request.target} · ${result || "未记录结果"}`)
    }
    if (actual && actual !== request?.target) lines.push("最近成功线路：" + actual)
  }
  if (dsh.session_action === "paused") {
    lines.push(dsh.submission === "not_submitted"
      ? "会话已暂停：本轮未提交给模型。请在 DSH 设置 → 会话绑定中核对状态。"
      : "会话已暂停：未完成启动或续接。请核对 DSH 连接、存档和上轮状态，再决定是否继续。")
  } else if (!dsh.recovered && dsh.session_action === "resume") {
    lines.push("会话：已续接原绑定，未新建。")
  } else if (!dsh.recovered && dsh.session_action === "new") {
    lines.push(dsh.submission === "accepted" ? "会话：已启用新绑定。" : "会话：新绑定尚未确认首条输入。")
  }
  if (!dsh.route && dsh.model?.model && dsh.submission !== "not_submitted") {
    lines.push("执行端选定模型：" + [dsh.model.provider, dsh.model.model].filter(Boolean).join(" / "))
  }
  if (dsh.route) {
    const { provider, host, generation } = dsh.route
    const parts = [provider, host, dsh.model?.model, generation && `凭据代次 ${generation}`]
    const result = { completed: "模型请求完成", error: "模型请求失败", cancelled: "已取消" }[dsh.result]
    if (dsh.retries_used) parts.push(`本轮重试 ${dsh.retries_used} 次` + (dsh.retry_code ? `（${dsh.retry_code}）` : ""))
    if (result) parts.push(result)
    lines.push((dsh.session_action === "paused" || dsh.submission === "not_submitted" ? "执行端线路：" : "实际线路：") + parts.filter(Boolean).join(" · "))
    if (dsh.route_change && dsh.recovered !== "provider_changed") {
      lines.push(dsh.route_change === "source_unknown" ? "旧会话未记录原服务商。" : "服务商或接口地址已变更。")
    }
    if (dsh.model_changed) lines.push("恢复会话时，实际模型已与原记录不同。")
  }
  if (dsh.key_reselected) lines.push("已调整密钥优先级，下轮优先使用同一服务商的其他可用密钥。")
  const outcome = details.outcome || row.outcome || row.status
  const reason = stopReasons[details.stop_reason || diagnostics.stop_reason] || interruptions[details.interruption]
  const cancelled = /^CancelledError\b/.test(row.error || "")
  const state = { cancelled: "已取消", interrupted: "已中断", timeout: "已超时", stopped: "已停止" }[outcome]
  if (row.status === "stopping" && reason) {
    lines.push(`停止原因：${reason}`)
  } else if (state || cancelled || reason) {
    const cause = reason || (outcome === "timeout" ? "执行超过时限" : "未记录具体原因")
    lines.push(`执行：${state || (cancelled ? "已取消" : "已中断")} · ${cause}`)
  }
  const stop = details.external_stop_guarantee || dsh.stop
  const remote = remoteStates[stop]
  const incomplete = dsh.result_uncertain || dsh.submission === "unknown" || stop === "unknown" || details.external_result === "unknown"
  if (incomplete) {
    lines.push(`远端：${remote ? remote + "；" : ""}执行结果未完整确认，不自动重试。`)
  } else if (remote) lines.push(`远端：${remote}`)
  const tools = Object.values(details.dsh_tools || {})
  const completed = tools.filter(tool => tool.status === "completed").length
  if (completed && dsh.model_error) {
    lines.push(`工具：已确认完成 ${completed} 次调用，未自动重发整轮。请先核对结果，避免重复操作。`)
  } else if (completed && (incomplete || state || cancelled)) {
    lines.push(`工具：已确认完成 ${completed} 次调用，停止不会撤销已完成的操作。`)
  }
  const evidence = details.delivery || diagnostics
  const yielded = evidence.interjection?.yield_reason
  if (yielded && evidence.status === "skipped" && evidence.attempted === false) {
    lines.push(yielded === "answered" ? "主动插话已让位给定向对话，未发送，不补发。" : "主动插话已让位，未发送，不补发。")
  }
  const unknownTool = evidence.tool_uncertain ?? (evidence.operation_uncertain && !incomplete)
  if (unknownTool || tools.some(tool => tool.status === "unknown")) {
    lines.push("外部操作：结果待核验，不自动重试。请先核对执行记录，避免重复操作。")
  }
  if (dsh.recovered) {
    const reason = recoveryReasons[dsh.recovered] || "原会话无法继续使用"
    const count = dsh.recovery_messages
    let scope = ""
    if (dsh.recovery_submission === "not_submitted") scope = "本轮未提交恢复说明。"
    else if (dsh.recovery_submission === "unknown") scope = "恢复说明是否提交尚未确认。"
    else if (Number.isInteger(count)) scope = count ? `本轮输入包含 ${count} 条历史对话文本。` : "本轮未补入历史对话。"
    const pending = dsh.session_action === "paused" || ["not_submitted", "unknown"].includes(dsh.recovery_submission)
    const action = pending ? "替代绑定尚待确认，请先核对会话记录" : "已换用新的 DSH 会话"
    lines.push(`会话恢复：${reason}，${action}。${scope}旧会话的原生待办和工具状态未迁移。`)
  }
  return lines
}
