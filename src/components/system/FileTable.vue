<template>
  <div class="kawaii-file-manager" @click.capture="focusAction">
    <div class="file-toolbar">
      <nav class="breadcrumb" aria-label="目录路径">
        <template v-for="(path, i) in pathList">
          <i v-if="i" :key="'sep-' + i" class="el-icon-arrow-right" aria-hidden="true" />
          <button :key="i" type="button" :disabled="fileLoading || fileBusy || i === pathList.length - 1"
            :aria-current="i === pathList.length - 1 ? 'page' : null" @click="clickPath(i)">
            <i v-if="!i" class="el-icon-folder-opened" aria-hidden="true" />{{ i ? path : "根目录" }}
          </button>
        </template>
      </nav>
      <div class="action-buttons">
        <button v-if="currentPath" type="button" title="上级目录" aria-label="上级目录"
          :disabled="fileLoading || fileBusy" @click="navigateUp">
          <i class="el-icon-back" /><span class="optional-label">上级目录</span>
        </button>
        <button type="button" :disabled="fileLoading || fileBusy" @click="clickRootAddFile">
          <i class="el-icon-document-add" />新建文件
        </button>
        <button type="button" :disabled="fileLoading || fileBusy" @click="clickRootAddFolder">
          <i class="el-icon-folder-add" />新建文件夹
        </button>
        <button type="button" title="刷新" aria-label="刷新" :disabled="fileLoading || fileBusy" @click="refreshFiles">
          <i :class="fileLoading ? 'el-icon-loading' : 'el-icon-refresh'" /><span class="optional-label">刷新</span>
        </button>
      </div>
    </div>
    <el-alert v-if="fileError" :title="`无法读取目录：${failedPath || '根目录'}`" type="error" :closable="false" show-icon>
      {{ fileError }}
      <el-button size="small" :disabled="fileLoading || fileBusy" @click="loadFiles(failedPath)">重试</el-button>
    </el-alert>
    <div class="file-table-container">
      <el-table
        data-adaptive=""
        :cell-style="$tableLabel"
        :data="fileList"
        style="width: 100%"
        highlight-current-row
        @row-dblclick="openEntry"
        @selection-change="selectedCount = $event.length"
        class="kawaii-table"
      >
        <el-table-column type="selection" width="54" class-name="file-select" label="选择" />
        <el-table-column prop="name" label="名称" class-name="file-title" min-width="200">
          <template slot-scope="scope">
            <button type="button" class="file-name" :disabled="fileLoading || fileBusy"
              :title="scope.row.is_file ? scope.row.is_image ? '查看图片' : '编辑文件' : '打开文件夹'"
              @click.stop="openEntry(scope.row)" @dblclick.stop>
              <svg-icon :iconClass="getIconClass(scope.row)" size="1em" />
              <span>{{ scope.row.name }}</span>
            </button>
          </template>
        </el-table-column>

        <el-table-column prop="mtime" label="修改时间" class-name="file-time" min-width="180">
          <template slot-scope="scope">
            <span title="修改时间">{{
              formatDate(scope.row.mtime)
            }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="size" class-name="file-size" label="大小" min-width="120">
          <template slot-scope="scope">
            <span title="文件大小">{{
              scope.row.is_file ? formatBytes(scope.row.size) : "-"
            }}</span>
          </template>
        </el-table-column>

        <el-table-column label="操作" class-name="file-actions" min-width="174" align="right">
          <template slot-scope="scope">
            <div class="entry-actions" @dblclick.stop>
              <el-button v-if="scope.row.is_file" type="text" :disabled="fileLoading || fileBusy"
                :title="scope.row.is_image ? '查看' : '编辑'" :aria-label="scope.row.is_image ? '查看' : '编辑'"
                :icon="scope.row.is_image ? 'el-icon-view' : 'el-icon-edit'" @click.stop="openEntry(scope.row)" />
              <el-button type="text" title="重命名" aria-label="重命名"
                :disabled="fileLoading || fileBusy" @click.stop="showRenameDialog(scope.row)">
                <palette-icon name="rename" :size="19" />
              </el-button>
              <el-button type="text" title="删除" aria-label="删除" icon="el-icon-delete"
                :disabled="fileLoading || fileBusy" @click.stop="showDeleteDialog(scope.row)" />
            </div>
          </template>
        </el-table-column>

        <div slot="empty" class="empty-state" role="status">
          <template v-if="!fileError && !fileLoading">
            <i class="el-icon-folder-opened" aria-hidden="true" />
            <p>当前目录为空</p>
          </template>
        </div>
      </el-table>
    </div>
    <div v-if="fileList.length" class="file-count" aria-live="polite">
      共 {{ fileList.length }} 项<template v-if="selectedCount">，已选 {{ selectedCount }} 项</template>
    </div>

    <NeonDialog
      :visible.sync="showCreateDialog"
      :title="createType === 'file' ? '新建文件' : '新建文件夹'"
      :icon-class="createType === 'file' ? 'add-file1' : 'add-folder1'"
      @confirm="confirmCreate"
      :confirm-loading="fileBusy"
      :confirm-disabled="fileBusy"
    >
      <el-input
        data-initial-focus
        :label="createType === 'file' ? '文件名称' : '文件夹名称'"
        v-model="newItemName"
        class="fm-input"
        :placeholder="
          createType === 'file' ? '输入文件名称...' : '输入文件夹名称...'
        "
      />
    </NeonDialog>

    <NeonDialog
      :visible.sync="showRenameDialogFlag"
      :title="renameType === 'file' ? '重命名文件' : '重命名文件夹'"
      icon-class="rename1"
      @confirm="confirmRename"
      :confirm-loading="fileBusy"
      :confirm-disabled="fileBusy"
    >
      <el-input
        data-initial-focus
        label="新名称"
        v-model="renameValue"
        class="fm-input"
        :placeholder="
          renameType === 'file'
            ? '输入新文件名'
            : '输入新文件夹名'
        "
      />
    </NeonDialog>

    <!-- 删除确认对话框 -->
    <NeonDialog
      :visible.sync="showDeleteDialogFlag"
      title="确认删除"
      type="danger"
      icon-class="warning"
      confirm-text="删除"
      @confirm="confirmDelete"
      :confirm-loading="fileBusy"
      :confirm-disabled="fileBusy"
    >
      <p>
        确定要永久删除{{ itemToDelete.is_file ? "文件" : "文件夹" }}
        <strong>{{ itemToDelete.name }}</strong>
        吗？<template v-if="!itemToDelete.is_file">文件夹内的全部内容都会被删除。</template>
      </p>
    </NeonDialog>

    <!-- 文件编辑器 -->
    <edit-file
      v-if="editVisible"
      @close="editVisible = false"
      :title="currentFile.name"
      :filePath="currentFile.full_path"
      :readOnly="currentFile.is_image"
      :icon="getIconClass(currentFile)"
      :language="iconMap[currentFile.name.split('.').pop().toLowerCase()]"
    />
    <image-view
      v-if="viewVisible && currentFile.is_image"
      :name="currentFile.name"
      :fullPath="currentFile.full_path"
      @close="viewVisible = false"
    />
  </div>
</template>

<script>
import SvgIcon from "../SvgIcon/SvgIcon.vue"
import EditFile from "./EditFile.vue"
import ImageView from "./ImageView.vue"
import NeonDialog from "@/components/ui/NeonDialog.vue"
import { apiErrorDetail } from "@/utils/api-error"
import { formatBytes } from "@/utils/utils"
import { focusAction } from "@/utils/panel-focus"
export default {
  components: {
    SvgIcon,
    EditFile,
    NeonDialog,
    ImageView,
  },
  name: "FileManager",
  data() {
    return {
      pathList: ["/"],
      currentPath: "",
      fileList: [],
      selectedCount: 0,
      vscodeIcons: [],
      showCreateDialog: false,
      createType: "file",
      renameType: "file",
      newItemName: "",
      showRenameDialogFlag: false,
      renameValue: "",
      itemToRename: {},
      showDeleteDialogFlag: false,
      itemToDelete: {},
      editVisible: false,
      viewVisible: false,
      currentFile: {},
      failedPath: "", fileError: "",
      fileLoading: false,
      fileBusy: false,
      iconMap: {
        folder: "folder",
        image: "image",
        pdf: "pdf",
        zip: "zip",
        txt: "text",
        md: "markdown",
        json: "json",
        yml: "yaml",
        yaml: "yaml",
        js: "javascript",
        ts: "typescript",
        py: "python",
        java: "java",
        c: "c",
        cpp: "cpp",
        h: "h",
        html: "html",
        css: "css",
        scss: "scss",
        vue: "vue",
        sh: "shell",
        default: "file",
      },
    }
  },
  mounted() {
    this.loadFiles()
    this.loadIcons()
  },
  methods: {
    focusAction,
    formatBytes,
    async loadFiles(path) {
      if (this.fileLoading) return
      const target = path === undefined ? this.currentPath : path
      this.fileLoading = true
      const loading = this.getLoading(".file-table-container")
      try {
        const resp = await this.getRequest(
          `${this.$root.prefix}/system/get_dir_list`,
          { path: target },
          { suppressErrorToast: true }
        )

        if (!resp.suc || resp.warning) throw new Error(resp.warning || resp.info)
        this.fileList = resp.data.map((item) => ({
          ...item,
          full_path: item.parent ? `${item.parent}/${item.name}` : item.name,
        }))
        this.currentPath = target
        this.updateBreadcrumb(target)
        this.fileError = ""
      } catch (error) {
        this.failedPath = target
        this.fileError = apiErrorDetail(error, "文件列表加载失败")
      } finally {
        this.fileLoading = false
        loading.close()
      }
    },

    refreshFiles() {
      this.loadFiles()
    },

    updateBreadcrumb(path) {
      if (path === "") {
        this.pathList = ["/"]
        return
      }
      this.pathList = ["/", ...path.split("/").filter((p) => p)]
    },

    clickPath(index) {
      if (index === 0) {
        this.loadFiles("")
      } else {
        const path = this.pathList.slice(1, index + 1).join("/")
        this.loadFiles(path)
      }
    },

    navigateUp() {
      if (this.currentPath === "") return
      const parts = this.currentPath.split("/")
      parts.pop()
      this.loadFiles(parts.join("/"))
    },

    openEntry(row) {
      if (this.fileLoading || this.fileBusy) return
      if (row.is_file) {
        row.is_image ? this.viewImage(row) : this.editFile(row)
      } else {
        this.loadFiles(row.full_path)
      }
    },

    editFile(item) {
      this.currentFile = item
      this.editVisible = true
    },

    viewImage(item) {
      this.currentFile = item
      this.viewVisible = true
    },

    clickRootAddFile() {
      this.createType = "file"
      this.newItemName = ""
      this.showCreateDialog = true
    },

    clickRootAddFolder() {
      this.createType = "folder"
      this.newItemName = ""
      this.showCreateDialog = true
    },

    async confirmCreate() {
      if (this.fileBusy) return
      if (!this.newItemName.trim()) {
        this.$message.warning("请输入名称")
        return
      }

      this.fileBusy = true
      try {
        const endpoint = this.createType === "file" ? "add_file" : "add_folder"
        const resp = await this.postRequest(
          `${this.$root.prefix}/system/${endpoint}`,
          {
            parent: this.currentPath,
            name: this.newItemName,
          }
        )

        if (resp.warning) {
          this.$message.warning(resp.warning)
        } else if (resp.suc) {
          this.$message.success(resp.info)
          this.loadFiles()
          this.showCreateDialog = false
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        this.$message.error("操作失败")
        console.error(error)
      } finally {
        this.fileBusy = false
      }
    },


    showRenameDialog(item) {
      this.renameType = item.is_file ? "file" : "folder"
      this.itemToRename = item
      this.renameValue = item.name
      this.showRenameDialogFlag = true
    },

    async confirmRename() {
      if (this.fileBusy) return
      if (!this.renameValue.trim()) {
        this.$message.warning("请输入新名称")
        return
      }

      this.fileBusy = true
      try {
        const endpoint = this.itemToRename.is_file
          ? "rename_file"
          : "rename_folder"
        const resp = await this.postRequest(
          `${this.$root.prefix}/system/${endpoint}`,
          {
            parent: this.itemToRename.parent,
            old_name: this.itemToRename.name,
            name: this.renameValue,
          }
        )

        if (resp.warning) {
          this.$message.warning(resp.warning)
        } else if (resp.suc) {
          this.$message.success(resp.info)
          this.loadFiles()
          this.showRenameDialogFlag = false
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        this.$message.error("重命名失败")
        console.error(error)
      } finally {
        this.fileBusy = false
      }
    },


    showDeleteDialog(item) {
      this.itemToDelete = item
      this.showDeleteDialogFlag = true
    },

    async confirmDelete() {
      if (this.fileBusy) return
      this.fileBusy = true
      try {
        const endpoint = this.itemToDelete.is_file
          ? "delete_file"
          : "delete_folder"
        const resp = await this.postRequest(
          `${this.$root.prefix}/system/${endpoint}`,
          {
            full_path: this.itemToDelete.full_path,
          }
        )

        if (resp.warning) {
          this.$message.warning(resp.warning)
        } else if (resp.suc) {
          this.$message.success(resp.info)
          this.loadFiles()
          this.showDeleteDialogFlag = false
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        this.$message.error("删除失败")
        console.error(error)
      } finally {
        this.fileBusy = false
      }
    },


    loadIcons() {
      const req = require.context(
        "@/assets/icons/svg/vscode-icons",
        false,
        /\.svg$/
      )
      const requireAll = (requireContext) => {
        requireContext.keys().forEach(requireContext)
        return requireContext.keys()
      }
      const re = /\.\/(.*)\.svg/
      this.vscodeIcons = requireAll(req).map((i) => i.match(re)[1])
    },

    getIconClass(item) {
      if (item.is_file) {
        const ext = item.name.split(".").pop().toLowerCase()
        const iconType = this.iconMap[ext] || this.iconMap.default

        return this.vscodeIcons.includes(`file_type_${iconType}`)
          ? `file_type_${iconType}`
          : "default_file"
      } else {
        if (this.vscodeIcons.includes(`folder_type_${item.name}`)) {
          return `folder_type_${item.name}`
        }
        return "default_folder"
      }
    },

    formatDate(timestamp) {
      if (!timestamp) return "-"
      return new Date(timestamp * 1000).toLocaleString()
    },

  },
}
</script>

<style scoped>
.kawaii-file-manager { container:files / inline-size; min-width:0; }
.file-toolbar,.breadcrumb,.action-buttons,.file-toolbar button,.file-name,.entry-actions {
  display:flex; align-items:center; gap:6px;
}
.file-toolbar { flex-wrap:wrap; justify-content:space-between; gap:8px 16px; margin-bottom:12px; }
.file-toolbar button { min-height:38px; font-size:14px; border-radius:11px; justify-content:center; }
.file-toolbar button:disabled:not([aria-current]) { opacity:.6; }
.breadcrumb { flex:1 1 200px; min-width:0; flex-wrap:wrap; gap:2px; color:var(--text-color-secondary); }
.breadcrumb button { min-width:0; padding:4px; color:inherit; overflow-wrap:anywhere; text-align:left; }
.breadcrumb [aria-current],.breadcrumb button:enabled:hover { color:var(--primary-color); font-weight:650; }
.breadcrumb > i { font-size:12px; }
.action-buttons { flex-wrap:wrap; }
.action-buttons button { padding:6px 12px; background:var(--palette-tint); color:var(--primary-color); }
.action-buttons button[aria-label] { color:var(--text-color); background:var(--palette-paper); border:1px solid var(--border-color-light); }
.action-buttons button:enabled:hover { box-shadow:inset 0 0 0 1px currentColor; }
.file-toolbar button i,.entry-actions .el-button { font-size:17px; }
.file-count { margin-top:8px; text-align:right; font-size:13px; color:var(--text-color-secondary); }
.empty-state { padding:24px 0; text-align:center; line-height:1.5; color:var(--text-color-secondary); }
.empty-state i { font-size:32px; color:var(--info-color); }
.file-table-container { max-height:max(260px, calc(100dvh - 270px)); overflow:auto; background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:var(--palette-radius); }
.file-table-container ::v-deep .el-table__header-wrapper { position:sticky; top:0; z-index:2; }
.entry-actions { justify-content:flex-end; gap:0; }
.file-table-container ::v-deep td.file-actions .entry-actions .el-button {
  display:inline-flex; justify-content:center; align-items:center; margin:0; width:40px; height:38px; padding:0;
}
.entry-actions .el-button[title="重命名"]:enabled { color:var(--info-color); }
.entry-actions .el-button[title="删除"]:enabled { color:var(--danger-color); }
.entry-actions .el-button:enabled:hover { background:var(--bg-color-hover); }
.file-name { text-align:left; color:var(--text-color); min-width:0; max-width:100%; overflow-wrap:anywhere; white-space:normal; }
.file-name span { min-width:0; }
.file-name svg { flex:none; font-size:22px; margin:0; }
.file-name:hover, .file-name:focus-visible { color:var(--primary-color); text-decoration:underline; }
@container files (max-width:620px) {
  .file-toolbar { gap:4px; }
  .breadcrumb,.action-buttons { flex-basis:100%; }
  .action-buttons button { flex:1; padding-inline:4px; min-height:44px; gap:4px; }
  .action-buttons button[aria-label] { flex:0 0 44px; }
  .action-buttons .optional-label { display:none; }
}
@container files (max-width:356px) {
  .file-name { gap:4px; }
  .file-name svg { font-size:17px; }
  .file-table-container ::v-deep tr.el-table__row { padding-right:0; }
  .action-buttons { gap:4px; }
  .action-buttons button { font-size:13px; }
  .action-buttons button:not([aria-label]) i { display:none; }
}
@container workspace (max-width:760px) {
  .file-table-container { max-height:none; }
}
@container fields (max-width:940px) {
  .file-table-container ::v-deep .el-table__header-wrapper {
    position:static; width:100%; height:auto; clip-path:none;
  }
  .file-table-container ::v-deep .el-table__header { width:100% !important; }
  .file-table-container ::v-deep th:not(:first-child) { display:none; }
  .file-table-container ::v-deep th:first-child .cell { width:auto; display:flex; align-items:center; }
  .file-table-container ::v-deep th:first-child .el-checkbox {
    display:inline-flex; align-items:center; min-height:44px; gap:8px; color:var(--text-color-secondary);
  }
  .file-table-container ::v-deep th:first-child .el-checkbox:after { content:"全选"; }
  .file-table-container ::v-deep th:first-child { padding-block:0; }
  .file-table-container ::v-deep .el-table__row {
    grid-template-columns:44px minmax(0,1fr) 58px 74px;
    align-items:center;
    gap:0;
    padding:4px 6px 8px 0;
  }
  .file-table-container ::v-deep td.el-table__cell { align-items:center; gap:0; padding:0; }
  .file-table-container ::v-deep td:before { display:none; }
  .file-table-container ::v-deep .file-select .cell { text-align:center; }
  .file-table-container ::v-deep .file-title { grid-column:2; }
  .file-table-container ::v-deep .file-time { grid-column:2/4; }
  .file-table-container ::v-deep .file-size .cell { text-align:right; padding-right:8px; }
  .file-table-container ::v-deep :is(.file-time,.file-size) .cell { color:var(--text-color-secondary); font-size:12px; line-height:1.4; }
  .file-table-container ::v-deep td.file-actions:last-child { grid-column:3/5; grid-row:1; }
}
@container fields (min-width:496px) and (max-width:940px) {
  .file-table-container ::v-deep .el-table__row { grid-template-columns:44px minmax(0,1fr) auto 144px; }
  .file-table-container ::v-deep .file-select { grid-row:1/3; }
  .file-table-container ::v-deep .file-title { grid-column:2/4; }
  .file-table-container ::v-deep .file-time { grid-column:2; }
  .file-table-container ::v-deep td.file-actions:last-child { grid-column:4; grid-row:1/3; }
}
@media (pointer:coarse), (max-width:699px) {
  .file-name, .file-toolbar button, .file-table-container ::v-deep .entry-actions .el-button { min-height:44px; min-width:44px; }
  .file-table-container ::v-deep .el-checkbox { display:inline-flex; align-items:center; justify-content:center; min-height:44px; min-width:44px; }
  .file-table-container ::v-deep th.file-select { padding-block:0; }
}
</style>
