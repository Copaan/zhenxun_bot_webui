import { isPartial, rangeName } from "@/utils/plugin-range"

const platforms = { qq_client: "QQ 个人号", qq_api: "QQ 官方", telegram: "Telegram", private: "私聊" }
export const scopeName = scope => platforms[scope] || scope
export const accountName = (item, identities) =>
  item ? identities[item.bot_id]?.nickname || item.nickname || item.runtime_bot_id || item.bot_id : ""
export function accountLabel(item, identities) {
  const name = accountName(item, identities)
  return name === item.bot_id ? name : `${name} (${item.bot_id})`
}
export const identityIndex = bots => Object.fromEntries((bots || []).filter(item => item.storage_bot_id).map(item => [item.storage_bot_id, item]))

const labels = {
  not_loaded: "未加载",
  bot_disabled: "机器人已休眠",
  global_disabled: "全局关闭",
  global_group_disabled: "全局禁用群聊",
  global_private_disabled: "全局禁用私聊",
  account_disabled: "账号已关闭",
  administrator_disabled: "超管锁定",
  private_disabled: "私聊已关闭",
  group_disabled: "本群已关闭",
  group_blacklisted: "群等级为负，已被限制",
  group_sleeping: "群已休眠",
  group_unknown: "群资料待核验",
  parent_unknown: "上级插件状态待核验",
  superuser_required: "仅限超级用户",
  builtin_superuser: "插件原有权限：仅超级用户",
  admin_required: "普通成员受限：需要群管理员权限",
  qq_api_task_speech: "QQ 官方限制通用被动发言",
  auto_paused: "不活跃自动暂停",
}

function describe(reason, scope) {
  switch (reason.code) {
    case "group_level_low": return `需要群等级 ${reason.required}，当前 ${reason.current}`
    case "parent_disabled": return `上级插件 ${reason.module} 全局关闭`
    case "parent_superuser": return `上级插件 ${reason.module} 仅限超级用户`
    case "admin_required":
      if (scope === "private") return "需要群管理员权限，私聊无法核验"
  }
  return labels[reason.code] || reason.code
}

// 仅编排服务端给出的限制和处理入口，不在前端重新计算授权。
export function effect(item, scope, decision, pending) {
  const reasons = []
  const instance = scope === "global" || scope === "defaults"
  const blocked = decision?.blocked_by || []
  const constraints = instance ? item.constraints || [] : decision?.constraints || []
  const add = (code, text = labels[code]) => reasons.push({ code, text })
  if (item.missing) add("missing", "模块缺失")
  else if (item.ambiguous) add("ambiguous", item.reason)
  else if (item.readonly || !item.load_status || blocked.includes("not_loaded")) {
    add("not_loaded", item.readonly || labels.not_loaded)
  }
  if (item.unloaded_owner) add("owner", `所属插件 ${item.unloaded_owner} 未加载`)
  if (constraints.some(r => r.code === "qq_api_task_speech")) add("qq_api_task_speech")
  if (pending || (!instance && !decision && !item.missing)) add("pending", "运行态待核验")
  else if (!item.missing && (instance ? item.publication_pending === undefined : !decision.constraints)) {
    add("unknown", "限制待核验，请更新本体")
  }
  if (blocked.includes("bot_disabled")) add("bot_disabled")
  if (instance && !item.global_status) add("global_disabled")
  else if ((instance || scope === "account") && isPartial(item.block_type)) add("global_range", "全局" + rangeName(item.block_type))
  for (const code of blocked) {
    if (!["not_loaded", "bot_disabled", "administrator_disabled", "private_disabled", "group_disabled"].includes(code)) add(code, labels[code] || code)
  }
  for (const reason of constraints) {
    if (reason.code !== "qq_api_task_speech") add(reason.code, describe(reason, scope))
  }
  for (const code of ["administrator_disabled", "private_disabled", "group_disabled"]) {
    if (blocked.includes(code)) add(code === "group_disabled" && item.paused ? "auto_paused" : code)
  }
  return {
    reasons, restricted: !!reasons.length,
    localPrimary: reasons[0]?.code === scope + "_disabled",
    summary: reasons[0]?.text || (instance ? "全局开启" : "策略允许"),
    locateGlobal: scope !== "global" && reasons.some(r => r.code.startsWith("global_")),
    locateAccount: scope !== "account" && blocked.includes("account_disabled"),
  }
}
