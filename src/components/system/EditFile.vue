<template>
  <el-dialog
    :visible.sync="innerVisible"
    :title="title"
    width="min(1100px, 95vw)"
    top="4vh"
    append-to-body
    @opened="$refs.editor.refresh()"
    custom-class="palette-file-dialog"
    :before-close="confirmClose"
    @closed="handleClosed"
  >
    <div class="file-editor">
      <!-- 文件信息展示 -->
      <div v-if="showFilePath && filePath !== title" class="file-info-banner">
        <div class="file-path-display flex justify-center">
          <svg-icon
            :iconClass="icon"
            v-if="icon"
            style="margin-top: 3px; margin-right: 5px"
          />
          {{ filePath }}
        </div>
      </div>

      <!-- 编辑器工具栏 -->
      <div v-if="!readOnly" class="editor-toolbar">
        <el-button type="primary" icon="el-icon-document-checked" @click="handleSave">保存</el-button>
        <el-button type="danger" plain icon="el-icon-delete" @click="handleClear">清空</el-button>
        <el-button v-if="language === 'json'" icon="el-icon-s-operation" @click="handleFormat">格式化</el-button>
      </div>

      <!-- 代码编辑器 -->
      <div class="code-editor-wrapper">
        <code-mirror
          ref="editor"
          v-model="editorContent"
          :options="editorOptions"
          :read-only="readOnly"
          @ready="onEditorReady"
          class="scrollable-editor"
        />
      </div>

      <!-- 状态栏 -->
      <div class="editor-status-bar">
        <div class="status-item">
          <span class="status-text">{{ languageDisplay }}</span>
        </div>
        <div class="status-item">
          <span class="status-text"
            >行 {{ cursorLine }}, 列 {{ cursorCol }}</span
          >
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script>
import CodeMirror from "./CodeMirror.vue"
import SvgIcon from "../SvgIcon/SvgIcon.vue"
import CuteButton from "../ui/CuteButton.vue"
import { clearDirtyState, setDirtyState } from "@/utils/dirty-state"
import "codemirror/addon/scroll/simplescrollbars"
import "codemirror/addon/scroll/simplescrollbars.css"

