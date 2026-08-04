# 安全说明

## 报告漏洞

请使用 GitHub Security Advisory 私下报告以下问题，不要在公开 Issue 中粘贴 Token、Cookie、账号截图或可访问的 Notion 链接。

报告建议包含：

- 扩展版本和浏览器版本；
- 复现步骤；
- 预期与实际行为；
- 已脱敏的错误信息；
- 是否涉及 Token、越权访问或意外发布。

## 凭证安全

- 永远不要把 Notion Token 硬编码进源码。
- 每个使用者应创建自己的 Integration。
- Integration 只应连接必要的 Database。
- Token 泄露后立即重新生成。
- 删除扩展或清理浏览器配置前，确认是否需要重新配置。

## 发布前检查

```bash
npm run check
```

验证脚本会检查：

- Manifest V3 和 Side Panel 配置；
- JavaScript 语法；
- 必需文件；
- 常见 Notion Token 格式；
- Database 默认值必须为空，避免个人页面 ID 进入公开仓库；
- `<all_urls>` 等过宽权限。

## 自动化边界

扩展允许自动点击“暂存离开”，但不得点击“发布”。如果小红书页面结构变化，应先在测试账号和少量内容上验证，再运行批量任务。
