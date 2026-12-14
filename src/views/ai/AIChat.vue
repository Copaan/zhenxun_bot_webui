<template>
  <main class="zx-page ai-chat-page" :class="{ 'console-page': tab === 'console', 'persona-page': tab === 'persona' }" v-loading="loading">
    <header class="zx-page-header">
      <div>
        <div class="title-row">
          <h1>{{ pageTitle }}</h1>
          <div v-if="tab === 'console'" class="global-switch" :class="{ enabled: chatEnabled }">
            <el-switch
              :value="chatEnabled"
              aria-label="AI 总开关"
              :disabled="busy === 'switch' || !switchRevision"
              @change="toggleChatSwitch"
            />
            <span class="switch-state">AI 总开关：{{ !switchRevision ? "未确认" : chatEnabled ? "开" : "关" }}</span>
          </div>
        </div>
      </div>
      <div class="zx-page-actions">
        <el-tag v-if="personaDirty" type="warning" size="small">人设未保存</el-tag>
        <el-button v-if="['start','console'].includes(tab)" size="small" icon="el-icon-sort" @click="openTask('dsh')">回复执行器{{ chatExecutor ? '：' + runnerNames[chatExecutor] : '' }}</el-button>
        <el-button v-if="tab === 'start'" size="small" icon="el-icon-setting" @click="configModule = 'ai_chat'">聊天设置</el-button>
        <el-button v-if="error || ['start','groups','persona','agent'].includes(tab)" size="small" icon="el-icon-refresh" @click="reload">重新加载</el-button>
      </div>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-alert
      v-if="!loading && !error && switchRevision && !chatEnabled && tab !== 'start'"
      type="warning"
      :closable="false"
      show-icon
      title="AI 已全局关闭，仍可修改设置。"
    >
      <el-button size="mini" type="primary" :loading="busy === 'switch'" @click="toggleChatSwitch(true)">立即启用</el-button>
    </el-alert>
    <p v-if="sectionLoading[tab]" class="section-loading" role="status"><i class="el-icon-loading"></i> 正在加载…</p>
    <el-alert v-if="sectionErrors[tab]" :title="sectionErrors[tab]" type="error" :closable="false" show-icon><el-button size="mini" @click="loadSection(tab, true)">重试当前页</el-button></el-alert>

    <div class="chat-tabs">
      <template v-if="tab === 'start'">
        <section class="zx-panel">
          <div class="zx-section-heading"><div><h2>配置清单</h2></div></div>
          <ol class="start-steps">
            <li v-for="(step, index) in steps" :key="step.key" :class="{ done: step.done }">
              <span class="step-mark"><i v-if="step.done" class="el-icon-check"></i><template v-else>{{ index + 1 }}</template></span>
              <div class="step-body"><strong>{{ step.title }}</strong><p v-if="step.description">{{ step.description }}</p></div>
              <el-switch v-if="step.key === 'switch'" :value="chatEnabled" aria-label="AI 总开关" :disabled="busy === 'switch' || !switchRevision" @change="toggleChatSwitch" />
              <el-button
                v-else
                size="small"
                :type="step.done ? 'default' : 'primary'"
                @click="step.run"
              >{{ step.label }}</el-button>
            </li>
          </ol>
        </section>
      </template>

      <template v-if="tab === 'persona'">
        <div class="persona-layout" :class="{'editing-persona':mobilePersona}">
          <aside class="zx-panel persona-list">
            <el-button type="primary" size="small" icon="el-icon-plus" class="full" @click="selectPersona(null)">新建人设</el-button>
            <button v-for="item in personas" :key="item.id" type="button" class="persona-item" :class="{ active: draft.id === item.id }" @click="selectPersona(item)">
              <span>{{ item.name }}</span>
              <span class="persona-tags"><el-tag v-if="item.is_default" size="mini" type="success">默认</el-tag><el-tag v-if="!item.enabled" size="mini" type="info">停用</el-tag><el-tag v-if="item.group_ids.length" size="mini">{{ item.group_ids.length }} 个群</el-tag><el-tag v-if="item.user_ids.length" size="mini">{{ item.user_ids.length }} 个私聊用户</el-tag></span>
            </button>
            <p v-if="!personas.length" class="muted">未设置人设，使用内置默认。</p>
          </aside>
          <section class="zx-panel persona-editor" @focusin="mobilePersona = true" @pointerdown="mobilePersona = true">
            <button class="pocket-return" type="button" @click="mobilePersona = false">← 人设列表</button>
            <div class="zx-section-heading"><div><h2>{{ draft.id ? `编辑「${original.name}」` : "新建人设" }}</h2><p>下一条消息起生效。切换人设保留历史。</p></div></div>
            <el-form label-position="top">
              <div class="form-row">
                <el-form-item label="人设名称"><el-input v-model="draft.name" label="人设名称" maxlength="64" /></el-form-item>
                <el-form-item label="启用"><el-switch v-model="draft.enabled" aria-label="启用人设" /></el-form-item>
              </div>
              <el-form-item label="身份与背景设定"><el-input v-model="draft.prompt" type="textarea" :rows="8" maxlength="20000" show-word-limit placeholder="描述角色身份、背景、性格、知识边界和相处方式" /></el-form-item>
              <el-form-item label="表达风格"><el-input v-model="draft.style" type="textarea" :rows="2" maxlength="2000" placeholder="例如：简短、自然、避免客服口吻" /></el-form-item>
              <el-form-item label="语气样例"><el-input v-model="draft.toneText" type="textarea" :rows="3" placeholder="每行一条，最多 12 条" /></el-form-item>
              <el-form-item label="示例对话"><el-input v-model="draft.dialogueText" type="textarea" :rows="5" placeholder="每段一组示例对话，段落之间留一个空行，最多 12 段" /></el-form-item>
              <div class="form-row">
                <el-form-item label="模型"><el-select v-model="draft.model" clearable filterable allow-create placeholder="使用默认对话模型" class="full"><el-option v-for="name in chatModels" :key="name" :label="name" :value="name" /></el-select></el-form-item>
              </div>
              <el-form-item label="可用工具"><el-checkbox v-model="draft.limitTools">只提供选中的工具</el-checkbox><el-select v-if="draft.limitTools" v-model="draft.tools" multiple placeholder="不提供工具" class="full"><el-option v-for="item in tools" :key="item.name" :label="item.label" :value="item.name" /></el-select><small v-else class="muted tools-hint">联网搜索、角色识别、Agent 等仍受各自全局开关控制。</small></el-form-item>
              <el-form-item label="技能"><el-checkbox v-model="draft.limitSkills">只使用选中的技能</el-checkbox><el-select v-if="draft.limitSkills" v-model="draft.skills" multiple placeholder="不使用技能" class="full"><el-option v-for="item in skillList" :key="item.name" :label="item.name" :value="item.name"><span>{{ item.name }}</span><small class="muted"> {{ item.description }}</small></el-option></el-select></el-form-item>
              <el-form-item label="子代理"><el-select v-model="draft.subagents" multiple :multiple-limit="10" placeholder="不使用子代理" class="full"><el-option v-for="item in personas.filter((p) => p.id !== draft.id)" :key="item.id" :label="item.name" :value="item.id" /></el-select><small class="muted tools-hint">子代理使用其自身的模型与工具，不可二次转交。</small></el-form-item>
              <el-form-item label="绑定群"><el-select v-model="draft.group_ids" multiple filterable allow-create default-first-option placeholder="输入或选择群号" class="full"><el-option v-for="group in groups" :key="group.group_id" :label="`${group.group_name || group.group_id}（${group.group_id}）`" :value="group.group_id" /></el-select><small class="muted tools-hint">未绑定群时可设为默认人设。</small></el-form-item>
              <el-form-item label="绑定私聊用户"><el-select v-model="draft.user_ids" multiple filterable allow-create default-first-option placeholder="输入用户 ID 后回车" class="full" /></el-form-item>
              <el-form-item label="出错提示"><el-input v-model="draft.error_message" maxlength="500" placeholder="留空使用默认提示" /></el-form-item>
            </el-form>
            <div class="editor-actions">
              <el-button v-if="draft.id" type="danger" plain size="small" @click="deletePersona">删除</el-button>
              <el-button v-if="draft.id && !original.is_default" size="small" @click="setDefault">设为默认</el-button>
              <el-button v-if="draft.id" size="small" icon="el-icon-chat-dot-round" @click="openConsole(draft.id)">在控制台试聊</el-button>
              <span class="spacer"></span>
              <el-button size="small" :disabled="!personaDirty" @click="selectPersona(draft.id ? original : null, true)">撤销修改</el-button>
              <el-button type="primary" size="small" :loading="busy === 'persona'" :disabled="!personaDirty || !draft.name.trim() || !draft.prompt.trim()" @click="savePersona">保存</el-button>
            </div>
          </section>
        </div>
      </template>

      <template v-if="tab === 'groups'">
        <section class="zx-panel">
          <div class="zx-section-heading"><div><h2>群基础设置</h2><p>单个账号的设置优先于群设置。</p></div><el-input v-model="groupSearch" size="small" clearable placeholder="搜索群号或群名" class="search" /></div>
          <el-table data-adaptive="groups" :cell-style="$tableLabel" ref="groupTable" :data="pagedGroups" size="small" row-key="group_id" empty-text="暂无群">
            <el-table-column label="开启" width="70"><template #default="{ row }"><el-switch v-model="row.enabled" :aria-label="`群 ${row.group_id} 的 AI 聊天`" @input="markGroup(row)" /></template></el-table-column>
            <el-table-column label="群" min-width="150"><template #default="{ row }"><div>{{ row.group_name || "未命名" }}</div><small class="muted">{{ row.group_id }}</small></template></el-table-column>
            <el-table-column label="人设" min-width="130"><template #default="{ row }"><el-select v-model="row.persona_id" @input="markGroup(row)" size="mini" clearable placeholder="默认"><el-option v-for="item in personas" :key="item.id" :label="item.enabled ? item.name : `${item.name}（停用）`" :value="item.id" /></el-select></template></el-table-column>
            <el-table-column label="模型" min-width="170"><template #default="{ row }"><el-select v-model="row.model" @input="markGroup(row)" size="mini" clearable filterable allow-create placeholder="跟随人设"><el-option v-for="name in chatModels" :key="name" :label="name" :value="name" /></el-select></template></el-table-column>
            <el-table-column label="账号场景设置" min-width="220">
              <template #default="{ row }">
                <el-select v-if="row.scene_targets && row.scene_targets.length" size="mini" :value="null" placeholder="选择机器人账号" @change="openScene">
                  <el-option v-for="target in row.scene_targets" :key="target.scene_id" :value="target.scene_id" :label="target.label + (target.overrides.length ? '（有显式覆盖）' : '（继承）')" />
                </el-select>
                <small v-else class="muted">暂无已连接账号或已有场景</small>
              </template>
            </el-table-column>
            <el-table-column label="插话判断概率" width="120"><template #default="{ row }"><el-input v-model="row.probabilityText" @input="markGroup(row)" size="mini" placeholder="全局" /></template></el-table-column>
            <el-table-column label="自动语音回复" width="135"><template #default="{ row }"><el-select v-model="row.voice_reply" @input="markGroup(row)" size="mini" clearable placeholder="全局"><el-option v-for="(label, value) in voiceNames" :key="value" :label="label" :value="value" /></el-select></template></el-table-column>
            <el-table-column label="知识库" min-width="220"><template #default="{ row }"><el-checkbox v-model="row.overrideKb" @input="markGroup(row)" class="override">覆盖</el-checkbox><el-select v-if="row.overrideKb" v-model="row.kbs" @input="markGroup(row)" size="mini" multiple placeholder="不使用知识库" class="words"><el-option v-for="kb in knowledgeBases" :key="kb.id" :label="kb.name" :value="kb.id" /></el-select><span v-else class="muted">全局</span></template></el-table-column>
            <el-table-column label="唤醒词" min-width="240"><template #default="{ row }"><el-checkbox v-model="row.overrideWords" @input="markGroup(row)" class="override">覆盖</el-checkbox><el-select v-if="row.overrideWords" v-model="row.words" @input="markGroup(row)" size="mini" multiple filterable allow-create default-first-option placeholder="不使用唤醒词" class="words" /><span v-else class="muted">全局</span></template></el-table-column>
            <el-table-column label="" width="90"><template #default="{ row }"><el-button size="mini" type="primary" plain :loading="busy === `group-${row.group_id}`" @click="saveGroup(row)">保存</el-button><small role="status">{{ groupFeedback[row.group_id] }}</small></template></el-table-column>
          </el-table>
          <el-pagination v-if="filteredGroups.length > 20" :current-page.sync="groupPage" :page-size="20" :total="filteredGroups.length" layout="total, prev, pager, next" />
        </section>
      </template>

      <template v-if="tab === 'proactive'">
        <section class="zx-panel"><AIProactive /></section>
      </template>

      <template v-if="tab === 'social'">
        <section class="zx-panel"><AISocial /></section>
      </template>

      <template v-if="tab === 'skills'">
        <section class="zx-panel"><AISkills /></section>
      </template>

      <template v-if="tab === 'knowledge'">
        <section class="zx-panel"><AIKnowledge :providers="providers" /></section>
      </template>

      <template v-if="tab === 'memory'">
        <section class="zx-panel"><AIMemory /></section>
      </template>

      <template v-if="tab === 'characters'">
        <section class="zx-panel"><AICharacters /></section>
      </template>

      <template v-if="tab === 'console'">
        <section class="console-frame">
          <AgentConsole @sessions="openTask('sessions')" @inspect="viewSession" :personas="personas" :initial-persona="consolePersona" :ai-enabled="chatEnabled" @done="onConsoleDone" @executor="chatExecutor = $event" />
        </section>
      </template>

      <template v-if="tab === 'agent'">

        <section class="zx-panel">
          <div class="zx-section-heading"><div><h2>Agent 权限</h2><p>各超管自行开启入口，全实例共享同一 Agent。</p><p class="muted">循环次数、并行调用与结果长度：<el-button v-if="menuAvailable('/ai')" type="text" size="mini" @click="$router.push({ path: '/ai', query: { section: 'settings', tab: 'agent' } })">前往 Agent 运行设置</el-button></p></div><el-button type="primary" size="small" :loading="busy === 'agent'" :disabled="!agentDirty" @click="saveAgent">保存</el-button></div>
          <el-form label-position="top" class="agent-form">
            <el-form-item label="仅超管可用的工具标识"><el-select class="tool-identifiers" v-model="agentDraft.restricted" multiple filterable allow-create default-first-option placeholder="输入完整工具标识"><el-option v-for="id in agentDraft.restricted" :key="id" :value="id" /></el-select></el-form-item>
          </el-form>
          <el-alert v-if="!agent.sandbox.ready" type="info" :closable="false" show-icon :title="`沙箱不可用（${agent.sandbox.reason}），沙箱工具不会提供给 Agent。`" />
        </section>

        <section class="zx-panel">
          <div class="zx-section-heading"><div><h2>内置 Agent · Docker 代码沙箱</h2><p>每会话独立容器，不挂载宿主目录，不继承宿主环境变量。</p></div><div class="heading-actions"><el-button size="small" icon="el-icon-refresh" :loading="busy === 'sandbox-load'" @click="loadSandbox()">检测环境</el-button><el-button type="primary" size="small" :loading="busy === 'sandbox'" :disabled="!sandboxDirty" @click="saveSandbox">保存</el-button></div></div>
          <div class="sandbox-status">
            <span><small class="muted">Docker</small><el-tag size="mini" :type="sandbox.docker.ok ? 'success' : 'danger'">{{ sandbox.docker.ok ? `已连接 ${sandbox.docker.version}` : "不可用" }}</el-tag></span>
            <span><small class="muted">镜像 {{ sandbox.image.name }}</small><el-tag size="mini" :type="sandbox.image.installed ? 'success' : 'warning'">{{ sandbox.image.installed ? `已安装 ${formatBytes(sandbox.image.size)}` : "未安装" }}</el-tag></span>
            <span><small class="muted">状态</small><el-tag size="mini" :type="sandbox.ready ? 'success' : 'info'">{{ sandbox.ready ? "可用" : sandbox.reason || "检测中" }}</el-tag></span>
          </div>
          <el-alert v-if="!sandbox.docker.ok && sandbox.docker.error" type="warning" :closable="false" show-icon :title="sandbox.docker.error" description="请在运行 Bot 的机器上安装并启动 Docker（Windows / macOS 可使用 Docker Desktop），然后点击“检测环境”。" />
          <div class="sandbox-install">
            <el-button size="small" :disabled="!sandbox.docker.ok || pulling" :loading="pulling" @click="pullImage">{{ sandbox.image.installed ? "重新拉取镜像" : "安装镜像" }}</el-button>
            <el-button size="small" :disabled="!sandbox.image.installed" :loading="busy === 'sandbox-test'" @click="testSandbox">测试运行</el-button>
            <template v-if="pulling"><el-progress :percentage="pullPercent" :stroke-width="10" class="pull-progress" /><small class="muted">{{ sandbox.pull.message }} {{ formatBytes(sandbox.pull.current) }} / {{ formatBytes(sandbox.pull.total) }}</small></template>
            <small v-else-if="sandbox.pull.status === 'done'" class="muted">镜像已安装，用时 {{ sandbox.pull.duration }} 秒</small>
            <small v-else-if="sandbox.pull.status === 'error'" class="error-text">安装失败：{{ sandbox.pull.message }}</small>
          </div>
          <pre v-if="sandboxTest" class="sandbox-output" :class="{ failed: !sandboxTest.ok }">{{ sandboxTest.ok ? "测试通过" : "测试失败" }}（{{ sandboxTest.duration }} 秒）
{{ sandboxTest.output }}</pre>
          <el-form label-position="top" class="agent-form">
            <div class="form-row">
              <el-form-item label="启用沙箱"><el-switch v-model="sandboxDraft.enable_sandbox" aria-label="启用沙箱" /></el-form-item>
              <el-form-item label="允许联网"><el-switch v-model="sandboxDraft.network" aria-label="允许沙箱联网" /></el-form-item>
            </div>
            <el-form-item label="镜像"><el-input v-model="sandboxDraft.docker_image" size="small" placeholder="python:3.12-slim" class="image-input" /><p class="muted">需要包含 python3；执行 javascript 需要带 node 的镜像。更换后需重新安装。</p></el-form-item>
            <div class="form-row">
              <el-form-item label="CPU（核）"><el-input-number v-model="sandboxDraft.cpus" label="CPU（核）" :min="0.1" :max="64" :step="0.5" :precision="1" size="small" /></el-form-item>
              <el-form-item label="内存（MB）"><el-input-number v-model="sandboxDraft.memory_mb" label="内存（MB）" :min="64" :max="65536" :step="128" size="small" /></el-form-item>
              <el-form-item label="单次执行超时（秒）"><el-input-number v-model="sandboxDraft.exec_timeout" label="单次执行超时（秒）" :min="5" :max="3600" size="small" /></el-form-item>
              <el-form-item label="闲置清理（秒，0 不清理）"><el-input-number v-model="sandboxDraft.cleanup_timeout" label="闲置清理（秒，0 不清理）" :min="0" :max="604800" :step="300" size="small" /></el-form-item>
            </div>
          </el-form>
          <p class="muted">资源与网络设置对新建的沙箱生效；清理运行中的沙箱可让新设置立即生效。</p>
          <el-table data-adaptive="" :cell-style="$tableLabel" :data="sandbox.sessions" size="small" empty-text="没有运行中的沙箱">
            <el-table-column prop="key" label="会话" min-width="220" />
            <el-table-column prop="image" label="镜像" min-width="140" />
            <el-table-column label="最近使用" min-width="150"><template #default="{ row }">{{ formatTime(row.last_active * 1000) }}</template></el-table-column>
            <el-table-column label="" width="90"><template #default="{ row }"><el-button size="mini" type="danger" plain :loading="busy === `clean-${row.key}`" @click="cleanSandbox(row.key)">清理</el-button></template></el-table-column>
          </el-table>
          <div v-if="sandbox.sessions.length > 1" class="add-rule"><el-button size="small" type="danger" plain :loading="busy === 'clean-all'" @click="cleanSandbox()">全部清理</el-button></div>
        </section>
      </template>
      <template v-if="tab === 'mcp'"><AIMcp /></template>
      <template v-if="tab === 'runs'">
        <section class="zx-panel run-workspace">
          <div class="zx-section-heading"><div><h2>近 30 天</h2></div><div class="heading-actions"><el-select v-model="runQuery.source" size="small" clearable placeholder="全部来源" class="run-filter" @change="loadAgent()"><el-option label="聊天" value="qq" /><el-option label="控制台" value="webui" /><el-option v-for="(label, value) in proactiveSources" :key="value" :label="label" :value="value" /></el-select><el-select v-model="runQuery.status" size="small" clearable placeholder="全部状态" class="run-filter" @change="loadAgent()"><el-option v-for="(label, value) in statusNames" :key="value" :label="label" :value="value" /></el-select><el-button size="small" icon="el-icon-refresh" @click="loadAgent()">刷新</el-button></div></div>
          <div class="run-split" :class="{ inspecting: selectedRun }" @keydown.esc.stop="closeRun">
            <div class="run-list">
              <p v-if="!agent.runs.length" class="muted no-runs"><img src="/palette/records.svg" alt="">暂无运行记录</p>
              <div v-else class="run-row headings"><span>时间</span><span>来源</span><span>输入</span><span class="model">模型</span><span>状态</span></div>
              <button v-for="row in agent.runs" :key="row.run_id" type="button" class="run-row" :data-run-id="row.run_id" :aria-pressed="selectedId === row.run_id" @click="loadRun(row, $event)">
                <span class="run-meta">
                  <time>{{ formatTime(row.created_at) }}</time>
                  <span class="source">{{ runSource(row) }}<small v-if="proactiveSources[row.source]"> · {{ proactiveSources[row.source] }}</small></span>
                </span>
                <strong class="ellipsis">{{ row.input || '无文本输入' }}</strong>
                <span class="model ellipsis">{{ row.model || '—' }}</span>
                <el-tag size="small" :type="statusTypes[row.status]">{{ runStatusLabel(row) }}</el-tag>
              </button>
            </div>
            <aside v-for="row in selectedRun ? [selectedRun] : []" :key="row.run_id" class="call-detail" aria-label="运行详情">
              <header><strong>运行详情</strong><button type="button" aria-label="关闭详情" @click="closeRun"><palette-icon name="close" /></button></header>
              <p>{{ formatTime(row.created_at) }} · {{ runSource(row) }} · {{ row.user_id }} {{ row.persona }}</p>
              <p>{{ runStatusLabel(row) }} · {{ row.model }} · {{ row.tools }} 次工具 · {{ row.tokens }} tokens · {{ (row.duration / 1000).toFixed(1) }}s</p>
              <strong>输入</strong><pre>{{ row.input }}</pre><strong>输出</strong><pre>{{ row.output || "无" }}</pre>
              <template v-if="row.error"><strong>运行说明</strong><pre>{{ row.error }}</pre></template>
              <template v-if="row.details && row.details.delivery">
                <p v-if="row.details.delivery.reply_kind">回复：{{ row.details.delivery.reply_issue === 'silent_marker' ? '模型选择沉默' : replyKinds[row.details.delivery.reply_kind] || row.details.delivery.reply_kind }}</p>
                <p v-if="['unknown', 'desktop_continues'].includes(row.details.external_stop_guarantee)" class="error-text">外部执行器是否已停止尚未确认；真寻已结束本地等待，但远端任务可能仍在运行。</p>
                <p>投递：{{ deliveryLabel(row.details.delivery) }}<span v-if="row.details.delivery.uncertain">（结果未知，不自动补发）</span></p>
                <pre v-if="row.details.delivery.text">确认送达内容：{{ row.details.delivery.text }}</pre>
                <p v-if="row.details.delivery.error" class="error-text">{{ row.details.delivery.error }}</p>
                <p v-if="row.details.delivery.deduplicated">已避免重复发送 {{ row.details.delivery.deduplicated }} 个片段。</p>
                <p v-if="row.details.delivery.reused_operations">复用了 {{ row.details.delivery.reused_operations }} 次已完成操作，没有再次执行。</p>
                <p v-if="row.details.delivery.permission_reason" class="error-text">权限检查：{{ row.details.delivery.permission_reason }}</p>
                <p v-if="row.details.delivery.operation_uncertain" class="error-text">外部操作结果待核查，不自动重试。</p>
                <p v-if="row.details.delivery.tool_conflicts && row.details.delivery.tool_conflicts.length" class="error-text">同名工具冲突：{{ row.details.delivery.tool_conflicts.join('、') }}</p>
                <p v-if="row.details.delivery.receipts && row.details.delivery.receipts.length" class="muted">平台确认仅表示请求已被接受，不表示对方已阅读。</p>
              </template>
              <template v-if="row.details.dsh">
                <p v-if="row.details.dsh.compaction">原生压缩：{{ compactionLabel(row.details.dsh.compaction) }}</p>
                <p v-if="row.details.dsh.pruned_results">原生工具结果裁剪：已替换 {{ row.details.dsh.pruned_results }} 条</p>
                <p v-if="row.details.dsh.pressure" class="muted">会话开始前的记录：<span v-if="row.details.dsh.pressure.pressureTokens != null">上次输入 {{ row.details.dsh.pressure.pressureTokens }} tokens；</span><span v-if="row.details.dsh.pressure.projectedTokens != null">预计输入 {{ row.details.dsh.pressure.projectedTokens }} tokens；</span><span v-if="row.details.dsh.pressure.contextWindow">窗口 {{ row.details.dsh.pressure.contextWindow }} tokens</span></p>
                <p v-if="row.details.dsh.recovered === 'context_overflow'">上一轮上下文已满，本次已自动换用新的远端会话。</p>
              </template>
              <p v-if="row.details.dsh && row.details.dsh.model_error" class="error-text">模型请求失败：{{ row.details.dsh.model_error.code || '原因未报告' }}<span v-if="row.details.dsh.model_error.window"> · 上下文窗口 {{ row.details.dsh.model_error.window }}</span><span v-if="row.details.dsh.model_error.input"> · 单次输入 {{ row.details.dsh.model_error.input }}</span><span v-if="row.details.dsh.model_error.output"> · 预留输出 {{ row.details.dsh.model_error.output }}</span></p>
              <strong>本轮准备与注入</strong>
              <p>准备：{{ preparationLabel(row.details) }}</p>
              <p v-if="row.details && row.details.configuration">执行器：{{ runnerNames[row.details.configuration.executor] || row.details.configuration.executor }} · 人设：{{ row.persona || '内置默认' }} · 模型：{{ row.details.configuration.model || '未记录' }}</p>
              <p v-else class="muted">配置快照：未记录</p>
              <template v-if="row.details && row.details.injections">
                <p>{{ row.details.dsh ? '拟提供工具' : '可用工具' }}：{{ (row.details.injections.tools || []).join('、') || '无' }}</p>
                <p v-if="row.details.dsh && row.details.dsh.bridge_registered">守卫确认的真寻工具：{{ Object.keys(row.details.dsh.bridge_registered).join('、') || '无' }} · 联网搜索：{{ { native: '执行端原生', api: '真寻搜索服务', off: '未启用' }[row.details.dsh.search_source] }}</p>
                <p v-if="row.details.dsh && row.details.dsh.model_tools">模型实际工具：{{ row.details.dsh.model_tools.join('、') || '无' }}</p>
                <p v-if="row.details.injections.dynamic" class="muted">运行期提醒 · {{ row.details.injections.dynamic.count }} 项 / {{ row.details.injections.dynamic.characters }} 字符 · 仅本轮请求</p>
                <p v-for="(source, index) in row.details.injections.sources || []" :key="`injection-${index}`" class="muted">{{ injectionSource(source.source) }} · {{ source.role }} · {{ source.count }} 项 / {{ source.characters }} 字符 · {{ source.temporary ? '仅本轮请求' : '随回复保存' }}</p>
              </template>
              <p v-else class="muted">注入摘要：未记录</p>
              <p v-if="row.details && row.details.background">背景：已使用 {{ row.details.background.confirmed }} / {{ row.details.background.read }} 段<span v-if="row.details.background.reason"> · {{ backgroundReason(row.details.background.reason) }}</span><span v-if="row.details.background.truncated"> · 背景消息过多，只使用了部分</span></p>
              <p v-else class="muted">背景确认：未记录或本轮未使用</p>
              <strong>工具调用</strong>
              <p v-for="(tool, callId) in row.details.dsh_tools || {}" :key="callId">DSH · {{ tool.name }} · {{ tool.status === 'completed' ? '已完成' : tool.status === 'unknown' ? '结果待核验' : tool.status === 'failed' ? '未完成' : '执行中' }}</p>
              <p v-if="loadingRunCalls[row.run_id]" class="muted">加载中…</p>
              <el-button v-else-if="!runCalls[row.run_id]" type="text" @click="loadRun(row)">重试加载工具调用</el-button>
              <p v-else-if="!runCalls[row.run_id].length && !Object.keys(row.details.dsh_tools || {}).length" class="muted">本次没有调用工具。</p>
              <div v-for="call in runCalls[row.run_id] || []" :key="call.id" class="run-call">
                <div><strong>{{ call.tool }}</strong> <el-tag size="mini" :type="decisionTypes[call.decision]">{{ decisionNames[call.decision] || call.decision }}</el-tag><small v-if="call.approver" class="muted"> {{ call.approver }}</small><template v-if="call.decision === 'auto' || call.decision === 'approved' || call.decision === 'dsh'"> <el-tag size="mini" :type="call.is_error ? 'danger' : 'success'">{{ call.is_error ? "失败" : "成功" }}</el-tag><small class="muted"> {{ call.duration }}ms</small></template></div>
                <pre>{{ call.arguments }}</pre><pre v-if="call.result">{{ call.result }}</pre>
              </div>
            </aside>
          </div>
        </section>
      </template>

      <template v-if="tab === 'sessions'">
        <section class="zx-panel usage">
          <div class="zx-section-heading"><div><h2>今日用量</h2><p>{{ usage.day }} 共 {{ usage.total }} tokens，{{ usage.users }} 位用户</p></div><el-button size="small" icon="el-icon-refresh" @click="refreshSessions">刷新</el-button></div>
          <div class="usage-top"><span v-for="item in usage.top.slice(0, 10)" :key="item.user_id"><strong>{{ item.user_id }}</strong>{{ item.tokens }}</span></div>
        </section>
        <section class="zx-panel">
          <div class="zx-section-heading"><div><h2>会话</h2><p>每个场景同时只启用一个当前对话；共享 Agent 全实例共用。</p></div><el-input v-model="sessionQuery.keyword" size="small" clearable placeholder="群号或用户 id" class="search" @change="sessionQuery.page = 1; loadSessions()" /></div>
          <SessionList v-loading="sessionLoading" :rows="sessions.items" :busy="sessionBusy" :summarizing="summarizing"
                       @scene="openScene" @view="viewSession" @action="sessionAction" />
          <el-pagination layout="total, prev, pager, next" :total="sessions.total" :page-size="sessionQuery.page_size" :current-page.sync="sessionQuery.page" @current-change="loadSessions" />
        </section>
      </template>

      <template v-if="tab === 'stats'">
        <section class="zx-panel"><AIStats /></section>
      </template>
      <template v-if="tab === 'dsh'"><DSHStatus v-if="tab === 'dsh'" ref="dshPanel" @manage="openTask('sessions')" @configure="configModule = 'ai_chat'" @status="dshConnected = Boolean($event.connected)" @executor="chatExecutor = $event" /></template>
    </div>

    <el-dialog :title="detail ? `会话 ${detail.session_id}` : ''" :visible.sync="detailVisible" width="min(760px, 94vw)" append-to-body>
      <div v-if="detail" class="chat-log">
        <div v-for="(item, index) in detail.messages" :key="index" class="chat-line" :class="item.role"><small>{{ roleName(item) }} · {{ formatTime(item.created_at) }}</small><p>{{ item.text }}</p></div>
      </div>
    </el-dialog>

    <el-dialog title="账号场景设置" :visible.sync="sceneDialog" width="min(800px, 94vw)" append-to-body><SceneSettings v-if="sceneDialog && selectedScene" :key="selectedScene" :scene-id="selectedScene" :personas="personas" /></el-dialog>

    <UpdateDialog v-if="configModule" :module="configModule" tab="config" @close="closeConfig" />
  </main>