export default {
  name: "CodeEditor",
  components: {
    CodeMirror,
    SvgIcon,
  },
  props: {
    title: {
      type: String,
      default: "代码编辑器",
    },
    filePath: {
      type: String,
      default: "",
    },
    language: {
      type: String,
      default: "text",
    },
    readOnly: {
      type: Boolean,
      default: false,
    },
    showFilePath: {
      type: Boolean,
      default: true,
    },
    icon: {
      type: String,
      default: "",
    },
  },
  data() {
    return {
      editorContent: "",
      initialContent: "",
      dirtySource: `system-file-${this._uid}`,
      innerVisible: true,
      cursorLine: 1,
      cursorCol: 1,
      editorOptions: {
        mode: this.getModeFromLanguage(this.language),
        theme: "palette",
        lineNumbers: true,
        lineWrapping: true,
        indentUnit: 2,
        tabSize: 2,
        extraKeys: {
          "Ctrl-S": this.handleSave,
          "Cmd-S": this.handleSave,
          "Ctrl-Enter": this.handleExecute,
          "Cmd-Enter": this.handleExecute,
        },
      },
    }
  },
  computed: {
    languageDisplay() {
      const langMap = {
        text: "纯文本",
        json: "JSON",
        javascript: "JavaScript",
        python: "Python",
        html: "HTML",
        css: "CSS",
        markdown: "Markdown",
        sql: "SQL",
        yaml: "YAML",
        shell: "Shell",
      }
      return langMap[this.language.toLowerCase()] || this.language
    },
  },
  watch: {
    editorContent(value) {
      setDirtyState(
        this.dirtySource,
        !this.readOnly && value !== this.initialContent
      )
    },
    language(newLang) {
      this.editorOptions.mode = this.getModeFromLanguage(newLang)
      if (this.$refs.editor) {
        this.$refs.editor.refresh()
      }
    },
  },
  mounted() {
    this.loadFileContent()
  },
  beforeDestroy() {
    clearDirtyState(this.dirtySource)
  },
  methods: {
    validateContent() {
      if (this.language !== "json") return true
      try {
        JSON.parse(this.editorContent)
        return true
      } catch (error) {
        this.$message.error(`JSON语法错误：${error.message}`)
        return false
      }
    },
    handleSave() {
      if (this.readOnly || !this.validateContent()) return
      const loading = this.getLoading(".palette-file-dialog")
      this.postRequest(`${this.$root.prefix}/system/save_file`, {
        full_path: this.filePath,
        content: this.editorContent,
      }).then((resp) => {
        if (resp.warning) {
          this.$message.warning(resp.warning)
        } else if (resp.suc) {
          this.initialContent = this.editorContent
          clearDirtyState(this.dirtySource)
          this.$message.success(resp.info)
        } else {
          this.$message.error(resp.info)
        }
      }).finally(() => loading.close())
    },
    loadFileContent() {
      const loading = this.getLoading(".palette-file-dialog")

      this.getRequest(`${this.$root.prefix}/system/read_file`, {
        full_path: this.filePath,
      }).then((resp) => {
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.editorContent = resp.data
            this.initialContent = resp.data
            clearDirtyState(this.dirtySource)
          }
        } else {
          this.$message.error(resp.info)
        }
        loading.close()
      })
    },
    getModeFromLanguage(lang) {
      const modeMap = {
        json: "application/json",
        javascript: "javascript",
        python: "python",
        html: "htmlmixed",
        css: "css",
        markdown: "markdown",
        sql: "sql",
        yaml: "yaml",
        shell: "shell",
      }
      return modeMap[lang.toLowerCase()] || "text"
    },

    onEditorReady(editor) {
      editor.on("cursorActivity", () => {
        const cursor = editor.getCursor()
        this.cursorLine = cursor.line + 1
        this.cursorCol = cursor.ch + 1
      })

      editor.setOption("extraKeys", {
        ...editor.getOption("extraKeys"),
        "Ctrl-Alt-L": this.handleFormat,
        "Cmd-Alt-L": this.handleFormat,
      })
    },

    async handleClear() {
      const result = await this.$confirmAction({
        title: "清空确认",
        message: `确定要清空文件内容吗?`,
        cancelButtonText: "取消",
        confirmButtonText: "清空内容",
      })
      if (result) {
        this.editorContent = ""
        this.$nextTick(() => {
          this.$refs.editor.focus()
        })
        this.$message.success("内容已清空！")
      }
    },

    handleFormat() {
      if (this.readOnly) return
      if (this.language === "json") {
        if (this.$refs.editor.formatJson()) {
          this.$message.success("JSON格式化完成！")
        } else {
          this.$message.error("JSON语法错误，无法格式化。")
        }
      } else {
        this.$message.info("当前文件类型不支持格式化")
      }
    },

    handleExecute() {
      this.$emit("execute", this.editorContent)
    },

    confirmClose(done) {
      if (this.readOnly || this.editorContent === this.initialContent) {
        done()
        return
      }
      this.$confirm("文件内容尚未保存，确定放弃修改吗？", "关闭编辑器", {
        confirmButtonText: "放弃修改",
        cancelButtonText: "继续编辑",
        type: "warning",
      })
        .then(() => {
          clearDirtyState(this.dirtySource)
          done()
        })
        .catch(() => {})
    },

    handleClosed() {
      clearDirtyState(this.dirtySource)
      this.$emit("update:visible", false)
      this.$emit("close")
    },

    focus() {
      if (this.$refs.editor) {
        this.$refs.editor.focus()
      }
    },
  },
}
</script>

<style>
.palette-file-dialog .el-dialog__body { padding:12px 18px 16px; }
.palette-file-dialog .file-path-display { justify-content:flex-start; color:var(--text-color-secondary); overflow-wrap:anywhere; }
.palette-file-dialog .editor-toolbar { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px; }
.palette-file-dialog .editor-toolbar .el-button { margin:0; }
.palette-file-dialog .code-editor-wrapper { height:clamp(160px, 68dvh, 900px); border:1px solid var(--border-color); border-radius:12px; overflow:hidden; }
.palette-file-dialog .editor-status-bar { display:flex; justify-content:space-between; font-size:12px; color:var(--text-color-secondary); padding:10px 4px 0; }
@media(max-width:700px), (max-height:600px) {
  .palette-file-dialog .code-editor-wrapper { height:max(160px, calc(90dvh - 200px)); }
  .palette-file-dialog .editor-toolbar .el-button { padding:8px; min-height:44px; }
}
</style>
