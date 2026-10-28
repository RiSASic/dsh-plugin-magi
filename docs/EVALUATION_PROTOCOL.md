> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.1 决策评测协议

评测与正式审议使用独立目录、预算、取消信号、报告及账本。默认离线 Mock，模型报告的 confidence 不表示正确概率，多数通过率不表示准确率。评测不授予工具执行权限。

## 已保存的改造前基线

`evals/baselines/pre31-legacy-mock.json` 由 `tools/eval-baseline.mjs` 从 Git `ab0d138` 的 `lib/` 临时归档加载旧 `createVoteRunner`，实际执行原有三单元离线协议。归档在临时目录运行并删除，不覆盖开发源码。五道固定题记录完整原票、场景标签、耗时，真实模型调用为零；Token 与成本未知。

```bash
node tools/eval-baseline.mjs
node tools/eval-run.mjs --repeats 2
node --test test/evaluation.test.mjs
```

第二条命令导出 `evals/baselines/magi31-mock-comparison.{json,csv,md}`，执行五题、五协议、两次重复，共 50 行 / 90 次模拟单元调用，真实模型调用为零。旧基线使用 legacy 人格，新对照使用冻结的场景人格，二者不能把人格差异归因为 EvidenceBroker 收益。证据效果只能在新报告相同场景、人格和路由的 triad / triad-evidence 之间作成对描述；Mock 无法测出真实事实准确率或证据收益。

## 题库与可重复条件

`evals/cases.json` 固定版本 `magi31-cases-1.0.0`，每题保存 ID、五场景之一、客观/主观类别、输入、已知事实、隐含假设、关键风险、允许的证据、维度、独立评审参考及来源版本。当前题库为五道自编合成题，每场景一题，不能代表真实任务分布。

客观题参考答案留在报告的评审数据层，不传给被评模型；模型只收到输入及 `allowedEvidence`。人生题没有统一正确答案，客观正确率为 unknown。评估约束、取舍、事实/推测区分需独立人工评审。

每次启动冻结模型路由、Provider 标签、人格版本及 SHA256、完整 Prompt、契约哈希、场景版本、题库哈希、评测及模型桥接实现哈希、源码commit/working-tree标识、协议、重复次数、采样参数与证据包。相同题的 triad-evidence 在所有重复、所有单元复用同一包 SHA256。采样参数不支持时为 null，不声称不同 Provider 实验条件完全相同。当前供应商可能只提供可变模型名称，报告 `modelVersionImmutable:false`，不伪称锁定权重版本。

支持 `single-melchior`、`single-balthasar`、`single-casper`、`triad`、`triad-evidence`。三单元评测彼此不可见，按现有 critical/normal、权重规则保存原票与计票。并发按模型调用设上限；同一行单元依次独立调用，因此它的行时延与正式业务三路并行时延不可直接比较。

C 的 cross-examination、F 的 triad-synthesizer 仅为 `EVAL_EXTENSIONS` 中默认关闭的契约占位，无法误作为已完成协议启动。

## 指标来源

| 指标 | 来源与限制 |
|---|---|
| 事实准确率、无来源断言、引用有效率、关键风险、方案改进 | 默认 null，等待独立人工评审；不得由被评模型自评 |
| 合约有效率 | `deterministic-output-schema-v1` 对原始意见字段、立场、置信度范围校验 |
| 单元差异 | 原始 stance 分歧，单模型没有分歧率 |
| 风险关键词 | 题库固定正则，仅筛查候选人工复核；不作为风险识别正确率 |
| 重复一致性 | 同题同协议完整立场向量完全一致的重复组占比，不表示正确 |
| 失败/超时 | 每单元运行状态与错误，取消和预算耗尽另列 |
| Token | Provider 返回的 usage，缺失为 null，已知总数与未知单元分别展示 |
| 实际费用 | 必须有可信价格和实际 usage；无价格或 usage 时 null |
| 延迟 | 单元真实运行时间及场景/协议汇总；Mock 耗时仅反映离线编排 |
| 不确定性 | 失败率描述性 Wilson 95% 区间；重复题及同任务单元相关，禁止据此宣称显著优势 |

