const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const { test } = require("node:test")
const babel = require("@babel/core")
const compiler = require("vue-template-compiler")
const Vue = require("vue")

const root = path.resolve(__dirname, "..")
const sources = new Map()
function loadSource(relative) {
  if (!sources.has(relative)) {
    let source = fs.readFileSync(path.join(root, relative), "utf8")
    if (relative.endsWith(".vue")) source = compiler.parseComponent(source).script.content
    sources.set(relative, babel.transformSync(source, {
      babelrc: false, configFile: false,
      plugins: ["@babel/plugin-transform-modules-commonjs"],
    }).code)
  }
  return sources.get(relative)
}

function harness(origin = "https://localhost:8443", extraMocks = {}) {
  const storage = new Map()
  const calls = { closed: 0, authCleared: 0, fetch: 0, reload: 0, replaced: [], events: [] }
  const window = {
    location: { origin, protocol: new URL(origin).protocol, hash: "",
      replace: url => calls.replaced.push(url), reload: () => calls.reload++ },
    sessionStorage: { getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    crypto: { randomUUID: (() => { let id = 0; return () => `session-${++id}` })() },
    dispatchEvent: event => calls.events.push(event),
    removeEventListener() {},
    setTimeout, clearTimeout,
    history: { replaceState() {} },
  }
  const modules = {}
  const context = { window, document: { hidden: false }, sessionStorage: window.sessionStorage,
    setTimeout: (...args) => window.setTimeout(...args), clearTimeout: id => window.clearTimeout(id),
    URL, AbortController, console, Date: extraMocks.Date || Date,
    CustomEvent: class { constructor(type, options = {}) { this.type = type; this.detail = options.detail } },
    fetch: async () => { calls.fetch++; return { ok: true, json: async () => ({ suc: true, data: { boot_id: "new" } }) } },
  }
  const mocks = {
    "@/components/system/RestoreProgress.vue": {},
    ...extraMocks,
    "@/utils/auth-session": { isAuthenticationExpired: () => false, clearAuthenticationState: () => {
      calls.authCleared++
      storage.delete("authToken")
    } },
  }
  for (const name of ["status", "log", "chat"]) {
    mocks[`@/utils/websocket/${name}-websocket`] = { closeWebSocket: () => calls.closed++ }
  }
  function load(relative) {
    if (modules[relative]) return modules[relative]
    const module = { exports: {} }
    const requireModule = name => {
      const file = name.startsWith("@/") ? `src/${name.slice(2)}` : path.posix.join(path.posix.dirname(relative), name)
      return mocks[name] || load(path.posix.extname(file) ? file : `${file}.js`)
    }
    vm.runInNewContext(loadSource(relative), { ...context, module, exports: module.exports, require: requireModule })
    modules[relative] = module.exports
    return module.exports
  }
  const recovery = load("src/utils/restart-recovery.js")
  function overlay() {
    const component = load("src/components/system/RestartRecoveryOverlay.vue").default
    const instance = component.data()
    for (const [name, method] of Object.entries(component.methods)) instance[name] = method.bind(instance)
    for (const [name, getter] of Object.entries(component.computed)) {
      Object.defineProperty(instance, name, { get: getter.bind(instance) })
    }
    return instance
  }
  return { recovery, load, overlay, storage, calls, window }
}

const start = (h, extra = {}) => h.recovery.startRestartRecovery({
  bootId: "old", accessUrls: [h.window.location.origin], ...extra,
})

function pluginHarness() {
  const h = harness(undefined, {
    vue: Vue, vuex: require("vuex"), "vuex-persistedstate": () => () => {},
    "@/utils/webui-revision": {},
  })
  let id = 0
  h.window.crypto.getRandomValues = bytes => bytes.fill(++id)
  const store = h.load("src/store/index.js").default
  const saved = () => JSON.parse(h.storage.get("zhenxun_plugin_operation") || "null")
  return { ...h, store, saved, operations: h.load("src/utils/plugin-operation.js") }
}

for (const accept of [false, true]) {
  test(`plugin build confirmation releases the preflight before ${accept ? "retry" : "cancel"}`, async () => {
    const { load, store, saved, operations } = pluginHarness()
    const requests = [], prompts = []
    const result = { apply_mode: "restart_pending", restart_available: true, reason_codes: ["plugin_dependencies_changed"] }
    const vm = {
      $root: { prefix: "/api" }, $store: store, downloadSource: "git", $message: { info() {} },
      get pluginOperation() { return store.state.pluginOperation },
      async $confirmAction() {
        prompts.push([this.pluginOperation.visible, saved()])
        return prompts.length === 1 || accept
      },
      async postRequest(url, payload) {
        requests.push({ ...payload, tracked: saved()?.operationId, active: this.pluginOperation.active })
        return payload.confirm_source_build ? { suc: true, data: result, info: "已更新" }
          : { suc: false, code: 409, info: "source_build_confirmation_required" }
      },
      async loadPlugins() {},
    }
    const component = load("src/components/store/StoreTemplate.vue").default
    await component.methods.runAction.call(vm, "update", { store_key: "official:demo", name: "demo" })
    assert.deepEqual(prompts, [[false, null], [false, null]])
    assert.equal(requests.length, accept ? 2 : 1)
    for (const request of requests) {
      assert.equal(request.tracked, request.operation_id)
      assert.equal(request.active, true)
      assert.equal(request.download_source, "git")
    }
    assert.equal(requests[0].confirm_source_build, undefined)
    if (!accept) {
      assert.equal(saved(), null)
      assert.equal(vm.pluginOperation.visible, false)
      return
    }
    assert.equal(requests[1].confirm_source_build, true)
    assert.notEqual(requests[0].operation_id, requests[1].operation_id)
    const restored = operations.pluginOperationResult({ action: "update", result }, true, "zhenxun")
    assert.equal(vm.pluginOperation.title, "更新已暂存，等待重启生效")
    assert.equal(vm.pluginOperation.title, restored.title)
    assert.equal(vm.pluginOperation.message, restored.message)
    assert.equal(vm.pluginOperation.restartAvailable, true)
    assert.equal(vm.pluginOperation.status, "pending")
  })
}

test("plugin progress and recovery data belong to the current operation only", () => {
  const { store, saved, operations } = pluginHarness()
  const first = operations.startPluginOperation(store, { action: "install", pluginName: "A" })
  operations.clearPluginOperation(store, first)
  const second = operations.startPluginOperation(store, { action: "update", pluginName: "B" })
  store.commit("FINISH_PLUGIN_OPERATION", { operationId: first, status: "error" })
  store.commit("CLEAR_PLUGIN_OPERATION", first)
  assert.equal(operations.clearPluginOperation(store, first), false)
  assert.equal(store.state.pluginOperation.active, true)
  assert.equal(saved().operationId, second)
  store.commit("FINISH_PLUGIN_OPERATION", { operationId: second, status: "pending", applyMode: "restart_pending" })
  store.commit("FINISH_PLUGIN_OPERATION", { operationId: second, status: "error" })
  assert.equal(store.state.pluginOperation.applyMode, "restart_pending")
  assert.equal(operations.clearPluginOperation(store, second), true)
  assert.equal(saved().dismissed, true)
  store.commit("FINISH_PLUGIN_OPERATION", { operationId: second, status: "error" })
  assert.equal(store.state.pluginOperation.visible, false)
})

test("dependency timeouts retain the stage and reason across restart", () => {
  const { operations } = pluginHarness()
  const preview = operations.storeFailureResult({ stage: "dependency_preflight", reason: "dependency_resolve_timeout" }, "install")
  assert.equal(preview.failedStage, "dependencies")
  assert.match(preview.message, /依赖求解超时/)
  const rollback = operations.pluginOperationResult({
    status: "failed", result: { apply_mode: "rolled_back", reason: "dependency_lock_timeout", diagnostic: "cache lock" },
  }, true, "nonebot")
  assert.equal(rollback.status, "error")
  assert.match(rollback.message, /已回滚/)
  assert.match(rollback.message, /文件锁超时/)
  assert.match(rollback.message, /cache lock/)
  const recovery = operations.pluginOperationResult({
    status: "recovery_required", result: { apply_mode: "recovery_required", reason: "dependency_maintenance_timeout" },
  }, true, "nonebot")
  assert.match(recovery.message, /回滚尚未确认/)
  assert.match(recovery.message, /准备插件变更超时/)
})

test("plugin recovery separates unconfirmed source builds from failed ones", () => {
  const { operations } = pluginHarness()
  const recover = reason => operations.pluginOperationResult({ status: "failed", result: { apply_mode: "failed", reason } }, true, "zhenxun")
  assert.equal(recover("source_build_confirmation_required").applyMode, "attention_required")
  const failure = recover("demo: dependency_source_build_failed")
  assert.equal(failure.status, "error")
  assert.match(failure.message, /依赖源码构建失败/)
  assert.equal(failure.restartAvailable, false)
})

test("plugin transaction fallback uses the same restart, migration and rollback rules", () => {
  const { operations } = pluginHarness()
  const recover = (state, extra = {}) => operations.pluginOperationResult({
    status: state, action: "install", result: { transaction_state: state, ...extra },
  }, false, "zhenxun")
  const staged = recover("pending_restart", { reason_codes: ["orm_model_new_plugin"] })
  assert.equal(staged.title, "安装已暂存，等待重启生效")
  assert.match(staged.message, /数据库模型.*手动重启/)
  assert.equal(recover("pending_restart", { preparation_only: true }).applyMode, "preparing")
  assert.equal(recover("migration_blocked").applyMode, "attention_required")
  assert.equal(recover("applying").applyMode, "applying")
  assert.equal(recover("verification_pending").applyMode, "verifying")
  assert.equal(recover("failed").applyMode, "recovery_required")
  assert.equal(recover("failed", { rollback_confirmed: true }).applyMode, "rolled_back")
  assert.equal(recover("failed", { apply_mode: "rolled_back" }).applyMode, "rolled_back")
  assert.equal(recover("committed").status, "success")
})

test("plugin manual dependency dialog reuses the submitted operation id", () => {
  const { load, store, saved } = pluginHarness()
  const dialog = load("src/components/plugin/ManualDependencyDialog.vue").default
  const operationId = "b".repeat(32)
  dialog.methods.showOperation.call({ $store: store, operationId, action: "install", result: { restart_available: true } })
  assert.equal(saved().operationId, operationId)
  assert.equal(saved().store, "nonebot")
  assert.equal(store.state.pluginOperation.operationId, operationId)
  assert.equal(store.state.pluginOperation.applyMode, "restart_pending")
  assert.equal(store.state.pluginOperation.restartAvailable, true)
})

test("restart reply targets supersede saved addresses, including an empty target list", async () => {
  for (const targets of [["http://localhost:8443"], []]) {
    const h = harness()
    const flow = h.load("src/utils/restart-flow.js")
    await flow.requestRestartWithRecovery({ $loading: () => ({ close() {} }) }, {
      request: async () => ({ suc: true, data: { boot_id: "old", access_urls: targets } }),
      recovery: { accessUrls: ["https://localhost:9443"], accessTargets: [{ url: "https://localhost:9443" }], preferredUrl: "https://localhost:9443" },
    })
    const state = h.recovery.restartRecoveryState()
    // preserve 保留反代入口；服务端返回空列表也不能重新引入旧候选。
    assert.deepEqual(Array.from(state.accessUrls), [h.window.location.origin, ...targets])
    assert.deepEqual(Array.from(h.recovery.recoveryProbeTargets(state)), targets.length ? [] : [h.window.location.origin])
  }
})

test("target_access fields are authoritative and recovery options are optional", async () => {
  const h = harness()
  await h.load("src/utils/restart-flow.js").requestRestartWithRecovery({ $loading: () => ({ close() {} }) }, {
    request: async () => ({ suc: true, data: { boot_id: "old", target_access_urls: ["http://localhost:8080"], access_urls: ["https://localhost:9443"] } }),
  })
  const state = h.recovery.restartRecoveryState()
  assert.deepEqual(Array.from(state.accessUrls), [h.window.location.origin, "http://localhost:8080"])
  assert.deepEqual(Array.from(h.recovery.recoveryProbeTargets(state)), [h.window.location.origin])
})

test("startup timeout keeps the installation but warns on the runtime step", () => {
  const { operations } = pluginHarness()
  const data = { apply_mode: "applied", load_failed: true, startup_error: "plugin_startup_hook_failed:TimeoutError" }
  const result = operations.pluginOperationResult({ result: data }, true, "zhenxun")
  assert.equal(result.status, "pending")
  assert.match(result.title, /初始化超时/)
  assert.equal(result.restartAvailable, false)
  assert.equal(operations.storeOperationResult({ data }, "install").title, result.title)
  const progress = operations.finalizeOperationProgress({ steps: [{ key: "deploy" }, { key: "runtime" }] }, result.status, result.applyMode)
  assert.equal(progress.steps[0].status, "done")
  assert.equal(progress.steps[1].status, "warning")
})

test("a long restart waits for verification without invalidating authentication", async () => {
  const h = harness()
  const overlay = h.overlay()
  const state = start(h)
  state.startedAt -= 11 * 60 * 1000
  h.storage.set("zhenxunRestartRecovery", JSON.stringify(state))
  overlay.state = h.recovery.restartRecoveryState()
  overlay.waitForPoll = async () => {}
  let probes = 0
  overlay.readStatus = async () => {
    if (probes > 0) assert.equal(overlay.verifying, true)
    return { data: { boot_id: "new", transaction_verification_known: true, transaction_verification_pending: ++probes === 1 } }
  }
  await overlay.poll(overlay.runId)
  assert.equal(probes, 2)
  assert.equal(h.calls.reload, 1)
  assert.equal(h.calls.authCleared, 0)
})

test("expired recovery does not signal authentication failure or use an obsolete target", () => {
  const h = harness()
  const overlay = h.overlay()
  overlay.state = start(h)
  h.storage.set("zhenxunRestartRecovery", JSON.stringify({ ...overlay.state, expiresAt: Date.now() - 1 }))
  overlay.retry()
  assert.equal(overlay.stale, true)
  assert.equal(overlay.expired, false)
  assert.equal(h.calls.fetch, 0)
  assert.equal(h.calls.authCleared, 0)
  overlay.authenticationExpired()
  assert.equal(overlay.expired, true)
})

test("expired, future and foreign-origin sessions are discarded", () => {
  for (const changes of [
    { startedAt: Date.now() - 30 * 60 * 1000 - 1 }, { startedAt: Date.now() + 10000 },
    { sourceOrigin: "https://other:8443" }, { expiresAt: Date.now() - 1 },
  ]) {
    const h = harness()
    const state = start(h)
    h.storage.set("zhenxunRestartRecovery", JSON.stringify({ ...state, ...changes }))
    assert.equal(h.recovery.restartRecoveryState(), null)
    assert.equal(h.storage.has("zhenxunRestartRecovery"), false)
  }
})

test("reauth navigation clears saved recovery", () => {
  const h = harness()
  start(h)
  h.window.location.hash = "#/?reauth=1&redirect=%2Fdashboard"
  assert.equal(h.recovery.restartRecoveryState(), null)
  assert.equal(h.storage.has("zhenxunRestartRecovery"), false)
})

test("superseded sessions cannot consume probe results", () => {
  const h = harness()
  const previous = start(h)
  const current = start(h)
  assert.equal(h.recovery.recoverySessionIsCurrent(previous), false)
  assert.equal(h.recovery.recoverySessionIsCurrent(current), true)
})

test("status correlation rejects old workers, failures and pending verification", () => {
  const h = harness()
  const state = start(h)
  const data = { boot_id: "new", transaction_verification_known: true, transaction_verification_pending: false }
  assert.equal(h.recovery.recoveryStatusMatches(state, { suc: true, data }), true)
  assert.equal(h.recovery.recoveryStatusMatches(state, { data: { boot_id: "new" } }), false)
  for (const change of [{ boot_id: "old" }, { boot_id: "" }, { transaction_verification_known: false },
    { transaction_verification_known: undefined }, { transaction_verification_pending: true }, { transaction_verification_pending: undefined }]) {
    assert.equal(h.recovery.recoveryStatusMatches(state, { data: { ...data, ...change } }), false)
  }
  assert.equal(h.recovery.recoveryStatusMatches(state, { suc: false, data }), false)
})

test("HTTPS to HTTP exposes manual recovery immediately and makes no probes", async () => {
  const h = harness()
  const state = start(h, { accessUrls: ["http://localhost:8443"] })
  const component = h.load("src/components/system/RestartRecoveryOverlay.vue").default
  const overlay = h.overlay()
  overlay.begin(state)
  assert.equal(component.computed.insecureTargets.call(overlay), true)
  assert.equal(component.computed.manualRequired.call(overlay), true)
  assert.equal(h.calls.closed, 3)
  assert.equal(h.calls.fetch, 0)
  assert.equal(await overlay.readStatus("https://localhost:8443"), null)
  assert.equal(h.calls.fetch, 0)
  assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), true)
})

