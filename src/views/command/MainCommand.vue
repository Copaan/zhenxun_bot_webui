<template>
  <div class="command-page">
    <header class="command-heading"><h1>机器人控制台</h1></header>
    <div class="command-row">
      <LeftInfo />
      <MidInfo class="command-panel" />
      <RightInfo class="command-panel" />
    </div>
  </div>
</template>

<script>
import LeftInfo from "@/components/command/LeftInfo.vue"
import MidInfo from "@/components/command/MidInfo.vue"
import RightInfo from "@/components/command/RightInfo.vue"

export default {
  name: "MainCommand",
  components: { LeftInfo, MidInfo, RightInfo },
}
</script>
<style scoped>
.command-page {
  padding:clamp(12px,2cqi,28px) max(2cqi,(100% - 1840px) / 2);
  display:flex; flex-direction:column; gap:14px;
}
.command-row {
  display:grid; flex:1 0 auto; max-height:880px;
  grid-template-columns:clamp(258px,23%,360px) minmax(0,1.55fr) minmax(268px,1fr);
  gap:14px;
}
.command-panel { min-width:0; background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:var(--palette-radius); }
@container workspace (max-width:1020px) {
  .command-row { grid-template-columns:minmax(245px,1fr) minmax(0,1.5fr); max-height:none; flex:none; }
  .command-row .right-info { grid-column:1/-1; }
}
@container workspace (max-width:690px) {
  .command-page { padding:12px; gap:10px; }
  .command-row { grid-template-columns:minmax(0,1fr); gap:10px; }
}
@media (max-height:660px) {
  .command-page { padding-block:10px; gap:8px; }
}
</style>
