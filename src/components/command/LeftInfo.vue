<template>
  <div class="left-info-container">
    <section class="bot-profile">
      <div class="identity">
        <el-image class="portrait" :src="botInfo.ava_url" fit="cover">
          <palette-icon slot="error" name="bot" :size="34" />
        </el-image>
        <div><h2>{{ botInfo.nickname || "机器人" }}</h2><small>ID {{ botInfo.self_id }}</small></div>
      </div>
      <div class="bot-numbers">
        <span><b>{{ botInfo.friend_count ?? "—" }}</b>好友</span>
        <span><b>{{ botInfo.group_count ?? "—" }}</b>群组</span>
      </div>
      <div class="global-status">
        <span aria-live="polite">全局状态 <b :class="{ enabled: botInfo.status === true }">{{ statusKnown ? (botInfo.status ? "已开启" : "已关闭") : "未知" }}</b></span>
        <button v-if="statusKnown" class="switch-border" type="button" :disabled="statusBusy"
          :aria-label="botInfo.status ? '关闭 Bot 全局开关' : '开启 Bot 全局开关'" @click="handleBotStatus">
          <i :class="statusBusy ? 'el-icon-loading' : 'el-icon-switch-button'" />
          {{ botInfo.status ? "关闭" : "开启" }}
        </button>
      </div>
      <dl>
        <div><dt>累计登录</dt><dd>{{ botInfo.connect_count ?? "—" }}</dd></div>
        <div><dt>连接时长</dt><dd>{{ connectTime || "—" }}</dd></div>
        <div><dt>连接日期</dt><dd>{{ botInfo.connect_date || "—" }}</dd></div>
      </dl>
    </section>
    <section v-if="policyBot" class="plugin-section">
      <h2><palette-icon name="box" /> 插件策略</h2>
      <dl v-if="policySummary">
        <div><dt>当前模式</dt><dd>{{ policySummary.modeLabel }}</dd></div>
        <div><dt>禁用插件</dt><dd>{{ policySummary.pluginCount }}</dd></div>
        <div><dt>禁用被动技能</dt><dd>{{ policySummary.taskCount }}</dd></div>
      </dl>
      <small v-else>{{ policyLoading ? '读取中…' : '策略未读取' }}</small>
      <div class="policy-links">
        <el-button type="primary" plain @click="openPluginPolicy('account')">账号设置</el-button>
        <el-button plain @click="openPluginPolicy('group')">群聊</el-button>
        <el-button plain @click="openPluginPolicy('private')">私聊</el-button>
      </div>
    </section>
  </div>
</template>

<script>
import { observeViewActivity } from "@/utils/view-activity"

export default {
  name: "LeftInfo",
  inject: { menuAvailable: { default: () => () => true } },
  data() {
    return {
      policySummary: null,
      policyLoading: false,
      connectTime: "",
      statusBusy: false,
    }
  },
  computed: {
    botInfo() { return this.$store.state.botInfo || {} },
    statusKnown() { return typeof this.botInfo.status === "boolean" },
    policyBot() { return this.menuAvailable("/plugin-policy") && this.botInfo.storage_bot_id },
  },
  watch: {
    policyBot: {
      immediate: true,
      handler(botId) {
        this.policySummary = null
        this.policyLoading = !!botId
        if (botId) this.getBotModuleData(botId)
      },
    },
  },
  mounted() {
    if (!this.botInfo.self_id) return
    if (this.botInfo.connect_time) {
      this._stopView = observeViewActivity(this.$el, active => {
        clearInterval(this._clock)
        if (!active) return
        this.updateConnectTime()
        this._clock = setInterval(this.updateConnectTime, 1000)
      })
    }
  },
  beforeDestroy() {
    this._stopView?.()
    clearInterval(this._clock)
  },
  methods: {
    updateConnectTime() {
      const seconds = Math.max(0, Math.floor(Date.now() / 1000) - this.botInfo.connect_time)
      this.connectTime = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, "0")).join(":")
    },
    handleBotStatus() {
      if (!this.botInfo.self_id || !this.statusKnown || this.statusBusy) return
      const key = this.botInfo.bot_key
      this.statusBusy = true
      const status = !this.botInfo.status
      this.postRequest(`${this.$root.prefix}/main/change_bot_status`, {
        bot_id: this.botInfo.storage_bot_id || this.botInfo.self_id,
        status,
      }).then((resp) => {
        if (this._isDestroyed || key !== this.botInfo.bot_key) return
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.$message.success(resp.info)
            this.$store.commit("SET_BOT_STATUS", { key, status })
          }
        } else {
          this.$message.error(resp.info)
        }
      }).catch((error) => {
        if (!this._isDestroyed && key === this.botInfo.bot_key) this.$message.error(error.response?.data?.detail || error.message || "Bot 状态切换失败")
      }).finally(() => {
        this.statusBusy = false
      })
    },
    getBotModuleData(botId) {
      const current = () => !this._isDestroyed && botId === this.policyBot
      this.getRequest(`${this.$root.prefix}/main/get_bot_block_module`, {
        bot_id: botId,
      }).then((resp) => {
        if (!current()) return
        if (resp.suc) {
          if (resp.warning) {
            this.$message.warning(resp.warning)
          } else {
            this.policySummary = {
              modeLabel:
                resp.data.policy_mode === "linked"
                  ? resp.data.policy_name || "共享策略"
                  : "独立设置",
              pluginCount: resp.data.block_plugins.length,
              taskCount: resp.data.block_tasks.length,
            }
          }
        } else {
          this.$message.error(resp.info)
        }
      }).catch((error) => {
        if (current()) this.$message.error(error.response?.data?.detail || error.message || "插件策略状态加载失败")
      }).finally(() => {
        if (current()) this.policyLoading = false
      })
    },
    openPluginPolicy(scope) {
      this.$router.push({ path: "/plugin-policy", query: { bot_id: this.policyBot, scope } })
    },
  },
}
</script>