test("eligible overlay probes bypass the business freeze without credentials", async () => {
  const h = harness()
  const overlay = h.overlay()
  overlay.state = start(h)
  assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), true)
  assert.ok(await overlay.readStatus(h.window.location.origin))
  assert.equal(h.calls.fetch, 1)
})

function renderedDismissButtons(h, state, timedOut) {
  const relative = "src/components/system/RestartRecoveryOverlay.vue"
  const parsed = compiler.parseComponent(fs.readFileSync(path.join(root, relative), "utf8"))
  const component = h.load(relative).default
  const instance = new Vue({
    ...component,
    ...compiler.compileToFunctions(parsed.template.content),
    data: () => ({ ...component.data(), visible: true, state, timedOut }),
  })
  const matching = []
  const visit = vnode => {
    if (vnode.data?.on?.click === instance.dismiss) matching.push(vnode)
    for (const child of vnode.children || []) visit(child)
  }
  visit(instance._render())
  instance.$destroy()
  return matching
}

test("manual HTTP recovery cannot dismiss or resume the old HTTPS network", () => {
  for (const timedOut of [false, true]) {
    const h = harness()
    const state = start(h, { accessUrls: ["http://localhost:8443"] })
    const overlay = h.overlay()
    overlay.begin(state)
    overlay.timedOut = timedOut
    assert.equal(renderedDismissButtons(h, state, timedOut).length, 0)
    overlay.dismiss()
    assert.equal(overlay.visible, true)
    assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), true)
    assert.equal(h.recovery.restartRecoveryState().sessionId, state.sessionId)
    assert.equal(h.calls.fetch, 0)
    overlay.finish(overlay.httpTargets[0], true)
    assert.equal(h.recovery.restartRecoveryState(), null)
    assert.equal(h.calls.authCleared, 1)
    assert.match(h.calls.replaced[0], /^http:\/\/localhost:8443\/.*reauth=1/)
    assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), true)
  }
})

