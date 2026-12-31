<template>
  <div
    class="detail-info p-5 h-full overflow-y-auto"
    :style="{
      background: 'var(--el-bg-color)',
    }"
  >
    <template v-if="detailType">
      <!-- 头像和信息区域 -->
      <div class="flex flex-col items-center mb-6">
        <el-avatar
          :src="data.ava_url"
          class="mb-4"
          :size="100"
          style="border: 4px solid var(--el-color-primary-light-5)"
        ></el-avatar>

        <h2
          class="text-2xl font-bold mb-2"
          :style="{ color: 'var(--el-color-primary)' }"
        >
          {{ data.name }}
        </h2>

        <div class="identity-badge px-4 py-2 text-sm">
          {{ data.user_id || data.group_id }}
        </div>
      </div>

      <!-- 基本信息区域 -->
      <div
        class="detail-section p-4 mb-4"
        :style="{
          background: 'var(--el-bg-color-overlay)',
          border: '1px solid var(--el-border-color-light)',
        }"
      >
        <template v-if="detailType == 'private'">
          <!-- 好友信息 -->
          <div class="grid grid-cols-1 gap-4">
            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >封禁状态:</span
              >
              <el-switch v-model="data.is_ban" disabled />
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div class="flex items-center justify-between">
                <span :style="{ color: 'var(--el-text-color-regular)' }"
                  >聊天记录:</span
                >
                <span
                  :style="{ color: 'var(--el-color-primary)' }"
                  class="font-medium"
                  >{{ data.chat_count }}</span
                >
              </div>

              <div class="flex items-center justify-between">
                <span :style="{ color: 'var(--el-text-color-regular)' }"
                  >调用次数:</span
                >
                <span
                  :style="{ color: 'var(--el-color-success)' }"
                  class="font-medium"
                  >{{ data.call_count }}</span
                >
              </div>
            </div>
          </div>
        </template>

        <template v-else>
          <!-- 群组信息 -->
          <div class="grid grid-cols-2 gap-4 mb-4">
            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >群唤醒状态:</span
              >
              <el-switch v-model="data.status" />
            </div>

            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >群等级:</span
              >
              <el-select
                v-model="data.level"
                placeholder=""
                class="w-24"
              >
                <el-option :label="-1" :value="-1"></el-option>
                <el-option
                  v-for="n in 10"
                  :label="n"
                  :value="n"
                  :key="n"
                ></el-option>
              </el-select>
            </div>

            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >当前人数:</span
              >
              <span
                :style="{ color: 'var(--el-color-primary)' }"
                class="font-medium"
                >{{ data.member_count }}</span
              >
            </div>

            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >最大人数:</span
              >
              <span
                :style="{ color: 'var(--el-color-success)' }"
                class="font-medium"
                >{{ data.max_member_count }}</span
              >
            </div>

            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >聊天记录:</span
              >
              <span
                :style="{ color: 'var(--el-color-primary)' }"
                class="font-medium"
                >{{ data.chat_count }}</span
              >
            </div>

            <div class="flex items-center justify-between">
              <span :style="{ color: 'var(--el-text-color-regular)' }"
                >调用次数:</span
              >
              <span
                :style="{ color: 'var(--el-color-success)' }"
                class="font-medium"
                >{{ data.call_count }}</span
              >
            </div>
          </div>

          <div v-if="policyTarget" class="flex items-center justify-between mb-6">
            <span :style="{ color: 'var(--el-text-color-regular)' }"
              >本群策略</span
            >
            <div class="policy-links">
              <el-button type="text" :disabled="saving" @click="openPolicy('plugins')">插件</el-button>
              <el-button type="text" :disabled="saving" @click="openPolicy('tasks')">被动技能</el-button>
            </div>
          </div>

          <div class="flex justify-end">
            <CuteButton type="primary" @click="commit">应用设置</CuteButton>
          </div>
        </template>
      </div>

      <!-- 最喜爱的插件图表 -->
      <div
        class="detail-section p-4"
        :style="{
          background: 'var(--el-bg-color-overlay)',
          border: '1px solid var(--el-border-color-light)',
        }"
      >
        <h3
          class="text-lg font-bold mb-4"
          :style="{ color: 'var(--el-color-primary)' }"
        >
          最喜爱的插件
        </h3>
        <p v-if="!hasChart" class="muted">暂无插件调用</p>
        <div v-show="hasChart" ref="likePluginChart" class="h-80 w-full"></div>
      </div>
    </template>
  </div>
</template>

<script>
import CuteButton from "../ui/CuteButton.vue"

import { getChartOption } from "@/utils/template"
import EventBus from "@/utils/event-bus"

