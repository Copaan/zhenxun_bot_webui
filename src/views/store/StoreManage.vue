<template>
  <div class="store-page">
    <header class="source-switch">
      <h1><img :src="storeArt" alt="" width="44" height="44">插件商店</h1>
      <el-radio-group v-model="source" size="small" aria-label="插件来源">
        <el-radio-button label="zhenxun">真寻插件</el-radio-button>
        <el-radio-button label="nonebot">NoneBot 插件</el-radio-button>
      </el-radio-group>
    </header>
    <keep-alive>
      <StoreTemplate v-if="source === 'zhenxun'" @page-change="scrollTop" />
      <NoneBotStore v-else :initial-search="$route.query.search || ''" @page-change="scrollTop" />
    </keep-alive>
  </div>
</template>

<script>
import { paletteAsset } from "@/utils/workspaces"
import StoreTemplate from "@/components/store/StoreTemplate.vue"
import NoneBotStore from "@/components/store/NoneBotStore.vue"

export default {
  name: "StoreManage",
  components: { NoneBotStore, StoreTemplate },
  data: () => ({ storeArt: paletteAsset("store.jpg") }),
  methods: {
    scrollTop() { this.$el.scrollTop = 0 },
  },
  computed: {
    source: {
      get() { return this.$route.query.source === "nonebot" ? "nonebot" : "zhenxun" },
      set(source) {
        const query = { ...this.$route.query, source }
        delete query.action
        if (source !== "nonebot") delete query.search
        this.$router.push({path:"/store", query}, () => {}, () => {})
      },
    },
  },

}
</script>

<style scoped>
.store-page {
  padding:clamp(12px,2cqi,30px) max(12px,2cqi,(100% - 1600px)/2) 28px;
  color:var(--text-color);
  overflow-wrap:anywhere;
}
.source-switch,.source-switch h1 { display:flex; align-items:center; gap:12px; }
.source-switch { justify-content:space-between; margin-bottom:16px; flex-wrap:wrap; }
.source-switch h1 { margin:0; }
.source-switch img {
  border:2px solid var(--palette-paper); border-radius:50%; box-shadow:var(--palette-shadow);
  object-fit:cover; object-position:top; transform:rotate(5deg);
}
.store-page ::v-deep .empty-state {
  display:flex; align-items:center; justify-content:center; gap:12px;
  padding:var(--space-4); min-height:220px; flex-direction:column;
}
.store-page ::v-deep .empty-state h2 { font-size:1rem; margin:0; }
.store-page ::v-deep .store-pagination {
  display:flex; flex-wrap:wrap; justify-content:center; align-items:center; margin-top:16px;
}
@container workspace (max-width:440px) {
  .store-page ::v-deep .store-pagination .el-pager { flex-basis:100%; justify-content:center; order:-1; }
  .store-page ::v-deep .store-pagination button { flex:1; }
}
@container workspace (max-width:540px) {
  .source-switch { gap:8px; margin-bottom:10px; }
  .source-switch img { width:36px; height:36px; }
  .el-radio-group { display:flex; width:100%; }
  .el-radio-button { flex:1; }
  .source-switch ::v-deep .el-radio-button__inner { width:100%; min-height:44px; padding:13px 6px; }
}
</style>
