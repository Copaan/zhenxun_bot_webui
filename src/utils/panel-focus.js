/** 保留弹窗的触发按钮，包括点击按钮时不自动聚焦的触控浏览器。 */
export function focusAction(event) {
  const button = event.target.closest("button")
  if (button && button !== document.activeElement) button.focus({ preventScroll: true })
}

/** Element 已在 keydown 中点击菜单项，不让同一按键再激活刚获得焦点的确认按钮。 */
export function handleMenuEnter(event) {
  if (event.key !== "Enter" || event.isComposing) return
  const menu = event.target.closest?.(".el-dropdown-menu__item, .el-dropdown-selfdefine")
  if (menu) event.preventDefault()
  if (event.repeat && (menu || event.target.closest?.('[role="dialog"] button'))) {
    event.preventDefault()
    event.stopPropagation()
  }
}

/** 仅在当前覆盖面板内循环 Tab，不接管子弹窗或外置选择器。 */
export function cyclePanelFocus(event) {
  if (event.key !== "Tab" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  const root = event.currentTarget
  const items = Array.from(root.querySelectorAll("button, a[href], input, select, textarea, summary, [tabindex]"))
    .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") &&
      el.getClientRects().length && getComputedStyle(el).visibility === "visible")
  const focused = items.indexOf(document.activeElement)
  if (focused === -1 || (event.shiftKey ? focused === 0 : focused === items.length - 1)) {
    event.preventDefault()
    const next = event.shiftKey ? items[items.length - 1] : items[0]
    next?.focus()
  }
}

const actionBars = ".section-action,.settings-save,.action-bar,.save-bar,.proxy-actions,.editor-footer"

const panels = []

function syncPanels() {
  const top = panels[panels.length - 1]
  // 重启恢复层与工作区同级，不随工作区一起禁用。
  const shell = document.querySelector("#app > .palette-shell")
  if (shell) shell.inert = !!top && !shell.contains(top)
  for (const panel of panels) panel.inert = !panel.contains(top)
}

/** 弹窗和抽屉共用焦点栈，内层关闭时只恢复上一层。 */
function updatePanel(open) {
  if (this.modal === false) return
  if (!open) {
    this._releasePanel?.()
    this._releasePanel = null
    return
  }
  const trigger = document.activeElement
  this.$nextTick(() => {
    if (!this.visible || this._isDestroyed || this._releasePanel) return
    const wrapper = this.$el
    const dialog = wrapper.querySelector('[role="dialog"]')
    if (!dialog) return
    panels.push(wrapper)
    syncPanels()
    dialog.tabIndex = -1
    const body = dialog.querySelector(".el-dialog__body, .el-drawer__body")
    if (body) body.scrollTop = 0
    wrapper.addEventListener("keydown", cyclePanelFocus)
    const first = dialog.querySelector("[data-initial-focus]:not(:disabled)") ||
      dialog.querySelector(".el-dialog__headerbtn, .el-drawer__close-btn") || dialog
    if (!dialog.contains(document.activeElement)) first.focus({ preventScroll: true })
    this._releasePanel = () => {
      const top = panels[panels.length - 1] === wrapper
      panels.splice(panels.indexOf(wrapper), 1)
      wrapper.inert = false
      wrapper.removeEventListener("keydown", cyclePanelFocus)
      syncPanels()
      if (top && trigger?.isConnected && !trigger.closest("[inert]")) trigger.focus({ preventScroll: true })
    }
  })
}

export function installPanelFocus(Vue) {
  for (const name of ["ElDialog", "ElDrawer"]) {
    const panel = Vue.component(name)
    Vue.component(name, panel.extend({
      mounted() { if (this.visible) updatePanel.call(this, true) },
      watch: { visible: updatePanel },
      beforeDestroy() { updatePanel.call(this, false) },
    }))
  }
}

/** 键盘弹出或焦点切换后，仅在正在编辑的面板内滚动。 */
export function revealField({ target }) {
  if (!target || target === document.body) return
  const body = target.closest(".el-dialog__body,.el-drawer__body,.el-message-box")
  const surface = target.closest(".route-surface")
  if (!body) {
    if (!surface || target.closest(actionBars)) return
    if (!target.matches(".record-form input") && !surface.querySelector(actionBars)) return
  }
  // WebKit 在聚焦后的首帧才执行原生滚动，下一帧按吸底栏实际位置校准。
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (target !== document.activeElement || !target.isConnected) return
    const control = target.closest(".el-switch,.el-checkbox,.el-radio") || target
    const field = control.getBoundingClientRect()
    if (body) {
      const view = body.getBoundingClientRect()
      const pad = Math.max(0, Math.min(8, (view.height - field.height) / 2))
      if (field.bottom > view.bottom - pad) body.scrollTop += field.bottom - view.bottom + pad
      else if (field.top < view.top + pad) body.scrollTop += field.top - view.top - pad
      return
    }
    const view = surface.getBoundingClientRect()
    let bottom = view.bottom
    for (const bar of surface.querySelectorAll(actionBars)) {
      if (!bar.offsetHeight || getComputedStyle(bar).position !== "sticky") continue
      const rect = bar.getBoundingClientRect()
      if (rect.left < field.right && rect.right > field.left && rect.bottom > field.top) bottom = Math.min(bottom, rect.top)
    }
    const dy = Math.min(field.bottom - bottom + 10, field.top - view.top - 10)
    if (dy > 0) surface.scrollTop += dy
  }))
}