</template>

<script>
import UpdateDialog from "@/components/plugin/UpdateDialog.vue"
import AgentConsole from "./AgentConsole.vue"
import SessionList from "./SessionList.vue"
import DSHStatus from "./DSHStatus.vue"
import SceneSettings from "./SceneSettings.vue"
import AIStats from "./AIStats.vue"
import AIProactive from "./AIProactive.vue"
import AISocial from "./AISocial.vue"
import AISkills from "./AISkills.vue"
import AIKnowledge from "./AIKnowledge.vue"
import AIMemory from "./AIMemory.vue"
import AICharacters from "./AICharacters.vue"
import AIMcp from "./AIMcp.vue"
import { apiErrorDetail } from "@/utils/api-error"
import { modelProfile } from "@/utils/ai-models"
import { getAuthToken, hasValidAuthToken } from "@/utils/auth-token"
import { businessNetworkEpoch, isBusinessNetworkFrozen } from "@/utils/restart-network"
import { taskKey, taskTitle } from "@/utils/workspaces"
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"

const BUILTIN = "ai_chat"
const QUIET = { suppressErrorToast: true }
const lines = (text) => text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
const blocks = (text) => text.split(/(?:\r?\n){2,}/).map((item) => item.trim()).filter(Boolean)
const emptyDraft = () => ({ id: null, name: "", enabled: true, prompt: "", style: "", toneText: "", dialogueText: "", model: "", tools: [], limitTools: false, skills: [], limitSkills: false, subagents: [], group_ids: [], user_ids: [], error_message: "", updated_at: null })

