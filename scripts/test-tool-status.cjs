const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const path = require("node:path")
const { test } = require("node:test")

const source = readFileSync(path.resolve(__dirname, "../src/utils/tool-status.js"))
const helpers = import("data:text/javascript;base64," + source.toString("base64"))

for (const id of ["", "duplicate"]) {
  test(`parallel results stay with their own attempts (model id: ${id || "missing"})`, async () => {
    const { mergeToolEvent, callReference } = await helpers
    const blocks = []
    const base = { name: "lookup", run_id: "root", tool_call_id: id }
    for (const key of ["one", "two", "three"]) {
      const start = { ...base, type: "tool_start", attempt_id: key, arguments: key }
      mergeToolEvent(blocks, start)
      mergeToolEvent(blocks, start)
    }
    for (const key of ["three", "two", "one"]) {
      const end = { ...base, type: "tool_end", attempt_id: key, result: key }
      mergeToolEvent(blocks, end)
      mergeToolEvent(blocks, { ...end, result: "duplicate event" })
    }
    assert.deepEqual(blocks.map(b => b.result), ["one", "two", "three"])
    assert.equal(new Set(blocks.map(callReference)).size, 3)
  })
}

test("DSH history merges only the same attempt and supports old records", async () => {
  const { historyCalls } = await helpers
  const calls = [{ tool_call_id: "same", attempt_id: "a" }, { tool_call_id: "old" }]
  const dsh_tools = { same: { attempt_id: "b" }, other: { attempt_id: "a" }, old: {} }
  const rows = historyCalls({ calls, details: { dsh_tools } })
  assert.equal(rows.length, 3)
  assert.equal(rows[2].attempt_id, "b")
})
