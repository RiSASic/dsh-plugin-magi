> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.2 C/D 评测

保留 evals/baselines 下旧五场景、50行/90次 Mock 单元调用，未重写。3.2 使用独立版本 magi32-cd-fixtures-1.0.0：一个有已知边界条件的 C 题、一个植入 reduce-empty 缺陷和一个干净代码对照。两次重复共24行。

C 比较 single-melchior、triad、selective_critique、full_critique。D 比较 code-single、code-triad、code-critique、finding-verification。已接入同一 EvalRunner 的 start/list/get/cancel/export，旧协议仍使用旧数据集；新旧题库不能混作同一性能实验。

指标包括按独立题目标签的决策准确性、纠错/不必要改变、TP/FP/FN及条件允许时的识别率/漏报率、候选去重和实际存储重复、修复验证准确性、输出契约、任务完成、调用次数、Provider usage、延迟和费用。引用 ID 存在与事实支持不同，无法独立核验的语义指标为 null。报告 JSON/CSV/Markdown 均保存 C/D 指标及来源。

当前对照全部为 Mock：故意植入错误的脚本化初始意见及纠错响应，用于证明轨迹和评分机制工作，不是证明模型变聪明。真实模型调用0，真实Token/费用未知，不给协议优势结论。alpha.1 真实模式需要 confirmLive、模型服务和可信价格；alpha.2 对价格未知的配对评测增加了明确 maxCost:null 的有界模式，详见下文。本轮不自动发起付费实验。并发由信号感知的信号量限制，逐任务冻结配置；不存在同模型自评分。

修复验证 fixture 的 targeted/regression 断言仅对自编合成代码，标 testOnly，不应解释为用户仓库测试性能。真正的宿主烟雾另外经过原生 read/bash 和真实 Node 测试，详见测试报告。

复现：node tools/eval32-run.mjs。结果：evals/results32/cd-mock-comparison.{json,csv,md}。旧报告仍在原路径。

## alpha.2 配对实验

新增独立数据集 `cross-examination-v2`（版本 magi32-cross-examination-2.0.0），不改旧3.1/3.2报告。四题：样本方差定义域、JavaScript空数组reduce、工作选择价值权衡、题目明确规定的单次审批重放。三道事实题结论以题目定义/可执行语言行为为标签；工作选择没有统一正确票，准确率和纠错数均 null，需盲评或人工复核。题目参考答案只用于评分，不作为模型评分指令。

每个场景只冻结一次三路路由/人格，每个 Case 只建立一次 EvidencePacket，所有协议和重复共享相同 hash。逐行记录 sceneSnapshotHash/evidenceHash、首轮/最终票、调用次数、Token、货币费用、任务墙钟延迟，以及按标签计算的 corrections/harmfulChanges/unnecessaryCritique。referenceLocationValidity 仅为来源ID/哈希定位有效率，semanticCitationSupport 保持 null。CSV 已修复原有 cd_metrics 表头存在但数据列缺失的问题。

```sh
npm run eval:cross:mock
# 输出 evals/results32/cross-alpha2-mock.{json,csv,md}
```

两次重复24行：独立24次逻辑单元调用、选择性60次、强制72次；全部真实API调用0。脚本设定的事实纠错为0/12/12，正确改错0/0/0；人工标注无需争论的价值题被强制质询2次，选择性0次。选择性比强制少12次（16.7%），比独立多36次。这是已编排响应的调用与评分机制验证，不能证明真实模型增益或费用合理。Mock墙钟耗时只反映本机调度/持久化，不是模型延迟；Token、货币成本均未知。

## 真实实验的明确启动入口

在隔离 DSH Profile 中由用户配置模型路由，通过原生 MAGI 设置→评测选择“有限质询配对评测 v2”，选择真实模式，检查三路模型/人格，填写独立预算并勾选真实调用确认，再手动开始。它不借用业务预算或自动运行。无可信价格时 maxCost 留空成为 null；此时货币费用始终未知，不能称为0。仍强制调用/Token/并发/超时上限。设置数字费用上限而缺价格时在调用前拒绝。

可信、同源、具设置写入权限的 `/magi/api/evaluations` POST 可提交以下请求；这只是计划，本轮没有提交真实请求：

```json
{"action":"start","options":{"dataset":"cross-examination-v2","mode":"live","confirmLive":true,"protocols":["triad","selective_critique","full_critique"],"repeats":1,"budget":{"maxCases":4,"maxCalls":84,"maxTokens":1000000,"maxCost":null,"concurrency":1,"timeoutMs":180000,"callTokenLimit":2000}}}
```

最多12个任务、84次单元调用；自动预算可在此前停止，停止/失败结果不算完整质量样本。取消与JSON/CSV/Markdown导出沿用已有接口。价格有可信适配器时使用跨任务累计货币预留，不能给每题重复使用整次运行预算。

尚无付费模型观测，不能回答“已证明比独立更正确”或“额外成本合理”。需要授权后按冻结条件实测、独立人工抽查、更多代表性样本与置信区间；不要把一致率、confidence或Mock纠错当正确率。
