# MAGI

三贤人多模型决策系统 · 1.0.0

MELCHIOR-1、BALTHASAR-2、CASPER-3 以独立人格和独立模型路由进行表决。普通事项多数决；显式 critical 必须三票一致。单元故障保留失败状态与已有意见，不补造投票。

MAGI 不管理 Token 或金额预算，不按任务、日、月额度阻断表决、质询、复判、代码审查或综合报告。旧预算配置可读取但不再执行；用量仅作诊断。模型上下文、Provider 输出能力、账户额度、速率限制及 DSH 安全限制仍然有效。请求不携带 MAGI 自定的 maxTokens，DSH 负责适配 Provider 的必需参数和默认值。

Agent Bridge 仅向受支持的 DSH Agent 提供使用提醒。原生 MAGI 工具由 Core 注册，Agent 自主决定是否调用；用户明确要求时应真实调用。没有关键词方案捕获、强制回合末补审、隐藏 critical 升级或自动重复购买三票。审议不替代用户决定、Gateway、原生审批或 Auto review。

保留五场景、人格编辑、选择性质询、EvidenceBroker、第四综合器、Finding、历史与结果恢复、中英日界面和 EVA 端末。

## 组件

| 包 | 版本 | 职责 |
| --- | --- | --- |
| dsh-plugin-magi-core | 1.0.0 | 表决、路由、人格、恢复、Gateway/Policy |
| dsh-plugin-magi-ui | 1.0.0 | Web 面板与设置 |
| dsh-plugin-magi-agent-bridge | 1.0.0 | 原生使用提醒 |
| dsh-plugin-magi-synthesis | 1.0.0 | 无投票权的第四综合器 |
| dsh-plugin-magi-code-review | 1.0.0 | Finding 代码审查与验证 |
| dsh-plugin-magi-suite | 1.0.0 | Cordis 组合及单一插件入口 |

宿主兼容基线：DSH 0.2.1-rc.3，Node.js >=22.12.0，Core SDK API 1。可选组件需要 1.x Core；Suite 精确依赖五个 1.0.0 组件。

## 使用

```json
{"question":"比较两个公开科研方案的可验证性","criticality":"normal","voteId":"magi-example-001"}
```

将以上参数交给 `magi_vote`。方案审议使用 `magi_review_proposal`，必填 `title`、`goal`、`candidate`。保留 voteId 查询或恢复结果，避免重复调用成功单元。

安装应使用 DSH 官方 `dsh plugin --profile web add <归档...> --ignore-scripts --offline --save-exact`，配合六包校验和及本地依赖 overrides。3.4 到 1.0 是显式版本迁移，不能依赖版本比较自动升级，不能覆盖 node_modules。

- [中文使用说明](docs/MAGI_1.0_USER_GUIDE.md)
- [架构](docs/MAGI_1.0_ARCHITECTURE.md)
- [迁移](docs/MAGI_1.0_MIGRATION.md)
- [测试](docs/MAGI_1.0_TEST_REPORT.md)
- [部署](docs/MAGI_1.0_DEPLOYMENT.md)
- [回滚](docs/MAGI_1.0_ROLLBACK.md)
- [变更](CHANGELOG.md)

```sh
npm test  # 当前回归 324 项
node tools/sync-client-locales.mjs --check
node tools/build-components.mjs --output dist/magi100
node tools/check-components.mjs dist/magi100
```

历史 3.x 文档仅保留为迁移背景；其预算与自动触发描述均已废止，以本 README 和 1.0 文档为准。私有发布仅允许经核实的 Private GitHub 仓库，禁止推送公开上游。

MAGI 源码使用 MIT；终端字体子集使用 SIL OFL 1.1，详见 THIRD_PARTY_NOTICES.md。FC 明朝体不分发、不启用。