test("automatic probe timeout still offers dismiss and resumes business traffic", () => {
  const h = harness()
  const state = start(h)
  const overlay = h.overlay()
  Object.assign(overlay, { state, visible: true, timedOut: true })
  assert.equal(renderedDismissButtons(h, state, true).length, 1)
  overlay.dismiss()
  assert.equal(overlay.visible, false)
  assert.equal(h.recovery.restartRecoveryState(), null)
  assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), false)
})

test("HTTPS probing excludes the same switched HTTP listener", () => {
  const h = harness()
  const state = start(h, { accessUrls: ["https://localhost:8443", "http://localhost:8443", "https://localhost:9443"] })
  assert.deepEqual(Array.from(h.recovery.recoveryProbeTargets(state)), ["https://localhost:9443"])
})

test("manual navigation clears recovery and auth, including same origin", () => {
  for (const target of ["http://localhost:8443", "https://localhost:8443"]) {
    const h = harness()
    h.storage.set("authToken", "secret")
    const state = start(h, { accessUrls: [target], setup: true })
    for (const key of ["zhenxunSetupToken", "zhenxunSetupRestartReceipt", "zhenxunSetupRestartTargets"]) h.storage.set(key, "secret")
    const overlay = h.overlay()
    overlay.state = state
    overlay.finish(target, true)
    assert.equal(h.calls.authCleared, 1)
    assert.equal(h.calls.reload, 0)
    assert.equal(h.storage.size, 0)
    assert.match(h.calls.replaced[0], /reauth=1/)
    assert.ok(!h.calls.replaced[0].includes("secret"))
    assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), true)
  }
})

