const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const path = require("node:path")
const { test } = require("node:test")

const source = readFileSync(path.resolve(__dirname, "../src/utils/run-feedback.js"))
const helpers = import("data:text/javascript;base64," + source.toString("base64"))

test("DSH probe differentiates the two requests without printing responses", async () => {
  const { modelProbeSummary } = await helpers
  assert.match(modelProbeSummary(), /尚未测试/)
  assert.match(modelProbeSummary({ stage: "done", code: "OK" }), /工具回传均通过/)
  assert.match(modelProbeSummary({ stage: "tool" }), /未验证回传/)
  assert.match(modelProbeSummary({ stage: "stream", status: 401 }), /首次请求.*认证失败/)
  const text = modelProbeSummary({ stage: "return", code: "STREAM_CLOSED", message: "private" })
  assert.match(text, /工具回传后.*中断/)
  assert.doesNotMatch(text, /private/)
})

test("DSH actual route distinguishes retries, migration and final result", async () => {
  const { runFeedback } = await helpers
  const dsh = {
    route: { provider: "test", host: "host.example", generation: "abcd", api_base: "private" },
    model: { model: "active-model" }, route_change: "provider_changed", model_changed: true,
    retries_used: 1, retry_code: "AUTH", result: "completed",
  }
  const text = runFeedback({ details: { dsh } }).join(" ")
  assert.match(text, /test.*host.example.*active-model.*abcd.*1 次.*AUTH.*模型请求完成.*地址已变更.*实际模型/)
  assert.doesNotMatch(text, /private/)
  dsh.model_error = { status: 401 }
  dsh.result = "error"
  assert.match(runFeedback({ diagnostics: { dsh } })[0], /鉴权失败/)
})

test("DSH auth failures show safe details in records and console", async () => {
  const { runFeedback } = await helpers
  const dsh = { model_error: {
    code: "AUTH", status: 401, stage: "after_tools", request_id: "req_abc123",
    hint: "invalid_key", message: "Bearer private", headers: { authorization: "private" },
  } }
  const lines = runFeedback({ diagnostics: { dsh } })
  assert.match(lines.join(" "), /模型服务鉴权失败.*HTTP 401.*AUTH.*工具返回.*密钥无效.*req_abc123/)
  assert.doesNotMatch(lines.join(" "), /private/)
  const details = { dsh, dsh_tools: { a: { status: "completed" }, b: { status: "failed" } } }
  const history = runFeedback({ details })
  assert.deepEqual(history.slice(0, lines.length), lines)
  assert.match(history.at(-1), /完成 1 次.*未自动重发整轮/)
})

test("DSH legacy errors do not invent stages or expose unsafe request ids", async () => {
  const { runFeedback } = await helpers
  const format = model_error => runFeedback({ details: { dsh: { model_error } } }).join(" ")
  assert.equal(format({ code: "AUTH", status: 401 }), "模型服务鉴权失败 · HTTP 401 · AUTH")
  assert.match(format({ stage: "initial", status: 401 }), /鉴权失败.*首次请求/)
  assert.doesNotMatch(format({ status: 429, request_id: "sk-private123", hint: "private" }), /private|鉴权/)
  assert.match(format({ code: "CONTEXT_WINDOW_EXCEEDED", status: 400, window: 8000, input: 7800, output: 500 }), /上下文已满.*HTTP 400.*窗口 8000.*输入 7800.*输出 500/)
})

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
  const fresh = { recovered: "provider_changed", recovery_messages: 0 }
  assert.match(runFeedback({ details: { dsh: fresh } })[0], /服务商.*未补入.*未迁移/)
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

test("local route, last attempt and delivery are independent", async () => {
  const { runFeedback } = await helpers
  const data = { configured_model: "group", actual_model: "B/m", model_request: { target: "A/m", status: "failed" } }
  const lines = runFeedback({ details: data })
  assert.deepEqual(lines, runFeedback({ diagnostics: data }))
  assert.match(lines.join(" "), /配置目标：group.*A\/m.*失败.*成功线路：B\/m/)
  assert.doesNotMatch(lines.join(" "), /送达/)
  assert.deepEqual(runFeedback({ model: "old" }), [])
})

test("DSH distinguishes configured models, unsent interjections and system notices", async () => {
  const { deliveryDescription, runFeedback } = await helpers
  const dsh = { transport: "sdk", submission: "not_submitted", session_action: "paused",
    configured_provider: "next", configured_model: "new", model: { model: "earlier" } }
  const note = runFeedback({ details: { dsh } }).join(" ")
  assert.match(note, /next.*new.*未提交给模型/)
  assert.doesNotMatch(note, /新会话|earlier|实际线路/)
  const delivery = { status: "partial", text: "notice", reply_kind: "failure", effective_reply: false }
  assert.match(deliveryDescription(delivery, dsh), /仅送达系统提示/)
  assert.equal(deliveryDescription(delivery), "部分送达")
  const yielded = { status: "skipped", attempted: false, interjection: { yield_reason: "answered" } }
  assert.match(runFeedback({ details: { delivery: yielded } }).join(" "), /让位.*未发送/)
  assert.match(runFeedback({ details: { dsh: { key_reselected: true } } }).join(" "), /下轮.*密钥/)
})

test("resumed, paused and pending recovery do not imply a new conversation", async () => {
  const { runFeedback } = await helpers
  const dsh = { transport: "sdk", configured_provider: "ds", session_action: "resume" }
  const label = () => runFeedback({ details: { dsh, configured_model: "unrelated" } }).join(" ")
  assert.match(label(), /SDK 配置：ds.*续接原绑定/)
  Object.assign(dsh, { session_action: "paused", recovered: "missing", recovery_submission: "unknown" })
  assert.match(label(), /暂停.*替代绑定尚待确认/)
  assert.doesNotMatch(label(), /unrelated|已换用|已续接/)
})
