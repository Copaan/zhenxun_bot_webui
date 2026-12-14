<template>
  <main class="zx-page protocol-page" v-loading="loading">
    <header class="zx-page-header">
      <div><h1>机器人接入</h1></div>
      <div class="overall-status" :class="{ online: hasAnyConnection }"><span></span>{{ hasAnyConnection ? "已有机器人在线" : "暂无机器人在线" }}</div>
    </header>

    <nav class="platform-grid" aria-label="机器人类型">
      <button v-for="platform in platforms" :key="platform.key" type="button" class="platform-card" :class="{ active: selectedPlatform === platform.key }" :aria-pressed="selectedPlatform === platform.key" :title="platform.description" @click="selectedPlatform = platform.key">
        <span class="platform-icon" :class="platform.key">{{ platform.short }}</span>
        <span><strong>{{ platform.name }}</strong><small>{{ platform.description }}</small></span>
        <el-tag size="mini" :type="platform.connected ? 'success' : 'info'">{{ platform.status }}</el-tag>
      </button>
    </nav>

    <section v-if="selectedPlatform === 'onebot_v11'" key="onebot" class="configuration-section">
      <div class="section-heading"><div><h2>OneBot V11</h2></div><el-tag type="primary" effect="plain">反向 WebSocket</el-tag></div>
      <div class="endpoint-section">
        <div class="endpoint-heading"><h3>当前运行连接地址</h3><el-button size="small" icon="el-icon-refresh" :loading="statusLoading" @click="loadStatus">刷新状态</el-button></div>
        <div class="copy-field"><code>{{ onebotWebSocketUrl }}</code><el-button size="small" icon="el-icon-document-copy" :disabled="!canCopyEndpoint" @click="copyText(onebotWebSocketUrl)">复制</el-button></div>
        <p class="field-help">{{ endpointSource }}</p>
        <el-alert v-if="onebotEndpointWarning" :title="onebotEndpointWarning" type="warning" show-icon :closable="false" />
        <p v-if="endpoint.scheme === 'wss'" class="field-help">已启用 HTTPS，仅支持 wss://。自签或私有 CA 请为 NapCat 等设置 NODE_EXTRA_CA_CERTS=&lt;CA路径&gt;。</p>
      </div>
      <div v-if="endpoint.certificate_candidates && endpoint.certificate_candidates.length" class="endpoint-section">
        <h3>证书域名候选</h3>
        <p class="field-help">域名需在协议端解析到本机，并直接使用 wss:// 连接。</p>
        <div v-for="candidate in endpoint.certificate_candidates" :key="candidate.url" class="candidate-row">
          <code>{{ candidate.url }}</code>
          <div class="candidate-actions"><el-button size="small" icon="el-icon-document-copy" :disabled="!candidate.certificate_valid_now || !candidate.certificate_name_match" @click="copyText(candidate.url)">复制</el-button><el-button size="small" icon="el-icon-edit" :disabled="saving" @click="onebotHost = candidate.connection_host">填入主机</el-button></div>
        </div>
      </div>
      <p v-if="endpoint.certificate_wildcards && endpoint.certificate_wildcards.length" class="field-help">通配符证书：{{ endpoint.certificate_wildcards.join('、') }}，请填写匹配的具体子域名，不能直接使用 * 连接。</p>
      <div class="endpoint-section saved-endpoint">
        <div class="endpoint-heading"><h3>已保存目标地址</h3><el-tag size="small" :type="savedEndpoint.pending_restart ? 'warning' : 'info'">{{ savedEndpoint.url ? savedEndpoint.pending_restart ? '已保存，待重启' : '与运行配置一致' : '目标配置未确认' }}</el-tag></div>
        <code>{{ savedEndpoint.url || '目标地址暂不可用' }}</code>
      </div>
      <el-form class="form-grid" label-position="top" :disabled="saving">
        <el-form-item label="反向连接主机（保存后重启生效）" class="span-2"><el-input v-model="onebotHost" placeholder="留空使用当前页面主机；仅主机名或 IP" maxlength="253" /><span v-if="protocolDirty" class="field-help">未保存修改</span></el-form-item>
        <el-form-item label="Access Token" class="span-2">
          <el-input v-model="onebotToken" autocomplete="new-password" placeholder="留空时只接受本机与局域网连接；公网或内网穿透接入必须设置" show-password />
          <div class="field-actions"><span>协议端必须填写相同 Token，保存后重启生效。</span></div>
        </el-form-item>
      </el-form>
      <el-button type="primary" :loading="saving" :disabled="!configuration.revision" @click="saveConfiguration">保存配置</el-button>
    </section>

    <section v-else-if="selectedPlatform === 'telegram'" key="telegram" class="configuration-section">
      <div class="section-heading"><div><h2>Telegram</h2></div><el-tag :type="status.telegram_connected ? 'success' : status.telegram_enabled ? 'warning' : 'info'" effect="plain">{{ telegramStatus }}</el-tag></div>
      <div v-if="telegramConnections.length" class="connected-list">
        <div class="section-heading compact"><div><h3>在线机器人</h3></div><el-button size="small" icon="el-icon-refresh" :loading="statusLoading" @click="loadStatus">刷新</el-button></div>
        <div class="connection-row" v-for="bot in telegramConnections" :key="bot.self_id">
          <el-avatar :size="34" :src="bot.avatar_url || logoUrl" icon="el-icon-user-solid" />
          <span class="connection-identity"><strong>{{ bot.nickname || bot.self_id }}</strong><small>{{ bot.self_id }}</small></span>
          <span>Telegram</span>
          <el-tag size="mini" type="success">已连接</el-tag>
        </div>
      </div>
      <div class="endpoint-section">
        <h3>启用步骤</h3>
        <p class="field-help">1. 安装可选依赖</p>
        <div class="copy-field"><code>uv sync --locked --inexact --extra telegram</code><el-button size="small" icon="el-icon-document-copy" @click="copyText('uv sync --locked --inexact --extra telegram')">复制</el-button></div>
        <p class="field-help">2. 在 .env 中填写 Bot Token，需要代理时填写 TELEGRAM_PROXY</p>
        <div class="copy-field"><code>TELEGRAM_BOTS='[{"token": "你的 Bot Token", "is_webhook": false}]'</code></div>
        <p class="field-help">3. 打开下方开关并保存，然后重启真寻。超级用户填写为 SUPERUSERS 中的 "telegram:用户id"，或 PLATFORM_SUPERUSERS 中的 "telegram" 列表。</p>
      </div>
      <div class="adapter-controls telegram-controls">
        <span>{{ telegramEnabled ? "Telegram 适配器已启用" : "Telegram 适配器已停用" }}</span>
        <el-switch v-model="telegramEnabled" aria-label="启用 Telegram 适配器" />
        <el-button size="small" type="primary" :loading="saving" :disabled="!configuration.revision" @click="saveConfiguration">保存配置</el-button>
      </div>
    </section>

    <section v-else key="qq" class="qq-workspace">
      <el-radio-group v-model="qqWorkspace" size="small" class="qq-section-tabs">
        <el-radio-button label="connection">接入设置</el-radio-button>
        <el-radio-button label="presentation">菜单与卡片</el-radio-button>
      </el-radio-group>
      <QQPresentation v-if="qqWorkspace === 'presentation'" :bots="savedQQBots" />
      <template v-else>
      <div class="qq-mode-toolbar">
        <el-radio-group v-model="qqSetupMode" size="small">
          <el-radio-button label="scan"><i class="el-icon-full-screen"></i> 扫码接入</el-radio-button>
          <el-radio-button label="manual"><i class="el-icon-edit-outline"></i> 手动接入</el-radio-button>
        </el-radio-group>
        <div class="adapter-controls">
          <span>{{ qqForm.enabled ? "QQ 官方适配器已启用" : "QQ 官方适配器已停用" }}</span>
          <el-switch v-model="qqForm.enabled" aria-label="启用 QQ 官方适配器" />
          <el-tooltip content="被动回复的次数或时限用尽后，改为发送主动消息，受 QQ 主动消息额度限制。" placement="bottom"><span class="proactive-label">主动消息兜底 <i class="el-icon-question"></i></span></el-tooltip>
          <el-switch v-model="qqForm.proactive_fallback" aria-label="主动消息兜底" />
          <el-button size="small" type="primary" :loading="saving" :disabled="!configuration.revision" @click="saveConfiguration">保存配置</el-button>
        </div>
      </div>

      <div v-if="qqSetupMode === 'scan'" key="scan" class="scan-panel">
        <div class="scan-icon" aria-hidden="true"><i class="el-icon-full-screen"></i></div>
        <div class="scan-copy">
          <h2>扫码接入 QQ 官方机器人</h2>
          <p>用手机 QQ 扫码选择或创建机器人，绑定后自动通过 WebSocket 接入。</p>
        </div>
        <el-button type="primary" icon="el-icon-full-screen" aria-label="扫码接入" :loading="registration.starting" @click="startRegistration">扫码接入</el-button>
      </div>

      <div v-if="configuredBotRows.length" class="connected-list">
        <div class="section-heading compact"><div><h3>已配置机器人</h3></div><el-button size="small" icon="el-icon-refresh" :loading="statusLoading" @click="loadStatus">刷新</el-button></div>
        <div class="connection-row" v-for="bot in configuredBotRows" :key="bot.app_id">
          <el-avatar :size="34" :src="bot.avatar_url || logoUrl" icon="el-icon-user-solid" />
          <span class="connection-identity"><strong>{{ bot.username || bot.app_id }}</strong><small>{{ bot.app_id }}</small></span>
          <span>QQ_Official · {{ bot.mode === "websocket" ? "WebSocket" : "Webhook" }}</span>
          <el-tag size="mini" :type="bot.connected ? 'success' : bot.state === 'failed' ? 'danger' : bot.state === 'disabled' ? 'info' : 'warning'">{{ qqStateLabel(bot) }}</el-tag>
          <el-button type="text" class="danger-text" icon="el-icon-delete" :loading="bot.configured.removing" @click="removeConfiguredBot(bot)">删除</el-button>
          <QQDiagnostic v-if="bot.error" class="connection-error" :error="bot.error" @copy="copyText" />
        </div>
      </div>

      <QQSuperuserBind v-if="configuredBotRows.length" class="connected-list" :bots="savedQQBots" @copy="copyText" @bound="onSuperuserBound" />

      <div v-if="qqSetupMode === 'manual'" class="manual-settings">
            <div class="section-heading"><div><h2>手动接入 QQ 官方机器人</h2></div></div>
            <el-form :model="qqForm" label-position="top">
              <div v-if="hasWebhookBots" class="form-grid">
                <el-form-item label="Webhook 模式"><el-radio-group v-model="qqForm.webhook_mode" size="small"><el-radio-button label="external">自行 HTTPS 反代</el-radio-button><el-radio-button label="builtin_https">内置 HTTPS</el-radio-button></el-radio-group></el-form-item>
                <el-form-item label="公网 HTTPS 基础地址"><el-input v-model.trim="qqForm.public_base_url" placeholder="https://bot.example.com" /><p class="field-help">不要填写 <code>/qq/webhook</code>，系统会自动拼接。</p></el-form-item>
              </div>
              <div class="bot-list-heading"><div><h3>机器人凭据</h3></div><el-button size="small" icon="el-icon-plus" @click="addBot">添加 Bot</el-button></div>
              <div class="bot-grid">
                <article v-for="(bot, index) in qqForm.bots" :key="bot.localKey" class="bot-entry">
                  <header><strong>Bot {{ index + 1 }}</strong><el-button type="text" class="danger-text" icon="el-icon-delete" :loading="bot.removing" @click="removeBot(bot, index)">移除</el-button></header>
                  <el-form-item label="连接方式"><el-radio-group v-model="bot.use_websocket" size="small"><el-radio-button :label="true">WebSocket</el-radio-button><el-radio-button :label="false">Webhook</el-radio-button></el-radio-group></el-form-item>
                  <el-form-item label="事件订阅（WebSocket）">
                    <el-checkbox v-for="option in qqIntentOptions" :key="option.key" v-model="bot.intent[option.key]">{{ option.label }}</el-checkbox>
                    <p class="field-help">{{ bot.use_websocket ? "仅接收勾选事件，保存后需重启生效。" : "Webhook 模式请在 QQ 开放平台管理订阅，此处设置不生效。" }}</p>
                  </el-form-item>
                  <el-form-item label="WebSocket 分片">
                    <el-switch :value="Boolean(bot.shard)" @change="$set(bot, 'shard', $event ? [0, 1] : null)" />
                    <template v-if="bot.shard">
                      <span>索引</span><el-input-number v-model="bot.shard[0]" :min="0" :max="Math.max(0, bot.shard[1] - 1)" size="small" />
                      <span>总数</span><el-input-number v-model="bot.shard[1]" :min="1" size="small" />
                    </template>
                    <p class="field-help">关闭时沿用适配器自动分片；Webhook 模式不使用分片设置。</p>
                  </el-form-item>
                  <el-form-item label="AppID"><el-input v-model.trim="bot.id" placeholder="机器人 AppID" /></el-form-item>
                  <el-form-item label="Secret"><el-input v-model="bot.secret" autocomplete="new-password" placeholder="AppSecret" show-password /></el-form-item>
                  <div class="probe-row"><span v-if="bot.probeResult" class="probe-success"><i class="el-icon-circle-check"></i> {{ bot.probeResult }}</span><span v-else class="muted">验证不会保存凭据</span><el-button size="small" :loading="bot.probing" :disabled="!canProbeBot(bot)" @click="probeBot(bot)">验证凭据</el-button></div>
                  <QQDiagnostic v-if="bot.probeError" class="probe-diagnostic" :error="bot.probeError" @copy="copyText" />
                </article>
                <div v-if="!qqForm.bots.length" class="bot-empty"><i class="el-icon-connection"></i><strong>还没有机器人凭据</strong><span>可以扫码接入，或点击“添加 Bot”手动填写。</span></div>
              </div>
              <div v-if="hasWebhookBots && qqForm.webhook_mode === 'builtin_https'" class="builtin-settings">
                <div class="section-heading compact"><div><h3>内置 HTTPS</h3><p>需要通过 <code>zx run</code> 启动，并提供可信 PEM 证书。</p></div><el-tag size="mini" :type="configuration.launcher_managed ? 'success' : 'warning'">{{ configuration.launcher_managed ? "Launcher 已托管" : "需要 Launcher" }}</el-tag></div>
                <div class="form-grid"><el-form-item label="监听地址"><el-input v-model.trim="qqForm.listen_host" placeholder="0.0.0.0" /></el-form-item><el-form-item label="HTTPS 端口"><el-input-number v-model="qqForm.listen_port" :min="1" :max="65535" controls-position="right" /></el-form-item><el-form-item v-for="item in tlsFields" :key="item.key" :label="item.label"><el-input v-model.trim="qqForm[item.key]" :placeholder="item.placeholder"><el-button slot="append" icon="el-icon-folder-opened" :aria-label="`选择${item.label}`" @click="pickTls(item.key)" /></el-input><span class="tls-hint">{{ tlsFiles[item.key] ? `${tlsFiles[item.key].name} · 保存时上传到 Bot` : "可选择本机文件，保存时上传到 Bot" }}</span></el-form-item></div><input ref="tlsInput" type="file" :accept="tlsAccept" hidden @change="tlsSelected" />
              </div>
            </el-form>
            <div v-if="hasWebhookBots" class="callback-panel" :class="{ ready: callbackReady }"><div class="callback-state"><i :class="callbackReady ? 'el-icon-circle-check' : 'el-icon-warning-outline'"></i></div><div><strong>Webhook 入口状态</strong><p>{{ callbackDescription }}</p><p>运行配置：{{ status.qq_webhook_callback_url ? '已配置' : '未配置' }} · 入口：{{ status.qq_webhook_mode === 'external' ? '外部反代未验证' : status.qq_webhook_ingress?.state === 'ready' ? '已监听' : '未确认监听' }} · 账号：{{ status.qq_bots.some(bot => bot.mode === 'webhook' && bot.connected) ? '已连接' : '未连接' }} · 公网验证：未知</p><code v-if="callbackUrl">{{ callbackUrl }}</code></div><el-button v-if="callbackUrl" size="small" icon="el-icon-document-copy" @click="copyText(callbackUrl)">复制回调地址</el-button></div>
            <div class="manual-actions"><span>停用适配器时保留原有凭据。</span><el-button type="primary" :loading="saving" :disabled="!configuration.revision" @click="saveConfiguration">保存配置</el-button></div>
      </div>
      </template>
    </section>

    <el-dialog append-to-body title="扫码接入 QQ 官方机器人" :visible.sync="registration.visible" width="min(420px, calc(100vw - 32px))" custom-class="qq-registration-dialog" :close-on-click-modal="false" :before-close="closeRegistration">
      <div class="qr-dialog-body">
        <div v-if="registration.status === 'completed'" class="registered-bot"><el-avatar :size="72" :src="registration.bot.avatar_url || logoUrl" icon="el-icon-user-solid" /><strong>{{ registration.bot.username || registration.bot.app_id }}</strong><span>AppID：{{ registration.bot.app_id }}</span></div>
        <div v-else class="qr-frame" :class="registration.status"><img v-if="registration.qrDataUrl" :src="registration.qrDataUrl" alt="QQ 官方机器人绑定二维码" /><i v-else-if="registration.starting" class="el-icon-loading"></i><i v-else class="el-icon-warning-outline"></i></div>
        <h3>{{ registrationTitle }}</h3><p v-if="registrationDescription">{{ registrationDescription }}</p>
        <el-alert v-if="registration.error" type="error" :closable="false" :title="registration.error" />
        <el-button v-if="registration.qrUrl && registration.status === 'pending'" type="text" @click="openRegistrationUrl">在当前设备打开 QQ 绑定页</el-button>
      </div>
      <span slot="footer" class="dialog-footer"><el-button v-if="registration.status === 'error' || registration.status === 'expired'" @click="startRegistration">重新生成</el-button><el-button v-if="registration.status === 'completed' && !registration.restartRequired" type="primary" @click="closeRegistration">完成</el-button><template v-else-if="registration.status === 'completed'"><el-button @click="closeRegistration">稍后处理</el-button><el-button type="primary" :disabled="!registration.restartAvailable" @click="restartRegistration">立即重启</el-button></template><el-button v-else @click="closeRegistration">取消</el-button></span>
    </el-dialog>
  </main>