test("dismiss during wait cancels the next request", async () => {
  const h = harness()
  const overlay = h.overlay()
  overlay.state = start(h)
  const polling = overlay.poll(overlay.runId)
  overlay.dismiss()
  await polling
  assert.equal(h.calls.fetch, 0)
  assert.equal(h.load("src/utils/restart-network.js").isBusinessNetworkFrozen(), false)
})

test("dismiss cancels in-flight probes and cannot navigate from their result", async () => {
  const h = harness()
  const overlay = h.overlay()
  overlay.state = start(h)
  overlay.waitForPoll = async () => {}
  let resolve
  let notifyStarted
  const started = new Promise(done => { notifyStarted = done })
  overlay.readStatus = async () => new Promise(done => { resolve = done; notifyStarted() })
  const polling = overlay.poll(overlay.runId)
  await started
  const controller = new AbortController()
  overlay._statusController = controller
  overlay.dismiss()
  assert.equal(controller.signal.aborted, true)
  resolve({ suc: true, data: { boot_id: "new" } })
  await polling
  assert.equal(h.calls.replaced.length, 0)
  assert.equal(h.calls.reload, 0)
})

test("wildcards and credentials are rejected and IPv6 loopback stays local", () => {
  const h = harness("https://[::1]:8443")
  const state = start(h, { accessUrls: ["http://[::]:80", "http://0.0.0.0", "http://user:secret@localhost", "https://[::1]:8443"] })
  assert.equal(state.preferredKind, "local")
  assert.deepEqual(Array.from(state.accessUrls), ["https://[::1]:8443"])
})

