# MAGI

三贤人多模型决策系统 · 1.0.6

MELCHIOR-1、BALTHASAR-2、CASPER-3 使用独立人格和模型路由表决。normal 多数决，critical 必须三票一致。模型失败保留真实状态，不伪造否决票。核心判决、质询增强和执行资格分别展示；辅助 claims 不完整不抹掉三票，要求完整质询的受保护操作继续拒绝执行。

没有 MAGI Token 或费用预算，也没有自定的小模型输出上限。Provider/DSH 技术限制、请求超时、用户取消和有界调用次数仍有效。用量仅诊断。Bridge 只提供原生工具提醒，由 Agent 自主决定调用；没有自动关键词、回合末补审、隐藏 critical 升级或重复审议。

EVA 主终端始终使用简短日语；设置与详细解释跟随 DSH 中英日语言。保留 EvidenceBroker、Finding、第四综合器、Gateway/Policy/原生审批、历史和恢复。

| 组件包 | 版本 | 职责 |
|---|---|---|
| dsh-plugin-magi-core | 1.0.6 | 三票、人格、路由、账本、恢复、安全边界 |
| dsh-plugin-magi-ui | 1.0.6 | EVA 端末、详细结果、唯一设置入口 |
| dsh-plugin-magi-agent-bridge | 1.0.6 | Agent 原生使用提醒 |
| dsh-plugin-magi-synthesis | 1.0.6 | 无投票权的第四综合器 |
| dsh-plugin-magi-code-review | 1.0.6 | Finding 审查与验证 |
| dsh-plugin-magi-suite | 1.0.6 | 六组件组合、唯一插件入口、维护工具 |

宿主兼容 DSH `>=0.2.1-rc.2 <0.4.0-0`（保留 `0.2.x` 兼容，并已适配 `0.3.0-rc.2`），Node `>=22.12.0`（DSH `0.3.0-rc.2` 宿主需 Node `>=24.22.3`），Core SDK API 1。六包已发布公共 npm（`dsh-plugin-magi-suite@1.0.6` 及其五个组件依赖），也可使用 GitHub Release `v1.0.6` 的经校验 tgz 离线安装。旧单体 `dsh-plugin-magi` 必须先备份并显式停用或迁移，安装器不会静默卸载它。

```json
{"question":"比较两个公开科研方案的可验证性","criticality":"normal","voteId":"magi-example-001"}
```

参数交给 `magi_vote`；方案用 `magi_review_proposal`，必填 title、goal、candidate。保留 voteId 查询或恢复结果，避免重复调用成功单元。

使用 DSH 官方插件安装器安装：`dsh plugin --profile <profile> add dsh-plugin-magi-suite@1.0.6`，或使用 GitHub Release `v1.0.6` 的六个经校验归档；部署与回滚步骤见 [1.0.1 部署与回滚](docs/MAGI_1.0.1_DEPLOYMENT.md)（1.0.6 的变更见 [CHANGELOG.md](CHANGELOG.md)）。生产操作前必须完整备份并验证恢复；不要覆盖 node_modules 或升级 DSH。v1.0.0 标签、Release 和安装包保留。

- [维护验收](docs/MAGI_1.0.1_MAINTENANCE_REPORT.md)
- [测试报告](docs/MAGI_1.0.1_TEST_REPORT.md)
- [终端文案与三语言截图](docs/MAGI_1.0.1_JAPANESE_TERMINAL.md)
- [发行清单](docs/MAGI_1.0.1_RELEASE_MANIFEST.md)
- [使用说明](docs/MAGI_1.0_USER_GUIDE.md)
- [架构](docs/MAGI_1.0_ARCHITECTURE.md)
- [变更](CHANGELOG.md)

从源码运行，先构建组件，再执行隔离验证：

```sh
npm test
npm run locale:check
npm run build:components
npm run check:components
npm run test:core:web
npm run test:components:web
npm run test:stable:web
npm run test:stable:agent
node tools/test-maintenance-browser.mjs dist/magi-1.0.6
```

真实 Provider 验证另行显式运行 `npm run test:core:provider -- --allow-live`，会调用当前生产路由对应的模型，但只读取配置，在隔离 DSH_HOME 运行。不会修改生产设置。

历史 3.x 文档仅作为迁移背景，旧预算与强制自动审议描述已废止。公开发布以 npm 与 GitHub 公开仓库为准；私有发布仅用于内部渠道。源码 MIT；字体仅 UI 分发 SIL OFL 子集及许可，详见 THIRD_PARTY_NOTICES.md。不分发、不启用 FC 明朝体。
