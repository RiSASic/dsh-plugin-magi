# MAGI 3.0.0-beta.2 私有预发布

日期：2026-10-22（Asia/Shanghai）。目标仓库 `Ritacuk/dsh-plugin-magi-private` 必须保持 PRIVATE。beta.1 Release 和 tag 保留，不覆盖、不重写历史、不强推。

## 本次修复

beta.1 的三个 DSH peer 精确限定 `0.2.0-rc.2`，且没有 engines.dsh，DSH 0.2.1-rc.2 逐项检查 peer 因而拒绝安装。beta.2 在实际验证两个版本后，将 engines.dsh 与三个 peer 一致设为 `0.2.0-rc.2 || 0.2.1-rc.2`。没有使用通配符、未限定的 >= 范围或 allow-version。

index.js、lib 与 23 个出厂模板保持与 beta.1 完全一致；此次运行代码未发现必须修改的 API 断点。已更新测试夹具对新版原生 FS 工具的配置，开发依赖锁定 0.2.1-rc.2/Cordis 4.0.5，发布门槛拒绝使用旧共享 runtime 的测试证据。

无 dependencies、optionalDependencies、bundledDependencies；tgz 不含 node_modules、旧版 DSH runtime、凭据、真实历史、授权、设备设置或测试专用 route。更多证据见 DSH_COMPATIBILITY.md。

## 验证

- DSH 0.2.0-rc.2/Cordis 4.0.4：108/108。
- DSH 0.2.1-rc.2/Cordis 4.0.5：108/108。
- 新增兼容性正反例、beta.1 拒绝原因、实际 runtime 身份与真实 LlmRuntime 三模型路由；模型适配器为合成实现，无外部模型网络调用。
- 隔离 Profile 的安装、单一 Loader、实际加载、重复安装、错误版本拒绝、模拟旧包回滚、更新、卸载及本地设置／其他测试插件保留。
- 0.2.1 完整 DSH Web 宿主启动、真实前端加载、三模型卡、浏览器人格保存、HTTP 401、CSRF 403、SSE 三票、真实 Agent / ToolRuntime / ApprovalService 的浏览器单次批准写文件、重放 400，浏览器异常 0。

初次新版原测试 97/103，原因是测试夹具缺少新增 FS 开关及 workingDirectory 服务；按真实 API 补齐后原 103 项全部通过。保留实际失败日志，不以旧环境通过情况替代新版验证。

未验证真实付费 Provider 网络服务或另一台物理设备，仍使用 beta。其他权限和存储限制见 README、POLICY_MATRIX。

## 发布与自动化

```bash
gh auth login --hostname github.com --git-protocol https --web
gh repo view Ritacuk/dsh-plugin-magi-private --json visibility
# 只能在独立且已安装匹配锁文件依赖的 checkout 中执行，禁止安装到共享 node_modules 链接。
pnpm release:private
```

脚本检查 Private、origin、分支、干净工作区、测试 runtime、秘密扫描、完整测试、包白名单、隔离安装和真实 Web 浏览器，然后非强制推送分支与 tag，核对 SHA 并创建预发布。需要 google-chrome 或 MAGI_CHROME。已有资产不覆盖。

GitHub Actions 增加两个精确 DSH 版本的测试矩阵，全部通过后才在干净的 0.2.1 锁文件环境打包并进行安装和浏览器验证，再创建私有预发布或校验已有资产。无 npm publish、Pages 或公共部署。tag 使用 `v3.*`，仓库身份和 Private 状态均检查。

资产：`dsh-plugin-magi-3.0.0-beta.2.tgz`、`SHA256SUMS`。目标 URL：<https://github.com/Ritacuk/dsh-plugin-magi-private/releases/tag/v3.0.0-beta.2>。

安装、更新和回滚见 CROSS_DEVICE_INSTALL、UPDATE_AND_ROLLBACK。尤其不能在 0.2.1 上直接回装仅支持 0.2.0 的 beta.1。