<style scoped>
.left-info-container { display:flex; flex-direction:column; min-width:0; gap:14px; overflow-wrap:anywhere; }
.left-info-container section {
  display:grid; gap:16px; padding:clamp(14px,1.5cqi,24px); border-radius:var(--palette-radius);
  background:var(--palette-paper); border:1px solid var(--border-color-light);
}
.left-info-container .bot-profile {
  background:linear-gradient(158deg,color-mix(in srgb,var(--mint) 30%,transparent),transparent 56%),var(--palette-paper);
}
.identity { display:flex; align-items:center; gap:14px; }
.identity .portrait {
  display:grid; place-items:center; flex:none; border:3px solid var(--palette-paper);
  border-radius:50%; width:68px; height:68px; box-shadow:var(--palette-shadow); background:var(--bg-color);
}
.identity h2 { font-size:19px; line-height:1.38; }
.identity small,.plugin-section small { color:var(--text-color-secondary); font-size:13px; }
.bot-numbers { display:grid; grid-template-columns:repeat(2,1fr); gap:4px; }
.bot-numbers > * { display:grid; justify-items:center; gap:4px; font-size:13px; color:var(--text-color-secondary); padding:6px 0; }
.bot-numbers b { color:var(--text-color); font-size:20px; line-height:1.25; }
.global-status { grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; font-size:13px; }
.global-status b { margin-left:4px; color:var(--text-color-secondary); }
.global-status b.enabled { color:var(--success-color); }
.switch-border { display:flex; align-items:center; gap:5px; padding:7px 12px; min-height:38px; border-radius:11px; color:var(--primary-color); background:var(--palette-tint); }
@media (pointer:coarse), (max-width:699px) { .switch-border { min-height:44px; } }
.switch-border:hover { box-shadow:inset 0 0 0 1px currentColor; }
dl { display:grid; gap:12px; font-size:13px; }
dl div { display:flex; justify-content:space-between; align-items:center; gap:10px; }
dt { flex:none; color:var(--text-color-secondary); }
dd { font-weight:650; text-align:right; font-variant-numeric:tabular-nums; }
.plugin-section h2 { display:flex; align-items:center; gap:8px; font-size:16px; --wash:var(--gold); }
.policy-links { display:flex; flex-wrap:wrap; gap:6px; }
.policy-links .el-button { flex:auto; margin:0; padding:0 10px; min-height:44px; }
@container workspace (min-width:1021px) {
  .left-info-container { align-self:start; }
}
@container workspace (min-width:480px) and (max-width:690px) {
  .bot-profile { grid-template-columns:1fr 1fr; }
  .bot-profile dl { grid-column:1/-1; display:flex; flex-wrap:wrap; justify-content:space-between; }
  .plugin-section { grid-template-columns:1fr auto; align-items:center; }
  .plugin-section dl { grid-area:2 / 1 / 3 / -1; display:flex; justify-content:space-between; }
}
@media(max-height:720px) {
  .identity .portrait { width:50px; height:50px; }
  .left-info-container,.left-info-container section,dl { gap:9px; }
  .left-info-container section { padding:12px; }
  .bot-numbers > * { gap:1px; }
}
</style>
