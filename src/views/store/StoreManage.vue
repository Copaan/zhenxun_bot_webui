<template>
  <div class="store-page">
    <div class="source-switch">
      <h1><palette-icon name="store" :size="28" /> 插件商店</h1>
      <el-radio-group v-model="source" size="small" aria-label="插件来源">
        <el-radio-button label="zhenxun">真寻插件</el-radio-button>
        <el-radio-button label="nonebot">NoneBot 插件</el-radio-button>
      </el-radio-group>
      <img src="/palette/store.jpg" alt="" width="88" height="88">
    </div>
    <keep-alive>
      <StoreTemplate v-if="source === 'zhenxun'" />
      <NoneBotStore v-else :initial-search="$route.query.search || ''" />
    </keep-alive>
  </div>
</template>

<script>
import StoreTemplate from "@/components/store/StoreTemplate.vue"
import NoneBotStore from "@/components/store/NoneBotStore.vue"

export default {
  name: "StoreManage",
  components: { NoneBotStore, StoreTemplate },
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
  min-height: 100%;
  background: var(--bg-color);
}
.source-switch {
  display: flex;
  align-items:center;
  gap:20px;
  margin:18px clamp(12px,2cqi,26px) 0;
  padding:12px 24px;
  border-radius:20px;
  background:linear-gradient(112deg,color-mix(in srgb,var(--gold) 26%,var(--palette-paper)),var(--palette-tint));
}
.source-switch img { margin-left:auto; height:78px; width:78px; object-fit:cover; object-position:top; border:3px solid white; border-radius:50%; transform:rotate(5deg); }
@container workspace (max-width:650px) {
  .source-switch { display:grid; grid-template-columns:1fr auto; gap:10px; padding:12px; }
  .source-switch img { width:60px; height:60px; grid-column:2; grid-row:1/3; }
}
</style>
