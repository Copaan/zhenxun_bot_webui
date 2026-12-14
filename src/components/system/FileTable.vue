<template>
  <div
    class="kawaii-file-manager"
    @click.capture="focusAction"
    :style="{ backgroundColor: 'var(--bg-color)' }"
  >
    <!-- 面包屑导航 -->
    <div
      class="breadcrumb rounded-xl p-3 mb-4 shadow"
      :style="{
        backgroundColor: 'var(--bg-color-secondary)',
        border: '1px solid var(--border-color)',
      }"
    >
      <el-breadcrumb separator="/">
        <el-breadcrumb-item
          v-for="(path, i) in pathList"
          :key="i"
          @click.native="clickPath(i)"
          class="cursor-pointer"
          :style="{ color: 'var(--text-color)' }"
        >
          {{ path || "首页" }}
        </el-breadcrumb-item>
      </el-breadcrumb>
    </div>

    <!-- 操作按钮 -->
    <div class="action-buttons mb-4 flex flex-wrap gap-2">
      <el-button v-if="currentPath" size="small" :disabled="fileLoading || fileBusy" icon="el-icon-top" @click="navigateUp">上级目录</el-button>
      <CuteButton
        size="sm"
        type="primary"
        solid
        :disabled="fileLoading || fileBusy"
        @click="clickRootAddFile"
        icon="add-file"
        :iconColor="'var(--button-icon-color-primary)'"
      >
        新建文件
      </CuteButton>
      <CuteButton
        size="sm"
        type="primary"
        solid
        :disabled="fileLoading || fileBusy"
        @click="clickRootAddFolder"
        icon="add-folder"
        :iconColor="'var(--button-icon-color-primary)'"
      >
        新建文件夹
      </CuteButton>
      <CuteButton
        size="sm"
        type="info"
        solid
        :loading="fileLoading"
        :disabled="fileBusy"
        @click="refreshFiles"
        icon="refresh"
        :iconColor="'var(--button-icon-color-info)'"
      >
        刷新
      </CuteButton>
    </div>

    <!-- 文件表格 -->
    <div
      class="file-table-container rounded-xl shadow"
      :style="{
        backgroundColor: 'var(--bg-color-secondary)',
        border: '1px solid var(--border-color)',
      }"
    >
      <el-table
        data-adaptive=""
        :cell-style="$tableLabel"
        :data="fileList"
        style="width: 100%"
        highlight-current-row
        @row-dblclick="openEntry"
        class="kawaii-table"
      >
        <el-table-column type="selection" width="64" class-name="file-select" label="选择" />
        <el-table-column prop="name" label="名称" class-name="file-title" min-width="200">
          <template slot-scope="scope">
            <div class="flex items-center">
              <svg-icon
                :iconClass="getIconClass(scope.row)"
                class="mr-2 text-xl"
                :style="{ color: 'var(--text-color)' }"
              ></svg-icon>
              <button type="button" class="file-name" @click.stop="openEntry(scope.row)" @dblclick.stop>
                {{ scope.row.name }}
              </button>
            </div>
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

        <el-table-column label="操作" class-name="file-actions" min-width="182" align="center">
          <template slot-scope="scope">
            <el-button
              v-if="scope.row.is_file && !scope.row.is_image"
              @click.stop="editFile(scope.row)"
              :disabled="fileLoading || fileBusy"
              type="text"
              icon="el-icon-edit"
              :style="{ color: 'var(--primary-color)' }"
              title="编辑"
            ></el-button>
            <el-button
              v-if="scope.row.is_file && scope.row.is_image"
              @click.stop="viewImage(scope.row)"
              :disabled="fileLoading || fileBusy"
              type="text"
              icon="el-icon-view"
              :style="{ color: 'var(--success-color)' }"
              title="查看"
            ></el-button>
            <el-button
              @click.stop="showRenameDialog(scope.row)"
              :disabled="fileLoading || fileBusy"
              type="text"
              icon="el-icon-edit-outline"
              :style="{ color: 'var(--info-color)' }"
              title="重命名"
            ></el-button>
            <el-button
              @click.stop="showDeleteDialog(scope.row)"
              :disabled="fileLoading || fileBusy"
              type="text"
              icon="el-icon-delete"
              :style="{ color: 'var(--danger-color)' }"
              title="删除"
            ></el-button>
          </template>
        </el-table-column>

        <!-- 空状态 -->
        <div slot="empty" class="empty-state">
          <i
            class="icon-empty-folder text-5xl mb-4"
            :style="{ color: 'var(--text-color-disabled)' }"
          ></i>
          <p :style="{ color: 'var(--text-color-secondary)' }">
            当前目录为空
          </p>
        </div>
      </el-table>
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
import CuteButton from "@/components/ui/CuteButton.vue"
import { formatBytes } from "@/utils/utils"
import { focusAction } from "@/utils/panel-focus"
export default {
  components: {
    SvgIcon,
    EditFile,
    NeonDialog,
    CuteButton,
    ImageView,
  },
  name: "FileManager",
  data() {
    return {
      pathList: ["/"],
      currentPath: "",
      fileList: [],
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
          { path: target }
        )

        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.fileList = resp.data.map((item) => ({
              ...item,
              full_path: item.parent
                ? `${item.parent}/${item.name}`
                : item.name,
            }))
            this.currentPath = target
            this.updateBreadcrumb(target)
          }
        } else {
          this.$message.error(resp.info)
        }
      } catch (error) {
        this.$message.error("加载文件列表失败")
        console.error(error)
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
/* 可爱风格样式 */
.kawaii-file-manager {
  padding: 1rem;
  min-width:0;
}

/* 表格样式 */
.kawaii-table {
  --el-table-header-background-color: var(--bg-color-hover);
  --el-table-border-color: var(--border-color);
}

.kawaii-table::before {
  background-color: var(--border-color-light);
}

/* 面包屑导航样式 */
.el-breadcrumb__item:last-child .el-breadcrumb__inner {
  color: var(--primary-color);
}

.el-breadcrumb__item:hover .el-breadcrumb__inner {
  color: var(--primary-color-light);
}

/* 滚动条样式 */
.el-table__body-wrapper::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.el-table__body-wrapper::-webkit-scrollbar-thumb {
  background-color: var(--border-color);
  border-radius: 4px;
}

.el-table__body-wrapper::-webkit-scrollbar-track {
  background-color: var(--bg-color-hover);
  border-radius: 4px;
}

/* 空状态样式 */
.empty-state {
  padding: 40px 0;
  text-align: center;
}

.file-table-container { max-height:max(260px, calc(100dvh - 310px)); overflow:auto; }
.file-table-container ::v-deep .el-table__header-wrapper { position:sticky; top:0; z-index:2; }
@container workspace (max-width:760px) {
  .kawaii-file-manager { padding:0; }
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
    grid-template-columns:44px minmax(0,1fr) auto;
    align-items:center;
    gap:2px 8px;
    padding:8px;
  }
  .file-table-container ::v-deep td.el-table__cell { align-items:center; gap:0; padding:0; }
  .file-table-container ::v-deep td:before { display:none; }
  .file-table-container ::v-deep .file-title { grid-column:2/-1; }
  .file-table-container ::v-deep .file-time { grid-column:1/3; }
  .file-table-container ::v-deep :is(.file-time,.file-size) .cell { color:var(--text-color-secondary); font-size:12px; }
  .file-table-container ::v-deep .file-actions .cell { text-align:right; }
}
@container fields (min-width:560px) and (max-width:940px) {
  .file-table-container ::v-deep .el-table__row { grid-template-columns:44px minmax(0,1fr) auto 164px; }
  .file-table-container ::v-deep .file-select { grid-row:1/3; }
  .file-table-container ::v-deep .file-title { grid-column:2/4; }
  .file-table-container ::v-deep .file-time { grid-column:2; }
  .file-table-container ::v-deep td.file-actions:last-child { grid-column:4; grid-row:1/3; }
}
.file-name { text-align:left; min-width:0; overflow-wrap:anywhere; white-space:normal; }
.file-name:hover, .file-name:focus-visible { color:var(--primary-color); text-decoration:underline; }
@media (pointer:coarse), (max-width:699px) {
  .file-name, .action-buttons > button, .file-table-container ::v-deep .el-button { min-height:44px; min-width:44px; }
  .file-table-container ::v-deep .el-checkbox { display:inline-flex; align-items:center; justify-content:center; min-height:44px; min-width:44px; }
  .file-table-container ::v-deep th.file-select { padding-block:0; }
}
</style>
