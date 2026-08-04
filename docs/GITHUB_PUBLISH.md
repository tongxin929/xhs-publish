# 发布到 GitHub

## 前置条件

- Git 已安装并已配置提交身份。
- 目标 GitHub 仓库已经创建。
- 当前 GitHub 身份对目标仓库拥有 Write 或更高权限。

## 个人账号不能上传时

这通常不是代码问题，而是仓库权限或认证身份问题。可选方案：

### 方案 A：组织仓库授权

请组织 Owner：

1. 创建目标仓库；
2. 将你的 GitHub 用户加入 Team；
3. 给 Team 分配该仓库的 Write 权限；
4. 如组织启用 SSO，完成 SSO 授权。

### 方案 B：由有权限的人推送

将 GitHub-ready ZIP 交给组织维护者，由对方解压、检查并推送。

### 方案 C：Fork + Pull Request

如果组织允许 Fork：

1. Fork 到允许写入的账号；
2. 推送到 Fork；
3. 创建 Pull Request 合并到组织仓库。

### 方案 D：Deploy Key / GitHub App

适用于自动化或机器账号。Deploy Key 若需推送必须开启写权限；GitHub App 应只申请目标仓库的 Contents: Read and write。

## 初始化并推送

在仓库目录运行：

```bash
git init
git branch -M main
git add .
git commit -m "Initial release"
git remote add origin https://github.com/OWNER/REPOSITORY.git
git push -u origin main
```

若使用 SSH：

```bash
git remote add origin git@github.com:OWNER/REPOSITORY.git
git push -u origin main
```

## 常见错误

### Permission denied / 403

- 当前登录账号没有 Write 权限；
- Git Credential Manager 缓存了错误账号；
- 组织启用了 SSO，但 Token/SSH Key 未授权；
- 远程地址指向他人的个人仓库。

先检查：

```bash
git remote -v
git config user.name
git config user.email
```

如果使用 GitHub CLI：

```bash
gh auth status
gh repo view OWNER/REPOSITORY
```

### Repository not found

- OWNER/REPOSITORY 拼写错误；
- 私有仓库对当前账号不可见；
- 当前身份未获组织授权。

## 推送前检查

```bash
npm run check
git status
git diff --cached
```

确认提交中没有：Token、个人 Database ID、`.env`、`config.json`、浏览器用户数据、截图中的敏感信息。
