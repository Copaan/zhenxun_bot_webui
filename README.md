<div align=center>

<img width="250" height="312" src="https://github.com/HibiKier/nonebot-plugin-zxpm/blob/main/docs_image/tt.jpg"/>

</div>

<div align="center">

# zhenxun_bot_webui

_✨ 这是 [绪山真寻Bot](https://github.com/HibiKier/zhenxun_bot) 可视化前端 ✨_

<!-- ![python](https://img.shields.io/badge/python-v3.9%2B-blue)
![nonebot](https://img.shields.io/badge/nonebot-v2.1.3-yellow)
![onebot](https://img.shields.io/badge/onebot-v11-black) -->
[![license](https://img.shields.io/badge/license-AGPL3.0-FE7D37)](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/LICENSE)

</div>

## 📖 介绍

这是可爱的 [小真寻](https://github.com/HibiKier/zhenxun_bot) 的的可视化前端实现

> [!NOTE]
>
> <div align="center"><b>小真寻也很可爱呀，也会很喜欢你！</b></div>
>
> <div align="center"><img width="250" height="250" src="https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/tt3.png"/><img width="250" height="250" src="https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/tt1.png"/><img width="250" height="250" src="https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/tt2.png"/></div>

## 💿 安装

> [!IMPORTANT]
> 当前真寻已内置webui，无需额外安装  
> 其他安装请查看 [文档](https://hibikier.github.io/zhenxun_bot/install/webui/install-webui-default)

## 外置插件页面

配套本体和前端使用声明式页面协议 v1。已加载的顶层插件可在包入口公开 `__webui__`，无需注册路由、修改菜单配置或发布前端脚本。WebUI 管理员在「插件 → 外置插件」中访问。插件未安装或已卸载时不显示，全局停用时只读。旧版 WebUI 不影响插件本身的命令和任务。

最小示例（放在已有插件入口中）：

```python
async def panel(params: dict, session: str) -> dict:
    return {
        "sections": [{"key": "overview", "name": "概览"}],
        "tab": "overview",
        "stats": [],
        "filters": [],
        "page": 1,
        "size": 10,
        "total": 1,
        "rows": [{
            "id": "service", "title": "服务状态", "icon": "plug",
            "state": "就绪", "tone": "good", "tags": [],
            "facts": [["服务", "已加载"]],
            "actions": [{"action": "check", "label": "检查", "ref": "service"}],
        }],
    }


async def action(params: dict, session: str) -> dict:
    if params.get("action") == "check" and params.get("ref") == "service":
        return {"message": "服务已响应"}
    return {"error": "未知操作"}


__webui__ = {
    "version": 1, "name": "示例插件", "icon": "plug",
    "panel": panel, "action": action,
}
```

- 模块名、分区键、操作名和表单键使用小写字母开头的字母、数字或下划线，最长 48 个字符，保留字 `constructor` 不可用。页面名不超过 28 个字符。不提供 `action` 即只读。
- 本体在 `/zhenxun/api/extensions/v1` 提供 `GET /catalog`、`GET /{key}/panel` 和 `POST /{key}/action`。复用管理端鉴权，只向插件传递参数和按会话、插件隔离的不透明标识，不转发 JWT。该标识不能用作永久用户 ID。
- `panel` 接收字符串查询参数 `tab`、`page`、`q`、`filter`。返回当前页 `rows`（最多 100 行）、总条数 `total`、页码和页长。分区加 `placeholder` 可开启搜索。行可选 `subtitle`、`caption`、`hint`、`form`。图标只能引用本地 PaletteIcon 名称。
- `create`、行内 `form` 和 `actions` 使用操作描述，支持 `ref`、`revision`、`confirm`、`danger` 和 `fields`。字段形如 `{"key":"enabled","type":"switch","label":"启用","value":true}`，也支持 `text`、`textarea` 和带 `choices` 的 `select`。可用 `disclosure` 折叠附加输入项。
- 操作仅提交 `action`、`ref`、`revision`、`fields`、`nonce` 和本体生成的 `generation`。JSON 请求体上限 16 KiB，回调超时 45 秒。插件需自行校验操作、目标、权限、字段和记录修订号。旧页面写入会被拒绝，结果不确定时须先核对，不自动重试。
- 操作可返回 `message`、`error`、后续表单 `next` 或一次性 `qr`。二维码使用短时 PNG Base64，含 `title`、`note`、`nonce`、`image`、`ttl`（秒，最多 300）、`poll` 和 `cancel` 操作名；轮询状态为 `waiting`、`scanned`、`expired`、`done`。插件必须自行校验会话和有效期并支持取消。不要在页面数据中返回账号密钥或登录令牌。

### 可选的筛选、多选和分步表单

- `facets` 可声明最多 6 个独立筛选项（`key`、`label`、`choices`），查询参数为 `by_<key>`。设置 `depends` 指定上级字段；上级变化时清空当前选择。
- 表单支持 `segments` 分段选项、`cards` 候选卡片、`when` 条件显示（例如 `{"mode":"group"}`），隐藏字段不提交。设置 `advanced: true` 可将指定字段放入 `disclosure` 折叠区。表单可提供 `preview`（`title`、`subtitle`、可选 `image`），预览与候选图片仅接受本机生成的 JPEG 数据 URL。
- `multiple` 字段的初始值为字符串数组，使用 `lookup` 指定查询操作，并在 `depends` 数组中列出依赖键。查询时发送表单引用、依赖字段和搜索词 `q`，插件返回 `choices`（`value`、`label`、可选 `disabled`）和是否还有更多结果 `more`。依赖变化将清空已选项。提交时需在服务端重新核实目标归属。
- 页面提供 `bulk` 操作数组并在每行设置含修订信息的 `selection` 标识即可批量操作。提交时 `fields.selection` 为选中标识列表。多选、批量字段都需在插件的 `__webui__` 中显式声明，例如 `"selections": ("peers", "selection")`，每个数组限 1–40 个非空字符串，每项最长 128 个字符。

前端只渲染内置组件和纯文本，不加载插件的 HTML、外部 URL 或 JavaScript。该机制不隔离插件的 Python 代码，只应安装可信插件。

## 🎁 后台图


<details>
<summary>PC端（仅展示默认主题色）</summary>

<div align="center">

#### 登录界面
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-login.jpg)

#### API设置
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-api.jpg)

#### 仪表盘
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-dashboard.jpg)

#### 仪表盘（展开）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-dashboard1.jpg)

#### 控制台
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-command.jpg)

#### 插件列表
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-plugin.jpg)

#### 插件列表（配置项）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-plugin1.jpg)

#### 插件商店
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-store.jpg)

#### 好友/群组管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-manage.jpg)

#### 请求管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-manage1.jpg)

#### 数据库管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-database.jpg)

### 文件管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-system.jpg)

### 文件管理（文本查看）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-system1.jpg)

### 文件管理（图片查看）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-system2.jpg)

### 关于
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/pc-about.jpg)

</div>

</details>

<details>
<summary>移动端（仅展示默认主题色）</summary>

<div align="center">

#### 登录界面
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-login.jpg)

#### API设置
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-api.jpg)

#### 仪表盘
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-dashboard.jpg)

#### 控制台
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-command.jpg)

#### 插件列表
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-plugin.jpg)

#### 插件列表（配置项）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-plugin1.jpg)


#### 插件商店
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-store.jpg)

#### 好友/群组管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-manage.jpg)

#### 请求管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-manage1.jpg)

#### 数据库管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-database.jpg)

### 文件管理
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-system.jpg)

### 文件管理（文本查看）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-system1.jpg)

### 文件管理（图片查看）
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-system2.jpg)

### 关于
![x](https://github.com/HibiKier/zhenxun_bot_webui/blob/main/docs_image/mobile-about.jpg)

</div>

</details>