test("unadvertised stored fallbacks are ignored", () => {
  const h = harness()
  const state = start(h)
  h.storage.set("zhenxunRestartRecovery", JSON.stringify({ ...state, fallbackUrls: ["https://localhost:9999"] }))
  assert.deepEqual(Array.from(h.recovery.restartRecoveryState().fallbackUrls), [])
})

test("HTTP diagnostics retain labels and unknown error codes", () => {
  const h = harness()
  const labels = h.load("src/utils/http-diagnostics.js")
  assert.notEqual(labels.httpModeLabel("redirect"), "redirect")
  assert.notEqual(labels.httpErrorLabel("address_in_use"), "address_in_use")
  assert.notEqual(labels.httpErrorLabel("address_unavailable"), "address_unavailable")
  assert.equal(labels.httpErrorLabel("future_error"), "future_error")
})

test("restartWorker tracks the replying boot and keeps superseded listeners out of probes", async () => {
  const h = harness(undefined, {
    "@/utils/dirty-state": { hasDirtyState: () => false },
    "@/components/account/AccountSecurityDialog": {}, "@/components/system/NetworkStatus": {},
    "@/components/common/BotRequiredState": {}, "@/assets/image/logo.png": {},
    "@/components/store/PluginOperationDialog": {},
    "@/utils/event-bus": {}, "@/utils/api": {}, "@/utils/utils": {}, "@/utils/http-diagnostics": {},
  })
  const component = h.load("src/views/Home.vue").default
  const old = "https://localhost:9443", target = "http://localhost:8443"
  const data = {
    boot_id: "old", target_access_urls: [target], target_access_targets: [{ url: target }],
    access_urls: [old], access_targets: [{ url: old }],
  }
  const instance = {
    restartAvailable: true, restartLoading: false, $loading: () => ({ close() {} }),
    $root: { prefix: "/zhenxun/api" }, $route: { fullPath: "/dashboard" },
    $confirm: async () => true, $message: { error: message => assert.fail(message) },
    postRequest: async url => {
      assert.equal(url, "/zhenxun/api/system/restart")
      return { suc: true, data }
    },
  }
  await component.methods.restartWorker.call(instance)
  const state = h.recovery.restartRecoveryState()
  assert.equal(state.bootId, "old")
  assert.equal(state.returnRoute, "/dashboard")
  assert.deepEqual(Array.from(state.accessUrls), [h.window.location.origin, target])
  assert.deepEqual(Array.from(h.recovery.recoveryProbeTargets(state)), [])
  assert.equal(h.recovery.recoveryStatusMatches(state, { data: { boot_id: "new" } }), false)
})