export default {
  name: "AIChat",
  inject: { menuAvailable: { default: () => () => true } },
  components: { UpdateDialog, AgentConsole, SessionList, DSHStatus, SceneSettings, AIStats, AIProactive, AISocial, AISkills, AIKnowledge, AIMemory, AICharacters, AIMcp },
  data() {
    return {
      pageTitle: taskTitle(this.$route), mobilePersona: false, groupOriginal: {}, changedGroups: {},
      tab: taskKey(this.$route).split("tab=")[1],
      loading: false, error: "", busy: "", configModule: "",
      sectionLoading: {}, sectionErrors: {}, loadedSections: {}, dataGeneration: 0, dataRequests: {}, disposed: false,
      providers: [], defaultChat: "", chatEnabled: false, switchRevision: "", chatExecutor: '', dshConnected: false,
      personas: [], tools: [], skillList: [], knowledgeBases: [], groups: [], groupSearch: "", groupFeedback: {}, groupPage: 1,
      draft: emptyDraft(), original: emptyDraft(), tested: sessionStorage.getItem("journal-console-tested") === "1",
      sessions: { total: 0, items: [] }, sessionQuery: { keyword: "", page: 1, page_size: 20 }, sessionLoading: false, summarizing: "", sessionBusy: "",
      usage: { day: "", total: 0, users: 0, top: [] }, detail: null, detailVisible: false,
      consolePersona: Number(this.$route.query.persona) || null, sceneDialog: false, selectedScene: "",
      agent: { enabled: false, sandbox: { ready: false, reason: "" }, runs: [] },
      runQuery: { source: "", status: "" }, runCalls: {}, loadingRunCalls: {}, selectedId: null,
      sandbox: { ready: false, reason: "", docker: { ok: false, version: "", error: "" }, image: { name: "", installed: false }, pull: { status: "idle" }, sessions: [], settings: {} },
      sandboxDraft: {}, sandboxSaved: "", sandboxTest: null,
      agentDraft: { restricted: [] }, agentSaved: "", agentTimer: null,
      decisionNames: { auto: "自动放行", approved: "已批准", rejected: "已拒绝", timeout: "超时", dsh: "DSH 执行" }, decisionTypes: { auto: "info", approved: "success", rejected: "danger", timeout: "warning", dsh: "info" },
      deliveryNames: { sent: "全部送达", partial: "部分送达", failed: "未送达", unknown: "结果未知", skipped: "已跳过发送", pending: "尚未结算" },
      replyKinds: { answer: "生成了回答", tool_reply: "工具已代答", silent: "主动未发言", failure: "没有有效回答", skipped: "已跳过" },
      statusNames: { completed: "执行完成", queued: "排队中", running: "执行中", delivering: "投递中", settling: "收尾中", stopping: "停止中", interrupted: "已中断", cancelled: "已取消", timeout: "已超时", exhausted: "预算耗尽", skipped: "已跳过", ok: "完成", silent: "未发言", partial: "部分送达", failed: "未送达", unknown: "结果待核验", error: "出错", stopped: "已停止" }, statusTypes: { completed: "success", queued: "info", running: "info", delivering: "info", settling: "info", stopping: "info", interrupted: "warning", cancelled: "info", timeout: "warning", exhausted: "warning", skipped: "info", ok: "success", silent: "info", partial: "warning", failed: "danger", unknown: "warning", error: "danger", stopped: "info" },
      proactiveSources: { interject: "插话", task: "任务", listen: "接话判断", steal: "偷表情", memory: "记忆整理" },
      voiceNames: { off: "关闭", voice: "语音提问时", always: "总是" },
      runnerNames: { local: "内置 Agent", dsh: "DeepSeek Harness" },
    }
  },
  computed: {
    selectedRun() {
      const row = this.agent.runs.find(item => item.run_id === this.selectedId)
      return row && { ...row, details: row.details || {} }
    },
    /**
     * 可选的对话模型，格式为 服务商/模型
     * @returns {string[]} 模型全名
     */
    chatModels() {
      return this.providers.flatMap((provider) => (provider.models || []).filter((model) => model.enabled !== false && modelProfile(model).tasks.includes("chat")).map((model) => `${provider.name}/${model.name}`))
    },
    /**
     * 快速开始清单，每步显示完成状态与跳转或一键操作
     * @returns {object[]} 步骤
     */
    steps() {
      const ready = this.providers.filter((item) => (item.api_keys || []).length)
      const persona = this.personas.find((item) => item.is_default)
      const steps = [
        { key: "provider", title: "配置模型服务商", done: ready.length > 0, description: ready.length ? `已配置 ${ready.length} 个服务商` : "未配置", label: "配置服务商", run: () => this.$router.push({ path: "/ai", query: { section: "providers" } }) },
        { key: "model", title: "设置默认对话模型", done: Boolean(this.defaultChat), description: this.defaultChat || "未设置；人设也可以单独指定模型", label: "设置模型", run: () => this.$router.push({ path: "/ai", query: { section: "routing" } }) },
        { key: "switch", title: "AI 总开关", done: Boolean(this.switchRevision && this.chatEnabled), description: !this.switchRevision ? "状态未确认" : this.chatEnabled ? "已开启" : "开启后允许聊天、主动任务和控制台试聊" },
        { key: "persona", title: "设置人设", done: this.personas.length > 0, description: persona ? `${this.personas.length} 个人设，默认「${persona.name}」` : "未设置时使用内置默认人设", label: "管理人设", run: () => { this.openTask("persona") } },
        { key: "test", title: "试聊", done: this.tested, label: "开始试聊", run: () => this.openConsole(persona ? persona.id : null) },
      ]
      if (this.chatExecutor === "dsh") steps.splice(0, 2, { key: "desktop", title: "连接所选 DSH 后端", done: this.dshConnected, description: "桌面端与 SDK 不会自动互相回退。", label: "打开 DSH 设置", run: () => { this.openTask("dsh") } })
      return steps.filter(step => !["provider", "model"].includes(step.key) || this.menuAvailable("/ai"))
    },
    agentDirty() { return Boolean(this.agentSaved) && JSON.stringify(this.agentPayload()) !== this.agentSaved },
    sandboxDirty() { return Boolean(this.sandboxSaved) && JSON.stringify(this.sandboxDraft) !== this.sandboxSaved },
    pulling() { return this.sandbox.pull.status === "running" },
    pullPercent() {
      const { current = 0, total = 0 } = this.sandbox.pull
      return total ? Math.min(100, Math.round((current / total) * 100)) : 0
    },
    personaDirty() { return JSON.stringify(this.draft) !== JSON.stringify(this.original) },
    filteredGroups() {
      const query = this.groupSearch.trim().toLowerCase()
      return query ? this.groups.filter((item) => `${item.group_id} ${item.group_name}`.toLowerCase().includes(query)) : this.groups
    },
    pagedGroups() { return this.filteredGroups.slice((this.groupPage - 1) * 20, this.groupPage * 20) },
  },
  watch: {
    groupSearch() { this.groupPage = 1 },
    personaDirty(value) { setDirtyState("ai-chat", value) },
    agentDirty(value) { setDirtyState("agent-tools", value) },
    sandboxDirty(value) { setDirtyState("agent-sandbox", value) },
  },
  mounted() {
    if (this.$route.query.settings === BUILTIN) this.configModule = BUILTIN
    this.reload()
    if (["agent", "runs"].includes(this.tab)) this.agentTimer = setInterval(this.refreshAgent, 5000)
  },
  beforeDestroy() { this.disposed = true; this.dataGeneration++; clearDirtyState("ai-chat"); clearDirtyState("ai-groups"); clearDirtyState("agent-tools"); clearDirtyState("agent-sandbox"); clearInterval(this.agentTimer) },
  methods: {
    deliveryLabel(delivery) {
      if (delivery.status === "failed") {
        if (delivery.uncertain) return this.deliveryNames.unknown
        if (delivery.attempted === true) return "发送失败"
        if (delivery.operation_uncertain) return "结果待核验"
        if (delivery.attempted === false) return "未尝试发送"
      }
      return this.deliveryNames[delivery.status] || delivery.status
    },
    runStatusLabel(row) {
      const delivery = row.details?.delivery
      if (row.status === "error" && delivery?.reply_issue === "silent_marker") return "模型未作答"
      if (row.status === "failed" && delivery?.status === "failed") return this.deliveryLabel(delivery)
      return this.statusNames[row.status] || row.status
    },
    async closeConfig() {
      this.configModule = ''
      if (this.$refs.dshPanel) return this.$refs.dshPanel.refreshAll()
      const generation = this.dataGeneration
      try {
        const state = await this.request("get", "/chat/switch")
        if (!this.disposed && generation === this.dataGeneration) this.applySwitch(state.data)
      } catch (_) { if (!this.disposed && generation === this.dataGeneration) this.chatExecutor = '' }
    },
    compactionLabel({ attempts, last, reduced }) {
      const labels = { started: '未收到结束记录', replaced: '已替换，未收到结束记录', reduced: '已缩小', not_smaller: '摘要没有缩小上下文', failed: '失败', unconfirmed: '已结束，缩减未核实' }
      return `${attempts} 次，确认缩小 ${reduced} 次；最近一次：${labels[last] || '未知'}`
    },
    preparationLabel(details) {
      const prep = details && details.preparation
      return prep ? ({ running: '准备中', completed: '已完成', cancelled: '已取消', failed: '准备失败', unknown: '未确认结束' }[prep.status] || '待核验') : '未记录'
    },
    injectionSource(source) {
      return { persona_and_capabilities: '人设与能力约束', filtered_tool_instructions: '最终工具说明', current_input_with_background: '当前问题与群背景', follow_up_with_background: '追加问题与群背景', _time_prompt: '本轮时间', _background_prompt: '任务临时背景', MemoryToolkit: '长期记忆', KnowledgeToolkit: '知识库', SkillToolkit: '技能', StickerToolkit: '表情候选' }[source] || source
    },
    backgroundReason(reason) {
      return { no_effective_delivery: '回复未送达，背景消息留待下次使用', stale_revision: '会话已重置，旧结果未写回', history_unconfirmed: '输入保存未确认，背景消息留待下次使用' }[reason] || '结果待核验'
    },
    /** 为同一数据源保留当前代际的最新请求。 */
    beginDataRead(key) {
      const generation = this.dataGeneration
      const request = (this.dataRequests[key] || 0) + 1
      this.dataRequests[key] = request
      return () => !this.disposed && generation === this.dataGeneration && request === this.dataRequests[key]
    },
    async request(method, url, data) {
      const response = await this[`${method}Request`](`${this.$root.prefix}/ai${url}`, data, QUIET)
      if (!response.suc) throw new Error(response.info)
      return response
    },
    fail(error, fallback) { this.$message.error(apiErrorDetail(error, fallback)) },
    async reload() {
      if (this.loading || this.disposed) return
      if ((this.personaDirty || this.agentDirty || this.sandboxDirty || Object.values(this.changedGroups).some(Boolean)) && !(await this.confirm("重新读取会放弃本页未保存的修改。", "放弃修改？"))) return
      if (this.loading || this.disposed) return
      const generation = ++this.dataGeneration
      this.sectionLoading = {}; this.sectionErrors = {}; this.loadedSections = {}
      this.loading = true; this.error = ""
      try {
        const [config, chatSwitch] = await Promise.all([
          ["start", "groups", "persona", "knowledge"].includes(this.tab) && this.request("get", "/configuration"),
          ["start", "console"].includes(this.tab) && this.request("get", "/chat/switch"),
        ])
        if (this.disposed || generation !== this.dataGeneration) return
        if (config) { this.providers = config.data.providers || []; this.defaultChat = config.data.sections?.default_models?.chat || "" }
        if (chatSwitch) this.applySwitch(chatSwitch.data)
        if (["start", "persona", "groups", "console"].includes(this.tab)) await this.loadPersonas()
      } catch (error) { if (!this.disposed && generation === this.dataGeneration) this.error = apiErrorDetail(error, "AI 聊天配置加载失败。") }
      finally { if (!this.disposed && generation === this.dataGeneration) this.loading = false }
      if (!this.disposed && generation === this.dataGeneration && !this.error) await this.loadSection(this.tab, true)
    },
    async loadSection(section, force = false) {
      if (this.disposed || !["persona", "groups", "sessions", "agent", "console", "runs"].includes(section)) return
      if (this.sectionLoading[section] || (this.loadedSections[section] && !force)) return
      const generation = this.dataGeneration
      this.$set(this.sectionLoading, section, true); this.$set(this.sectionErrors, section, "")
      try {
        if (section === "persona") await Promise.all([this.loadTools(), this.loadKnowledgeBases()])
        if (section === "groups") await Promise.all([this.loadGroups(), this.loadKnowledgeBases()])
        if (section === "sessions") await this.refreshSessions(true)
        if (section === "agent") await Promise.all([this.loadAgent(false, true), this.loadSandbox(false, true)])
        if (section === "runs") await this.loadAgent(false, true)
        if (!this.disposed && generation === this.dataGeneration) this.$set(this.loadedSections, section, true)
      } catch (error) {
        if (!this.disposed && generation === this.dataGeneration) this.$set(this.sectionErrors, section, apiErrorDetail(error, "当前页数据加载失败。"))
      } finally { if (!this.disposed && generation === this.dataGeneration) this.$set(this.sectionLoading, section, false) }
    },
    applySwitch(data) {
      this.chatEnabled = data.enabled; this.switchRevision = data.revision
      if (data.executor && this.tab !== "console") this.chatExecutor = data.executor
      if (this.tab === "start" && this.chatExecutor === "dsh") this.loadDshStatus()
    },
    /** 读取 DSH 桌面是否已连接，用于快速开始清单。 */
    async loadDshStatus() {
      const generation = this.dataGeneration
      try {
        const response = await this.request("get", "/dsh/status")
        if (!this.disposed && generation === this.dataGeneration) this.dshConnected = Boolean(response.data.connected)
      } catch (_) { if (!this.disposed && generation === this.dataGeneration) this.dshConnected = false }
    },
    async confirm(message, title) {
      try { await this.$confirm(message, title, { type: "warning" }); return true } catch (_) { return false }
    },
    async toggleChatSwitch(enabled) {
      const target = Boolean(enabled)
      if (this.busy === "switch" || !this.switchRevision || target === this.chatEnabled) return
      if (!target && !(await this.confirm("关闭内置 AI 将立即停用全部群聊与私聊回复、控制命令、主动对话、长期记忆整理、知识库同步与控制台试聊，并中止当前进行中的对话。确定关闭？", "关闭内置 AI"))) return
      this.busy = "switch"
      try {
        const response = await this.request("put", "/chat/switch", { expected_revision: this.switchRevision, enabled: target })
        this.applySwitch(response.data)
        this.$message.success(response.info)
        if (this.$refs.dshPanel) this.$refs.dshPanel.refreshAll()
      } catch (error) {
        if (error.response?.status === 409) {
          try {
            const latest = await this.request("get", "/chat/switch")
            if (!this.disposed) this.applySwitch(latest.data)
          } catch (_) { /* ignore */ }
        }
        this.fail(error, target ? "启用失败。" : "关闭失败。")
      } finally { this.busy = "" }
    },
    async loadPersonas() {
      const isCurrent = this.beginDataRead("personas")
      const response = await this.request("get", "/personas")
      if (!isCurrent()) return
      this.personas = response.data
      const selected = this.personas.find((item) => item.id === this.draft.id)
      if (!this.personaDirty || !selected) this.selectPersona(selected || this.personas[0] || null, true)
    },
    /**
     * 选中人设并载入编辑草稿，传空时新建
     * @param {object|null} persona 人设
     * @param {boolean} force 是否跳过未保存修改的确认
     */
    async selectPersona(persona, force = false) {
      if (!force && this.draft.id === (persona?.id || null)) { this.mobilePersona = true; return }
      if (!force && this.personaDirty && !(await this.confirm("当前人设有未保存的修改。", "放弃修改？"))) return
      if (!force) this.mobilePersona = true
      const draft = persona ? { id: persona.id, name: persona.name, enabled: persona.enabled, prompt: persona.prompt, style: persona.style, toneText: persona.tone_examples.join("\n"), dialogueText: persona.preset_dialogues.join("\n\n"), model: persona.model || "", tools: [...(persona.tools || [])], limitTools: persona.tools != null, skills: [...(persona.skills || [])], limitSkills: persona.skills != null, subagents: [...(persona.subagents || [])], group_ids: [...persona.group_ids], user_ids: [...persona.user_ids], error_message: persona.error_message || "", updated_at: persona.updated_at } : emptyDraft()
      this.original = { ...JSON.parse(JSON.stringify(draft)), is_default: Boolean(persona?.is_default) }
      this.draft = { ...draft, is_default: this.original.is_default }
    },
    async savePersona() {
      const { id, toneText, dialogueText, tools, model, updated_at: expected } = this.draft
      const payload = { name: this.draft.name, prompt: this.draft.prompt, style: this.draft.style, enabled: this.draft.enabled, tone_examples: lines(toneText), preset_dialogues: blocks(dialogueText), tools: this.draft.limitTools ? tools : null, skills: this.draft.limitSkills ? this.draft.skills : null, subagents: this.draft.subagents, model: model || null, group_ids: this.draft.group_ids, user_ids: this.draft.user_ids, error_message: this.draft.error_message, expected_updated_at: expected }
      this.busy = "persona"
      try {
        const response = id ? await this.request("put", `/personas/${id}`, payload) : await this.request("post", "/personas", payload)
        this.$message.success(response.info)
        this.draft = { ...this.original }
        await this.loadPersonas(); await this.loadGroups()
        this.selectPersona(this.personas.find((item) => item.id === response.data.id), true)
      } catch (error) {
        if (error.response?.status === 409) { this.$message.error("人设已被其他操作修改，草稿已保留，请复制修改后重新加载。"); return }
        this.fail(error, "人设保存失败。")
      } finally { this.busy = "" }
    },
    async deletePersona() {
      if (!(await this.confirm(`删除人设「${this.original.name}」？`, "删除人设"))) return
      try {
        await this.request("delete", `/personas/${this.draft.id}`)
        this.draft = { ...this.original }; this.$message.success("人设已删除。")
        await this.loadPersonas(); await this.loadGroups()
      } catch (error) { this.fail(error, "删除失败。") }
    },
    async setDefault() {
      try {
        await this.request("post", `/personas/${this.draft.id}/default`)
        this.$message.success("已设为默认人设。")
        await this.loadPersonas()
      } catch (error) { this.fail(error, "设置失败。") }
    },
    async loadTools() {
      const isCurrent = this.beginDataRead("tools")
      const [tools, skills] = await Promise.all([this.request("get", "/chat/tools"), this.request("get", "/chat/skills")])
      if (!isCurrent()) return
      this.tools = tools.data; this.skillList = skills.data
    },
    async loadKnowledgeBases() {
      const isCurrent = this.beginDataRead("knowledge")
      const response = await this.request("get", "/knowledge/bases")
      if (isCurrent()) this.knowledgeBases = response.data
    },
    openScene(scene) { this.selectedScene = scene; this.sceneDialog = true; if (!this.personas.length) this.loadPersonas().catch(error => this.fail(error, "人设列表暂不可用")) },
    async loadGroups() {
      const isCurrent = this.beginDataRead("groups")
      const response = await this.request("get", "/chat/groups")
      if (!isCurrent()) return
      this.groups = response.data.map((item) => ({ ...item, model: item.model || "", voice_reply: item.voice_reply || "", probabilityText: item.active_probability == null ? "" : String(item.active_probability), overrideWords: item.wake_words != null, words: [...(item.wake_words || [])], overrideKb: item.knowledge_bases != null, kbs: [...(item.knowledge_bases || [])] }))
      this.groupOriginal = Object.fromEntries(this.groups.map(row => [row.group_id, JSON.stringify(row)]))
      this.changedGroups = {}; clearDirtyState("ai-groups")
    },
    markGroup(row) {
      this.$nextTick(() => {
        if (this.disposed) return
        this.$set(this.changedGroups, row.group_id, JSON.stringify(row) !== this.groupOriginal[row.group_id])
        setDirtyState("ai-groups", Object.values(this.changedGroups).some(Boolean))
      })
    },
    async saveGroup(row) {
      const text = row.probabilityText.trim()
      const probability = text === "" ? null : Number(text)
      if (probability !== null && !(probability >= 0 && probability <= 1)) { this.$set(this.groupFeedback, row.group_id, "概率须在 0 到 1 之间"); return }
      this.busy = `group-${row.group_id}`
      try {
        const prob = probability === (row.active_probability ?? null) ? {} : { active_probability: probability }
        const submitted = JSON.parse(JSON.stringify(row))
        const response = await this.request("put", `/chat/groups/${encodeURIComponent(row.group_id)}`, { ...prob, wake_words: row.overrideWords ? row.words : null, model: row.model || null, voice_reply: row.voice_reply || null, knowledge_bases: row.overrideKb ? row.kbs : null, persona_id: row.persona_id || null, enabled: row.enabled })
        if (this.disposed) return
        row.active_probability = probability
        this.groupOriginal[row.group_id] = JSON.stringify({...submitted, active_probability: probability}); this.markGroup(row)
        this.$set(this.groupFeedback, row.group_id, response.info || "已保存")
      } catch (error) { this.$set(this.groupFeedback, row.group_id, apiErrorDetail(error, "群设置保存失败。")) }
      finally { this.busy = "" }
    },
    /**
     * 加载 Agent 设置与运行记录（按来源与状态筛选）
     * @param {boolean} quiet 是否为定时刷新，定时刷新时不覆盖未保存的设置、不提示错误
     */
    async loadAgent(quiet = false, propagate = false) {
      const isCurrent = this.beginDataRead("agent")
      try {
        const query = Object.fromEntries(Object.entries(this.runQuery).filter(([, value]) => value))
        const data = (await this.request("get", "/chat/agent", query)).data
        if (!isCurrent()) return
        const dirty = this.agentSaved && this.agentDirty
        if (!Array.isArray(data.runs)) throw new Error("运行记录格式错误")
        if (this.selectedId && !data.runs.some(row => row.run_id === this.selectedId)) this.closeRun()
        this.agent = data
        if (quiet && dirty) return
        this.agentDraft = { restricted: [...(data.restricted || [])] }
        this.agentSaved = JSON.stringify(this.agentPayload())
      } catch (error) {
        if (!isCurrent()) return
        if (propagate) throw error
        if (!quiet) this.fail(error, "Agent 设置加载失败。")
      }
    },
    runSource(row) {
      return row.source === "webui" ? "控制台" : row.group_id ? `群 ${row.group_id}` : "私聊"
    },
    closeRun() {
      if (this.selectedId == null) return
      const id = String(this.selectedId)
      this.selectedId = null
      this.$nextTick(() => {
        if (this.disposed || this.selectedId != null) return
        const row = Array.from(this.$el.querySelectorAll("[data-run-id]")).find(item => item.dataset.runId === id)
        if (!row) return
        const offset = Math.max(0, Math.min(this._runOffset || 0, this.$el.clientHeight - row.offsetHeight))
        this.$el.scrollTop += row.getBoundingClientRect().top - this.$el.getBoundingClientRect().top - offset
        row.focus({ preventScroll: true })
        row.scrollIntoView({ block: "nearest", inline: "nearest" })
      })
    },
    async loadRun(row, event) {
      const trigger = event?.currentTarget
      if (trigger) this._runOffset = trigger.getBoundingClientRect().top - this.$el.getBoundingClientRect().top
      this.selectedId = row.run_id
      this.$nextTick(() => {
        if (!trigger || this.selectedId !== row.run_id) return
        if (!trigger.offsetWidth) this.$el.scrollTop = 0
        this.$el.querySelector('.call-detail button')?.focus()
      })
      if (this.loadingRunCalls[row.run_id]) return
      this.$delete(this.runCalls, row.run_id)
      this.$set(this.loadingRunCalls, row.run_id, true)
      try { this.$set(this.runCalls, row.run_id, (await this.request("get", `/chat/agent/runs/${row.run_id}`)).data.calls) }
      catch (error) { this.fail(error, "运行记录加载失败。") }
      finally { this.$delete(this.loadingRunCalls, row.run_id) }
    },
    agentPayload() { return { restricted: this.agentDraft.restricted } },
    async saveAgent() {
      this.busy = "agent"
      try {
        const response = await this.request("put", "/chat/agent", this.agentPayload())
        this.$message.success(response.info); await this.loadAgent()
      } catch (error) { this.fail(error, "Agent 设置保存失败。") }
      finally { this.busy = "" }
    },
    /**
     * 定时刷新 Agent 页的运行记录；安装镜像或有运行中的沙箱时同时刷新沙箱状态
     */
    refreshAgent() {
      if (this.disposed || this.loading || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (this.tab === "runs") this.loadAgent(true)
      if (this.tab === "agent" && (this.pulling || this.sandbox.sessions.length)) this.loadSandbox(true)
    },
    /**
     * 加载沙箱状态与设置
     * @param {boolean} quiet 是否为定时刷新，定时刷新时不覆盖未保存的设置、不提示错误
     */
    async loadSandbox(quiet = false, propagate = false) {
      const isCurrent = this.beginDataRead("sandbox")
      if (!quiet) this.busy = "sandbox-load"
      try {
        const data = (await this.request("get", "/sandbox")).data
        if (!isCurrent()) return
        const finished = this.pulling && data.pull.status !== "running"
        this.applySandbox(data, quiet && this.sandboxDirty)
        if (finished) this.loadAgent(true)
      } catch (error) {
        if (!isCurrent()) return
        if (propagate) throw error
        if (!quiet) this.fail(error, "沙箱状态加载失败。")
      }
      finally { if (isCurrent() && this.busy === "sandbox-load") this.busy = "" }
    },
    /**
     * 更新沙箱状态，并按需重置设置草稿
     * @param {object} data 服务端返回的沙箱状态
     * @param {boolean} keepDraft 是否保留未保存的设置
     */
    applySandbox(data, keepDraft = false) {
      this.sandbox = data
      if (keepDraft) return
      this.sandboxDraft = { ...data.settings }
      this.sandboxSaved = JSON.stringify(this.sandboxDraft)
    },
    async saveSandbox() {
      this.busy = "sandbox"
      try {
        const response = await this.request("put", "/sandbox", this.sandboxDraft)
        this.applySandbox(response.data); this.$message.success(response.info); this.loadAgent(true)
      } catch (error) { this.fail(error, "沙箱设置保存失败。") }
      finally { this.busy = "" }
    },
    async pullImage() {
      try {
        const response = await this.request("post", "/sandbox/pull")
        this.applySandbox(response.data, this.sandboxDirty)
      } catch (error) { this.fail(error, "无法开始安装镜像。") }
    },
    async testSandbox() {
      this.busy = "sandbox-test"; this.sandboxTest = null
      try { this.sandboxTest = (await this.request("post", "/sandbox/test")).data }
      catch (error) { this.fail(error, "测试运行失败。") }
      finally { this.busy = "" }
    },
    /**
     * 删除会话的沙箱容器，不传会话时删除全部
     * @param {string} [key] 会话
     */
    async cleanSandbox(key) {
      this.busy = key ? `clean-${key}` : "clean-all"
      try {
        const query = key ? `?key=${encodeURIComponent(key)}` : ""
        const response = await this.request("delete", `/sandbox/sessions${query}`)
        this.applySandbox(response.data, this.sandboxDirty); this.$message.success(response.info)
      } catch (error) { this.fail(error, "清理失败。") }
      finally { this.busy = "" }
    },
    formatBytes(value) {
      const size = Number(value) || 0
      if (size >= 1024 ** 3) return `${(size / 1024 ** 3).toFixed(1)} GB`
      return size >= 1024 ** 2 ? `${(size / 1024 ** 2).toFixed(1)} MB` : `${Math.round(size / 1024)} KB`
    },
    async refreshSessions(propagate = false) {
      await Promise.all([this.loadSessions(propagate), this.loadUsage()])
    },
    async loadUsage() {
      const isCurrent = this.beginDataRead("usage")
      try {
        const response = await this.request("get", "/chat/usage")
        if (isCurrent()) this.usage = response.data
      } catch (error) {
        if (isCurrent()) this.fail(error, "用量加载失败。")
      }
    },
    async loadSessions(propagate = false) {
      const isCurrent = this.beginDataRead("sessions")
      this.sessionLoading = true
      try {
        const sessions = await this.request("get", "/chat/sessions", this.sessionQuery)
        if (!isCurrent()) return
        this.sessions = sessions.data
      } catch (error) {
        if (!isCurrent()) return
        if (propagate === true) throw error
        this.fail(error, "会话加载失败。")
      }
      finally { if (isCurrent()) this.sessionLoading = false }
    },
    sessionUrl(row, raw = false) { return `/chat/sessions/messages?session_id=${encodeURIComponent(row.session_id)}${raw ? "&raw=true" : ""}` },
    async viewSession(row) {
      const isCurrent = this.beginDataRead("session-detail")
      const tab = this.tab
      try {
        const response = await this.request("get", this.sessionUrl(row))
        if (!isCurrent() || tab !== this.tab) return
        this.detail = response.data
        this.detailVisible = true
      } catch (error) { if (isCurrent() && tab === this.tab) this.fail(error, "会话加载失败。") }
    },
    async exportSession(row) {
      try {
        const data = (await this.request("get", this.sessionUrl(row, true))).data
        const link = document.createElement("a")
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
        link.download = `${row.session_id.replace(/:/g, "_")}.json`
        link.click(); URL.revokeObjectURL(link.href)
      } catch (error) { this.fail(error, "导出失败。") }
    },
    /**
     * 立即把会话中尚未整理的对话整理成长期记忆
     * @param {object} row 会话
     */
    async summarizeSession(row) {
      if (this.summarizing) return
      this.summarizing = row.session_id
      try {
        this.$message.success((await this.request("post", "/memory/summarize", { session_id: row.session_id })).info)
      } catch (error) { this.fail(error, "整理失败。") } finally { this.summarizing = "" }
    },
    async sessionAction(row, action) {
      if (this.sessionBusy || this.disposed || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
      if (action === "export") return this.exportSession(row)
      if (action === "summarize") return this.summarizeSession(row)
      if (!row.local) return
      const generation = this.dataGeneration, token = getAuthToken(), epoch = businessNetworkEpoch()
      const current = () => !this.disposed && !document.hidden && generation === this.dataGeneration && token === getAuthToken() && epoch === businessNetworkEpoch() && hasValidAuthToken()
      let name
      try {
        if (["new", "rename"].includes(action)) {
          const result = await this.$prompt(action === "new" ? "新对话名称（旧对话和长期记忆保留）" : "对话名称", action === "new" ? "新建对话" : "重命名", { inputValue: action === "rename" ? row.name : "新对话", inputValidator: value => Boolean(value && value.trim() && value.trim().length <= 80) || "名称为 1～80 个字符" })
          name = result.value.trim()
        } else if (["archive", "delete", "reset"].includes(action)) {
          const remote = row.dsh ? "DSH 远端会话解除关联，远端历史保留。" : ""
          const message = { delete: "删除此对话？短期记录删除，长期记忆和用量记录保留；运行中时不能删除。" + remote, reset: "重置此对话？短期记录清空，长期记忆保留；运行中时不能重置。" + remote, archive: "归档此对话？历史保留，可随时恢复；运行中时不能归档。" }[action]
          if (!(await this.confirm(message, `管理对话 · ${row.name || row.session_id}`))) return
        }
        if (!current() || this.sessionBusy) return
        this.sessionBusy = row.session_id
        const response = await this.request("post", "/chat/sessions", { scene_id: row.scene_id, session_id: action === "new" ? null : row.session_id, expected_revision: row.revision, action, ...(name ? { name } : {}) })
        if (!current()) return
        this.$message.success(response.info)
        await this.loadSessions(true)
      } catch (error) { if (error !== "cancel" && error !== "close" && current()) this.fail(error, "操作未完成，请刷新会话后重试。") }
      finally { this.sessionBusy = "" }
    },
    /**
     * 切换到控制台并选中人设
     * @param {number|null} personaId 人设 id，空为默认人设
     */
    openTask(tab, query = {}) { if (this.tab !== tab) this.$router.push({ path: "/ai/chat", query: {tab, ...query} }, () => {}, () => {}) },
    openConsole(personaId) { this.openTask("console", personaId ? {persona: personaId} : {}) },
    onConsoleDone() { this.tested = true; sessionStorage.setItem("journal-console-tested", "1") },
    roleName(item) { return item.is_summary ? "摘要" : { user: "用户", assistant: "真寻", tool: "工具", system: "系统" }[item.role] || item.role },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
  },
}
</script>

<style scoped>
.title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.title-row h1 { margin: 0; }
.global-switch { display: inline-flex; align-items: center; gap: 8px; padding: 3px 12px 3px 10px; border-radius: 999px; border: 1px solid var(--border-color); background: var(--bg-color-hover); font-size: 13px; }
.global-switch.enabled { border-color: var(--primary-color); }
.switch-state { font-size: 12px; color: var(--text-color-secondary); min-width: 36px; }
.global-switch.enabled .switch-state { color: var(--primary-color); font-weight: 600; }
.tool-identifiers { width: min(100%, 36rem); }
.tool-identifiers ::v-deep .el-select__input { background: transparent; max-width: calc(100% - 2rem); }
.ai-chat-page > .el-alert, .chat-tabs .el-alert { margin-bottom: 14px; }
.zx-panel + .zx-panel { margin-top: 14px; }
.muted { color: var(--text-color-secondary); font-size: 12px; }
.full { width: 100%; }
.search { width: 220px; }
.start-steps { list-style: none; margin: 16px 0 0; padding: 0; }
.start-steps li { display: flex; align-items: center; gap: 14px; padding: 14px 0; border-top: 1px solid var(--border-color); }
.step-mark { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--bg-color-hover); color: var(--text-color-secondary); font-weight: 600; }
.start-steps li.done .step-mark { background: var(--palette-stamp); color: var(--palette-on-stamp); }
.step-body { flex: 1; min-width: 0; }
.step-body p { margin: 4px 0 0; color: var(--text-color-secondary); font-size: 13px; overflow-wrap: anywhere; }
.persona-layout { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 14px; align-items: start; }
.persona-list { display: flex; flex-direction: column; gap: 6px; }
.persona-list .full { margin-bottom: 6px; }
.persona-item { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid transparent; border-radius: 8px; background: none; color: var(--text-color); text-align: left; cursor: pointer; }
.persona-item:hover { background: var(--bg-color-hover); }
.persona-item.active { border-color: var(--primary-color); background: var(--bg-color-hover); }
.persona-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.form-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.form-row .el-form-item:has(.el-switch) { max-width: 120px; }
.editor-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.editor-actions .el-button + .el-button { margin-left: 0; }
.spacer { flex: 1; }
.override { margin-right: 8px; }
.words { width: calc(100% - 70px); }
.usage-top { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.usage-top span { padding: 4px 10px; border-radius: 12px; background: var(--bg-color-hover); font-size: 12px; }
.usage-top strong { margin-right: 6px; }
.el-pagination { margin-top: 12px; text-align: right; }
.chat-log { display: flex; flex-direction: column; gap: 10px; max-height: 60vh; overflow-y: auto; }
.chat-line { max-width: 85%; padding: 8px 12px; border-radius: 10px; background: var(--bg-color-hover); }
.chat-line.user { align-self: flex-end; background: var(--palette-bubble); color: var(--text-color); border-bottom-right-radius:4px; }
.chat-line.user small { color: var(--palette-bubble-meta); }
.chat-line.error { color: var(--el-color-danger, #f56c6c); }
.chat-line p { margin: 2px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat-line small { color: var(--text-color-secondary); font-size: 11px; }
.call-detail pre { margin: 4px 0 8px; padding: 8px 10px; border-radius: 6px; background: var(--bg-color-hover); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 240px; overflow-y: auto; }
.call-detail p { white-space: normal; overflow-wrap: anywhere; }
.agent-form { max-width: 720px; }
.tools-hint { display: block; line-height: 1.6; }
.heading-actions { display: flex; gap: 8px; }
.heading-actions .el-button + .el-button { margin-left: 0; }
.sandbox-status { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-bottom: 12px; }
.sandbox-status span { display: flex; align-items: center; gap: 6px; }
.sandbox-install { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0; }
.sandbox-install .el-button + .el-button { margin-left: 0; }
.pull-progress { width: 200px; }
.sandbox-output { margin: 0 0 12px; padding: 8px 10px; border-radius: 6px; background: var(--bg-color-hover); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.sandbox-output.failed, .error-text { color: var(--el-color-danger, #f56c6c); }
.image-input { max-width: 420px; }
.add-rule { display: flex; gap: 8px; margin-top: 10px; }
.add-rule .el-input { max-width: 420px; }

.run-filter { width: 130px; }

.run-call { padding: 6px 0; border-top: 1px dashed var(--border-color); }
.ellipsis { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
@container workspace (max-width:820px) {
  .persona-layout, .form-row { grid-template-columns: 1fr; }
  .persona-layout:not(.editing-persona) .persona-editor, .persona-layout.editing-persona .persona-list { display:none; }
  .persona-list .persona-item {min-height:44px;}
}
.console-page { display:flex; flex-direction:column; }
.console-page .chat-tabs, .console-frame { display:flex; flex:1; min-height:0; }
.console-page .zx-page-header { flex:none; }
.console-page > .el-alert { flex:none; }
.run-workspace { container: runs / inline-size; }
.run-workspace .heading-actions { flex-wrap:wrap; }
.run-split { display:flex; gap:18px; margin-top:12px; align-items:flex-start; }
.run-list { flex:1; min-width:0; container: records / inline-size; }
.run-row { display:grid; width:100%; align-items:center; gap:14px; grid-template-columns:135px minmax(100px,.52fr) minmax(0,1fr) minmax(88px,.52fr) 104px; border-top:1px solid var(--border-color-light); text-align:left; padding:16px 14px; font-size:14px; overflow-wrap:anywhere; }
.run-row strong { font-weight:550; }
.run-meta { display:contents; }
.run-row time,.headings,.model { font-size:13px; color:var(--text-color-secondary); }
.run-row .el-tag { justify-self:start; height:auto; white-space:normal; }
.run-row[aria-pressed=true],button.run-row:hover { background:var(--palette-tint); }
.run-row[aria-pressed=true] { box-shadow:inset 3px 0 var(--primary-color); }
.headings { padding-block:10px; background:var(--bg-color); }
.no-runs { display:grid; gap:12px; justify-items:center; padding:42px 0; }
.no-runs img { width:56px; }
.call-detail { position:sticky; top:0; width:clamp(330px,34%,510px); min-width:0; max-height:calc(100dvh - 180px); overflow:auto; border:1px solid var(--border-color-light); border-radius:16px; padding:0 16px 16px; font-size:14px; line-height:1.65; }
.call-detail header { position:sticky; top:0; background:var(--palette-paper); display:flex; align-items:center; justify-content:space-between; padding:5px 0; font-size:17px; }
.call-detail header button { width:44px; height:44px; display:grid; place-items:center; }
.call-detail > strong { display:block; margin-top:16px; }
@container records (max-width:815px) {
  .run-row {grid-template-columns:100px 118px minmax(0,1fr) 100px; gap:10px; padding-inline:10px;}
  .model {display:none;}
}
@container records (max-width:560px) {
  .run-row {grid-template-columns:minmax(0,1fr) auto; gap:3px 8px; padding:12px 6px;}
  .headings {display:none;}
  .run-row strong {grid-row:1;grid-column:1;}
  .run-meta { grid-row:2; grid-column:1; display:flex; flex-wrap:wrap; gap:2px 10px; font-size:12px; color:var(--text-color-secondary); }
  .run-meta .source { order:-1; }
  .run-meta time { font-size:inherit; }
  .run-row .el-tag {grid-row:1 / 3;grid-column:2;max-width:95px;}
}
@container runs (min-width:561px) and (max-width:940px) {
  .inspecting { gap:10px; }
  .call-detail { width:55%; background:var(--palette-paper); max-height:max(260px, calc(100dvh - 170px)); animation:slide-in .16s ease-out; }
}
@keyframes slide-in { from { transform:translateX(20px); opacity:0; } }
@container runs (max-width:560px) {
  .inspecting .run-list { display:none; }
  .run-workspace:has(.inspecting) > .zx-section-heading { display:none; }
  .call-detail { position:static; width:100%; max-height:none; overflow:visible; padding-inline:10px; }
  .call-detail header { z-index:1; top:0; }
}
@container workspace (max-width:720px) {
  .run-workspace .heading-actions {width:100%; gap:6px;}
  .run-filter {flex:1;min-width:90px;}
  .console-page .zx-page-header { margin-bottom:8px; gap:6px; }
  .console-page .title-row h1 {display:none;}
  .console-page .global-switch {padding:0 8px;border:none;background:none;}
  .console-page .zx-page-actions .el-button {padding-inline:6px;}
}
@media(max-height:480px) {
  .run-workspace .zx-section-heading { flex-direction:row; align-items:center; flex-wrap:wrap; gap:8px; }
  .run-workspace .heading-actions { width:auto; flex:1; }
  .run-workspace .run-filter { flex:1; min-width:108px; }
  .run-split { margin-top:4px; }
  .run-row { padding-block:8px; }
}
@container workspace (max-height: 425px) {
  .console-page .title-row h1 { display:none; }
  .console-page .global-switch { padding:0; border:0; background:none; }
  .console-page .zx-page-header { margin-bottom:3px; align-items:center; }
  .console-page.zx-page { padding-block:4px; }
  .console-page .zx-page-header { flex-direction:row; justify-content:space-between; }
  .console-page .zx-page-actions { width:auto; }
  .keyboard-open .console-page .zx-page-header { display:none; }
}
</style>
