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
  const context = { window, URL, AbortController, console,
    CustomEvent: class { constructor(type, options = {}) { this.type = type; this.detail = options.detail } },
    fetch: async () => { calls.fetch++; return { ok: true, json: async () => ({ suc: true, data: { boot_id: "new" } }) } },
  }
  const mocks = {
    ...extraMocks,
    "@/utils/auth-session": { clearAuthenticationState: () => {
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
    const requireModule = name => mocks[name] || load(name.startsWith("@/")
      ? `src/${name.slice(2)}.js`
      : path.posix.join(path.posix.dirname(relative), `${name}.js`))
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
      recovery: { accessUrls: ["https://localhost:8443"], accessTargets: [{ url: "https://localhost:8443" }], preferredUrl: "https://localhost:8443" },
    })
    assert.deepEqual(Array.from(h.recovery.restartRecoveryState().accessUrls), targets)
  }
})

test("target_access fields are authoritative and recovery options are optional", async () => {
  const h = harness()
  await h.load("src/utils/restart-flow.js").requestRestartWithRecovery({ $loading: () => ({ close() {} }) }, {
    request: async () => ({ suc: true, data: { boot_id: "old", target_access_urls: ["http://localhost:8080"], access_urls: ["https://localhost:8443"] } }),
  })
  assert.deepEqual(Array.from(h.recovery.restartRecoveryState().accessUrls), ["http://localhost:8080"])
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
  const state = start(h, { launcherBootId: "launcher", restartId: "restart" })
  const data = { boot_id: "new", launcher_boot_id: "launcher", restart_id: "restart" }
  assert.equal(h.recovery.recoveryStatusMatches(state, { suc: true, data }), true)
  for (const change of [{ boot_id: "old" }, { launcher_boot_id: "other" }, { restart_id: "other" }, { transaction_verification_pending: true }]) {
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
    overlay.finish(state.accessUrls[0], true)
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

for (const [relative, method] of [
  ["src/views/Home.vue", "restartWorker"],
  ["src/components/store/NoneBotStore.vue", "repairEnvironment"],
]) {
  test(`${method} propagates correlation and authoritative targets`, async () => {
    const mocks = {
      "@/utils/dirty-state": { hasDirtyState: () => false },
      "@/utils/apply-result": { notifyRestartStatusChanged() {} },
    }
    for (const name of [
      "components/account/AccountSecurityDialog", "components/system/NetworkStatus",
      "components/common/BotRequiredState", "components/store/PluginOperationDialog",
      "assets/image/logo.png", "utils/event-bus", "utils/api", "utils/utils",
      "utils/http-diagnostics",
    ]) mocks[`@/${name}`] = {}
    const h = harness("https://localhost:8443", mocks)
    const component = h.load(relative).default
    const data = {
      boot_id: "old", launcher_boot_id: "launcher", restart_id: "restart",
      target_access_urls: ["http://localhost:8443"],
      target_access_targets: [{ url: "http://localhost:8443" }],
      access_urls: ["https://localhost:8443"],
      access_targets: [{ url: "https://localhost:8443" }],
    }
    const instance = {
      restartAvailable: true, restartLoading: false, repairing: false,
      environment: { repairable: true, fingerprint: "fixture" },
      $root: { prefix: "/zhenxun/api" }, $route: { path: "/dashboard" },
      $confirm: async () => true, $cuteConfirm: async () => true,
      $message: { error: message => assert.fail(message) },
      postRequest: async () => ({ suc: true, data }),
    }
    await component.methods[method].call(instance)
    const state = h.recovery.restartRecoveryState()
    assert.equal(state.launcherBootId, "launcher")
    assert.equal(state.restartId, "restart")
    assert.deepEqual(Array.from(state.accessUrls), ["http://localhost:8443"])
    assert.equal(h.recovery.recoveryStatusMatches(state, { data: { boot_id: "new" } }), false)
  })
}

test("affected Vue templates compile", () => {
  for (const relative of ["src/components/system/RestartRecoveryOverlay.vue", "src/components/system/NetworkStatus.vue", "src/views/Home.vue", "src/components/store/NoneBotStore.vue"]) {
    const parsed = compiler.parseComponent(fs.readFileSync(path.join(root, relative), "utf8"))
    const result = compiler.compile(parsed.template.content)
    assert.deepEqual(result.errors, [], relative)
  }
})
