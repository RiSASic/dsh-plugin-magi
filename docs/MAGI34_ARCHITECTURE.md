# MAGI 3.4 分阶段架构记录

稳定回滚基线：d9877d9 / 3.3.0-beta.3.core.1。生产禁止自动部署。

## 阶段 A

旧：人格投票与增强 JSON 各自消费流，未知结束原因可能落入 JSON 解析错误。
新：两个调用方 → model-output（唯一流结束/错误/usage 边界）→ 各自协议校验。核心 vote-core → llm-bridge → model-output 不依赖证据、综合器、费用插件、Gateway。模型检测是显式单次诊断，独立存储，失败不阻断普通投票。

阶段 B、C 的宿主实证和组件划分将在各阶段验收后补充。不能用提示词代替程序级关口。

## 阶段 B

新增 AgentBridge → Core runner；不经 Gateway 获取执行授权。宿主 turn-stopping 和工具 pre 是真实等待点，final guard 单调拒绝。规则与 PolicyStore 同源，记录只增加 agent-bridge.json（审议摘要、预算及原 voteId 引用），不复制业务账本。所有三票仍归原 runner。详见 AGENT_TRIGGER_REPORT.md。
