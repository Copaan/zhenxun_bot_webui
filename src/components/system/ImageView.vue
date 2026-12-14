<template>
  <el-dialog
    :visible="true"
    :title="'图片预览：' + name"
    append-to-body
    class="image-viewer"
    custom-class="kawaii-image-dialog"
    width="min(1120px, 96vw)"
    top="4vh"
    @close="$emit('close')"
  >
    <div slot="title" class="file-heading">
      <strong class="file-name" :title="name">{{ name }}</strong>
      <button type="button" :aria-expanded="String(showPath)" @click="showPath = !showPath">路径</button>
    </div>
    <p v-if="showPath" tabindex="0" class="file-path">{{ fullPath }}</p>
    <div ref="viewer" class="image-display-container" :class="{ zoomed: scale != null }" tabindex="0" aria-label="图片预览区">
      <span v-if="loading" role="status">正在读取图片…</span>
      <img
        v-else-if="imageData" ref="image" class="displayed-image"
        :src="imageData" :alt="name" :style="imageStyle" :draggable="false"
        @load="naturalWidth = $event.target.naturalWidth"
        @error="imageData = null"
      >
      <div v-else role="status">图片加载失败 <el-button type="text" @click="getImage">重新加载</el-button></div>
    </div>
    <div v-if="naturalWidth" class="image-actions">
      <button type="button" :aria-pressed="String(scale == null)" @click="zoom(null)">适应</button>
      <button type="button" aria-label="缩小" @click="step(1 / 1.4)"><i class="el-icon-zoom-out" /></button>
      <button type="button" :aria-pressed="String(scale === 1)" @click="zoom(1)">原图</button>
      <button type="button" aria-label="放大" @click="step(1.4)"><i class="el-icon-zoom-in" /></button>
      <span v-if="scale" aria-live="polite">{{ Math.round(scale * 100) }}%</span>
    </div>
  </el-dialog>
</template>

<script>
export default {
  name: "ImageView",
  props: {
    name: { type: String, required: true },
    fullPath: { type: String, required: true },
  },
  data() {
    return { imageData: null, loading: true, scale: null, naturalWidth: 0, showPath: false }
  },
  computed: {
    imageStyle() {
      return this.scale ? { width: Math.round(this.naturalWidth * this.scale) + "px" } : {}
    },
  },
  mounted() {
    this.getImage()
  },
  methods: {
    async getImage() {
      this.loading = true
      try {
        const response = await this.getRequest(`${this.$root.prefix}/system/get_image`, { full_path: this.fullPath })
        if (!this._isDestroyed && response.suc && response.data) {
          this.imageData = "data:image/png;base64," + response.data.replace(/^base64:\/\//, "")
        }
      } catch {
        this.imageData = null
      } finally {
        this.loading = false
      }
    },
    zoom(scale) {
      this.scale = scale
      this.$nextTick(() => this.$refs.viewer?.scrollTo(0, 0))
    },
    step(ratio) {
      const box = this.$refs.viewer
      const scale = this.$refs.image.clientWidth / this.naturalWidth
      const x = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth
      const y = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight
      this.scale = Math.min(6, Math.max(0.01, scale * ratio))
      this.$nextTick(() => box.scrollTo(x * box.scrollWidth - box.clientWidth / 2, y * box.scrollHeight - box.clientHeight / 2))
    },
  },
}
</script>

<style scoped>
.image-viewer ::v-deep .el-dialog {
  height:min(92dvh,100%);
}
.image-viewer ::v-deep .el-dialog__header { padding:4px 52px 4px 14px; }
.image-viewer ::v-deep .el-dialog__headerbtn { top:4px; right:6px; width:44px; height:44px; }
.image-viewer ::v-deep .el-dialog__body { display:flex; flex-direction:column; min-height:0; flex:1; padding:8px 12px 4px; }
.file-heading,.image-actions { display:flex; align-items:center; gap:6px; }
.file-name { flex:1; min-width:0; text-overflow:ellipsis; white-space:nowrap; overflow:hidden; }
.file-path { margin-bottom:6px; max-height:24%; overflow:auto; color:var(--text-color-secondary); font-size:13px; overflow-wrap:anywhere; }
.image-display-container {
  display:flex; min-height:0; flex:1; overflow:auto; overscroll-behavior:contain;
  background:var(--bg-color); border-radius:12px;
}
.image-display-container > * { flex:none; margin:auto; }
.displayed-image { width:auto; height:auto; max-width:100%; max-height:100%; object-fit:contain; }
.zoomed .displayed-image { max-width:none; max-height:none; }
.image-actions { justify-content:center; font-size:13px; padding-top:4px; color:var(--text-color-secondary); }
.image-actions button,.file-heading button {
  flex:none; height:44px; min-width:44px; padding-inline:6px; border-radius:12px; font-size:14px; color:var(--text-color);
}
.image-actions i { font-size:19px; }
.image-actions button:is(:hover,[aria-pressed="true"]),.file-heading button { color:var(--primary-color); background:var(--palette-tint); }
</style>
