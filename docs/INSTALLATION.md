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

图文任务必须在“图片”字段中至少上传一张图片。无图片记录默认不会显示在侧边栏。

## 4. 配置扩展

1. 点击扩展图标打开固定侧边栏。
2. 点击“API 配置”。
3. 填写 Notion Token。
4. 粘贴 Database 页面完整链接或 32 位/标准 UUID 页面 ID。
5. 点击“保存配置”。
6. 点击“测试 Notion 连接”。

删除扩展后重新安装会清空 `chrome.storage.local`，因此需要重新填写 Token。仅点击“重新加载”通常会保留配置。

## 5. 单条或批量暂存

1. 登录小红书创作者中心。
2. 进入“发布笔记 → 上传图文”页面。
3. 打开侧边栏并刷新队列。
4. 勾选一条或多条内容。
5. 点击“上传并暂存到草稿箱”或“开始批量暂存”。
6. 保持当前标签页打开，不要手动切换步骤或点击“发布”。

每条任务按以下顺序执行：

```text
读取 Notion
→ 上传图片
→ 等待编辑页
→ 填写标题、正文和话题
→ 点击“暂存离开”
→ 确认返回上传页
→ 回写 Notion 状态
→ 下一条
```

## 6. 常见问题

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
- “图片”字段必须至少有一张图片；
- Database 必须分享给 Integration；
- 点击侧边栏“刷新”查看状态和无图隐藏数量。