报告保存总体、场景、协议、模型标签分组、事实错误案例、证据前后描述性差值、原始输出哈希与独立评审记录。语义评分在 triad 层做整行评审，不应推断为某个具体模型的独立正确率。样本量只有五题，无优势结论。

独立评审接口：

```js
await evals.assess(runId, {
  rowId, outputSha256, reviewer: '独立人工复核人/盲评编号',
  metrics: {factAccuracy: 0.5, unsupportedAssertions: 2,
    citationValidity: null, criticalRiskRecognition: 1, improvementQuality: null},
  notes: '核验依据、定位与评分理由'
})
```

输出哈希不匹配拒绝；运行中不可评分；人生价值题不能填写客观事实正确率。评审人的真实独立性、盲评和引用逐条核验仍需执行者负责，系统不会通过一个字符串证明独立性。当前没有自动语义裁判，也没有把未知指标伪造为零。

## 启动、预算和取消

`new EvalRunner({dir,profiles,ctx,config,evidenceBroker,pricing}).init()` 提供 `cases/start/list/get/cancel/wait/export/assess/dispose`。`config` 可以是当前配置读取函数。`start` 在冻结快照和首次原子保存后返回 `{runId,status}`，后台执行；`wait` 供测试和 CLI 等待，浏览器轮询 list/get。重启将未完成报告标为 interrupted，不自动恢复付费任务。

```js
await evals.start({
  mode:'mock', protocols:['triad','triad-evidence'], repeats:2,
  budget:{maxCases:5,maxCalls:100,maxTokens:1000000,maxCost:0,
    concurrency:1,timeoutMs:30000,callTokenLimit:1000}
})
```

- `maxCases` 限制选择的唯一题目数，重复与协议展开后的行数另行记录；总工作量受 maxCalls/maxTokens 限制。
- maxCalls 对每一次宿主 stream 预约并计数，包括 callUnit 的格式重试。Mock 使用同样的逻辑预算检查，但报告真实模型调用严格为 0。
- maxTokens 每次 stream 预留 UTF-8 输入字节数加最大输出 Token，未知 usage 不释放预留。它是保守估计，无法约束供应商隐藏计费或不同 tokenizer；Provider 回报超预留时记录并停止后续调用。费用采用可信 pricing.reserve 预留、pricing.actual 统计实际值，同样记录超额。
- 每单元 timeoutMs 到时中止，取消会中止所有活动单元，余下调用停止；适配器必须遵守 DSH signal。完成行和失败原始记录保留。
- `dispose` 取消运行，不更改 Agent/网关/白名单。报告与业务审计分离。
- 启动真实模型必须 `mode:'live',confirmLive:true`，并提供宿主模型服务和由可信代码注入的 `pricing.reserve({route,maxTokens,options}) / pricing.actual({route,usage})`。普通请求不能注入价格函数。本轮没有可信供应商价格表，因此真实模型启动会在调用前明确拒绝，已存报告全部为 Mock；不能宣称已完成真实模型性能评测。
- UI 的预算配置本身不会自动开始评测，离线 CLI 明确拒绝 `--live`。

## 导出与范围

`export(runId,'json'|'csv'|'markdown')` 返回文本。JSON 包含完整追溯材料；CSV 一行一单元并包含 mode、路由、usage、费用、状态、耗时和输出哈希；Markdown 提供协议对比与限制。用户真实输入/Prompt 可能敏感，报告只在当前 Profile 数据目录持久化，不会自动发送或发布。

尚未完成：真实模型性能和收费验证、更大代表性题库、独立人工盲评实测、正式统计功效分析、自动事实评分器和更细粒度逐断言评审表。不会用 Mock 得分替代上述缺口。
