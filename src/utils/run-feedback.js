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

export function deliveryDescription(delivery) {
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

// 同一组说明供运行记录、复制详情和控制台使用。旧记录没有原因时不推断为手动停止。
export function runFeedback(row) {
  const details = row.details || {}
  const diagnostics = row.diagnostics || {}
  const dsh = details.dsh || diagnostics.dsh || {}
  const lines = []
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
  if (completed && (incomplete || state || cancelled)) lines.push(`工具：已确认完成 ${completed} 次调用，停止不会撤销已完成的操作。`)
  const evidence = details.delivery || diagnostics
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
    lines.push(`会话恢复：${reason}，已换用新的 DSH 会话。${scope}旧会话的原生待办和工具状态未迁移。`)
  }
  return lines
}
