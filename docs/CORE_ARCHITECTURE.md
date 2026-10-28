> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI Core 架构与结果契约

版本：3.3.0-beta.3.core.1；兼容 DSH 0.2.1-rc.3。审查起点见 CORE_DEPENDENCY_AUDIT.md。

## 改造前后

```text
原来
 Web / magi_vote / Review / Gateway
  → vote.createJob [policy + broker + synthesis config + ledger counter]
  → independent: callUnit × 3 → trace.save → vote 自算 incomplete
    或 critique: DeliberationEngine → 另一套首轮 modelJson × 3
  → checkpoint + ledger.append → verdict
 任一同步增强或落盘异常可能使三票成功变成 error。

现在
 Web / magi_vote / Review / Gateway
  → vote.createJob [冻结三路、人格、契约、用户硬约束]
  → vote-core.runIndependent → llm-bridge.callUnit × 3 → normalizeOpinion
  → 可选 critique(initialVotes=已得三票；不重新调用首轮)
  → tally.tallyOpinions [唯一二元计票函数]
  → vote-result.applyResultState
  → 内存结果 → 尝试 checkpoint / JSONL → verdict + HTTP result
  ↘ 异步第四综合器（只生成报告；失败不能改票）
```

`vote-core.js` 不导入账本、Broker、质询、综合器、Finding、费用、评测或 Gateway。它只接收冻结输入、模型上下文和进度回调，保留各台成功/失败及每次调用用量。必要依赖为：有效议题，三路模型配置与人格/契约，宿主模型流，解析与纯计票，以及用户可访问的交付通道。SettingsStore/ProfileRegistry 仍是现有自定义人格和五场景的配置权威，损坏时不得偷偷换人格。

`vote.js` 是已有编排器，负责一次任务的配置、可选增强、取消/预算、恢复及交付。`OptionalCapabilities` 只是一个有界异步边界和状态表，不是工作流框架；`optionalService` 使初始化失败的增强保留明确的 503 接口。没有新增运行依赖。

## 状态

|维度|字段/取值|含义|
|---|---|---|
|核心|coreStatus: running / complete / partial / failed|三台有效独立/最终票的完整性；失败没有虚构立场|
|增强|enhancements[name].status: not_requested / running / complete / degraded / skipped|独立于核心；详细 code/message 留作诊断|
|持久化|persistenceStatus: pending / saved / unsaved|`persistence.status=recorded` 兼容旧消费者；只有确实 append 成功或核实 JSONL 后才 saved|
|执行资格|authorizationStatus: pending / eligible / denied|完整性/持久审计前提；eligible 仍不是用户授权|
|实际权限|executionAuthorized: false|表决永远不签发执行许可；Gateway proof + DSH 原生层最终决定|

所有入口共享 coreStatus、意见和计票。完整首轮 + 质询失败可以显示 APPROVE 和三份意见，但 deliberationComplete=false、增强 degraded、authorizationEligible=false。不能把授权资格失败改写为核心票决失败。三个单元全失败仍抛可诊断错误，附各台意见和 failed 结果，并保留当前宿主内的按 ID 查询。

## 恢复与幂等

* active 按 voteId 合并并发；requestHash 绑定完整请求与会话，ID 冲突返回 409，禁止把历史当新议题。
* completed 在落盘前保存有效结果。恢复优先内存；重启时比较 JSONL 与 completed checkpoint 的 revision，选择最新有效结果，绝不因保存重试重新调用模型。
* checkpoint 路径沿用 vote-recovery/ID.json。JSONL 仍是权威保存记录；索引失败后核实实际记录再确认保存。
* 同 ID 的显式恢复递增 revision，原子替换该逻辑记录；不追加重复历史项。JSONL 旧行和旧恢复文件无需迁移。
* 新任务没有指定 ID 时，即使计数器不可写也可用 UNSAVED-随机显示编号及独立 key 完成核心。对于宿主重启后无法读取账本且无法核实完成 checkpoint 的既有外部 ID，仍拒绝执行状态不明的重放，防止重复计费。这是幂等安全边界。
* POST /magi/api/retry 接受 {voteId,unit} 或 {voteId,enhancement:"critique"}。原生 magi_vote 有 retryUnit / retryEnhancement。只复用冻结首轮，不重复成功单元；单元恢复和质询恢复各至多一次，原有任务预算不重置。
* 冻结配置仅驻留当前宿主会话。重启后可恢复既有结果和持久化，但单元/质询重试返回 RETRY_SNAPSHOT_UNAVAILABLE；不会用可能变化的人格与路由冒充原始冻结配置。

## Token 与模型边界

区分单次输出上限、任务总 Token、质询调用和失败重试。保留推理配置，推理与可见输出如何共享额度由 Provider 决定。max-tokens 保留独立失败，最多一次压缩输出重试；所有尝试及单元恢复的历史保留 usage（未知不填零），重试不超过用户输出硬顶。目录披露的 maxTokens 只能进一步收紧，不扩大额度；未知 Provider 额度不伪称已知。断线、取消和预算拒绝不作格式重试。

TaskBudget.reserve/retry 共享 admit，完整预算包含统一核心首轮；withModelStream 统一转发宿主目录和解析能力，避免包装流后丢失原型方法。UsageBudget 的统计落盘失败不能抛入模型成功流；有显式日/月约束时，可靠预留仍是强制条件。

## 删除/合并与规模

|有意义的重复/依赖|原来|现在|
|---|---|---|
|普通表决首轮模型实现|独立 callUnit 与质询 modelJson 两套|所有普通入口仅 runIndependent/callUnit；Finding 的非投票评估仍用专门协议|
|二元不完整计票|vote、deliberation、tally 三处|tally 一处；Finding NOT_APPLICABLE 不混入二元票|
|任务预算准入/重试检查|reserve/retry 两套|admit 一套|
|模型流包装的目录转发|容易因对象展开丢原型方法|withModelStream 一处|
|核心首轮对增强轨迹保存依赖|直接 await 后再计票|增强边界，保存失败保留结果|
|成功模型输出对费用保存依赖|finally 异常触发重复调用|统计错误单独记 degraded|
|已完成结果受账本错误覆盖|抛 503 且无 verdict|返回 unsaved，禁止依赖持久化的执行|

没有宣称总行数减少：原 vote.js 433 行；重构拆出的核心、状态和能力边界增加了约 150 行实际恢复/隔离逻辑，另有故障测试与文档。减少的是重复首轮、预算、计票和错误传播边；未新增空接口、兼容开关、开发者配置页或第三方依赖。保留的兼容内容只有旧字段/JSONL/checkpoint 读取及既有 DSH 能力检测。
