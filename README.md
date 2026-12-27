# MAGI

[![npm](https://img.shields.io/npm/v/dsh-plugin-magi-suite.svg)](https://www.npmjs.com/package/dsh-plugin-magi-suite)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH Plugin](https://img.shields.io/badge/DSH-plugin-111827.svg)](https://github.com/RiSASic/dsh-plugin-magi)
[![Website](https://img.shields.io/badge/website-risasic.github.io%2Fdsh--plugin--magi-f59e0b.svg)](https://risasic.github.io/dsh-plugin-magi/)

三贤人多模型决策系统 · **v1.2.0-rc.1**

MELCHIOR-1、BALTHASAR-2、CASPER-3 使用独立人格和模型路由表决。`normal` 多数决，`critical` 必须三票一致。模型失败保留真实状态，不伪造否决票。核心判决、质询增强和执行资格分别展示；辅助 claims 不完整不抹掉三票，要求完整质询的受保护操作继续拒绝执行。

没有 MAGI Token 或费用预算，也没有自定的小模型输出上限。Provider/DSH 技术限制、请求超时、用户取消和有界调用次数仍有效。用量仅诊断。Bridge 只提供原生工具提醒，由 Agent 自主决定调用；没有自动关键词、回合末补审、隐藏 critical 升级或重复审议。

EVA 主终端始终使用简短日语；设置与详细解释跟随 DSH 中英日语言。保留 EvidenceBroker、Finding、第四综合器、Gateway/Policy/原生审批、历史和恢复。

## v1.2.0-rc.1 核心能力

DSH 0.4 使用平铺的子会话请求。独立投票和互评都受宿主取消信号及 Cordis Fiber 管理，卸载时等待子会话释放。

- **标准 Cordis `magi.decide()` 服务**：对外暴露 `magi` v1 服务（`ctx.get('magi')?.decide(...)`），可供 [Yinkai决策](https://github.com/RiSASic/dsh-yinkai-decision) 等插件自动发现并结构化联动；原有 `magiCore` SDK 保持兼容。
- **TypeScript 裁决契约与运行时校验**：通过 `dsh-plugin-magi-core/decision` 导出类型定义与运行时校验。
- **快速表决与匿名同行互评**：支持 `fast`（默认，3 个原生子会话）与 `peer-review`（完整互评，6 个原生子会话），可在 `DSH 设置 → MAGI → 自动化` 中切换。
- **按贤人配置模型与项目级覆盖**：各席位复用 DSH 已认证 Provider，无须复制凭证；支持在 `magi-core` 中通过 `projectConfig` 指定项目 JSON 覆盖模式与席位模型。
- **原生 Child Sessions 子会话溯源**：裁决卡展示论证排名、质疑与子会话 ID，支持双向溯源；宿主缺少子会话能力时优雅降级为独立 LLM 请求并标记 `degraded`。

| 决策模式 | 原生子会话 | 建议用途 |
|---|---:|---|
| 快速表决（`fast`） | 3 | 日常决策，默认开启 |
| 完整互评（`peer-review`） | 6 | 复杂、高风险决策 |

## 组件清单

| 组件包 | 版本 | 职责 |
|---|---|---|
| `dsh-plugin-magi-core` | 1.2.0-rc.1 | 三票、人格、路由、账本、恢复、安全边界、Cordis `magi` v1 服务 |
| `dsh-plugin-magi-ui` | 1.2.0-rc.1 | EVA 端末、详细结果、裁决卡溯源、唯一设置入口 |
| `dsh-plugin-magi-agent-bridge` | 1.2.0-rc.1 | Agent 原生使用提醒 |
| `dsh-plugin-magi-synthesis` | 1.2.0-rc.1 | 无投票权的第四综合器 |
| `dsh-plugin-magi-code-review` | 1.2.0-rc.1 | Finding 审查与验证 |
| `dsh-plugin-magi-suite` | 1.2.0-rc.1 | 六组件组合、唯一插件入口、维护工具 |

## 安装与兼容性

本预发布版面向 DSH `>=0.4.0-rc.1`，开发和测试锁定 `0.4.0-rc.1`、Cordis 4.3.0 和 TypeScript 7.1.2。Node.js 需满足 `^24.22.3 || >=26.13.1`。六个组件必须同版。Core SDK 和可选的 `magi` 服务继续使用 API 1。

发布到 npm 后，在独立的 0.4 桌面端首次启动并完全退出后，使用**该桌面端配套的 CLI** 执行下列命令。npm 安装的通用 CLI 只能管理非桌面 profile。

```bash
dsh --version
dsh plugin --profile desktop add dsh-plugin-magi-suite@1.2.0-rc.1 --save-exact
```

本地预发布验证可用 `pnpm install --frozen-lockfile && npm run build && npm run check:components` 生成并检查六包，输出在 `dist/magi-1.2.0-rc.1/`。运行 `node tools/test-dsh04.mjs /path/to/dsh-yinkai-decision` 可用已构建的 Yinkai 复核三种组合，测试只使用离线模型。

旧单体 `dsh-plugin-magi` 必须先备份并显式停用或迁移，安装器不会静默卸载它。部署与回滚步骤见 [部署与回滚指南](docs/MAGI_1.0.1_DEPLOYMENT.md)，详细变更见 [CHANGELOG.md](CHANGELOG.md)。

## 快速调用示例

```json
{"question":"比较两个公开科研方案的可验证性","criticality":"normal","mode":"fast","voteId":"magi-example-001"}
```

参数交给 `magi_vote`（`mode` 可选 `fast` 或 `peer-review`）；方案评审使用 `magi_review_proposal`，必填 `title`、`goal`、`candidate`。保留 `voteId` 可查询或恢复结果，避免重复调用成功单元。

## 决策服务与匿名互评

`DSH 设置 → MAGI → 自动化` 中可开启匿名同行互评。默认快速表决，每位贤人独立投票。开启互评后再分别评审其余两份匿名意见，平均评分决定论证排名，平分时按原席位顺序展示。评分不改变多数决和关键事项否决规则。置信度为有效三票自报置信度均值，缺票时为 0，不代表校准概率。共识提取共同因素和一致立场，盲区汇总共同风险和互评指出的遗漏。

其他插件可通过 Cordis 服务直接调用：

```ts
const verdict = await ctx.get('magi')?.decide(
  { question, context: { goal, constraints, options } },
  { signal, parent },
)
```

类型和校验从 `dsh-plugin-magi-core/decision` 导入。旧 `magiCore` SDK 仍可用。各席位的模型由 DSH 已认证路由提供，无须复制凭证。

在可信 DSH profile 的 `magi-core` 配置项中将 `projectConfig` 指向受信任的 JSON 文件。绝对路径由宿主文件系统解析，相对路径使用当前会话默认环境的主目录，无法关联工作区时拒绝相对路径。文件可覆盖当前项目的模式与席位模型：

```json
{"mode":"peer-review","models":{"melchior":{"provider":"provider-id","model":"model-id"}}}
```

支持 `melchior`、`balthasar`、`casper`，未指定的席位沿用 DSH 设置。单次请求模式优先于项目配置。仅指定自己信任的配置文件。完整互评通常增加三次模型调用，失败修复可能另计。输入的语言风格和内容可能泄露身份线索。

原生 spawn 子会话使用 caller 交付。独立工作台缺少父 Agent 时创建专用父会话。审计卡显示子会话 ID，实际留存受宿主策略影响。宿主缺少子会话能力时沿用独立 LLM 请求并标记 `degraded`。模拟模式不创建真实会话。子会话用量由宿主记录，未知用量不会伪造为零。

## 文档索引

- [项目主页](https://risasic.github.io/dsh-plugin-magi/)
- [变更日志](CHANGELOG.md)
- [使用说明](docs/MAGI_1.0_USER_GUIDE.md)
- [系统架构](docs/MAGI_1.0_ARCHITECTURE.md)
- [部署与回滚](docs/MAGI_1.0.1_DEPLOYMENT.md)
- [维护验收](docs/MAGI_1.0.1_MAINTENANCE_REPORT.md)
- [测试报告](docs/MAGI_1.0.1_TEST_REPORT.md)
- [终端文案与三语言截图](docs/MAGI_1.0.1_JAPANESE_TERMINAL.md)
- [发行清单](docs/MAGI_1.0.1_RELEASE_MANIFEST.md)

## 从源码构建与验证

```sh
npm test
npm run locale:check
npm run build:components
npm run check:components
npm run test:core:web
npm run test:components:web
npm run test:stable:web
npm run test:stable:agent
node tools/test-maintenance-browser.mjs dist/magi-1.2.0-rc.1
```

真实 Provider 验证另行显式运行 `npm run test:core:provider -- --allow-live`，会调用当前生产路由对应的模型，但只读取配置，在隔离 `DSH_HOME` 运行，不会修改生产设置。

## 许可与说明

历史 3.x 文档仅作为迁移背景，旧预算与强制自动审议描述已废止。公开发布以 npm 与 GitHub 公开仓库为准；私有发布仅用于内部渠道。源码采用 [MIT](LICENSE) 许可；字体仅 UI 分发 SIL OFL 子集及许可，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。不分发、不启用 FC 明朝体。
