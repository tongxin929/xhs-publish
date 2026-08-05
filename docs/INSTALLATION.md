# 安装与配置

## 1. 浏览器要求

- Chrome 116+
- Edge 116+

打开扩展管理页：

- Chrome：`chrome://extensions`
- Edge：`edge://extensions`

开启“开发者模式”，点击“加载已解压的扩展程序”，选择仓库中的 `extension/` 目录。

## 2. 创建 Notion Integration

1. 在 Notion Integrations 页面创建 Internal Integration。
2. 开启读取内容、更新内容所需的能力。
3. 在目标 Database 页面右上角打开连接设置，把 Database 分享给该 Integration。
4. 复制 Internal Integration Token。

请勿把 Token 写入源码、README、Issue、截图或 Git 提交。

## 3. 准备 Database

扩展配置项使用的是 **Database 页面链接或页面 ID**，不是 Data Source ID。扩展会自动发现 Database 内部的数据源。

建议字段：

```text
标题       Title
正文       Rich text
话题       Multi-select
图片       Files
状态       Select
目标账号   Rich text（可选）
发布时间   Date（可选）
错误信息   Rich text
发布链接   URL（可选）
```

状态选项：

```text
草稿
待填入
填入中
已填入
失败
已发布
```

默认“本地图片”模式不要求 Notion“图片”字段有内容；只有切换到“Notion 图片”批量模式时，记录才必须至少包含一张图片。

## 4. 配置扩展

1. 点击扩展图标打开固定侧边栏。
2. 点击“API 配置”。
3. 填写 Notion Token。
4. 粘贴 Database 页面完整链接或 32 位/标准 UUID 页面 ID。
5. 点击“保存配置”。
6. 点击“测试 Notion 连接”。

删除扩展后重新安装会清空 `chrome.storage.local`，因此需要重新填写 Token。仅点击“重新加载”通常会保留配置。

## 5. 本地图片上传并填入 Notion 文案

1. 登录小红书创作者中心，进入“发布笔记 → 上传图文”。
2. 打开侧边栏，保持默认“本地图片”模式。
3. 从电脑选择 1–18 张 JPG、PNG 或 WEBP 图片。
4. 选择一条 Notion 文案。
5. 点击“上传本地图片并填入文案”。
6. 插件上传本地图片；进入编辑页后自动填写标题、正文和话题，再点击“暂存离开”。

本地图片仅在浏览器内分块传输到小红书页面，不写入 Notion，也不经过项目服务器。

## 6. Notion 图片批量模式

切换到“Notion 图片”后，可以勾选多条包含 Notion 图片的记录，并继续使用批量顺序暂存。

```text
读取 Notion
→ 上传本地图片或 Notion 图片
→ 等待编辑页
→ 填写标题、正文和话题
→ 点击“暂存离开”
→ 确认返回上传页
→ 回写 Notion 状态
→ 下一条
```

## 7. 常见问题

### Notion 连接失败

- `Token 无效`：重新生成 Token 并更新配置。
- `没有读取权限`：在 Database 页面把连接分享给 Integration。
- `找不到 Database`：检查页面链接/ID是否正确。
- `网络无法访问`：检查代理、防火墙或 DNS。

### 侧边栏显示 Receiving end does not exist

0.7.2+ 会自动重新注入内容脚本并重试。若仍失败：

1. 在扩展管理页点击“重新加载”；
2. 刷新小红书标签页；
3. 再打开侧边栏。

### 列表没有内容

- 记录状态必须为未设置、草稿、待填入或失败；
- 本地图片模式不要求 Notion 有图片；Notion 图片模式要求“图片”字段至少一张；
- Database 必须分享给 Integration；
- 点击侧边栏“刷新”查看状态和无图隐藏数量。
