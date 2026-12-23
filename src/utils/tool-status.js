const states = {
  running: { label: "执行中", type: "info", icon: "el-icon-loading" },
  completed: { label: "已完成", type: "success", icon: "el-icon-circle-check" },
  partial: { label: "部分成功", type: "warning", icon: "el-icon-warning-outline" },
  reused: { label: "已复用结果", type: "info", icon: "el-icon-refresh" },
  skipped: { label: "未执行", type: "info", icon: "el-icon-minus" },
  cancelled: { label: "已取消", type: "info", icon: "el-icon-circle-close" },
  failed: { label: "失败", type: "danger", icon: "el-icon-circle-close" },
  unknown: { label: "结果待核查", type: "warning", icon: "el-icon-question" },
}

export function toolStatus(call) {
  if (call.status) return states[call.status] || states.unknown
  if (call.done === false) return states.running
  if (call.uncertain) return states.unknown
  if (call.reused) return states.reused
  if (call.is_error === false) return states.completed
  return call.is_error ? states.failed : states.unknown
}

export function callReference(call) {
  const id = call.tool_call_id
  const attempt = call.attempt_id
  if (!attempt) return id || ""
  return id ? `${id} · 尝试 ${attempt.slice(0, 8)}` : attempt
}

// 优先配对同一次尝试；只有旧事件才按模型编号或同名待处理项匹配。
export function mergeToolEvent(blocks, item) {
  const end = item.type === "tool_end"
  const match = blocks.find(block => {
    if (block.type !== "tool" || (item.run_id != null && block.run_id !== item.run_id)) return false
    if (item.attempt_id || block.attempt_id) return block.attempt_id === item.attempt_id
    if (item.tool_call_id) return block.tool_call_id === item.tool_call_id
    return end && block.name === item.name && !block.done
  })
  if (match?.done && end) return
  const block = match || {
    type: "tool", run_id: item.run_id, attempt_id: item.attempt_id, tool_call_id: item.tool_call_id,
    parent_run_id: item.parent_run_id, name: item.name, arguments: "", result: "",
    done: false, status: null, is_error: null, uncertain: false, reused: false,
  }
  if (item.arguments != null && (!block.arguments || end)) block.arguments = item.arguments
  if (end) Object.assign(block, {
    done: true, status: item.status, result: item.result, is_error: item.is_error,
    uncertain: Boolean(item.uncertain), reused: Boolean(item.reused),
  })
  if (!match) blocks.push(block)
}

export function closePendingTools(blocks) {
  for (const block of blocks) {
    if (block.type === "tool" && !block.done) {
      Object.assign(block, { done: true, status: "unknown", result: "未收到完成回执，请核查运行记录。" })
    }
  }
}

export function historyCalls(row) {
  const calls = row?.calls || []
  const recorded = new Set(calls.map(call => call.attempt_id || call.tool_call_id).filter(Boolean))
  const pending = Object.entries(row?.details?.dsh_tools || {})
    .filter(([id, tool]) => !recorded.has(tool.attempt_id || id))
    .map(([id, tool]) => ({
      id: "dsh-" + id, attempt_id: tool.attempt_id, tool_call_id: id, tool: tool.name, decision: "dsh", status: tool.status,
    }))
  return [...calls, ...pending]
}
