# MAGI 私有发布

日期：2026-10-22（Asia/Shanghai）。版本：3.0.0-beta.1。目标：`Ritacuk/dsh-plugin-magi-private`，必须为 PRIVATE。上游为 `MengYuanzhuo/dsh-plugin-magi`，仅用于读取与保留来源，禁止推送。

## 发布范围

保留全部 MAGI 3.0 运行代码、五场景模板、原测试和开发工具。原 MIT LICENSE 未修改。原作者提交历史保留，不重写、不强推。

运行功能包括三单元路由、持久化人格与场景版本、方案／动作审议、Policy、工具 Gateway、原生审批、critical 三票一致、历史审计和 Web UI。自动化开关默认关闭。尚不满足跨物理设备及本次完整浏览器／真实模型验收，使用预发布版本。

## 本次验证

原依赖环境基线：103 项通过。干净依赖环境首次运行发现测试删除临时数据与后台审计写入竞态；测试夹具已改为在删除前排空审计队列，不改运行时功能。最终干净依赖测试：**103/103 通过，失败 0、跳过 0**。包内运行加载、单一 Loader、重复安装、拒绝不兼容版本、合成旧包回滚、更新重装、卸载、本地设置与独立邻居插件保留均通过；stub 三票、真实模型网络调用 0。旧验收报告不替代本次结果，CI 结果另以对应运行日志为准。

Node 22.23.2，DSH 0.2.0-rc.2，Cordis 4.0.4，pnpm 10.32.1。JS 语法与 workflow YAML 检查通过。依赖树存在上游已废弃的 node-domexception 提示；不声称已完成全依赖漏洞审计。

隔离安装验证使用全新 DSH_HOME，不复制主设备数据。验证真实 DSH 包管理安装、兼容性检查、配置组合中的单一 MAGI Loader、打包后的宿主 apply、stub 三票、Web API 路由注册、重复安装、模拟旧版包回滚、更新重装、卸载及本地设置保留。模拟旧版只验证包管理机制，不代表任意历史 schema 可向下兼容。

## 手动发布

先完成终端 GitHub 登录，再核对目标仓库 Private；不要把 Token 放到聊天、命令字面量或仓库。

```bash
gh auth login --hostname github.com --git-protocol https --web
gh repo view Ritacuk/dsh-plugin-magi-private --json nameWithOwner,visibility
# 工作区必须已提交。此命令会重新执行安全检查、测试、打包与隔离安装，之后推送与创建预发布。
pnpm release:private
```

没有 PATH 中的 gh 时，可通过 `GH_BIN=/absolute/path/to/gh` 指定本地 CLI。发布脚本仅允许当前 magi3-local 分支、指定 origin、Private 目标以及 beta 版本。推送后校验远端 SHA；不覆盖已有 tag 或 Release。若中断，不删除远端内容，先核对已经完成的步骤。

## GitHub Actions

`.github/workflows/private-release.yml` 在版本 tag 推送时运行，限制指定私有仓库，且通过 API 再次确认 Private。使用只读 checkout、固定依赖锁、测试、安全扫描、包白名单检查和隔离安装测试；job 的 contents:write 用于创建 Release，checkout 不保留 Git 凭据。无 npm publish、Pages 或公共部署，Release 标记 prerelease。

本地 OAuth 推送 tag 可能同时触发 Actions；若手动已创建相同 Release，CI 验证已有资产校验和而不覆盖。CI 失败不等于本地测试失败，需查看实际失败步骤。

Release 资产：`dsh-plugin-magi-3.0.0-beta.1.tgz` 与 `SHA256SUMS`。URL 在发布完成后记录到交付报告；创建之前不声称 Release 已存在。
