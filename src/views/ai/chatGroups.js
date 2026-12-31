/** 只定位有明确 AI 群身份的策略，不把频道或其他平台的裸群号当作 QQ 群。 */
export function chatGroupId(target) {
  if (!target?.bot_id || !target.group_id || target.channel_id) return ""
  const { platform_scope: scope, bot_id: bot, group_id: id } = target
  if (scope === "qq_client") return /^[1-9]\d*$/.test(id) ? id : ""
  if (!bot.startsWith(scope + ":")) return ""
  const prefix = (scope === "qq_api" ? bot : scope) + ":group:"
  if (scope === "qq_api" && id && !id.includes(":")) return prefix + id
  return id.startsWith(prefix) && id.length > prefix.length ? id : ""
}

export function filterGroups(rows, search, initialId) {
  const term = search.trim()
  if (!term) return rows
  if (term === initialId) return rows.filter(row => row.group_id === term)
  const keyword = term.toLowerCase()
  return rows.filter(row => [row.group_id, row.group_name].some(value => value?.toLowerCase().includes(keyword)))
}

export function emptyGroups(search, initialId) {
  if (!search.trim()) return "暂无群"
  return search.trim() === initialId ? "该群尚未关联 AI 群记录，清空搜索可查看全部群。" : "没有匹配的群"
}