</template>

<script>
import QQDiagnostic from "@/components/protocol/QQDiagnostic.vue"
import QQSuperuserBind from "@/components/protocol/QQSuperuserBind.vue"
import { apiErrorDetail, apiErrorDiagnostic } from "@/utils/api-error"
import { handleApplyResult, notifyRestartStatusChanged } from "@/utils/apply-result"
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"
import { TLS_ACCEPT, uploadTlsFile } from "@/utils/tls-upload"
import {
  requestRestartWithRecovery,
} from "@/utils/restart-flow"
import { paletteAsset } from "@/utils/workspaces"

let botKey = 0
const emptyBot = () => ({ localKey: `bot-${++botKey}`, id: "", secret: "", use_websocket: true, intent: { c2c_group_at_messages: true, at_messages: false, guild_messages: false, direct_message: false, interaction: false, group_members: false }, shard: null, saved: false, probing: false, removing: false, probeResult: "", probeError: null })
const emptyRegistration = () => ({ visible: false, starting: false, registrationId: "", qrDataUrl: "", qrUrl: "", status: "idle", error: "", interval: 2, expiresAt: 0, bot: {}, restartAvailable: false, accessUrls: [], accessTargets: [] })

export default {
  name: "ProtocolSetting",
  components: { QQDiagnostic, QQSuperuserBind, QQPresentation: () => import("@/components/protocol/QQPresentation.vue") },
  data() {
    return {
      selectedPlatform: "qq_official", loading: false, saving: false, statusLoading: false,
      statusConfirmed: false, statusSequence: 0, configurationSequence: 0, registrationSequence: 0, registrationPolling: "",
      qqIntentOptions: [
        { key: "c2c_group_at_messages", label: "官方群 / C2C" },
        { key: "at_messages", label: "频道 @消息" },
        { key: "guild_messages", label: "频道消息（需权限）" },
        { key: "direct_message", label: "频道私信" },
        { key: "interaction", label: "按钮回调" },
        { key: "group_members", label: "群成员变更" }
      ],
      status: { onebot_v11_connected: false, qq_official_enabled: false, qq_official_connected: false, telegram_enabled: false, telegram_connected: false, qq_webhook_mode: "external", qq_webhook_callback_url: null, connections: [], qq_bots: [], onebot_v11_reverse_ws_path: "/onebot/v11/ws", qq_webhook_path: "/qq/webhook" },
      configuration: { revision: "", launcher_managed: false, onebot: { access_token: "" }, qq: { bots: [] } },
      onebotToken: "", onebotHost: "", qqSetupMode: "scan", qqWorkspace: "connection", logoUrl: paletteAsset("bot-mark.svg"), registration: emptyRegistration(), registrationTimer: null,
      telegramEnabled: false,
      qqForm: { enabled: false, proactive_fallback: true, bots: [], webhook_mode: "external", public_base_url: "", listen_host: "0.0.0.0", listen_port: 443, tls_certfile: "", tls_keyfile: "" },
      originalProtocol: "",
      tlsAccept: TLS_ACCEPT, tlsFiles: {}, tlsPickKey: "",
      tlsFields: [{ key: "tls_certfile", kind: "cert", label: "证书链文件", placeholder: "C:\\certs\\fullchain.pem" }, { key: "tls_keyfile", kind: "key", label: "私钥文件", placeholder: "C:\\certs\\privkey.pem" }],
    }
  },
  computed: {
    savedQQBots() { return (this.configuration.qq?.bots || []).map(bot => ({ id: String(bot.id), name: this.status.qq_bots.find(item => item.app_id === String(bot.id))?.username || "" })) },
    endpoint() { return this.statusConfirmed ? this.status.onebot_endpoint || {} : {} },
    savedEndpoint() { return this.configuration.onebot.configured_endpoint || {} },
    protocolDirty() { return Boolean(this.originalProtocol && this.protocolSnapshot() !== this.originalProtocol) },
    canCopyEndpoint() { return Boolean(this.endpoint.url && ['tls_not_enabled', 'tls_certificate_identity_ok'].includes(this.endpoint.code)) },
    endpointSource() { return !this.statusConfirmed ? '运行状态未确认' : this.endpoint.host_source === 'configured' ? '来源：当前生效的反向连接主机' : '来源：页面访问主机，协议与端口取自本次启动' },
    onebotWebSocketUrl() { return this.endpoint.url || "连接地址暂不可用" },
    onebotEndpointWarning() { if (!this.statusConfirmed) return '运行状态尚未确认，请刷新状态；已保存配置不代表当前可连接。'; const messages = { connection_host_invalid: '无法生成连接地址，请填写有效的主机名或 IP。', tls_certificate_name_mismatch: "连接主机不在证书名称中，协议端会拒绝 TLS 连接。请设置匹配证书的域名。", tls_certificate_time_invalid: "证书尚未生效或已过期，请更换有效证书。", tls_certificate_san_missing: "证书缺少 SAN（主题备用名称），协议端会拒绝 TLS 连接。请使用包含域名或 IP 的证书。", tls_certificate_unavailable: "无法检查证书，请核对真寻证书配置。", tls_not_enabled: "当前连接未加密，Token 将明文传输。" }; return messages[this.endpoint.code] || "" },
    hasAnyConnection() { return this.status.connections.length > 0 },
    hasWebhookBots() { return this.qqForm.bots.some((bot) => !bot.use_websocket) },
    configuredBotRows() {
      return this.qqForm.bots
        .filter((bot) => bot.id)
        .map((configured) => {
          const runtime = this.status.qq_bots.find((item) => item.app_id === configured.id) || {}
          return {
            app_id: configured.id,
            mode: configured.use_websocket ? "websocket" : "webhook",
            state: this.qqForm.enabled ? runtime.state || "connecting" : "disabled",
            connected: Boolean(runtime.connected),
            username: runtime.username || "",
            avatar_url: runtime.avatar_url || "",
            error: runtime.error || null,
            configured,
          }
        })
    },
    telegramConnections() { return this.status.connections.filter((bot) => bot.adapter === "Telegram") },
    telegramStatus() { return this.status.telegram_connected ? "已连接" : this.status.telegram_enabled ? "等待连接" : "未启用" },
    platforms() { return [{ key: "qq_official", short: "QQ", name: "QQ 官方机器人", description: "扫码接入 · 官方 WebSocket", connected: this.status.qq_official_connected, status: this.status.qq_official_connected ? "已连接" : this.qqForm.enabled ? "等待连接" : "未接入" }, { key: "onebot_v11", short: "OB", name: "OneBot V11", description: "高级接入 · 反向 WebSocket", connected: this.status.onebot_v11_connected, status: this.status.onebot_v11_connected ? "已连接" : "未连接" }, { key: "telegram", short: "TG", name: "Telegram", description: "可选适配器 · .env 配置", connected: this.status.telegram_connected, status: this.telegramStatus }] },
    callbackUrl() { return this.status.qq_webhook_callback_url || (this.qqForm.public_base_url ? `${this.qqForm.public_base_url.replace(/\/$/, "")}/qq/webhook` : "") },
    callbackReady() { return Boolean(this.callbackUrl && this.status.qq_webhook_ingress?.state === "ready" && this.status.qq_bots.some((bot) => bot.mode === "webhook" && bot.connected)) },
    callbackDescription() { if (!this.status.qq_official_enabled) return "QQ适配器尚未启用，已保存的修改需要重启生效。"; if (!this.status.qq_webhook_callback_url) return "当前运行配置没有公网回调地址。"; if (this.status.qq_webhook_mode === "external") return "外部HTTPS反代状态尚未验证；账号在线不代表公网回调可达。"; if (this.status.qq_webhook_ingress?.state !== "ready") return "内置HTTPS入口尚未确认监听，请检查生命周期中的入口状态。"; if (!this.callbackReady) return "内置HTTPS入口已监听，Webhook账号尚未就绪。"; return "内置HTTPS入口已监听且Webhook账号在线；公网DNS、证书信任与平台回调仍需验证。" },
    registrationTitle() { return { pending: "等待扫码", completed: "机器人接入成功", expired: "二维码已过期", error: "接入未完成" }[this.registration.status] || "正在创建二维码" },
    registrationDescription() { if (this.registration.status === "completed" && !this.registration.restartRequired) return "配置已保存，已生效。"; if (this.registration.status === "completed") return "配置已保存，重启后生效。"; if (this.registration.status === "expired" || this.registration.status === "error") return ""; return "使用手机 QQ 扫描二维码，并按页面提示选择或创建机器人。" },
  },
  async mounted() { await Promise.all([this.loadConfiguration(), this.loadStatus()]) },
  beforeDestroy() { this.statusSequence++; this.configurationSequence++; this.registrationSequence++; this.clearRegistrationTimer(); void this.cancelRegistrationSession(); clearDirtyState("protocol-configuration") },
  watch: {
    qqForm: { deep: true, handler() { this.updateDirtyState() } },
    onebotToken() { this.updateDirtyState() },
    onebotHost() { this.updateDirtyState() },
    telegramEnabled() { this.updateDirtyState() },
  },
  methods: {
    async loadConfiguration() {
      const sequence = ++this.configurationSequence
      const snapshot = this.protocolSnapshot()
      this.loading = true
      try { const response = await this.getRequest(`${this.$root.prefix}/protocol/configuration`, {}, { suppressErrorToast: true }); if (sequence !== this.configurationSequence || snapshot !== this.protocolSnapshot()) return; if (!response || !response.suc) throw new Error(response && response.info); this.configuration = response.data; this.onebotHost = response.data.onebot.reverse_ws_host || ""; this.onebotToken = response.data.onebot.access_token || ""; this.telegramEnabled = Boolean(response.data.telegram?.enabled); const qq = response.data.qq; this.qqForm = { enabled: qq.enabled, proactive_fallback: qq.proactive_fallback !== false, bots: (qq.bots || []).map((bot) => ({ ...emptyBot(), ...bot, saved: true, use_websocket: Boolean(qq.bot_modes?.[bot.id]) })), webhook_mode: qq.webhook_mode || "external", public_base_url: qq.public_base_url || "", listen_host: qq.listen_host || "0.0.0.0", listen_port: qq.listen_port || 443, tls_certfile: qq.tls_certfile || "", tls_keyfile: qq.tls_keyfile || "" }; this.tlsFiles = {}; this.originalProtocol = this.protocolSnapshot(); clearDirtyState("protocol-configuration") }
      catch (error) { if (sequence === this.configurationSequence) this.$message.error(apiErrorDetail(error, "机器人配置读取失败。")) } finally { if (sequence === this.configurationSequence) this.loading = false }
    },
    async loadStatus() {
      const sequence = ++this.statusSequence
      this.statusLoading = true
      try {
        const response = await this.getRequest(`${this.$root.prefix}/protocol/status`, {}, { suppressErrorToast: true })
        if (sequence !== this.statusSequence) return
        if (!response || !response.suc) throw new Error('protocol_status_unavailable')
        this.status = response.data
        this.statusConfirmed = Boolean(response.data.onebot_endpoint)
      } catch (error) {
        if (sequence === this.statusSequence) this.statusConfirmed = false
      } finally { if (sequence === this.statusSequence) this.statusLoading = false }
    },
    protocolSnapshot() { return JSON.stringify({ onebotHost: this.onebotHost, onebotToken: this.onebotToken, telegramEnabled: this.telegramEnabled, tls: Object.keys(this.tlsFiles), qq: { ...this.qqForm, bots: this.qqForm.bots.map(({ probing, removing, probeResult, probeError, localKey, saved, ...bot }) => bot) } }) },
    updateDirtyState() { if (this.originalProtocol) setDirtyState("protocol-configuration", this.protocolSnapshot() !== this.originalProtocol) },
    clearRegistrationTimer() { if (this.registrationTimer) window.clearTimeout(this.registrationTimer); this.registrationTimer = null },
    async startRegistration() {
      const sequence = ++this.registrationSequence
      this.clearRegistrationTimer()
      const oldId = this.registration.registrationId
      this.registration = { ...emptyRegistration(), visible: true, starting: true, status: "starting" }
      let createdId = ""
      try {
        const cancelled = await this.cancelRegistrationSession(oldId)
        if (sequence !== this.registrationSequence) return
        if (cancelled?.status === "completed") { this.completeRegistration(cancelled); return }
        const response = await this.postRequest(`${this.$root.prefix}/protocol/qq/registration/start`, {}, { suppressErrorToast: true })
        if (!response?.suc) throw new Error(response?.info)
        createdId = response.data.registration_id
        if (sequence !== this.registrationSequence) { await this.cancelRegistrationSession(createdId); return }
        this.registration.registrationId = createdId
        const QRModule = await import(/* webpackChunkName: "qrcode" */ "qrcode")
        const qrDataUrl = await (QRModule.default || QRModule).toDataURL(response.data.qr_url, { width: 260, margin: 1, errorCorrectionLevel: "M" })
        if (sequence !== this.registrationSequence) { await this.cancelRegistrationSession(createdId); return }
        this.registration = { ...emptyRegistration(), visible: true, registrationId: createdId, qrDataUrl, qrUrl: response.data.qr_url, status: "pending", interval: response.data.interval || 2, expiresAt: Date.now() + (response.data.expires_in || 600) * 1000 }
        this.scheduleRegistrationPoll(0)
      } catch (error) {
        if (createdId) await this.cancelRegistrationSession(createdId)
        if (sequence === this.registrationSequence) this.registrationError(error, "二维码生成失败，请稍后重试。")
      }
    },
    scheduleRegistrationPoll(delay) {
      this.clearRegistrationTimer()
      const sequence = this.registrationSequence
      this.registrationTimer = window.setTimeout(() => { if (sequence === this.registrationSequence) void this.pollRegistration() }, delay == null ? this.registration.interval * 1000 : delay)
    },
    registrationError(error, fallback) {
      const code = error?.response?.data?.detail?.code
      this.clearRegistrationTimer()
      this.registration.starting = false
      this.registration.status = ["registration_expired", "registration_cancelled"].includes(code) ? "expired" : "error"
      this.registration.qrDataUrl = ""; this.registration.qrUrl = ""
      this.registration.error = apiErrorDetail(error, fallback)
    },
    completeRegistration(data) {
      this.clearRegistrationTimer()
      this.registration = { ...this.registration, starting: false, status: "completed", registrationId: "", qrDataUrl: "", qrUrl: "", error: "", bot: data.bot || {}, restartRequired: data.restart_required !== false, restartAvailable: Boolean(data.restart_available), accessUrls: data.access_urls || [], accessTargets: data.access_targets || [] }
      this.configuration.revision = data.revision
      notifyRestartStatusChanged()
      void this.loadConfiguration()
    },
    async pollRegistration() {
      const id = this.registration.registrationId
      const sequence = this.registrationSequence
      if (!id || this.registration.status !== "pending" || this.registrationPolling === id) return
      const current = () => sequence === this.registrationSequence && id === this.registration.registrationId
      const expire = () => { this.clearRegistrationTimer(); this.registration.status = "expired"; this.registration.qrDataUrl = ""; this.registration.qrUrl = "" }
      if (Date.now() >= this.registration.expiresAt) { expire(); return }
      this.registrationPolling = id
      try {
        const response = await this.postRequest(`${this.$root.prefix}/protocol/qq/registration/${encodeURIComponent(id)}/poll`, {}, { suppressErrorToast: true })
        if (!current()) return
        if (!response?.suc) throw new Error(response?.info)
        if (response.data.status === "expired") { expire(); return }
        if (response.data.status === "completed") { this.completeRegistration(response.data); return }
        this.scheduleRegistrationPoll((response.data.retry_after || this.registration.interval) * 1000)
      } catch (error) { if (current()) this.registrationError(error, "扫码状态查询失败，请重新生成。") }
      finally { if (this.registrationPolling === id) this.registrationPolling = "" }
    },
    async cancelRegistrationSession(id = this.registration.registrationId) {
      if (this.registration.registrationId === id) this.registration.registrationId = ""
      if (!id) return
      try { const response = await this.deleteRequest(`${this.$root.prefix}/protocol/qq/registration/${encodeURIComponent(id)}`, {}, { suppressErrorToast: true }); return response?.data }
      catch (error) { /* Expired sessions are also cleared by the server TTL. */ }
    },
    async closeRegistration(done) {
      const sequence = ++this.registrationSequence
      this.clearRegistrationTimer()
      this.registration.visible = false
      this.registration.qrDataUrl = ""; this.registration.qrUrl = ""
      if (typeof done === "function") done()
      const result = await this.cancelRegistrationSession()
      if (sequence === this.registrationSequence && result?.status === "completed") { this.completeRegistration(result); this.$message.info("机器人配置已保存，取消未撤销本次接入。") }
    },
    openRegistrationUrl() { if (this.registration.qrUrl) window.open(this.registration.qrUrl, "_blank", "noopener,noreferrer") },
    addBot() { this.qqForm.bots.push(emptyBot()) },
    async removeBot(bot, index) {
      if (!bot.id || !bot.saved) { this.qqForm.bots.splice(index, 1); return }
      try { await this.$confirm("此操作只会从真寻本地配置中移除凭据，不会删除QQ开放平台中的机器人。", "移除机器人", { type: "warning", confirmButtonText: "确认移除" }) } catch (error) { return }
      bot.removing = true
      try {
        const url = `${this.$root.prefix}/protocol/qq/bots/${encodeURIComponent(bot.id)}?expected_revision=${encodeURIComponent(this.configuration.revision)}`
        const response = await this.deleteRequest(url, {}, { suppressErrorToast: true })
        if (!response || !response.suc) throw new Error(response && response.info)
        this.configuration.revision = response.data.revision
        this.qqForm.bots.splice(index, 1)
        this.qqForm.enabled = response.data.qq_enabled
        this.originalProtocol = this.protocolSnapshot(); clearDirtyState("protocol-configuration")
        await handleApplyResult(this, response, {
          restartPrompt: "机器人已移除，需要重启后停止当前连接。",
          returnRoute: "/protocol",
        })
      } catch (error) { this.$message.error(apiErrorDetail(error, "机器人移除失败。")) }
      finally { bot.removing = false }
    },
    removeConfiguredBot(row) {
      const index = this.qqForm.bots.indexOf(row.configured)
      if (index >= 0) return this.removeBot(row.configured, index)
    },
    onSuperuserBound(data) {
      if (data && data.revision) this.configuration.revision = data.revision
    },
    canProbeBot(bot) { return Boolean(bot.id && bot.secret) },
    async probeBot(bot) { bot.probing = true; bot.probeResult = ""; bot.probeError = null; try { const response = await this.postRequest(`${this.$root.prefix}/protocol/qq/probe`, { id: bot.id, secret: bot.secret || null }, { suppressErrorToast: true }); if (!response || !response.suc) throw new Error(response && response.info); bot.probeResult = response.data.username || response.data.bot_id || "凭据有效" } catch (error) { bot.probeError = apiErrorDiagnostic(error, "凭据验证失败。") } finally { bot.probing = false } },
    pickTls(key) { this.tlsPickKey = key; this.$refs.tlsInput.click() },
    tlsSelected(event) {
      const [file] = event.target.files
      event.target.value = ""
      if (file && this.tlsPickKey) this.$set(this.tlsFiles, this.tlsPickKey, file)
      this.updateDirtyState()
    },
    async saveConfiguration() {
      if (this.saving) return
      ++this.configurationSequence
      this.loading = false
      this.saving = true
      try {
        for (const item of this.tlsFields) {
          if (!this.tlsFiles[item.key]) continue
          this.qqForm[item.key] = await uploadTlsFile(this, item.kind, this.tlsFiles[item.key])
          this.$delete(this.tlsFiles, item.key)
        }
      } catch (error) { this.saving = false; return this.$message.error(apiErrorDetail(error, "证书上传失败。")) }
      const submittedSnapshot = this.protocolSnapshot()
      try {
        const response = await this.putRequest(`${this.$root.prefix}/protocol/configuration`, {
          expected_revision: this.configuration.revision,
          onebot_reverse_ws_host: this.onebotHost,
          onebot_access_token: this.onebotToken,
          qq_enabled: this.qqForm.enabled,
          qq_proactive_fallback: this.qqForm.proactive_fallback,
          telegram_enabled: this.telegramEnabled,
          qq_bots: this.qqForm.bots.map((bot) => ({ id: bot.id, secret: bot.secret, use_websocket: bot.use_websocket, intent: bot.intent, shard: bot.shard })),
          qq_webhook_mode: this.qqForm.webhook_mode,
          qq_webhook_public_base_url: this.qqForm.public_base_url,
          qq_webhook_listen_host: this.qqForm.listen_host,
          qq_webhook_listen_port: this.qqForm.listen_port,
          qq_webhook_tls_certfile: this.qqForm.tls_certfile,
          qq_webhook_tls_keyfile: this.qqForm.tls_keyfile,
        })
        if (!response || !response.suc || response.data?.apply_mode === 'failed') throw new Error(response && response.info)
        this.configuration.revision = response.data.revision
        this.configuration.onebot = { ...this.configuration.onebot, ...response.data.onebot }
        this.originalProtocol = submittedSnapshot
        this.updateDirtyState()
        await handleApplyResult(this, response, {
          restartPrompt: "协议配置已保存，需要重启后生效。",
          returnRoute: "/protocol",
          recoveryMessage: "协议端将在新进程中使用更新后的配置。",
        })
      }
      catch (error) { this.$message.error(apiErrorDetail(error, "机器人配置保存失败。")) } finally { this.saving = false }
    },
    async restartRegistration() {
      if (!this.registration.restartAvailable) return
      await requestRestartWithRecovery(this, {
        request: () => this.postRequest(`${this.$root.prefix}/system/configuration/restart`, {}),
        recovery: { policy: "preserve", returnRoute: "/protocol", message: "QQ 官方机器人将在新进程中建立 WebSocket 长连接。", accessUrls: this.registration.accessUrls, accessTargets: this.registration.accessTargets },
      })
      this.registration.visible = false
    },
    qqStateLabel(bot) { return bot.connected ? "在线" : { disabled: "已停用", authorizing: "鉴权中", gateway: "获取Gateway", connecting: "连接中", reconnecting: "重连中", failed: "连接失败" }[bot.state] || "等待连接" },
    async copyText(value) { try { await navigator.clipboard.writeText(value) } catch (error) { const input = document.createElement("textarea"); input.value = value; input.style.position = "fixed"; input.style.opacity = "0"; document.body.appendChild(input); input.select(); document.execCommand("copy"); input.remove() } this.$message.success("已复制") },
  },
}
</script>

