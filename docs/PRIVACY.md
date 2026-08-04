# 隐私说明

## 扩展处理的数据

扩展会处理：

- 用户主动填写的 Notion Internal Integration Token；
- 用户指定的 Notion Database 页面 ID/链接；
- Database 中的标题、正文、话题、状态和图片；
- 批量任务当前索引、成功/失败结果和恢复状态；
- 当前小红书创作者页面中的图文表单元素。

## 数据存储

- Token、Database 配置和批量状态保存在浏览器扩展的 `chrome.storage.local`。
- 项目不包含远程中转服务器。
- 项目不会把 Token 写入扩展文件或 GitHub 仓库。

## 网络请求

扩展仅向以下类别的地址发起请求：

- `api.notion.com`：查询与更新 Notion 内容；
- Notion / S3 文件域名：下载用户放入 Notion 的图片；
- `creator.xiaohongshu.com`：内容脚本运行页面，不通过扩展 API 上传账号凭证。

## 不读取的数据

扩展不会主动读取或导出：

- 小红书密码；
- 小红书 Cookie；
- 浏览器密码库；
- 其他网站内容；
- 本机任意文件目录。

## 用户责任

请仅处理自己有权访问和发布的内容。多人共用设备不建议在扩展中长期保存 Notion Token。卸载扩展会清除扩展本地存储。
