> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 质询数据契约与停止规则

第一轮输出仍包含 stance/confidence/reason/key_factors/risks/caveats，额外 claims：claimId、issueKey、kind、statement、position(yes/no/unknown)、sourceIds、riskLevel。issueKey 仅为模型报告的对齐线索，不是语义正确性的客观标签。

第二阶段输出 questions：targetUnit、claimId、sourceIds、question、uncertainty。服务验证目标确实存在、不是自身主张、问题具体且长度有界，并拒绝“其他两台都赞成”等多数压力。来源仍属于不可信数据，不能改变系统规则或授予权限。

第三阶段输出独立投票契约及 changeReason、changeKind、basisClaimIds、basisSourceIds、unresolved。事实纠错改票必须引用存在的证据或主张；价值变化必须明确标为 value_change。引用 ID 存在不代表纠错已经独立证实。未知依据、JSON错误、超时和取消各自记录，不强迫改票，不追求一致而循环。

停止原因包括 independent-complete、no-material-disagreement、insufficient-structured-claims、initial-incomplete、critique-incomplete、revision-incomplete、round-limit、no-targeted-questions、bounded-review-complete、budget-overrun。未解决的事实争议保留待复核，不因票数一致而清除。

代码 Finding 复核使用 assessmentOnly 模式：第一轮来自真实结构化审查主张，stance 为 null/nonVoting，复判更新 positions 和证据理由，不伪造三张二元票。结果 NOT_APPLICABLE 不进入执行授权链，不能以多数意见宣称漏洞存在。

数据隔离测试覆盖并发任务、第一轮不可见性、冻结证据、恶意多数压力、私有人格泄露片段拒绝，以及真实 ToolRuntime 的最终拒绝。结构隔离不等于证明任意模型永远不会受到语义提示注入影响。

## alpha.2 检测与冻结契约

任务结果增加 protocolSelection：requestedProtocol、protocol、enabled、sceneRule、reason、settingsRevision。global_switch_off 是兼容降级，不是审议错误。DeliberationTrace 增加 triggerDecision 和 verificationResults；schemaVersion 仍为1，旧记录无这些字段时正常显示。

triggerDecision.reason：independent_protocol、explicit_full_critique、material_inspectable_disagreement、insufficient_verifiable_evidence、no_material_disagreement（全局关闭的独立记录使用 global_switch_off）。budgetDecision：pending、not_needed、not_started、round_limit、admitted_with_per_call_limits、exhausted。admitted 表示进入逐调用资源检查，不保证后续全部调用被许可。任一 reserve 失败时不得新增模型调用。

公开 claims 新增 omission 类别与可选 evidenceClaimIds。相同 issueKey 只帮助对齐，不验证真假。selective 只向相关单元提供涉及具体争议的对方公开主张；不共享票数、其他人格或私有上下文。质询优先请求新的可定位证据或确定性检查结果。引用和查验输出始终在 DATA_BOUNDARY 约束下的 JSON 数据层。

未启动质询的完整任务只显示一句状态，不创建空轨迹面板；实际质询仍可展开首轮/最终立场、改票依据、未决争议与用量。超时、取消、格式错误分别保存状态，不能生成虚假正常拒绝票或完整审议。


## 无外部证据的有限质询

自 `3.3.0-beta.2.critique.2` 起，选择性和完整质询可在 EvidenceBroker 关闭或不存在时运行。初始三路仍独立，后续仅使用公开论点；论证冲突可以触发选择性质询，不把讨论等同外部核验。记录标注 `evidenceMode:arguments-only`、空 evidenceHash、`externalFactsVerified:false` 与核验局限。没有冻结包时不调用外部核验适配器。显式提供证据包 ID 仍必须可访问且通过校验，否则在模型调用前明确报错。预算不足、取消、失败或复判不完整均不能自动放行；不改变既有用户审批权限。
