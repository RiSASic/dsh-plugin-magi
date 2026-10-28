> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 分阶段架构记录

稳定回滚基线：d9877d9 / 3.3.0-beta.3.core.1。生产禁止自动部署。

## 阶段 A

旧：人格投票与增强 JSON 各自消费流，未知结束原因可能落入 JSON 解析错误。
新：两个调用方 → model-output（唯一流结束/错误/usage 边界）→ 各自协议校验。核心 vote-core → llm-bridge → model-output 不依赖证据、综合器、费用插件、Gateway。模型检测是显式单次诊断，独立存储，失败不阻断普通投票。

阶段 B、C 的宿主实证和组件划分将在各阶段验收后补充。不能用提示词代替程序级关口。

## 阶段 B

新增 AgentBridge → Core runner；不经 Gateway 获取执行授权。宿主 turn-stopping 和工具 pre 是真实等待点，final guard 单调拒绝。规则与 PolicyStore 同源，记录只增加 agent-bridge.json（审议摘要、预算及原 voteId 引用），不复制业务账本。所有三票仍归原 runner。详见 AGENT_TRIGGER_REPORT.md。

## 阶段 C1：实际组件 API v1

组件为 `dsh-plugin-magi-core`（必需）、`-ui`、`-agent-bridge`、`-synthesis`、`-code-review`，组合包为 `-suite`。各自有独立 package.json、Cordis apply/inject、版本、patch 和资源清理。Core 不依赖可选组件包；增强仅依赖 Core，无循环包依赖。旧 lib 的几个路径只是源码测试兼容 re-export，发布 Core 不包含这些增强实现。

`ctx.magiCore` 提供 apiVersion/version、runVote/lookupVote、registerComponent、components，以及四个明确环境工厂：synthesisEnvironment/codeReviewEnvironment/bridgeEnvironment/uiEnvironment。环境为现有稳定模型、配置、原生工具、历史接口，不让组件导入另一个包的任意 lib。`dsh-plugin-magi-core/sdk` 是带版本的模型 JSON、数据存储、策略识别和原生工具帮助函数契约；发布增强仅导入这个公共子路径。组件注册前检查 Core API=1、版本线=3.4，冲突及重复注册拒绝，其他组件不替换。

Core 唯一持有模型路由/人格、SettingsStore、preferences31/32、ProfileRegistry、PolicyStore、UsageBudget、Ledger、投票恢复。组件不复制配置或账本。Synthesis 沿用 v33 报告；Code Review 沿用 v32 Findings/审查；Bridge 沿用 v3 自动摘要文件；UI 不持有审议数据。组件 dispose 移除自身 slot、工具/Hook/路由并取消自己任务。Core 中的强制审议后备 guard 不随 Bridge 消失。

证据、质询、评测与旧 Gateway 本轮仍是 Core 内部可选模块，不宣称可单独升级。这些模块共享现有首轮/冻结证据/安全实现，继续拆包会扩大本轮迁移范围；普通表决仍经过已有隔离边界。独立 Code Review 包含 Finding 和宿主代码采集，避免把紧耦合三者再拆小包。Gateway 初始化失败时，模块化 Core 保留咨询工具，并由 Core 后备 guard 阻断强制动作。

源码 `index.apply` 保留单包组合入口供既有回归/迁移基线验证；`core-entry.apply` 使用同一 applyRuntime 的模块模式，不重写表决引擎。发布 Suite 只装载模块模式，不能与旧单包实例同时启用。

## 阶段 C2 交付与验收

独立打包脚本生成六包、源提交/逐包哈希和离线组合安装器；组件源码跨包引用只在staging中转换到公开SDK。评测使用registerComponent的可选评测工厂，不使Core反向导入增强；组件卸载会取消依赖的评测。默认Core可在不安装任何增强包时运行，UI也不持有独立配置。详见COMPONENTIZATION_REPORT.md与MAGI34_DEPLOYMENT.md。
