# MAGI 1.0 使用说明

MAGI 是随时可主动调用的三模型决策系统。它不管理 Token 或金额预算。

在面板填写议题与背景，选择场景并表决。普通 normal 采用多数决；需要一致通过时显式选择 critical。未指定时继承普通默认配置，不做关键词升级。三台模型分别给出立场、公开理由、风险和判断变化条件；模型失败时该票为空，界面显示失败诊断。

Agent 工具：

- `magi_vote`：议题表决；question 必填，context、profileId、criticality、protocol、evidencePacketId、voteId 可选。
- `magi_review_proposal`：title、goal、candidate 必填；criticality、protocol 可显式选择；缺省仍继承用户的质询设置。返回三票、分歧、风险和 vote_id。
- `magi_history`：读取历史与完整结果；其他原生工具按组件是否启用显示。

同一 voteId 可恢复结果，成功单元不重复调用。失败单元通过 `magi_vote` 的 retryUnit 恢复，质询通过 retryEnhancement=critique 恢复，均有界。重试必须提供原议题与 voteId。主动取消和 Provider 超时不会伪造完成状态。

设置 → 自动化的 Agent 联动：向 Agent 提供 MAGI 工具与使用提醒，由 Agent 自主决定是否调用。关闭 Bridge 不关闭手动 Core 工具。普通任务无需调用；重要方案可建议调用；用户明确要求时应有真实工具结果。Bridge 不保证发现所有重要事项，不做回合末补审。

质询开关控制已请求审议后的交叉质询；选择性协议比较有意义的公开主张和证据，完整协议最多一轮质询和一次复判。证据未核验时不得声称已核验。第四综合器按需或自动生成报告，没有第四张票，不改写少数意见。

Gateway 的明确强制策略、确切动作绑定、审批有效期、DSH 权限和 Auto review 独立生效。MAGI 投票通过不等于工具执行获批。

用量未知显示未知。Provider 可拒绝超出上下文、输出长度、速率或账户额度的请求；这些真实技术约束无法由 MAGI 消除，不代表输出无限。

Agent 类型覆盖以测试报告为准；使用原生 DSH 工具与提示词的进程内 Agent 可以获得提醒，外部 Codex 等独立运行时不保证获得工具或提示词。没有验证的类型不得声称覆盖。
