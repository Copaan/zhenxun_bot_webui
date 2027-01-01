<template>
  <main class="zx-page ai-chat-page" :class="{ 'ai-workbench': workspaceIcon, 'console-page': tab === 'console', 'persona-page': tab === 'persona', 'records-page': tab === 'runs', 'dsh-page': tab === 'dsh', 'start-page': tab === 'start' }" v-loading="loading">
    <header v-if="tab !== 'dsh'" class="zx-page-header">
      <div class="ai-title">
        <palette-icon v-if="workspaceIcon" :name="workspaceIcon" :size="30" />
        <h1>{{ pageTitle }}</h1>
      </div>
      <div class="zx-page-actions">
        <el-tag v-if="personaDirty" type="warning" size="small">人设未保存</el-tag>
        <el-button v-if="tab === 'start'" size="small" icon="el-icon-sort" @click="openTask('dsh')">当前回复：{{ replyLabel }}</el-button>
        <el-button v-if="tab === 'start'" size="small" icon="el-icon-setting" @click="configModule = 'ai_chat'">聊天设置</el-button>
        <el-button v-if="error || ['start','groups','persona','agent'].includes(tab)" size="small" icon="el-icon-refresh" aria-label="重新加载" title="重新加载" @click="reload">重新加载</el-button>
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
      <el-button size="mini" type="primary" :loading="busy === 'switch'" @click="toggleChatSwitch(true)">选择开启范围</el-button>
    </el-alert>
    <p v-if="sectionLoading[tab]" class="section-loading" role="status"><i class="el-icon-loading"></i> 正在加载…</p>
    <el-alert v-if="sectionErrors[tab]" :title="sectionErrors[tab]" type="error" :closable="false" show-icon><el-button size="mini" @click="loadSection(tab)">重试当前页</el-button></el-alert>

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
        <section class="zx-panel" v-loading="sectionLoading.groups">
          <div class="zx-section-heading"><div><h2>群基础设置</h2><p>同一群的 Bot 共用基础设置，账号场景的覆盖项优先。保存不会修改各 Bot 的启用策略。</p></div><el-input v-model="groupSearch" label="搜索群号或群名" size="small" clearable placeholder="搜索群号或群名" class="search" /></div>
          <p v-if="!filteredGroups.length && !error && !loading && !sectionErrors.groups && !sectionLoading.groups" role="status">
            {{ emptyGroups(groupSearch, initialGroupId) }}
            <el-button v-if="groupSearch.trim()" type="text" @click="groupSearch = ''">清空搜索</el-button>
          </p>
          <el-table v-if="filteredGroups.length" class="record-form" data-adaptive="groups" :cell-style="$tableLabel" ref="groupTable" :data="pagedGroups" size="small" row-key="group_id">
            <el-table-column class-name="group-toggle" label="开启" width="70"><template #default="{ row }"><el-switch v-model="row.enabled" :aria-label="`群 ${row.group_id} 的 AI 聊天`" @input="markGroup(row)" /></template></el-table-column>
            <el-table-column class-name="record-title" label="群" min-width="150"><template #default="{ row }"><div><strong>{{ row.group_name || "未命名" }}</strong></div><small class="muted">{{ row.group_id }}</small></template></el-table-column>
            <el-table-column label="人设" min-width="130"><template #default="{ row }"><el-select v-model="row.persona_id" @input="markGroup(row)" size="mini" clearable placeholder="默认"><el-option v-for="item in personas" :key="item.id" :label="item.enabled ? item.name : `${item.name}（停用）`" :value="item.id" /></el-select></template></el-table-column>
            <el-table-column label="模型" min-width="170"><template #default="{ row }"><el-select v-model="row.model" @input="markGroup(row)" size="mini" clearable filterable allow-create placeholder="跟随人设"><el-option v-for="name in chatModels" :key="name" :label="name" :value="name" /></el-select></template></el-table-column>
            <el-table-column class-name="group-scene" label="账号场景设置" min-width="220">
              <template #default="{ row }">
                <el-select v-if="row.scene_targets && row.scene_targets.length" size="mini" :value="null" placeholder="选择机器人账号" @change="openScene">
                  <el-option v-for="target in row.scene_targets" :key="target.scene_id" :value="target.scene_id" :label="target.label + (target.overrides.length ? '（有显式覆盖）' : '（继承）')" />
                </el-select>
                <small v-else class="muted">暂无已连接账号或已有场景</small>
                <small v-if="row.scene_targets && row.scene_targets.some(target => target.overrides.length)" class="muted">已有场景覆盖，保存群设置不会替换覆盖项。</small>
              </template>
            </el-table-column>
            <el-table-column label="插话判断概率" width="120"><template #default="{ row }"><el-input v-model="row.probabilityText" @input="markGroup(row)" size="mini" label="插话判断概率" inputmode="decimal" placeholder="全局" /></template></el-table-column>
            <el-table-column label="自动语音回复" width="135"><template #default="{ row }"><el-select v-model="row.voice_reply" @input="markGroup(row)" size="mini" clearable placeholder="全局"><el-option v-for="(label, value) in voiceNames" :key="value" :label="label" :value="value" /></el-select></template></el-table-column>
            <el-table-column class-name="group-override" label="知识库" min-width="220">
              <template #default="{ row }">
                <el-checkbox v-model="row.overrideKb" @input="markGroup(row)" class="override">覆盖</el-checkbox>
                <el-select v-if="row.overrideKb" v-model="row.kbs" @input="markGroup(row)" size="mini" multiple placeholder="不使用知识库" class="words">
                  <el-option v-for="kb in knowledgeBases" :key="kb.id" :label="kb.name" :value="kb.id" />
                </el-select>
                <span v-else class="muted">全局</span>
              </template>
            </el-table-column>
            <el-table-column class-name="group-override" label="唤醒词" min-width="240">
              <template #default="{ row }">
                <el-checkbox v-model="row.overrideWords" @input="markGroup(row)" class="override">覆盖</el-checkbox>
                <el-select v-if="row.overrideWords" v-model="row.words" @input="markGroup(row)" size="mini" multiple filterable allow-create default-first-option placeholder="不使用唤醒词" aria-label="本群唤醒词" class="words" />
                <span v-else class="muted">全局</span>
              </template>
            </el-table-column>
            <el-table-column class-name="record-submit" label="" width="90"><template #default="{ row }"><el-button size="mini" type="primary" plain :loading="busy === `group-${row.group_id}`" @click="saveGroup(row)">保存</el-button><small role="status">{{ groupFeedback[row.group_id] }}</small></template></el-table-column>
          </el-table>
          <el-pagination v-if="filteredGroups.length > 20" :current-page.sync="groupPage" :page-size="20" :total="filteredGroups.length" layout="total, prev, pager, next" />
        </section>
      </template>

      <template v-if="tab === 'proactive'">
        <section class="zx-panel"><AIProactive :initial-group-id="initialGroupId" /></section>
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
          <AgentConsole @sessions="openTask('sessions')" @inspect="viewSession" :personas="personas" :initial-persona="consolePersona" :ai-enabled="chatEnabled" @done="onConsoleDone">
            <template #controls="{ running }">
              <div class="console-controls">
                <div class="global-switch" :class="{ enabled: chatEnabled }">
                  <el-switch :value="chatEnabled" aria-label="AI 总开关" :disabled="busy === 'switch' || !switchRevision" @change="toggleChatSwitch" />
                  <span class="switch-state">AI 总开关：{{ switchLabel }}</span>
                </div>
                <el-button size="small" icon="el-icon-sort" :disabled="running" @click="openTask('dsh')">回复设置</el-button>
              </div>
            </template>
          </AgentConsole>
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
      <RunRecords v-if="tab === 'runs'" />

      <template v-if="tab === 'sessions'">
        <section class="zx-panel session-panel">
          <div class="zx-section-heading">
            <h2>会话列表</h2>
            <div class="heading-actions">
              <el-input v-model="sessionQuery.keyword" size="small" clearable prefix-icon="el-icon-search" placeholder="搜索群号或用户 ID" label="搜索群号或用户 ID" class="search" @change="sessionQuery.page = 1; loadSessions()" />
              <el-button size="small" icon="el-icon-refresh" :loading="sessionLoading" @click="refreshSessions()">刷新</el-button>
            </div>
          </div>
          <div v-if="usage" class="usage">
            <div class="usage-summary">
              <palette-icon name="chart" :size="19" />
              <span>今日用量</span>
              <span><b>{{ usage.total.toLocaleString() }}</b> tokens</span>
              <span><b>{{ usage.users }}</b> 位用户</span>
              <time>{{ usage.day }}</time>
              <button v-if="usage.top.length" type="button" :aria-expanded="String(showUsage)" @click="showUsage = !showUsage">
                {{ showUsage ? "收起排行" : "用量排行" }} <i :class="showUsage ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" />
              </button>
            </div>
            <ol v-if="showUsage && usage.top.length" class="usage-top" aria-label="用户用量排行（tokens）">
              <li v-for="item in usage.top.slice(0, 10)" :key="item.user_id">
                <span>{{ item.user_id }}</span><b>{{ item.tokens.toLocaleString() }}</b>
              </li>
            </ol>
          </div>
          <p class="session-hint">每个场景仅启用一个当前对话。共享 Agent 的会话由全实例共用。</p>
          <SessionList v-if="!sectionErrors.sessions && (sessions.items.length || !sessionLoading)" v-loading="sessionLoading" :rows="sessions.items" :busy="sessionBusy" :summarizing="summarizing"
                       @scene="openScene" @view="viewSession" @action="sessionAction" />
          <el-pagination v-if="sessions.total && !sectionErrors.sessions" :pager-count="5" layout="total, prev, pager, next" :total="sessions.total" :page-size="sessionQuery.page_size" :current-page.sync="sessionQuery.page" @current-change="loadSessions" />
        </section>
      </template>

      <template v-if="tab === 'stats'">
        <section class="zx-panel"><AIStats /></section>
      </template>
      <DSHStatus v-if="tab === 'dsh'" ref="dshPanel" @manage="openTask('sessions')" @configure="configModule = 'ai_chat'" />
    </div>

    <el-dialog :title="detail ? `会话 ${detail.session_id}` : ''" :visible.sync="detailVisible" width="min(760px, 94vw)" append-to-body>
      <div v-if="detail" class="chat-log">
        <div v-for="(item, index) in detail.messages" :key="index" class="chat-line" :class="item.role"><small>{{ roleName(item) }} · {{ formatTime(item.created_at) }}</small><p>{{ item.text }}</p></div>
      </div>
    </el-dialog>

    <el-dialog title="账号场景设置" :visible.sync="sceneDialog" :before-close="closeScene" width="min(800px, 94vw)" append-to-body>
      <SceneSettings v-if="sceneDialog && selectedScene" ref="scene" :key="selectedScene" :scene-id="selectedScene" :personas="personas" @saved="sceneSaved" />
    </el-dialog>

    <PluginRangeDialog ref="rangeDialog" />
    <UpdateDialog v-if="configModule" :module="configModule" tab="config" @close="closeConfig" />
  </main>