<style lang="scss" scoped>
.endpoint-section { padding: 18px 0; border-bottom: 1px solid var(--border-color-light); min-width: 0; }
.endpoint-section h3 { margin: 0 0 10px; font-size: 16px; }
.endpoint-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-bottom: 10px; }
.endpoint-heading h3 { margin: 0; }
.endpoint-section .el-alert { margin-top: 10px; }
.candidate-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--border-color-light); }
.candidate-row:last-child { border-bottom: 0; }
.candidate-row code { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.candidate-actions { display: flex; flex-shrink: 0; gap: 8px; }
.candidate-actions .el-button + .el-button { margin-left: 0; }
.saved-endpoint code { overflow-wrap: anywhere; }
@media (max-width: 640px) { .candidate-row { align-items: stretch; flex-direction: column; } .copy-field { align-items: flex-start; } .copy-field > .el-button { flex-shrink: 0; } }
.protocol-page { height: 100%; overflow-y: auto; padding-bottom: 84px; }.section-heading, .bot-list-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }.section-heading p, .bot-list-heading p { margin: 0; color: var(--text-color-secondary); line-height: 1.6; }
.overall-status { display: flex; flex-shrink: 0; align-items: center; gap: 8px; padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 16px; font-size: 13px; color: var(--text-color-secondary); }.overall-status span { width: 8px; height: 8px; border-radius: 50%; background: var(--text-color-placeholder); }.overall-status.online { color: var(--success-color); }.overall-status.online span { background: var(--success-color); }
.platform-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }.platform-card { display: flex; align-items: center; gap: 12px; min-height: 76px; padding: 13px 15px; border: 1px solid var(--border-color); border-radius: 8px; color: var(--text-color); background: var(--bg-color-secondary); cursor: pointer; text-align: left; transition: border-color .15s, box-shadow .15s; }.platform-card:hover { border-color: var(--primary-color-light-5); }.platform-card.active { border-color: var(--primary-color); box-shadow: 0 0 0 3px var(--primary-shadow); }.platform-card > span:nth-child(2) { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 4px; }.platform-card small { color: var(--text-color-secondary); }.platform-icon { display: grid; width: 42px; height: 42px; place-items: center; border-radius: 7px; color: #fff; font-weight: 700; background: #6551bd; }.platform-icon.qq_official { background: #08728e; }.platform-icon.telegram { background: #146fa3; }
.configuration-section, .scan-panel, .connected-list, .manual-settings { padding: 18px; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-color-secondary); }.scan-panel { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 20px; }.scan-icon { display: grid; width: 58px; height: 58px; place-items: center; border-radius: 7px; color: #087f96; background: rgba(8,145,178,.1); font-size: 28px; }.scan-copy h2 { margin: 8px 0 6px; }.scan-copy p { margin: 0; color: var(--text-color-secondary); line-height: 1.6; }
.connected-list { margin-top: 14px; }.connection-row { display: grid; grid-template-columns: auto minmax(140px, auto) 1fr auto auto; align-items: center; gap: 10px; padding: 13px 0; border-top: 1px solid var(--border-color-light); }.connection-identity { display: flex; min-width: 0; flex-direction: column; gap: 2px; }.connection-identity small, .connection-row > span:nth-child(3) { color: var(--text-color-secondary); }.connection-error { grid-column: 2 / -1; width: 100%; }
.qq-mode-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 14px; padding: 12px 14px; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-color-secondary); }.adapter-controls { display: flex; align-items: center; gap: 10px; color: var(--text-color-secondary); font-size: 13px; }.proactive-label { margin-left: 8px; cursor: help; }.telegram-controls { justify-content: flex-end; margin-top: 16px; }
.advanced-settings { margin-top: 14px; border: 0; }.advanced-title { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; }.advanced-settings ::v-deep .el-collapse-item__header { padding: 0 14px; border: 1px solid var(--border-color-light); color: var(--text-color); background: var(--bg-color-secondary); }.advanced-settings ::v-deep .el-collapse-item__wrap { border: 0; background: transparent; }.advanced-settings ::v-deep .el-collapse-item__content { padding: 12px 0 0; }
.section-heading { padding-bottom: 18px; border-bottom: 1px solid var(--border-color-light); }.section-heading h2, .bot-list-heading h3, .section-heading h3 { margin: 0 0 5px; }.section-heading.compact { padding-bottom: 12px; }.switch-line { display: flex; align-items: center; gap: 10px; }.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; padding-top: 18px; }.span-2 { grid-column: span 2; }.copy-field { display: flex; gap: 8px; padding: 8px 8px 8px 12px; border: 1px solid var(--border-color-light); border-radius: 5px; background: var(--bg-color); }.copy-field code { min-width: 0; flex: 1; overflow-wrap: anywhere; }.field-actions, .probe-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 6px; color: var(--text-color-secondary); font-size: 12px; }.danger-text { color: var(--danger-color, #e05260) !important; }.field-help { margin: 5px 0 0; color: var(--text-color-secondary); font-size: 12px; }
.bot-list-heading { align-items: center; margin-top: 16px; padding: 18px 0 12px; }.bot-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }.bot-entry { min-width: 0; padding: 16px; border: 1px solid var(--border-color-light); border-radius: 7px; background: var(--bg-color); }.bot-entry header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 9px; }.bot-empty { display: flex; grid-column: 1 / -1; min-height: 150px; align-items: center; justify-content: center; flex-direction: column; gap: 8px; border: 1px dashed var(--border-color-light); border-radius: 7px; color: var(--text-color-secondary); }.bot-empty i { color: var(--primary-color); font-size: 30px; }.bot-empty strong { color: var(--text-color); }.probe-success { color: var(--success-color); }.probe-diagnostic { margin-top: 10px; }.muted { color: var(--text-color-secondary); }.builtin-settings { margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--border-color-light); }.callback-panel { display: flex; align-items: center; gap: 14px; margin-top: 20px; padding: 16px; border: 1px solid rgba(214,158,46,.4); border-radius: 7px; background: rgba(214,158,46,.06); }.callback-panel.ready { border-color: rgba(56,161,105,.4); background: rgba(56,161,105,.06); }.callback-state { font-size: 27px; color: #c59027; }.callback-panel.ready .callback-state { color: var(--success-color); }.callback-panel > div:nth-child(2) { min-width: 0; flex: 1; }.callback-panel p { margin: 4px 0; color: var(--text-color-secondary); }.callback-panel code { overflow-wrap: anywhere; color: var(--text-color); }
.manual-actions { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-color-light); }.manual-actions span { margin-right: auto; color: var(--text-color-secondary); font-size: 12px; }.qr-dialog-body { display: flex; align-items: center; flex-direction: column; text-align: center; }.qr-frame { display: grid; width: 282px; height: 282px; place-items: center; border: 1px solid var(--border-color-light); border-radius: 7px; background: #fff; }.qr-frame img { display: block; width: 260px; height: 260px; }.qr-frame > i { color: #8a9099; font-size: 38px; }.registered-bot { display: flex; align-items: center; flex-direction: column; gap: 7px; padding: 12px 0 4px; }.registered-bot span { color: var(--text-color-secondary); font-size: 12px; }.qr-dialog-body h3 { margin: 18px 0 7px; }.qr-dialog-body p { margin: 0 0 10px; color: var(--text-color-secondary); line-height: 1.6; }.qr-dialog-body .el-alert { margin-top: 8px; text-align: left; }
@media (max-width: 900px) { .form-grid, .bot-grid { grid-template-columns: 1fr; }.span-2 { grid-column: span 1; }.scan-panel { grid-template-columns: auto 1fr; }.scan-panel > .el-button { grid-column: 2; justify-self: start; }.callback-panel { align-items: flex-start; flex-direction: column; } }
@media (max-width: 640px) { .section-heading, .bot-list-heading { align-items: stretch; flex-direction: column; }.configuration-section, .scan-panel, .connected-list, .manual-settings { padding: 16px; }.connection-row { grid-template-columns: auto 1fr auto; }.connection-row > span:nth-child(3) { display: none; }.connection-row > .danger-text { grid-column: 3; grid-row: 1; }.connection-error { grid-column: 1 / -1; }.manual-actions { align-items: stretch; flex-direction: column; }.manual-actions span { margin: 0; }.field-actions, .probe-row { align-items: flex-start; flex-direction: column; }.qr-frame { width: min(282px, 78vw); height: min(282px, 78vw); }.qr-frame img { width: min(260px, 72vw); height: min(260px, 72vw); } }
.tls-hint { display: block; margin-top: 4px; font-size: 11px; line-height: 1.5; color: var(--text-color-secondary); overflow-wrap: anywhere; }
.qq-section-tabs { margin-bottom:20px; }
.connected-list + .manual-settings { margin-top:14px; }
@container workspace (max-width:960px) {
  .qq-mode-toolbar { flex-wrap:wrap; gap:10px; }
  .adapter-controls { flex-wrap:wrap; }
  .platform-grid { gap:8px; margin-bottom:14px; }
  .platform-card { padding:10px 6px; flex-direction:column; justify-content:center; gap:5px; text-align:center; }
  .platform-card small { display:none; }
  .platform-icon { width:30px; height:30px; font-size:13px; }
  .platform-card strong { font-size:13px; line-height:1.4; }
}
@container workspace (max-width:650px) {
  .adapter-controls { display:grid; width:100%; grid-template-columns:minmax(0,1fr) auto; gap:4px 12px; }
  .adapter-controls > .el-button { grid-column:1/-1; }
  .proactive-label { margin-left:0; }
  .scan-panel { display:flex; flex-direction:column; align-items:stretch; gap:12px; }
  .scan-icon { display:none; }
  .scan-copy h2 { font-size:16px; margin:0 0 5px; }
  .scan-copy p { font-size:13px; }
  .qq-section-tabs { margin-bottom:12px; }
}
@container workspace (max-width:560px) {
  .platform-card { min-height:66px; padding:8px 2px; }
  .platform-icon { display:none; }
  .platform-card > span:nth-child(2) { flex:none; }
  .platform-card strong { font-size:12px; }
}
</style>
