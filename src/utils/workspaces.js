// 目录只索引服务端提供的菜单。子任务使用原页面的查询参数，不另建权限入口。
const book = [
  ['desk', '值班', 'date', [['今日值班', '/dashboard', '', '运行总览']]],
  [
    'bot',
    '机器人',
    'cpu',
    [
      ['账号与接入', '/protocol', '', '机器人接入'],
      ['账号与接入', '/manage', '', '好友与群组'],
      ['账号与接入', '/command', '', '机器人控制台'],
    ],
  ],
  [
    'plugins',
    '插件',
    'box',
    [
      ['插件管理', '/plugin', '', '已安装插件'],
      ['插件管理', '/store', '', '发现插件'],
      ['插件管理', '/plugin-policy', '', '启用策略'],
    ],
  ],
  [
    'ai',
    'AI',
    'chat-dot-round',
    [
      ...[
        ['对话与记录', 'console', '对话控制台'],
        ['对话与记录', 'sessions', '会话管理'],
        ['对话与记录', 'runs', '运行记录'],
        ['对话与记录', 'stats', '调用统计'],
        ['聊天行为', 'start', '快速开始'],
        ['聊天行为', 'persona', '人设'],
        ['聊天行为', 'groups', '按群设置'],
        ['聊天行为', 'proactive', '主动对话'],
        ['知识与工具', 'knowledge', '知识库'],
        ['知识与工具', 'memory', '长期记忆'],
        ['知识与工具', 'social', '表情库'],
        ['知识与工具', 'characters', '角色识别'],
        ['知识与工具', 'skills', '技能'],
        ['知识与工具', 'mcp', 'MCP 服务'],
      ].map(([group, tab, name]) => [group, '/ai/chat', `tab=${tab}`, name]),
      ...[
        ['providers', '服务商与模型'],
        ['routing', '默认与路由'],
        ['settings', '运行设置'],
      ].map(([section, name]) => [
        '模型与执行',
        '/ai',
        `section=${section}`,
        name,
      ]),
      ['模型与执行', '/ai/chat', 'tab=dsh', 'DSH 执行器'],
      ['模型与执行', '/ai/chat', 'tab=agent', 'Agent 权限与沙箱'],
    ],
  ],
  [
    'maintenance',
    '维护',
    'setting',
    [
      ['系统与网络', '/system', '', '系统配置'],
      ['系统与网络', '/network-proxy', '', '网络代理'],
      ['数据与备份', '/database', '', '数据库与缓存'],
      ['数据与备份', '/database', 'section=history', '聊天记录'],
      ['数据与备份', '/about', 'section=backup', '备份与迁移'],
      ['更新与重启', '/about', '', '版本与重启'],
      ['高级', '/system', 'section=raw', '配置原文'],
      ['高级', '/system', 'section=files', '文件管理'],
    ],
  ],
]
const tasks = book.map(([id, name, icon, rows], index) => ({
  id,
  name,
  icon,
  number: `0${index + 1}`,
  items: rows.map(([group, path, query, name]) => ({
    group,
    path,
    name,
    router: path + (query ? `?${query}` : ''),
  })),
}))
const entries = tasks.flatMap((space) => space.items)
const defaults = { '/ai/chat': 'tab=start', '/ai': 'section=providers' }
export function taskKey({ path, query = {} }) {
  const field = path === '/ai/chat' ? 'tab' : 'section'
  const target = `${path}?${field}=${query[field]}`
  return entries.some((item) => item.router === target)
    ? target
    : defaults[path]
    ? `${path}?${defaults[path]}`
    : path
}
export function taskTitle(route) {
  const key = taskKey(route)
  return entries.find((item) => item.router === key)?.name || route.name
}

export function surfaceKey(route) {
  const key = taskKey(route)
  if (route.path === '/ai')
    return JSON.stringify([key, route.query.provider, route.query.tab])
  if (route.path === '/ai/chat')
    return JSON.stringify([key, route.query.persona, route.query.settings])
  return key
}
export function journalAsset(name) {
  return `${process.env.BASE_URL}journal/${name}`
}

export function availableSpaces(menus) {
  const paths = new Map(
    menus.map((menu) => [
      '/' + String(menu.router || '').replace(/^\/+/, ''),
      menu,
    ])
  )
  const result = tasks.map((space) => ({
    ...space,
    items: space.items
      .filter((item) => paths.has(item.path))
      .map((item) => ({ ...item, alias: paths.get(item.path).name })),
  }))
  for (const [path, menu] of paths)
    if (!entries.some((item) => item.path === path))
      result[0].items.push({
        group: '其他',
        name: menu.name,
        path,
        router: path,
      })
  return result.filter((space) => space.items.length).map((space) => ({
    ...space,
    grouped: new Set(space.items.map((item) => item.group)).size > 1,
  }))
}