test("environment repair previews first and links one confirmed operation to pending restart", async () => {
  const h = harness(undefined, {
    "@/utils/apply-result": { notifyRestartStatusChanged() {} },
    "@/components/store/PluginOperationDialog": {}, "@/utils/api": {}, "@/utils/utils": {},
  })
  h.window.crypto.getRandomValues = bytes => bytes.fill(1)
  const { methods } = h.load("src/components/store/NoneBotStore.vue").default
  const requests = [], mutations = []
  const instance = {
    readControllers: new Set(), repairEpoch: 0, environment: { repairable: true },
    $root: { prefix: "/api" }, $message: { success() {} },
    $store: { state: { pluginOperation: {} }, commit: (name, payload) => mutations.push([name, payload]) },
    postRequest: async (url, payload) => {
      requests.push([url, payload])
      if (url.endsWith("/preview")) return { suc: true, data: {
        fingerprint: "fixture", preview_id: "plan", groups: [{ id: "safe", status: "repairable" }, { id: "blocked", status: "blocked" }],
      } }
      return { suc: true, data: { apply_mode: "restart_pending", restart_available: true } }
    },
  }
  await methods.repairEnvironment.call(instance)
  assert.equal(requests.length, 1)
  assert.equal(requests[0][0], "/api/store/nonebot/environment/repair/preview")
  assert.equal(mutations.length, 0)
  assert.equal(instance.readControllers.size, 0)
  await Promise.all([methods.applyEnvironmentRepair.call(instance), methods.applyEnvironmentRepair.call(instance)])
  assert.equal(requests.length, 2)
  assert.equal(requests[1][0], "/api/store/nonebot/environment/repair")
  const payload = requests[1][1]
  assert.equal(payload.confirmed, true)
  assert.equal(payload.preview_id, "plan")
  assert.equal(payload.expected_fingerprint, "fixture")
  assert.deepEqual(Array.from(payload.group_ids), ["safe"])
  assert.match(payload.operation_id, /^[a-f0-9]{32}$/)
  assert.deepEqual(mutations.map(([name]) => name), ["START_PLUGIN_OPERATION", "FINISH_PLUGIN_OPERATION"])
  for (const [, result] of mutations) assert.equal(result.operationId, payload.operation_id)
  assert.equal(mutations[1][1].applyMode, "restart_pending")
  assert.equal(mutations[1][1].restartAvailable, true)
  assert.equal(h.recovery.restartRecoveryState(), null)
})

test("affected Vue templates compile", () => {
  for (const relative of ["src/components/system/RestartRecoveryOverlay.vue", "src/components/system/NetworkStatus.vue", "src/views/Home.vue", "src/components/store/NoneBotStore.vue"]) {
    const parsed = compiler.parseComponent(fs.readFileSync(path.join(root, relative), "utf8"))
    const result = compiler.compile(parsed.template.content)
    assert.deepEqual(result.errors, [], relative)
  }
})

test("migration progress accepts zero, omits unknown totals and rejects stale stages", () => {
  const m = harness().load("src/utils/migrationRestore.js")
  const task = { operation_id: "fixture", kind: "switch", state: "importing" }
  assert.equal(m.migrationName(task), "数据库切换")
  assert.equal(m.migrationMetric(task), null)
  assert.equal(m.canCancelRestore(task), false)
  task.progress = { stage: "snapshot", unit: "rows", index: 0, item: "private/rows" }
  assert.equal(m.migrationMetric(task), null)
  task.progress.stage = "importing"
  assert.equal(m.migrationMetric(task).count, "0 行")
  assert.equal(m.migrationMetric(task).item, "rows")
  assert.equal(m.migrationMetric(task).total, null)
  task.progress.item = "db://fixture@localhost/db"
  assert.equal(m.migrationMetric(task).item, "")
  task.can_cancel = true
  task.progress.protected = false
  assert.equal(m.canCancelRestore(task), true)
  task.progress.committing = true
  assert.equal(m.canCancelRestore(task), false)
  assert.equal(m.migrationMetric({ state: "preparing", preparation: { phase: "database" },
    progress: { stage: "database", unit: "tables", index: 2, total: 7 } }).count, "2 张表 / 7 张表")
  assert.equal(m.migrationDuration("2026-01-01T00:00Z", "2026-01-01T01:02:03Z"), "1 小时 2 分 3 秒")
})

test("migration lookup never substitutes a previous result after an uncertain submission", async () => {
  const { readRestoreTask } = harness().load("src/utils/migrationRestore.js")
  const queries = []
  const page = {
    $root: { prefix: "/api" },
    getRequest: async (url, query) => {
      queries.push([url, query?.operation_id])
      return { suc: true, data: query ? { state: "idle" } : { state: "done", operation_id: "older" } }
    },
  }
  const task = await readRestoreTask(page, true, "original")
  assert.equal(task.unconfirmed, true)
  assert.equal(task.operation_id, "original")
  assert.equal(task.state, "idle")
  assert.deepEqual(queries, [["/api/configure/backup/restore", "original"], ["/api/configure/backup/restore", undefined]])
})

function conflictPage(name) {
  const stubs = [
    "@/utils/dirty-state",
    "@/components/plugin/UpdateDialog.vue", "@/components/plugin/PluginRangeDialog.vue",
    "./PolicyFeatures.vue", "./FeatureGroups.vue", "./RunRecords.vue", "./AgentConsole.vue",
    "./SessionList.vue", "./DSHStatus.vue", "./SceneSettings.vue", "./AIStats.vue", "./AIProactive.vue",
    "./AISocial.vue", "./AISkills.vue", "./AIKnowledge.vue", "./AIMemory.vue", "./AICharacters.vue", "./AIMcp.vue",
  ]
  const h = harness(undefined, Object.fromEntries(stubs.map(key => [key, {}])))
  const page = h.load(name).default
  const i = page.data.call({ $route: { path: "/ai/chat", query: {} } })
  for (const [key, fn] of Object.entries(page.methods)) i[key] = fn.bind(i)
  i.$root = { prefix: "/api" }
  i.$confirm = async () => {}
  i.messages = []
  i.$message = { error: text => i.messages.push(text) }
  i.putRequest = i.postRequest = i.deleteRequest = async () => {
    throw Object.assign(Error("conflict"), { response: { status: 409, data: i.failure } })
  }
  return i
}

