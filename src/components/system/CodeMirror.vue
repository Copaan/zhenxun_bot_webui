<template>
  <div class="palette-editor">
    <textarea ref="textarea" :value="value"></textarea>
  </div>
</template>

<script>
import CodeMirror from 'codemirror'
import 'codemirror/lib/codemirror.css'

// 导入常用语言模式
import 'codemirror/mode/javascript/javascript'
import 'codemirror/mode/python/python'
import 'codemirror/mode/htmlmixed/htmlmixed'
import 'codemirror/mode/css/css'
import 'codemirror/mode/markdown/markdown'
import 'codemirror/mode/shell/shell'
import 'codemirror/mode/sql/sql'
import 'codemirror/mode/yaml/yaml'

// 导入常用插件
import 'codemirror/addon/edit/matchbrackets'
import 'codemirror/addon/edit/closebrackets'
import 'codemirror/addon/comment/comment'
import 'codemirror/addon/fold/foldcode'
import 'codemirror/addon/fold/foldgutter'
import 'codemirror/addon/fold/brace-fold'
import 'codemirror/addon/fold/indent-fold'
import 'codemirror/addon/fold/comment-fold'
import 'codemirror/addon/lint/lint'
import 'codemirror/addon/hint/show-hint'
import 'codemirror/addon/hint/javascript-hint'
import 'codemirror/addon/selection/active-line'

export default {
  name: 'CodeMirrorEditor',
  props: {
    value: {
      type: String,
      default: '',
    },
    options: {
      type: Object,
      default: () => ({}),
    },
    readOnly: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      editor: null,
      defaultOptions: {
        mode: 'text',
        theme: 'palette',
        lineNumbers: true,
        lineWrapping: true,
        indentUnit: 2,
        tabSize: 2,
        matchBrackets: true,
        autoCloseBrackets: true,
        foldGutter: true,
        gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
        styleActiveLine: true,
        readOnly: this.readOnly,
        extraKeys: {
          'Ctrl-Enter': () => this.$emit('execute'),
          'Cmd-Enter': () => this.$emit('execute'),
          'Ctrl-/': 'toggleComment',
          'Cmd-/': 'toggleComment',
          'Ctrl-Space': 'autocomplete',
        },
      },
    }
  },
  watch: {
    value(newVal) {
      if (this.editor && newVal !== this.editor.getValue()) {
        this.editor.setValue(newVal)
      }
    },
    options: {
      deep: true,
      handler(newOptions) {
        if (this.editor) {
          Object.keys(newOptions).forEach((key) => {
            this.editor.setOption(key, newOptions[key])
          })
        }
      },
    },
    readOnly(newVal) {
      if (this.editor) {
        this.editor.setOption('readOnly', newVal)
      }
    },
  },
  mounted() {
    this.initializeEditor()
    this.resizeObserver = new ResizeObserver(() => this.refresh())
    this.resizeObserver.observe(this.$el)
  },
  beforeDestroy() {
    this.resizeObserver?.disconnect()
    if (this.editor) {
      this.editor.toTextArea()
      this.editor = null
    }
  },
  methods: {
    initializeEditor() {
      const mergedOptions = {
        ...this.defaultOptions,
        ...this.options,
        readOnly: this.readOnly,
      }

      this.editor = CodeMirror.fromTextArea(this.$refs.textarea, mergedOptions)
      this.editor.setValue(this.value)

      this.editor.on('change', () => {
        const content = this.editor.getValue()
        this.$emit('input', content)
        this.$emit('change', content)
      })

      this.editor.on('cursorActivity', () => {
        this.$emit('cursor-activity', this.editor.getCursor())
      })

      this.$emit('ready', this.editor)
    },

    formatJson() {
      try {
        const json = JSON.parse(this.editor.getValue())
        const formatted = JSON.stringify(json, null, 2)
        this.editor.setValue(formatted)
        this.$emit("formatted")
        return true
      } catch (e) {
        this.$emit("format-error", e)
        return false
      }
    },

    focus() {
      if (this.editor) {
        this.editor.focus()
      }
    },

    refresh() {
      if (this.editor) {
        this.editor.refresh()
      }
    },

    getCursor() {
      return this.editor ? this.editor.getCursor() : null
    },

    setCursor(pos) {
      if (this.editor) {
        this.editor.setCursor(pos)
      }
    },
  },
}
</script>

<style>
.palette-editor { min-width:0; height:100%; }
.palette-editor .CodeMirror {
  height:100%;
  color:var(--text-color);
  background:var(--palette-paper);
  font:14px/1.65 Consolas, "Cascadia Mono", monospace;
}
.palette-editor .CodeMirror-gutters { background:var(--bg-color); border-color:var(--border-color-light); }
.palette-editor .CodeMirror-linenumber, .palette-editor .cm-comment { color:var(--text-color-secondary); }
.palette-editor .CodeMirror-foldgutter { width:14px; }
.palette-editor .CodeMirror-cursor { border-color:var(--text-color); }
.palette-editor .CodeMirror-activeline-background { background:var(--palette-tint); }
.palette-editor .CodeMirror-selected { background:color-mix(in srgb, var(--sky) 35%, transparent); }
.palette-editor .CodeMirror :is(.cm-string,.cm-string-2,.cm-tag) { color:var(--success-color); }
.palette-editor .CodeMirror :is(.cm-keyword,.cm-atom,.cm-operator) { color:var(--primary-color); }
.palette-editor .CodeMirror :is(.cm-number,.cm-def,.cm-attribute) { color:var(--warning-color); }
.palette-editor .CodeMirror .CodeMirror-matchingbracket { color:var(--primary-color); text-decoration:underline; }
</style>