</template>

<script>
import UpdateDialog from "@/components/plugin/UpdateDialog.vue"
import PluginRangeDialog from "@/components/plugin/PluginRangeDialog.vue"
import { isPartial, isPolicyRevisionConflict, rangeError, rangeName, rangeWarning, switchPlugins } from "@/utils/plugin-range"
import RunRecords from "./RunRecords.vue"
import AgentConsole from "./AgentConsole.vue"
import SessionList from "./SessionList.vue"
import DSHStatus from "./DSHStatus.vue"
import SceneSettings from "./SceneSettings.vue"
import AIStats from "./AIStats.vue"
import AIProactive from "./AIProactive.vue"
import { emptyGroups, filterGroups } from "./chatGroups"
import AISocial from "./AISocial.vue"
import AISkills from "./AISkills.vue"
import AIKnowledge from "./AIKnowledge.vue"
import AIMemory from "./AIMemory.vue"
import AICharacters from "./AICharacters.vue"
import AIMcp from "./AIMcp.vue"
import { apiErrorDetail } from "@/utils/api-error"
import { modelProfile } from "@/utils/ai-models"
import { getAuthToken, hasValidAuthToken, decodeJwtPayload } from "@/utils/auth-token"
import { capability, checkLabel, dshReply, replyName } from "@/utils/reply-status"
import { businessNetworkEpoch, isBusinessNetworkFrozen } from "@/utils/restart-network"
import { taskKey, taskTitle } from "@/utils/workspaces"
import { setDirtyState, clearDirtyState } from "@/utils/dirty-state"

