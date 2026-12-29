const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const path = require("node:path")
const { test } = require("node:test")

const source = readFileSync(path.resolve(__dirname, "../src/utils/run-feedback.js"))
const helpers = import("data:text/javascript;base64," + source.toString("base64"))

test("unconfirmed external effects do not imply a delivery attempt", async () => {
  const { deliveryLabel, runFeedback } = await helpers
  const delivery = { status: "failed", attempted: false, operation_uncertain: true }
  const details = { delivery, outcome: "interrupted", stop_reason: "disconnected", external_stop_guarantee: "foreground_idle" }
  const lines = runFeedback({ status: "unknown", error: "CancelledError: ", details })
  assert.match(lines.join(" "), /已中断.*连接断开.*前台空闲.*结果待核验/)
  assert.equal(deliveryLabel(delivery), "未尝试发送")
  assert.equal(deliveryLabel({ ...delivery, attempted: true }), "发送失败")
  assert.equal(deliveryLabel({ ...delivery, uncertain: true }), "结果未知")
  assert.equal(deliveryLabel({ ...delivery, status: "partial", uncertain: true }), "部分送达")
})

test("legacy cancellation has no assumed cause; timeout and explicit stop differ", async () => {
  const { runFeedback } = await helpers
  assert.match(runFeedback({ error: "CancelledError: " })[0], /未记录具体原因/)
  assert.match(runFeedback({ details: { outcome: "timeout" } })[0], /超时/)
  assert.match(runFeedback({ outcome: "cancelled", details: { stop_reason: "cancelled" } })[0], /停止请求/)
  assert.deepEqual(runFeedback({ status: "ok", details: {} }), [])
})

test("recovery reports only known history counts and excludes native state", async () => {
  const { runFeedback } = await helpers
  const dsh = { recovered: "missing", recovery_messages: 0 }
  assert.match(runFeedback({ details: { dsh } })[0], /找不到.*未补入.*未迁移/)
  assert.match(runFeedback({ diagnostics: { dsh: { ...dsh, recovery_messages: 3 } } })[0], /3 条/)
  const old = runFeedback({ details: { dsh: { recovered: "unreadable" } } })[0]
  assert.match(old, /不可读/)
  assert.doesNotMatch(old, /未补入/)
  for (const recovery_submission of ["not_submitted", "unknown"]) {
    const line = runFeedback({ details: { dsh: { ...dsh, recovery_submission, recovery_messages: 8 } } })[0]
    assert.match(line, /未提交恢复说明|提交尚未确认/)
    assert.doesNotMatch(line, /包含 8 条/)
  }
})

test("incomplete remote execution does not invalidate completed tool receipts", async () => {
  const { runFeedback } = await helpers
  const details = {
    outcome: "cancelled", stop_reason: "cancelled", dsh: { stop: "foreground_confirmed", result_uncertain: true },
    delivery: { operation_uncertain: true, tool_uncertain: false }, dsh_tools: {},
  }
  const render = () => runFeedback({ details }).join(" ")
  assert.match(render(), /已确认前台任务结束.*执行结果未完整确认/)
  assert.doesNotMatch(render(), /外部操作|工具：/)
  details.dsh_tools.read = { status: "completed" }
  assert.match(render(), /确认完成 1 次/)
  assert.doesNotMatch(render(), /外部操作/)
  details.dsh_tools.write = { status: "unknown" }
  assert.match(render(), /确认完成 1 次.*外部操作：结果待核验/)
  details.dsh_tools = {}
  details.delivery.tool_uncertain = true
  assert.match(render(), /外部操作：结果待核验/)
})

test("ending a stream preserves done evidence without inventing settlement", async () => {
  const { finishConsoleStream, runFeedback } = await helpers
  const run = { done: { phase: "settling", outcome: "cancelled", diagnostics: { stop_reason: "cancelled" } } }
  finishConsoleStream(run)
  assert.equal(run.done.phase, "unconfirmed")
  assert.match(runFeedback(run.done)[0], /收到停止请求/)
  for (const done of [null, { error: "准入失败" }, { phase: "finished" }, run.done]) {
    const other = { done }
    finishConsoleStream(other)
    assert.equal(other.done, done)
  }
})

test("unknown delivery is stated once, without losing partial success", async () => {
  const { deliveryDescription } = await helpers
  assert.equal(deliveryDescription({ status: "unknown", uncertain: true }), "结果未知（不自动补发）")
  assert.equal(deliveryDescription({ status: "partial", uncertain: true }), "部分送达（其余结果未知，不自动补发）")
  assert.equal(deliveryDescription({ status: "sent" }), "全部送达")
})
