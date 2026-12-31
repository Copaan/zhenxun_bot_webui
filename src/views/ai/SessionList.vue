<template>
  <div class="session-list">
    <el-table class="record-details" data-adaptive="sessions" :data="rows" :cell-style="$tableLabel" size="small" empty-text="暂无会话">
      <el-table-column class-name="record-title" label="对话" min-width="168">
        <template #default="{ row }">
          <strong>{{ row.name || "历史对话" }}</strong>
          <el-tag v-if="row.active" size="mini" type="success">当前</el-tag>
          <el-tag v-if="row.archived" size="mini" type="info">已归档</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="场景" min-width="170">
        <template #default="{ row }">
          <div>{{ scope(row) }}</div>
          <small v-if="row.shared">全实例 · 超管 / WebUI</small>
          <small v-else-if="row.bot_id">Bot {{ row.bot_id }}</small>
        </template>
      </el-table-column>
      <el-table-column v-if="rows.some(row => row.dsh)" label="DSH 远端" min-width="145">
        <template #default="{ row }">
          <code v-if="row.dsh && row.dsh.created" :title="row.dsh.remote_id">{{ shortId(row.dsh.remote_id) }}</code>
          <small v-else>{{ row.dsh ? "待确认" : "—" }}</small>
          <small v-if="row.dsh && row.dsh.continuity">{{ row.dsh.continuity }}</small>
        </template>
      </el-table-column>
      <el-table-column label="消息" min-width="150">
        <template #default="{ row }">
          {{ row.messages }} 条
          <small v-if="row.last_at">最近 {{ new Date(row.last_at).toLocaleString() }}</small>
        </template>
      </el-table-column>
      <el-table-column class-name="record-actions" label="操作" min-width="264">
        <template #default="{ row }">
          <el-button size="mini" type="primary" plain @click="$emit('view', row)">查看</el-button>
          <el-button v-if="row.local && (row.group_id || row.user_id)" size="mini" @click="$emit('scene', row.scene_id)">场景设置</el-button>
          <el-button size="mini" aria-haspopup="dialog" :loading="busy === row.session_id || summarizing === row.session_id"
                     :disabled="!!busy" @click="open(row, $event)">管理对话</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog title="管理对话" :visible.sync="visible" width="min(460px, 94vw)" append-to-body @closed="selected = null">
      <section v-if="selected" class="session-target">
        <strong>{{ selected.name || "历史对话" }} · {{ scope(selected) }}</strong>
        <small>会话 {{ selected.session_id }}</small>
        <small v-if="selected.dsh && selected.dsh.created">DSH 远端 {{ selected.dsh.remote_id }}</small>
        <div class="session-tools">
          <el-button size="small" icon="el-icon-download" @click="choose('export')">导出</el-button>
          <el-button size="small" icon="el-icon-collection" :disabled="!!summarizing" @click="choose('summarize')">整理记忆</el-button>
          <template v-if="selected.local">
            <el-button size="small" icon="el-icon-plus" @click="choose('new')">在此场景新建</el-button>
            <el-button size="small" icon="el-icon-sort" :disabled="selected.active" @click="choose('switch')">切换到此对话</el-button>
            <el-button size="small" icon="el-icon-edit" @click="choose('rename')">重命名</el-button>
            <el-button size="small" icon="el-icon-folder" @click="choose(selected.archived ? 'unarchive' : 'archive')">{{ selected.archived ? "恢复归档" : "归档" }}</el-button>
            <el-button size="small" type="danger" plain icon="el-icon-refresh-left" @click="choose('reset')">重置</el-button>
            <el-button size="small" type="danger" plain icon="el-icon-delete" @click="choose('delete')">删除对话</el-button>
          </template>
        </div>
      </section>
    </el-dialog>
  </div>
</template>

<script>
import { focusAction } from "@/utils/panel-focus"

export default {
  name: "SessionList",
  props: {
    rows: { type: Array, required: true },
    busy: String,
    summarizing: String,
  },
  data() { return { visible: false, selected: null } },
  methods: {
    scope(row) {
      if (row.shared) return "共享 Agent"
      if (row.group_id) return `群 ${row.group_id} · ${row.user_id || "全群"}`
      return row.user_id ? `私聊 ${row.user_id}` : "私聊"
    },
    shortId(value) { const text = String(value || ""); return text.length > 14 ? text.slice(0, 6) + "…" + text.slice(-6) : text },
    open(row, event) {
      focusAction(event)
      this.selected = row
      this.visible = true
    },
    choose(action) {
      if (!this.visible || this.busy) return
      this.visible = false
      this.$emit("action", this.selected, action)
    },
  },
}
</script>

<style scoped>
.session-list strong { margin-right:6px; }
.session-list small,.session-target small { display:block; color:var(--text-color-secondary); font-size:12px; line-height:1.7; }
.session-list code { font-size:12px; }
.session-target { color:var(--text-color); line-height:1.7; overflow-wrap:anywhere; }
.session-tools { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-top:16px; }
.session-tools .el-button { margin:0; min-height:44px; padding:6px; white-space:normal; line-height:1.4; }
</style>
