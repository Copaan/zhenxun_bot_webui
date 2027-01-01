import { apiErrorDetail } from "@/utils/api-error"

// 接口存储禁用的场景，界面只展示允许的场景。
export const rangeOptions = [
  { value: "BOTH", label: "群聊和私聊" },
  { value: "PRIVATE", label: "仅群聊" },
  { value: "GROUP", label: "仅私聊" },
  { value: "ALL", label: "全局关闭" },
]

export const rangeName = value => rangeOptions.find(option => option.value === (value || "BOTH"))?.label
export const isPartial = value => value === "GROUP" || value === "PRIVATE"
export const isPolicyRevisionConflict = error => error?.response?.data?.detail?.code === "plugin_policy_revision_conflict"
export const rangeWarning = "关闭后不保留原可用范围，再次开启时需重新选择。"

export async function switchPlugins(vm, modules, blockType, revision, { setRange, notify = true } = {}) {
  const response = await vm.putRequest(vm.$root.prefix + "/plugin-policy/plugin-range", {
    modules, block_type: blockType === "BOTH" ? null : blockType, expected_revision: revision,
    ...(setRange ? { set_range: true } : {}),
  }, { suppressErrorToast: true })
  if (!response.suc) throw new Error(response.info)
  if (notify && response.data.publication_pending) vm.$message.warning(response.info)
  return response.data
}

export function rangeError(error) {
  const code = error?.response?.data?.detail?.code
  if (code === "runtime_mutation_busy") return "系统正忙，本次未保存，请稍后重试。"
  if (isPolicyRevisionConflict(error)) return "设置已变化，本次未保存，请核对最新状态。"
  if (error?.response?.status === 404 && !code) return "本体未提供范围设置接口，请更新本体。"
  return apiErrorDetail(error, "范围设置失败，请重新读取后核对。")
}
