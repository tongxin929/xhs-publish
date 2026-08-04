# Changelog

## 0.7.3

- 移除源码中的个人 Database 默认值，适合公开 GitHub 仓库。
- 新增 GitHub 仓库结构、文档、验证脚本和敏感信息扫描。

## 0.7.2

- 自动修复 Side Panel 与 content script 的无接收端通讯错误。
- 默认隐藏 Notion 中没有图片的记录。

## 0.7.0

- 新增 Notion 多选和批量串行暂存。
- 自动点击“暂存离开”，成功后处理下一条。
- 支持进度恢复、失败跳过和完成当前项后停止。

## 0.6.0

- 从 popup 改为浏览器原生 Side Panel。

## 0.5.0

- 配置项改为 Database 页面 ID/链接，自动发现 Data Source。

## 0.4.0

- 图片直接读取 Notion Files 属性，不再依赖本地图片服务。