test("migration conflict: policy import and deletion distinguish maintenance, bindings and stale revisions", async () => {
  const i = conflictPage("src/views/plugin-policy/PluginPolicy.vue")
  const policy = { id: 1, name: "demo", revision: "old", bound_bot_ids: [] }
  i.transferText = '{"draft":true}'
  i.failure = { detail: { code: "runtime_mutation_busy", message: "迁移中" } }
  await i.importTransfer()
  assert.match(i.messages.pop(), /^迁移中/)
  i.failure = { detail: { code: "plugin_policy_in_use", message: "策略仍被账号使用" } }
  await i.deletePolicy(policy)
  assert.match(i.messages.pop(), /^策略仍被账号使用/)
  i.failure = { detail: { code: "plugin_policy_revision_conflict" } }
  await i.importTransfer()
  await i.deletePolicy(policy)
  assert.match(i.messages[0], /导入草稿保留/)
  assert.match(i.messages[1], /策略已变化/)
  assert.equal(i.transferText, '{"draft":true}')
  assert.equal(i.transferBusy, false)
  assert.equal(i.deletingPolicyId, null)
})

test("migration conflict: persona keeps the draft and only reports a revision conflict for a stale persona", async () => {
  const i = conflictPage("src/views/ai/AIChat.vue")
  Object.assign(i.draft, { id: 1, prompt: "draft" })
  i.failure = { detail: "迁移中" }
  await i.savePersona()
  i.failure = { message: "startup_in_progress", info: "启动中" }
  await i.savePersona()
  i.failure = { detail: { code: "persona_revision_conflict" } }
  await i.savePersona()
  assert.deepEqual(i.messages.slice(0, 2), ["迁移中", "启动中"])
  assert.match(i.messages[2], /草稿已保留/)
  assert.equal(i.draft.prompt, "draft")
  assert.equal(i.busy, "")
})

test("migration conflict: AI switch refreshes only on a policy revision conflict", async () => {
  const i = conflictPage("src/views/ai/AIChat.vue")
  i.switchRevision = "old"
  i.$refs = { rangeDialog: { choose: async () => "BOTH" } }
  let reads = 0
  i.getRequest = async () => { reads++; return { suc: true, data: { revision: "new", supports_plugin_range: true, enabled: true } } }
  i.failure = { detail: { code: "runtime_mutation_busy" } }
  await i.toggleChatSwitch(true)
  assert.equal(reads, 0)
  assert.match(i.messages[0], /系统正忙/)
  i.failure = { detail: { code: "plugin_policy_revision_conflict" } }
  await i.toggleChatSwitch(true)
  assert.equal(reads, 1)
  assert.equal(i.switchRevision, "new")
  assert.equal(i.busy, "")
})

function restorePage(setup) {
  const h = harness(undefined, {
    axios: {}, "@/utils/api": {}, "@/utils/api-error": { apiErrorDetail: (_, hint) => hint }, "@/utils/chunk-upload": {},
    "@/utils/plugin-operation": {}, "@/utils/utils": { formatBytes: String }, "@/utils/restart-flow": {},
    "@/utils/workspaces": { paletteAsset: () => "" }, "@/utils/auth-token": { getAuthToken: () => "" },
    "@/components/system/RestorePluginScope.vue": {}, "@/components/system/DisplayAddress.vue": {},
    "@/components/system/DatabaseFields.vue": {}, "./RestoreRecovery.vue": {},
    "./BackupRestoreDialog.vue": {}, "./BackupSwitchDialog.vue": {},
  })
  const component = h.load(setup ? "src/components/configure/SettingForm.vue" : "src/views/about/BackupPanel.vue").default
  const page = Object.assign(component.data(), { claimed: true, requestGeneration: 0, readSequence: 0, $root: { prefix: "/api" } })
  for (const [key, fn] of Object.entries(component.methods)) page[key] = fn.bind(page)
  for (const [key, fn] of Object.entries(component.computed)) Object.defineProperty(page, key, { get: fn.bind(page) })
  const storageKey = "zhenxun_restore_operation"
  h.storage.set(storageKey, "original")
  return { h, page, storageKey }
}

