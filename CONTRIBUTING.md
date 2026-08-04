# 贡献指南

## 开发流程

1. Fork 仓库并创建功能分支。
2. 修改 `extension/` 或测试文件。
3. 运行：

```bash
npm run check
```

4. 在测试账号中手工验证，不要点击最终发布。
5. 提交 Pull Request，说明小红书页面版本、浏览器版本和验证范围。

## 代码约定

- 保持零运行时 npm 依赖，除非有充分理由。
- 使用最小化 host permissions，禁止 `<all_urls>`。
- 不提交 Token、账号、Cookie、个人 Database ID 或浏览器用户数据。
- DOM 选择器按“明确选择器优先、通用回退在后”的顺序维护。
- 批量逻辑必须串行；上一条确认暂存完成前不得开始下一条。
- 自动化不得点击“发布”。

## Pull Request 检查表

- [ ] Manifest 和 JavaScript 检查通过
- [ ] 双条批量流程测试通过
- [ ] 无敏感信息
- [ ] 权限没有不必要扩大
- [ ] 文档和 CHANGELOG 已更新
- [ ] 已在小规模测试内容上验证
