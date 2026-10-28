> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI Core 依赖审查

审查基线：73b65aa7b1f1a0bc56870418d2d10871816c25c7，3.3.0-beta.2.maxtokens.1。编码前完成，后文的“原来”均指此提交。

## 实际入口与传播链

|入口|实际调用路径|非必要阻断及证据|
|---|---|---|
|Web 手动表决|index.apply → api.vote → runner.startVote → createJob → execute → commit → bus.verdict|vote.createJob 的 ledger.nextSeq、start 的 checkpointVote 是模型调用前置；commit append 失败抛 LEDGER_WRITE_FAILED，已得三票变 HTTP/SSE error|
|magi_vote|index 工具 execute → runner.runVote → 同一 start/execute|defineJsonTool 保证 lossless JSON；无需另建表决规则|
|方案审议|v3.finishV3 → review.proposal → profiles.snapshot → runner.runVote → Review DocumentStore/audit|身份、轮次预算和审计是自动审议必要条件；失败必须停止自动推进，不能把模型意见变执行权限|
|独立投票|vote.execute → 三个 callUnit → normalizeOpinion → tallyOpinions|execute 在计票前 await deliberation.recordIndependent；后者 await save(DocumentStore)，无关轨迹盘故障丢掉三票|
|交叉质询|vote.execute 另一分支 → deliberation.run → modelJson/TaskBudget → detector → critique → revision → finish|第一轮另用 modelJson，和独立模式 callUnit 重复；progress 每阶段先 save，保存失败甚至阻止第一轮；finish 保存失败使已得票全丢；模块 run 抛错没有可供编排恢复的首轮|
|第四综合器|createJob → synthesizer.freezeSettings；commit 后 synthesize → automatic → start/run → modelJson|freezeSettings 的路线/配置异常在第一票前阻断；automatic 异步隔离已有但状态仅日志|
|证据|createJob → broker.configuration/createEvidencePacket/snapshot|普通质询自动证据包创建失败阻断三票；显式包读取失败应阻断，不能默默移除|
|Finding|index.apply → FindingStore.init → CodeReviewEngine.init；api/code 工具|初始化串联，Finding 文件损坏会使整个插件不注册；代码审查验证本身不能降级为修复成功|
|费用/用量|index.apply → UsageBudget.init；callUnit(ctx=usage.context) → reserve → llm.stream → finally settle|reserve、settle 都等 DocumentStore.update；settle 失败在流成功之后抛错，触发 callUnit 重试，重复调用和计费；未配置金额限制也受统计盘影响|
|Gateway|tools/pre-execute → Gateway.pre/preDelegated → native next/approval → policy/profile/audit → runner → proof → guard|与咨询不同，任何强制条件失败必须 deny；现有检查 authorizationEligible=false 可阻止降级结果执行，保留此边界|
|历史与恢复|api.history → ledger.read；api.result → lookupVote → ledger.get/recoverVote；start 同 ID active/completed/checkpoint|幂等已有，但 completed 内存结果在读取坏账本之后才检查；账本坏掉连内存结果也取不到；记录和索引分步成功需核实 JSONL 后幂等恢复|

## 初始化调用图（原来）

```text
apply
 ├ SettingsStore/Settings31/Settings32
 ├ UsageBudget.init
 ├ prepareV3 → ProfileRegistry + PolicyStore + AuditStore
 ├ EvidenceBroker.init
 ├ DeliberationEngine.init + FindingStore.init + CodeReviewEngine.init
 ├ DeliberatorService.init + EvalRunner.init
 └ runner/tools/HTTP + finishV3(ReviewService.init + Gateway.install)
```

任何增强 init 拒绝均使核心入口不存在。核心真正需要：输入校验、冻结三路配置及人格/输出契约、宿主 llm.stream、解析、计票和交付结果。ProfileRegistry 是现有自定义人格及五场景的配置来源，不能故障时偷偷换人格。用户显式硬预算属于调用约束，不能删除。Policy 故障不能按“默认关闭 Gateway”处理。

## 状态与重复问题

* vote.execute 自己计算 incomplete counts，deliberation.finish 再实现一份，tallyOpinions 原来把未知立场当反对，甚至两票 critical 可全票通过；需统一真实三票完整性。
* 前端 normalizeResult 原来把 deliberationComplete=false 或 authorizationEligible=false 改为 INCOMPLETE，混淆核心计票、增强完成和执行资格。
* 三台全失败已有逐台意见但抛错误；部分成功保留已有实现，不应改异常为 reject。
* callUnit 有界两次，但任何流错误也会重试；max-tokens 错误 code 被 describeFailure 的普通 Error 丢失；重试倍增可能突破显式 route.maxTokens。
* modelJson、callUnit 输出路径不同，且 TaskBudget.reserve/retry 复制了相同预算检查；应共享预算预留逻辑，不能靠外层多套 catch 掩盖。
* 旧记录读取无 schema 强制迁移；保持原始 JSONL 与恢复格式兼容，新增状态采用字段增量。

## 验证基线

原工作树 npm test：266 项中 265 通过，1 项因共享 node_modules 的 DSH 0.2.0-rc.2 与声明 0.2.1-rc.3 不符。隔离验证必须使用精确匹配的开发依赖，禁止改共享 node_modules。备份位于仓库外 magi-private-backups/core-decoupling-20261028，权限仅当前用户可读。
