/** 执行器名称以已保存的传输为准，不使用连接表单里的草稿。 */
export function replyName({ executor, transport } = {}) {
  if (executor === "local") return "内置 Agent"
  if (executor !== "dsh") return "待确认"
  return { desktop: "DSH 桌面端", sdk: "DSH 独立 SDK" }[transport] || "DSH"
}

export function capability(value) {
  return { configured: "已配置", ready: "已就绪", on_demand: "按需启动", blocked: "未就绪", pending: "待生效" }[value] || "待确认"
}

export function checkLabel(reply) {
  if (!Number.isFinite(reply?.checked_at)) return ""
  const time = new Date(reply.checked_at * 1000)
  const stamp = reply.reason_code === "stale"
    ? time.toLocaleString([], { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  return (reply.source === "verification" ? "双向核验 " : "状态检查 ") + stamp
}

/** 旧版状态没有 reply；仅使用原协议明确返回的登录、预设和组件信息。 */
export function dshReply(status) {
  if (status?.reply?.executor === "dsh" && status.reply.transport === status.transport) return status.reply
  const result = { executor: "dsh", transport: status?.transport, chat: "unknown", agent: "unknown" }
  if (!status || status.connected !== true || status.mapping_trusted === false || status.restart_required) return result
  const sdk = status.transport === "sdk"
  if (!sdk && (status.logged_in === false || status.login_state === "signed-out")) {
    return { ...result, chat: "blocked", agent: "blocked", reason: "请先登录 DSH 桌面" }
  }
  if (!sdk && status.logged_in !== true && !["credential-stored", "signed-in"].includes(status.login_state)) return result
  if (status.presets?.chat === true) result.chat = "ready"
  if (status.native_ready === true && (sdk ? !status.permission_pending : status.standard_ready === true)) result.agent = "ready"
  return result
}
