/** 软键盘覆盖布局视口时，将下拉框放在输入框上下剩余空间较多的一侧。 */
function fitDropdown(menu, rect) {
  const view = window.visualViewport
  if (!rect || view?.scale !== 1 || window.innerHeight - view.height <= 100) {
    delete menu.dataset.anchorSide
    menu.style.removeProperty("--anchor-edge")
    menu.style.removeProperty("--menu-space")
    return
  }
  const above = rect.top - view.offsetTop
  const below = view.height + view.offsetTop - rect.bottom
  menu.dataset.anchorSide = above > below ? "above" : "below"
  menu.style.setProperty("--anchor-edge", (above > below ? rect.top : rect.bottom) + "px")
  menu.style.setProperty("--menu-space", Math.max(44, Math.max(above, below) - 12) + "px")
}

/** 仅在选择器展开期间跟踪锚点。折叠面板后，挂在 body 上的菜单不能单独保留。 */
function followAnchor(vm, key) {
  const anchor = vm.$el
  const initialWidth = document.documentElement.clientWidth
  let frame, menu
  const align = () => {
    frame = null
    if (!vm[key] || vm._isDestroyed) return
    const rect = anchor.getBoundingClientRect()
    if (document.documentElement.clientWidth !== initialWidth ||
        !rect.width || !rect.height || anchor.closest("[inert]") ||
        rect.right <= 0 || rect.bottom <= 0 || rect.left >= document.documentElement.clientWidth ||
        rect.top >= document.documentElement.clientHeight || getComputedStyle(anchor).visibility === "hidden") {
      vm.handleClose()
      return
    }
    const popper = key === "visible" ? vm.$refs.popper : vm
    popper?.updatePopper()
    if (key === "visible" && popper?.$el.parentElement === document.body) {
      menu = popper.$el
      fitDropdown(menu, rect)
    }
  }
  const schedule = event => {
    if (event?.type === "scroll" && event.target !== window.visualViewport && !event.target.contains?.(anchor)) return
    if (frame == null) frame = requestAnimationFrame(align)
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(anchor)
  window.addEventListener("resize", schedule)
  window.visualViewport?.addEventListener("resize", schedule)
  window.visualViewport?.addEventListener("scroll", schedule)
  document.addEventListener("scroll", schedule, true)
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    window.removeEventListener("resize", schedule)
    window.visualViewport?.removeEventListener("resize", schedule)
    window.visualViewport?.removeEventListener("scroll", schedule)
    document.removeEventListener("scroll", schedule, true)
    if (menu) fitDropdown(menu, null)
  }
}

export function installPickerLayout(Vue) {
  for (const name of ["ElSelect", "ElDatePicker", "ElTimePicker"]) {
    const key = name === "ElSelect" ? "visible" : "pickerVisible"
    const picker = Vue.component(name)
    Vue.component(name, picker.extend({
      mounted() {
        // 多选搜索使用独立的原生输入框，不会继承外层选择器的标签。
        if (name !== "ElSelect" || !this.multiple || !this.filterable) return
        const label = this.$attrs["aria-label"] || this.elFormItem?.label || this.placeholder
        if (label) this.$refs.input?.setAttribute("aria-label", label)
      },
      watch: {
        [key](open) {
          this._unfollowAnchor?.()
          this._unfollowAnchor = open ? followAnchor(this, key) : null
        },
      },
      beforeDestroy() { this._unfollowAnchor?.() },
    }))
  }
}