for (const setup of [false, true]) {
  const context = setup ? "setup" : "admin"
  test("migration lookup rejects stale responses after operation changes: " + context, async () => {
    const { h, page, storageKey } = restorePage(setup)
    let finish
    page.getRequest = () => new Promise(resolve => { finish = resolve })
    const request = setup ? page.resumeRestore() : page.refresh()
    h.storage.set(storageKey, "newer")
    finish({ suc: true, data: { state: "done", operation_id: "original" } })
    await request
    assert.equal(h.storage.get(storageKey), "newer")
    assert.notEqual((setup ? page.restoreTask : page.restore).state, "done")
    assert.ok(!page.restoreTimer)
  })

  test("migration lookup stops on authorization failure: " + context, async () => {
    for (const status of [401, 403]) {
      const { h, page, storageKey } = restorePage(setup)
      let reads = 0, scheduled = 0
      h.window.setTimeout = () => { scheduled++; return 1 }
      page.onExpired = () => { page.claimed = false }
      page.getRequest = async () => { reads++; throw { response: { status } } }
      await (setup ? page.resumeRestore() : page.refresh())
      assert.equal(reads, 1)
      assert.equal(scheduled, 0)
      assert.equal(h.storage.get(storageKey), "original")
      assert.equal(setup ? page.restoreParametersLocked : page.restoring, true)
      if (setup) assert.equal(page.claimed, false)
      else assert.equal(page.restoreLookup.paused, true)
    }
  })

  test("migration lookup pauses without replay, then resumes original task: " + context, async () => {
    const { h, page, storageKey } = restorePage(setup)
    let next, reads = 0, writes = 0, state = "idle"
    h.window.setTimeout = fn => { next = fn; return 1 }
    h.window.clearTimeout = id => { if (id === 1) next = null }
    page.postRequest = page.deleteRequest = () => { writes++ }
    page.getRequest = async (url, query) => {
      if (!url.endsWith("/restore")) return { suc: true, data: [] }
      if (!query) return { suc: true, data: { state: "done", operation_id: "other" } }
      assert.equal(query.operation_id, "original")
      if (++reads === 1) throw new Error("offline")
      return { suc: true, data: { state, operation_id: "original" } }
    }
    const locked = () => setup ? page.restoreParametersLocked : page.restoring
    const request = setup ? page.resumeRestore() : page.refresh()
    assert.equal(locked(), true)
    await request
    for (let i = 0; i < 3; i++) await next()
    assert.equal(reads, 4)
    assert.equal(locked(), true)
    assert.equal(page.restoreLookup.paused, true)
    assert.equal(next, null)
    assert.equal(h.storage.get(storageKey), "original")
    state = "preparing"
    await page.retryLookup()
    assert.equal(locked(), true)
    assert.equal(page.restoreOffline, false)
    assert.equal(page.restoreLookup.paused, false)
    state = "done"
    await next()
    assert.equal(locked(), false)
    assert.equal((setup ? page.restoreTask : page.restore).operation_id, "original")
    assert.equal(writes, 0)
  })
}

test("migration waits for the exact operation and ignores out-of-order results after boot", async () => {
  const h = harness()
  const o = h.overlay()
  start(h, { operationId: "original", migrationKind: "switch" })
  o.state = h.recovery.restartRecoveryState()
  const responses = [
    { state: "done", operation_id: "other" },
    { state: "importing", revision: 3 },
    { state: "done", revision: 2 },
    { state: "verifying", revision: 4 },
    { state: "rolled_back", revision: 5 },
  ]
  const ids = []
  o.waitForPoll = async () => {}
  o.readStatus = async (base, id) => {
    if (!id) return { data: { boot_id: "new", transaction_verification_known: true, transaction_verification_pending: false } }
    ids.push(id)
    if (!responses.length) return o.stopPolling()
    return { suc: true, data: { operation_id: id, ...responses.shift() } }
  }
  await o.poll(o.runId)
  assert.deepEqual(ids, Array(5).fill("original"))
  assert.equal(o.task.state, "rolled_back")
  assert.equal(h.calls.reload, 1)
})

test("migration returns to actionable recovery even without a new worker", async () => {
  for (const task of [{ state: "recovery_required" }, { state: "preparing", preparation: { retryable: true, phase: "blocked" } }]) {
    const h = harness()
    const o = h.overlay()
    o.state = start(h, { operationId: "original" })
    o.waitForPoll = async () => {}
    let count = 0
    o.readStatus = async (base, id) => {
      if (++count > 2) return o.stopPolling()
      return id ? { suc: true, data: { ...task, operation_id: id } } : { data: { boot_id: "old" } }
    }
    await o.poll(o.runId)
    assert.equal(h.calls.reload, 1)
  }
})

test("migration timeout pauses probes, retry is read-only and cannot extend session age", async () => {
  let now = Date.now()
  const h = harness(undefined, { Date: class extends Date { static now() { return now } } })
  const o = h.overlay()
  h.storage.set("zhenxun_restore_operation", "original")
  o.state = start(h, { operationId: "original" })
  o.waitForPoll = async () => { now += 5 * 60000 }
  let probes = 0
  o.readStatus = async () => { probes++; throw new Error("offline") }
  await o.poll(o.runId)
  assert.equal(o.timedOut, true)
  assert.equal(o.offline, true)
  assert.equal(h.calls.reload, 0)
  const before = probes
  const saved = h.storage.get("zhenxunRestartRecovery")
  let resumed
  const poll = o.poll
  o.poll = (...args) => (resumed = poll(...args))
  o.retry()
  assert.equal(h.storage.get("zhenxunRestartRecovery"), saved)
  await resumed
  assert.ok(probes > before)
  assert.equal(o.stale, true)
  assert.equal(h.storage.has("zhenxunRestartRecovery"), false)
  assert.equal(h.storage.get("zhenxun_restore_operation"), "original")
  assert.equal(h.calls.authCleared, 0)
})

test("migration cannot send credentials to an alternate origin", async () => {
  const h = harness()
  const o = h.overlay()
  const target = "https://localhost:9999"
  o.state = start(h, { operationId: "original", accessUrls: [target], policy: "local", preferredUrl: target })
  assert.equal(await o.readStatus(target, "original"), null)
  assert.equal(h.calls.fetch, 0)
})
