<template>
  <div class="command-page">
    <header class="command-heading"><h1>机器人控制台</h1></header>
    <el-row :gutter="1" class="command-row">
      <el-col :xs="24" :sm="24" :md="8" :lg="6" class="h-full">
        <div class="command-panel h-full pr-0 md:pr-0">
          <LeftInfo class="h-full" />
        </div>
      </el-col>

      <el-col :xs="24" :sm="24" :md="16" :lg="12" class="h-full">
        <div class="command-panel h-full px-0 md:px-0">
          <MidInfo class="h-full" />
        </div>
      </el-col>

      <el-col :xs="24" :sm="24" :md="24" :lg="6" class="h-full">
        <div class="command-panel h-full pl-0 md:pl-0">
          <RightInfo class="h-full" />
        </div>
      </el-col>
    </el-row>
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
.command-page { padding:clamp(12px,2cqi,28px); display:flex; flex-direction:column; gap:16px; }
.command-row { flex:1; display:grid; grid-template-columns:minmax(245px,1fr) minmax(340px,1.6fr) minmax(260px,1fr); gap:14px; min-height:620px; }
.command-row:before,.command-row:after { display:none; }
.command-row .el-col { width:100%; min-width:0; min-height:0; }
.command-panel { background:var(--palette-paper); border:1px solid var(--border-color-light); border-radius:var(--palette-radius); overflow:auto; }
@container workspace (max-width:1020px){
  .command-row { grid-template-columns:1fr 1.45fr; flex:none; }
  .command-row .el-col { height:auto; }
  .command-row .el-col:last-child { grid-column:1/-1; }
  .command-panel { height:auto; }
}
@container workspace (max-width:720px){.command-row{grid-template-columns:minmax(0,1fr)}}
</style>
