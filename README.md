# 小红书 Notion 填稿助手

一个 Chrome / Edge Manifest V3 侧边栏扩展：默认从电脑选择本地图片上传到小红书，再在文案编辑页自动填入 Notion 的标题、正文和话题，并通过“暂存离开”保存到草稿箱。也保留 Notion 图片批量模式。

> 本项目不会自动登录，也不会点击最终“发布”。请遵守平台规则，先用测试内容小规模验证。

## 功能

- 浏览器原生 Side Panel，固定显示在网页侧边。
- Notion Database 页面 ID/链接配置，自动发现内部 Data Source。
- **本地图片模式（默认）**：选择 1–18 张 JPG/PNG/WEBP 和一条 Notion 文案；图片从电脑直接传入小红书，不要求 Notion 有图片。
- 图片上传完成并进入编辑页后，自动填写 Notion 标题、正文和话题。
- **Notion 图片模式**：继续支持直接读取 Notion Files 图片，并可多选批量顺序暂存。
- 自动执行：上传图片 → 填写标题/正文/话题 → 暂存离开。
- 批量进度、失败跳过、完成当前项后停止、页面重载恢复。
- Notion 状态回写：`填入中`、`已填入`、`失败`。

## 环境要求

- Chrome / Edge 116+
- 一个 Notion Internal Integration
- 一个共享给该 Integration 的 Notion Database
- 已登录的小红书创作者中心
- Node.js 20+（仅用于本地验证，不是扩展运行依赖）

## 安装

1. 下载或克隆仓库。
2. 打开 `chrome://extensions` 或 `edge://extensions`。
3. 开启“开发者模式”。
4. 点击“加载已解压的扩展程序”。
5. 选择仓库中的 `extension/` 目录。
6. 刷新已打开的小红书创作者页面。
7. 点击扩展图标，右侧会打开固定侧边栏。

## 配置 Notion

### 1. 创建 Internal Integration

在 Notion 集成管理页面创建 Internal Integration，取得 Token。

不要把 Token 写进源码、Issue、日志或截图。Token 只应在扩展的“API 配置”页面中输入，保存在本机 `chrome.storage.local`。

### 2. 共享 Database

在目标 Database 页面中添加该 Integration 的连接/访问权限。只授予该项目需要的数据库，不要开放整个工作区。

### 3. 填写扩展配置

打开侧边栏，点击“API 配置”，填写：

- Internal Integration Token
- Database 页面 ID 或完整链接

然后点击“测试 Notion 连接”。

## Database 字段

扩展按以下中文字段名读取和更新：

| 字段 | 类型 | 必需 | 说明 |
|---|---|---:|---|
| 标题 | Title | 是 | 小红书标题 |
| 正文 | Rich text | 是 | 正文内容 |
| 话题 | Multi-select | 否 | 追加为 `#话题` |
| 图片 | Files | 否 | 仅 Notion 图片模式需要；本地图片模式可为空 |
| 状态 | Select 或 Status | 建议 | 支持草稿、待填入、填入中、已填入、失败、已发布 |
| 目标账号 | Rich text | 否 | 当前版本仅展示/预留 |
| 发布时间 | Date | 否 | 当前版本预留 |
| 错误信息 | Rich text | 建议 | 记录失败原因 |
| 发布链接 | URL | 否 | 当前版本预留 |

候选记录状态：未设置、草稿、待填入、失败。填入中、已填入、已发布不会重复出现。

## 使用

### 本地图片模式（默认）

1. 打开小红书创作者中心的“上传图文”页面。
2. 在侧边栏选择“本地图片”。
3. 从电脑选择 1–18 张 JPG、PNG 或 WEBP 图片。
4. 选择一条 Notion 文案。
5. 点击“上传本地图片并填入文案”。
6. 插件把本地图片直接传入小红书；进入编辑页后自动填写 Notion 标题、正文和话题，随后暂存到草稿箱。

本地图片以分块方式在扩展侧边栏和小红书页面之间传输，不会写入 Notion，也不会上传到本项目服务器。

### Notion 图片批量模式

1. 切换到“Notion 图片”。
2. 勾选一条或多条有图片的记录。
3. 点击“开始批量暂存”。
4. 插件按顺序下载 Notion 图片、上传、填写文案并暂存。

运行时请保持小红书标签页打开，不要手动点击“发布”。

## 本地检查

```bash
npm run check
```

该命令会执行：

- Manifest 结构检查
- JavaScript 语法检查
- 权限检查
- 个人 Database ID 和 Token 扫描
- 双条 Notion 图片批量串行流程模拟测试
- 本地图片上传、进入编辑页、填入 Notion 文案和状态回写模拟测试

## 隐私与安全

- 不读取小红书 Cookie 或密码。
- 不自动登录，不点击最终发布。
- Notion Token 存储在浏览器扩展本地存储中，不会随仓库上传。
- 删除扩展会清空本地配置；重新安装后需重新填写 Token。
- Notion 文件 URL 是临时地址，插件领取记录时会重新获取。
- 小红书页面 DOM 变化可能导致自动化失效；请使用少量测试内容验证。

更多信息见 [SECURITY.md](SECURITY.md) 和 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)。

## 发布到 GitHub

此目录已经过发布整理，不包含个人 Token、个人 Database 默认值、本地桥接配置和浏览器账号数据。

如果本机 GitHub 个人账号无仓库写权限，可以：

1. 在有权限的 GitHub 组织中创建空仓库；
2. 由组织管理员将你加入具有 Write 权限的 Team；
3. 或让有权限的人创建仓库后，将本目录 ZIP / 分支交给对方推送；
4. 也可以先 Fork 到允许写入的账号，再通过 Pull Request 合并。

具体命令见 [docs/GITHUB_PUBLISH.md](docs/GITHUB_PUBLISH.md)。

## 免责声明

本项目与小红书、Notion 无官方关联。使用者应自行确认平台条款、账号权限和内容合规性，并对自动化操作结果负责。

## License

[MIT](LICENSE)