const BUILTIN = "ai_chat"
const groupSnapshot = row => JSON.stringify({ ...row, scene_targets: undefined })
const trialKey = reply => "palette-trial:" + JSON.stringify([decodeJwtPayload(getAuthToken())?.sub, reply.executor, reply.transport || ""])
const QUIET = { suppressErrorToast: true }
const lines = (text) => text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
const blocks = (text) => text.split(/(?:\r?\n){2,}/).map((item) => item.trim()).filter(Boolean)
const emptyDraft = () => ({ id: null, name: "", enabled: true, prompt: "", style: "", toneText: "", dialogueText: "", model: "", tools: [], limitTools: false, skills: [], limitSkills: false, subagents: [], group_ids: [], user_ids: [], error_message: "", updated_at: null })

export default {
  name: "AIChat",
  inject: { menuAvailable: { default: () => () => true } },
  components: { RunRecords, UpdateDialog, PluginRangeDialog, AgentConsole, SessionList, DSHStatus, SceneSettings, AIStats, AIProactive, AISocial, AISkills, AIKnowledge, AIMemory, AICharacters, AIMcp },
  data() {
    return {
      pageTitle: taskTitle(this.$route), mobilePersona: false, groupOriginal: {}, changedGroups: {},
      tab: taskKey(this.$route).split("tab=")[1],
      loading: false, error: "", busy: "", configModule: "",
      sectionLoading: {}, sectionErrors: {}, dataGeneration: 0, dataRequests: {}, disposed: false,
      providers: [], chatEnabled: false, switchRevision: "", chatBlockType: null, reply: {}, checkingDSH: false,
      personas: [], tools: [], skillList: [], knowledgeBases: [], groups: [], groupSearch: "", groupFeedback: {}, groupPage: 1,
      draft: emptyDraft(), original: emptyDraft(),
      sessions: { total: 0, items: [] }, sessionQuery: { keyword: "", page: 1, page_size: 20 }, sessionLoading: false, summarizing: "", sessionBusy: "",
      usage: null, showUsage: false, detail: null, detailVisible: false,
      consolePersona: Number(this.$route.query.persona) || null, sceneDialog: false, selectedScene: "",
      agent: { enabled: false, sandbox: { ready: false, reason: "" } },
      sandbox: { ready: false, reason: "", docker: { ok: false, version: "", error: "" }, image: { name: "", installed: false }, pull: { status: "idle" }, sessions: [], settings: {} },
      sandboxDraft: {}, sandboxSaved: "", sandboxTest: null,
      agentDraft: { restricted: [] }, agentSaved: "", agentTimer: null,
      voiceNames: { off: "关闭", voice: "语音提问时", always: "总是" },
    }
  },
  computed: {
    switchLabel() { return this.switchRevision === null ? "请先更新本体以设置范围" : !this.switchRevision ? "未确认" : this.chatEnabled ? rangeName(this.chatBlockType) : "全局关闭" },
    workspaceIcon() { return { proactive: "ai", sessions: "msg", runs: "log", mcp: "plug" }[this.tab] },
    replyLabel() { return replyName(this.reply) },
    legacySetup() {
      return this.tab === "start" && this.reply.executor === "local" &&
        this.reply.provider_count === undefined && this.menuAvailable("/ai") ? this.reply : null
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
      const count = this.reply.provider_count
      const model = this.reply.default_chat
      const pending = this.legacySetup || this.loading ? "正在读取…" : "状态待确认"
      const persona = this.personas.find((item) => item.is_default)
      const steps = [
        { key: "provider", title: "配置模型服务商", done: count > 0, description: count == null ? pending : count ? `已配置 ${count} 个服务商` : "未配置", label: "配置服务商", run: () => this.$router.push({ path: "/ai", query: { section: "providers" } }) },
        { key: "model", title: "设置默认对话模型", done: this.reply.chat ? this.reply.chat === "configured" : Boolean(model), description: this.reply.reason || model || (count == null ? pending : "未设置；人设也可以单独指定模型"), label: "设置模型", run: () => this.$router.push({ path: "/ai", query: { section: "routing" } }) },
        { key: "switch", title: "AI 总开关", done: Boolean(this.switchRevision && this.chatEnabled), description: this.switchRevision && !this.chatEnabled ? "开启后允许聊天、主动任务和控制台试聊" : this.switchLabel },
        { key: "persona", title: "设置人设", done: this.personas.length > 0, description: persona ? `${this.personas.length} 个人设，默认「${persona.name}」` : "未设置时使用内置默认人设", label: "管理人设", run: () => { this.openTask("persona") } },
        { key: "test", title: "试聊", done: sessionStorage.getItem(trialKey(this.reply)) === "1", label: "开始试聊", run: () => this.openConsole(persona ? persona.id : null) },
      ]
      if (this.reply.executor && this.reply.executor !== "local") {
        const description = this.checkingDSH ? "正在检查连接…" : [
          "普通聊天 · " + capability(this.reply.chat), "共享 Agent · " + capability(this.reply.agent), this.reply.reason, checkLabel(this.reply),
        ].filter(Boolean).join("　")
        steps.splice(0, 2, { key: "desktop", title: this.replyLabel + " 连接", done: !this.checkingDSH && this.reply.chat === "ready", description, label: "回复设置", run: () => this.openTask("dsh") })
      }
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
    initialGroupId() { return typeof this.$route.query.group_id === "string" ? this.$route.query.group_id : "" },
    filteredGroups() { return filterGroups(this.groups, this.groupSearch, this.initialGroupId) },
    pagedGroups() { return this.filteredGroups.slice((this.groupPage - 1) * 20, this.groupPage * 20) },
  },
  watch: {
    legacySetup(reply) { if (reply) this.loadLegacySetup(reply) },
    groupSearch() { this.groupPage = 1 },
    initialGroupId: { immediate: true, handler(value) { this.groupSearch = value } },
    personaDirty(value) { setDirtyState("ai-chat", value) },
    agentDirty(value) { setDirtyState("agent-tools", value) },
    sandboxDirty(value) { setDirtyState("agent-sandbox", value) },
  },
  mounted() {
    if (this.$route.query.settings === BUILTIN) this.configModule = BUILTIN
    this.reload()
    if (this.tab === "agent") this.agentTimer = setInterval(this.refreshAgent, 5000)
  },
  beforeDestroy() { this.disposed = true; this.dataGeneration++; clearDirtyState("ai-chat"); clearDirtyState("ai-groups"); clearDirtyState("agent-tools"); clearDirtyState("agent-sandbox"); clearInterval(this.agentTimer) },
  methods: {
    emptyGroups,
    async closeConfig() {
      this.configModule = ''
      if (this.$refs.dshPanel) return this.$refs.dshPanel.refreshAll()
      const generation = this.dataGeneration
      try {
        const state = await this.request("get", "/chat/switch")
        if (!this.disposed && generation === this.dataGeneration) this.applySwitch(state.data)
      } catch (_) { if (!this.disposed && generation === this.dataGeneration) this.reply = { executor: "unknown" } }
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
      this.sectionLoading = {}; this.sectionErrors = {}
      this.loading = true; this.error = ""
      try {
        await Promise.all([
          this.loadChatConfig(generation),
          ["start", "persona", "groups", "console"].includes(this.tab) && this.loadPersonas(),
        ])
      } catch (error) { if (!this.disposed && generation === this.dataGeneration) this.error = apiErrorDetail(error, "AI 聊天配置加载失败。") }
      finally { if (!this.disposed && generation === this.dataGeneration) this.loading = false }
      if (!this.disposed && generation === this.dataGeneration && !this.error) await this.loadSection(this.tab, { discardDrafts: true })
    },
    async loadSection(section, { discardDrafts = false } = {}) {
      if (this.disposed || !["persona", "groups", "sessions", "agent", "console"].includes(section)) return
      if (this.sectionLoading[section]) return
      const generation = this.dataGeneration
      this.$set(this.sectionLoading, section, true); this.$set(this.sectionErrors, section, "")
      try {
        if (section === "persona") await Promise.all([this.loadTools(), this.loadKnowledgeBases()])
        if (section === "groups") await Promise.all([this.loadGroups(discardDrafts), this.loadKnowledgeBases()])
        if (section === "sessions") await this.refreshSessions(true)
        if (section === "agent") await Promise.all([this.loadAgent(false, true), this.loadSandbox(false, true)])
      } catch (error) {
        if (!this.disposed && generation === this.dataGeneration) this.$set(this.sectionErrors, section, apiErrorDetail(error, "当前页数据加载失败。"))
      } finally { if (!this.disposed && generation === this.dataGeneration) this.$set(this.sectionLoading, section, false) }
    },
    /** 快速开始只读取当前执行器需要的配置。 */
    async loadChatConfig(generation) {
      if (["start", "console"].includes(this.tab)) {
        const { data } = await this.request("get", "/chat/switch")
        if (this.disposed || generation !== this.dataGeneration) return
        this.applySwitch(data)
        return
      } else if (!["groups", "persona", "knowledge"].includes(this.tab)) return
      const config = await this.request("get", "/configuration")
      if (this.disposed || generation !== this.dataGeneration) return
      this.providers = config.data.providers || []
    },
    /** 旧版开关没有模型摘要，等菜单与执行器均确认后再读配置。 */
    async loadLegacySetup(reply) {
      const current = this.beginDataRead("legacySetup")
      try {
        const { data } = await this.request("get", "/configuration")
        if (!current() || this.legacySetup !== reply) return
        const provider_count = data.providers.filter(provider => provider.api_keys?.length).length
        this.reply = { ...reply, provider_count, default_chat: data.sections?.default_models?.chat }
      } catch (_) {
        if (current() && this.legacySetup === reply) this.reply = { ...reply, provider_count: null, reason: "配置读取失败，请重新加载" }
      }
    },
    applySwitch(data) {
      this.chatEnabled = data.enabled
      this.switchRevision = data.supports_plugin_range ? data.revision : null
      this.chatBlockType = data.block_type
      this.reply = data.reply || (data.executor ? { executor: data.executor } : this.reply)
      if (this.tab === "start" && this.reply.executor === "dsh") this.loadDshStatus()
    },
    /** 快速开始仅核对已选传输，不加载远端会话列表。 */
    async loadDshStatus() {
      const current = this.beginDataRead("dsh")
      this.checkingDSH = true
      try {
        const { data } = await this.request("get", "/dsh/status", { summary: true })
        if (!current() || this.reply.executor !== "dsh") return
        this.reply = (data.executor && data.executor !== "dsh") || (this.reply.transport && this.reply.transport !== data.transport)
          ? { executor: "unknown", reason: "执行器已变化，请重新加载" }
          : dshReply(data)
      } catch (_) {
        if (current() && this.reply.executor === "dsh") this.reply = { executor: "dsh", transport: this.reply.transport, reason: "连接读取失败" }
      } finally { if (current()) this.checkingDSH = false }
    },
    async confirm(message, title) {
      try { await this.$confirm(message, title, { type: "warning" }); return true } catch (_) { return false }
    },
    async toggleChatSwitch(enabled) {
      const target = Boolean(enabled)
      if (this.busy === "switch" || !this.switchRevision || target === this.chatEnabled) return
      const revision = this.switchRevision
      const warning = isPartial(this.chatBlockType) ? rangeWarning : ""
      if (!target && !(await this.confirm("关闭内置 AI 将立即停用全部群聊与私聊回复、控制命令、主动对话、长期记忆整理、知识库同步与控制台试聊，并中止当前进行中的对话。" + warning + "确定关闭？", "关闭内置 AI"))) return
      const range = target ? await this.$refs.rangeDialog.choose("设置 AI 聊天的可用范围，适用于所有账号。") : "ALL"
      if (!range || this.disposed) return
      this.busy = "switch"
      try {
        const result = await switchPlugins(this, [BUILTIN], range, revision)
        if (this.disposed) return
        try {
          const latest = await this.request("get", "/chat/switch")
          if (this.disposed) return
          this.applySwitch(latest.data)
        } catch {
          this.switchRevision = ""
          this.$message.warning("AI 设置已保存，状态读取失败，请重新加载核对。")
          return
        }
        if (!result.publication_pending) this.$message.success("AI 聊天当前范围：" + (this.chatEnabled ? rangeName(this.chatBlockType) : "全局关闭"))
        if (this.$refs.dshPanel) this.$refs.dshPanel.refreshAll()
      } catch (error) {
        if (isPolicyRevisionConflict(error)) {
          try {
            const latest = await this.request("get", "/chat/switch")
            if (!this.disposed) this.applySwitch(latest.data)
          } catch (_) { /* ignore */ }
        }
        this.$message.error(rangeError(error))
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
        if (error?.response?.data?.detail?.code === "persona_revision_conflict") { this.$message.error("人设已被其他操作修改，草稿已保留，请复制修改后重新加载。"); return }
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
    async closeScene(done) {
      const editor = this.$refs.scene
      if (editor?.saving) return this.$message.info("正在保存场景设置，请稍候")
      if (editor?.dirty && !(await this.confirm("关闭将放弃本次场景修改。", "放弃修改？"))) return
      done()
    },
    sceneSaved({ scene_id, overrides }) {
      for (const row of this.groups) {
        const target = row.scene_targets?.find(item => item.scene_id === scene_id)
        if (target) target.overrides = Object.keys(overrides)
      }
    },
    async loadGroups(discardDrafts = false) {
      const isCurrent = this.beginDataRead("groups")
      const response = await this.request("get", "/chat/groups")
      if (!isCurrent()) return
      if (!discardDrafts && Object.values(this.changedGroups).some(Boolean)) return
      this.groups = response.data.map((item) => ({ ...item, model: item.model || "", voice_reply: item.voice_reply || "", probabilityText: item.active_probability == null ? "" : String(item.active_probability), overrideWords: item.wake_words != null, words: [...(item.wake_words || [])], overrideKb: item.knowledge_bases != null, kbs: [...(item.knowledge_bases || [])] }))
      this.groupOriginal = Object.fromEntries(this.groups.map(row => [row.group_id, groupSnapshot(row)]))
      this.changedGroups = {}; this.groupFeedback = {}; clearDirtyState("ai-groups")
    },
    markGroup(row) {
      this.$nextTick(() => {
        if (this.disposed) return
        this.$set(this.changedGroups, row.group_id, groupSnapshot(row) !== this.groupOriginal[row.group_id])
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
        const submitted = groupSnapshot({ ...row, active_probability: probability })
        const response = await this.request("put", `/chat/groups/${encodeURIComponent(row.group_id)}`, { ...prob, wake_words: row.overrideWords ? row.words : null, model: row.model || null, voice_reply: row.voice_reply || null, knowledge_bases: row.overrideKb ? row.kbs : null, persona_id: row.persona_id || null, enabled: row.enabled })
        if (this.disposed) return
        row.active_probability = probability
        this.groupOriginal[row.group_id] = submitted; this.markGroup(row)
        this.$set(this.groupFeedback, row.group_id, response.info || "已保存")
      } catch (error) { this.$set(this.groupFeedback, row.group_id, apiErrorDetail(error, "群设置保存失败。")) }
      finally { this.busy = "" }
    },
    /**
     * 加载 Agent 权限设置
     * @param {boolean} quiet 是否为定时刷新，定时刷新时不覆盖未保存的设置、不提示错误
     */
    async loadAgent(quiet = false, propagate = false) {
      const isCurrent = this.beginDataRead("agent")
      try {
        const query = { view: "settings" }
        const data = (await this.request("get", "/chat/agent", query)).data
        if (!isCurrent()) return
        const dirty = this.agentSaved && this.agentDirty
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
     * 安装镜像或有运行中的沙箱时刷新沙箱状态
     */
    refreshAgent() {
      if (this.disposed || this.loading || document.hidden || isBusinessNetworkFrozen() || !hasValidAuthToken()) return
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
        this.$set(this.sectionErrors, "sessions", "")
        this.sessions = sessions.data
      } catch (error) {
        if (!isCurrent()) return
        if (propagate === true) throw error
        this.$set(this.sectionErrors, "sessions", apiErrorDetail(error, "会话加载失败。"))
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
          const prompt = row.shared ? "全实例将切到新对话。保留旧对话和长期记忆，不迁移原生待办和工具状态。请输入名称。" : "新对话名称（旧对话和长期记忆保留）"
          const result = await this.$prompt(action === "new" ? prompt : "对话名称", action === "new" ? "新建对话" : "重命名", { inputValue: action === "rename" ? row.name : "新对话", inputValidator: value => Boolean(value && value.trim() && value.trim().length <= 80) || "名称为 1～80 个字符" })
          name = result.value.trim()
        } else if (["archive", "delete", "reset"].includes(action)) {
          const remote = (row.dsh ? "DSH 远端会话解除关联，远端历史保留。" : "") + (row.shared ? "影响全实例共享 Agent，原生待办和工具状态不会自动恢复。" : "")
          const message = { delete: "删除此对话？短期记录删除，长期记忆和用量记录保留；运行中时不能删除。" + remote, reset: "重置此对话？短期记录清空，长期记忆保留；运行中时不能重置。" + remote, archive: "归档此对话？历史保留，可随时恢复；运行中时不能归档。" }[action]
          if (!(await this.confirm(message, `管理对话 · ${row.name || row.session_id}`))) return
        }
        if (!current() || this.sessionBusy) return
        this.sessionBusy = row.session_id
        const response = await this.request("post", "/chat/sessions", { scene_id: row.scene_id, session_id: action === "new" ? null : row.session_id, expected_revision: row.revision, action, ...(name ? { name } : {}) })
        if (!current()) return
        this.$message.success(response.info)
        await this.loadSessions()
      } catch (error) { if (error !== "cancel" && error !== "close" && current()) this.fail(error, "操作未完成，请刷新会话后重试。") }
      finally { this.sessionBusy = "" }
    },
    /**
     * 切换到控制台并选中人设
     * @param {number|null} personaId 人设 id，空为默认人设
     */
    openTask(tab, query = {}) { if (this.tab !== tab) this.$router.push({ path: "/ai/chat", query: {tab, ...query} }, () => {}, () => {}) },
    openConsole(personaId) { this.openTask("console", personaId ? {persona: personaId} : {}) },
    onConsoleDone(result) {
      if (result.output && result.executor) sessionStorage.setItem(trialKey(result), "1")
    },
    roleName(item) { return item.is_summary ? "摘要" : { user: "用户", assistant: "真寻", tool: "工具", system: "系统" }[item.role] || item.role },
    formatTime(value) { return value ? new Date(value).toLocaleString() : "" },
  },
}
</script>

<style scoped>
.global-switch { display: inline-flex; align-items: center; gap: 8px; padding: 3px 12px 3px 10px; border-radius: 999px; border: 1px solid var(--border-color); background: var(--bg-color-hover); font-size: 13px; }
.global-switch.enabled { border-color: var(--primary-color); }
.switch-state { font-size: 12px; color: var(--text-color-secondary); min-width: 36px; }
.global-switch.enabled .switch-state { color: var(--primary-color); font-weight: 600; }
.console-controls { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.start-page .chat-tabs,.start-page .zx-page-header { max-width:1140px; margin-inline:auto; }
@container workspace (max-width:590px) {
  .start-page .zx-page-actions .el-button { min-width:44px; padding-inline:8px; margin:0; }
  .start-page .zx-page-actions ::v-deep [aria-label="重新加载"] span { display:none; }
}
.console-page .zx-page-header { max-width:1840px; margin-inline:auto; width:100%; }
.tool-identifiers { width: min(100%, 36rem); }
.tool-identifiers ::v-deep .el-select__input { background: transparent; max-width: calc(100% - 2rem); }
.ai-chat-page > .el-alert, .chat-tabs .el-alert { margin-bottom: 14px; }
.zx-panel + .zx-panel { margin-top: 14px; }
.muted { color: var(--text-color-secondary); font-size: 12px; }
.full { width: 100%; }
.search { width: 220px; }
.zx-panel > [role="status"] .el-button { min-height:44px; }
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
@container workspace (max-width:560px) {
  .zx-section-heading .search { width:100%; }
}
@container fields (max-width:1545px) {
  .record-form ::v-deep td.record-title { grid-row:1; margin-inline-end:7em; }
  .record-form ::v-deep .el-table__row td.group-toggle { grid-area:1 / -2 / 2 / -1; justify-self:end; align-self:start; flex-direction:row; align-items:center; gap:8px; }
  .record-form ::v-deep .group-scene { grid-column:span 2; }
  .record-form ::v-deep .group-override .cell { display:flex; align-items:center; }
  .record-form .override { flex:none; display:inline-flex; align-items:center; min-height:44px; }
  .record-form .words { min-width:0; flex:1; --font-size-xs:14px; }
  .words ::v-deep .el-tag { max-width:calc(100% - 8px); height:28px; line-height:26px; }
  .words ::v-deep .el-tag__close { width:20px; height:20px; line-height:20px; font-size:14px; }
  .words ::v-deep .el-select__tags-text { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
  .words ::v-deep .el-select__input { height:24px; line-height:24px; margin-left:8px; }
}
@container fields (max-width:1000px) {
  .record-form ::v-deep .el-table__row:has(.words) :is(.group-override,.record-submit) { grid-column:span 2; }
}
@container fields (max-width:300px) {
  .el-table.record-form ::v-deep .el-table__row { grid-template-columns:minmax(0,2fr) minmax(0,3fr); }
  .el-table.record-form ::v-deep .cell .el-input__inner { padding-left:9px; }
}
@container fields (min-width:640px) and (max-width:1545px) {
  .record-form ::v-deep .el-table__row { --field-count:4; }
}
.session-panel .zx-section-heading { margin-bottom:14px; flex-wrap:wrap; }
.usage { background:var(--ai-paper); border-radius:14px; padding:2px 14px; font-variant-numeric:tabular-nums; }
.usage-summary { display:flex; align-items:center; gap:2px 12px; flex-wrap:wrap; font-size:14px; min-height:46px; }
.usage-summary b { color:var(--palette-violet-ink); font-size:16px; }
.usage-summary time,.session-hint { font-size:13px; color:var(--text-color-secondary); }
.usage-summary button { margin-left:auto; color:var(--palette-violet-ink); min-height:44px; font-weight:600; }
.usage-top { margin:0; padding:10px 0; display:grid; gap:6px 24px; grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr)); border-top:1px solid var(--border-color-light); }
.usage-top li { display:flex; justify-content:space-between; gap:8px; font-size:13px; overflow-wrap:anywhere; }
.session-hint { margin:14px 0 10px; line-height:1.55; }
@container workspace (max-width:620px) {
  .session-panel .heading-actions { width:100%; }
  .session-panel .search { flex:1; min-width:0; }
  .usage { padding:10px 12px 2px; }
  .usage-summary { gap:0 8px; }
  .usage-summary time { margin-right:auto; }
}
.el-pagination { margin-top: 12px; text-align: right; }
.chat-log { display: flex; flex-direction: column; gap: 10px; max-height: 60vh; overflow-y: auto; }
.chat-line { max-width: 85%; padding: 8px 12px; border-radius: 10px; background: var(--bg-color-hover); }
.chat-line.user { align-self: flex-end; background: var(--palette-bubble); color: var(--text-color); border-bottom-right-radius:4px; }
.chat-line.user small { color: var(--palette-bubble-meta); }
.chat-line.error { color: var(--el-color-danger, #f56c6c); }
.chat-line p { margin: 2px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat-line small { color: var(--text-color-secondary); font-size: 11px; }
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

@container workspace (max-width:820px) {
  .persona-layout, .form-row { grid-template-columns: 1fr; }
  .persona-layout:not(.editing-persona) .persona-editor, .persona-layout.editing-persona .persona-list { display:none; }
  .persona-list .persona-item {min-height:44px;}
}
.records-page, .console-page { display:flex; flex-direction:column; }
.records-page > .zx-page-header, .records-page .chat-tabs { width:100%; max-width:2500px; margin-inline:auto; }
.records-page .chat-tabs { display:flex; min-height:0; flex:1; }
@container workspace (max-height:445px) { .records-page > .zx-page-header { display:none; } }
.console-page .chat-tabs, .console-frame { display:flex; flex:1; min-height:0; }
.console-page .zx-page-header { flex:none; }
.console-page > .el-alert { flex:none; }
@container workspace (max-width:720px) or (max-height:425px) {
  .console-page .zx-page-header:not(:has(.el-button)) { display:none; }
  .console-controls { margin-bottom:12px; }
}
@container workspace (max-height: 425px) {
  .console-page.zx-page, .records-page.zx-page { padding-block:4px; }
}
@container workspace (max-height:580px) {
  .dsh-page.zx-page { padding-block:8px; }
}
</style>