export default {
  components: { CuteButton },
  name: "DetailInfo",
  inject: { menuAvailable: { default: () => () => true } },
  data() {
    return {
      data: {},
      botId: this.$store.state.botInfo?.self_id,
      detailType: null,
      destroyed: false, detailRead: 0, saving: false,
    }
  },
  computed: {
    policyTarget() {
      const { bot_id, group_id, platform_scope, channel_id } = this.data
      if (this.detailType !== "group" || !this.menuAvailable("/plugin-policy") ||
        !bot_id || bot_id !== this.$store.state.botInfo?.storage_bot_id ||
        platform_scope !== "qq_client" || !group_id || channel_id) return null
      return { bot_id, group_id, platform_scope, channel_id: "", scope: "group" }
    },
    hasChart() { return Object.keys(this.data.like_plugin || {}).length > 0 },
  },
  mounted() {
    EventBus.$on("change-theme", this.paintChart)
    this._chartLayout = new ResizeObserver(() => {
      cancelAnimationFrame(this._chartFrame)
      this._chartFrame = requestAnimationFrame(() => {
        if (!this.$refs.likePluginChart?.offsetWidth) return
        if (this._chart) this._chart.resize()
        else this.paintChart()
      })
    })
  },
  methods: {
    /**
     * 打开插件策略页面并定位到当前群
     */
    async openPolicy(kind) {
      const target = this.policyTarget
      if (!target || this.saving) return
      const { origin, status, level } = this.data
      if (origin.status !== status || origin.level !== level) {
        try {
          await this.$confirm("群唤醒状态或群等级尚未保存。", "前往本群策略？", { confirmButtonText: "放弃并前往", cancelButtonText: "继续编辑" })
        } catch { return }
      }
      if (target === this.policyTarget) this.$router.push({ path: "/plugin-policy", query: { ...target, kind } })
    },
    async commit() {
      if (this.saving || this.detailType !== "group") return
      const { origin, status, level, group_id } = this.data
      const seq = this.detailRead
      const loading = this.getLoading(".detail-info")
      this.saving = true
      try {
        const resp = await this.postRequest(`${this.$root.prefix}/manage/update_group`, {
          group_id, status: status === origin.status ? null : status, level: level === origin.level ? null : level,
        }).catch(() => null)
        if (!resp || this.destroyed || seq !== this.detailRead) return
        if (!resp.suc) return this.$message.error(resp.info)
        if (resp.warning) return this.$message.warning(resp.info)
        this.$message.success(resp.info)
        await this.loadDetail("group", group_id, false)
      } finally {
        this.saving = false
        loading.close()
      }
    },
    cancelRead() { this.detailRead++ },
    /** 只有当前选择对应的详情可以启动聊天；保存后的资料刷新不切换聊天目标。 */
    async loadDetail(type, id, openChat = true) {
      if (!this.botId) return false
      const friend = type === "private"
      const key = friend ? "user_id" : "group_id"
      const path = friend ? "get_friend_detail" : "get_group_detail"
      const seq = ++this.detailRead
      const loading = this.getLoading(".detail-info")
      try {
        const resp = await this.getRequest(`${this.$root.prefix}/manage/${path}`, {
          bot_id: this.botId, [key]: id,
        }).catch(() => null)
        if (!resp || this.destroyed || seq !== this.detailRead) return false
        if (!resp.suc || resp.warning || String(resp.data?.[key]) !== String(id)) {
          this.$message.warning(resp.info || (friend ? "好友信息不可用" : "群组信息不可用"))
          return false
        }
        const data = resp.data
        if (friend) data.name = data.remark || data.nickname || String(data.user_id)
        else data.origin = { status: data.status, level: data.level }
        this.data = data
        this.detailType = type
        if (openChat) this.$emit("startChat", data)
        this.$nextTick(() => {
          if (this.destroyed || this.data !== data) return
          this._chartLayout.observe(this.$refs.likePluginChart)
          if (this._chart) this.paintChart()
        })
        return true
      } finally {
        loading.close()
      }
    },
    async paintChart() {
      const el = this.$refs.likePluginChart
      if (this.destroyed || !el || (!el.offsetWidth && !this._chart)) return
      if (!this._chart) {
        const echarts = await this.$loadEcharts()
        if (this.destroyed || !el.offsetWidth || this._chart) return
        this._chart = echarts.init(el)
      }
      const option = getChartOption()
      const likes = this.data.like_plugin || {}
      option.xAxis.data = Object.keys(likes)
      option.series[0].data = option.xAxis.data.map(name => ({ name, value: likes[name] }))
      this._chart.setOption(option)
    },
  },
  beforeDestroy() {
    this.destroyed = true
    EventBus.$off("change-theme", this.paintChart)
    this._chartLayout.disconnect()
    cancelAnimationFrame(this._chartFrame)
    this._chart?.dispose()
  },
}
</script>

<style scoped>
.detail-info { overflow-wrap:anywhere; }
.policy-links .el-button { min-width:44px; min-height:44px; }
.identity-badge { background:var(--palette-stamp); color:var(--palette-on-stamp); border-radius:var(--radius-tag); }
.detail-section { border-radius:var(--palette-radius); }

/* 响应式调整 */
@media (max-width: 768px) {
  .detail-info {
    padding: 1rem;
  }

  .grid-cols-2 {
    grid-template-columns: 1fr;
  }
}
</style>
