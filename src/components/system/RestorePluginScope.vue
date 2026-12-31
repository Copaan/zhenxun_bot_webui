<template>
  <section v-if="scope.pending.length || scope.deferred.length || scope.exclusion" class="plugin-scope" aria-label="插件数据检查">
    <details v-if="scope.deferred.length">
      <summary>{{ scope.deferred.length }} 个本地插件的模型待启动核验</summary>
      <p>本机有源码，但当前未注册以下模型。切换后会在写入数据库前再次检查，仍缺失则中止，不会静默跳过。</p>
      <div v-for="group in scope.deferred" :key="group.plugin" class="plugin-line">
        <b>{{ group.plugin }}</b> · {{ group.tables.join("、") }}
      </div>
    </details>
    <div role="status">
      <strong v-if="scope.pending.length">本机缺少 {{ scope.pending.length }} 个插件，涉及 {{ scope.impact }}</strong>
      <p v-if="scope.exclusion">{{ scope.exclusion }} 可在数据表列表中重新选择。</p>
    </div>
    <template v-if="scope.pending.length">
      <p v-if="archived">备份含{{ archived === scope.pending.length ? '所需' : '部分' }}插件，建议同时恢复插件代码。勾选后将恢复该分类下的全部文件，覆盖同名文件。</p>
      <p v-if="archived < scope.pending.length">备份中没有的插件需先安装，再重新读取备份。</p>
      <details>
        <summary>查看插件与关联表</summary>
        <div v-for="group in scope.pending" :key="group.plugin" class="plugin-line">
          <b>{{ group.plugin }}</b> · {{ group.in_archive ? '备份中有代码' : '备份中无代码' }}
          <div>{{ group.tables.map(name => name + '（' + rows[name].toLocaleString('zh-CN') + ' 行）').join('、') }}</div>
        </div>
      </details>
      <p v-if="scope.all">完全替换必须导入全部表。如需排除，请先切换恢复模式。</p>
      <p v-else-if="scope.affected.length === tables.length">至少要保留一张可导入的表。</p>
      <div class="scope-actions">
        <el-button v-if="archived" :disabled="disabled" @click="$emit('include-code')">勾选插件代码</el-button>
        <el-button v-if="!scope.all && scope.affected.length < tables.length" :disabled="disabled" @click="exclude">
          排除这 {{ scope.affected.length }} 张表
        </el-button>
      </div>
    </template>
  </section>
</template>

<script>
export default {
  name: "RestorePluginScope",
  props: {
    scope: { type: Object, required: true },
    rows: { type: Object, required: true },
    tables: { type: Array, required: true },
    disabled: Boolean,
  },
  computed: {
    archived() { return this.scope.pending.filter(group => group.in_archive).length },
  },
  methods: {
    exclude() {
      const affected = new Set(this.scope.affected)
      this.$emit("update:tables", this.tables.filter(name => !affected.has(name)))
    },
  },
}
</script>

<style scoped>
.plugin-scope {
  margin: 12px 0;
  padding: 12px 16px;
  border-radius: var(--radius-control);
  background: var(--bg-color);
  color: var(--text-color);
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
strong { color: var(--warning-color); }
p { margin: 4px 0; }
summary { cursor: pointer; padding: 11px 0; color: var(--primary-color); }
.plugin-line { padding: 8px 0; border-top: 1px solid var(--border-color); }
.plugin-line div { color: var(--text-color-secondary); font-size: 13px; }
.scope-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.scope-actions .el-button { margin: 0; min-height: 44px; }
</style>
