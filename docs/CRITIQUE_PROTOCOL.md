# 质询数据契约与停止规则

第一轮输出仍包含 stance/confidence/reason/key_factors/risks/caveats，额外 claims：claimId、issueKey、kind、statement、position(yes/no/unknown)、sourceIds、riskLevel。issueKey 仅为模型报告的对齐线索，不是语义正确性的客观标签。

第二阶段输出 questions：targetUnit、claimId、sourceIds、question、uncertainty。服务验证目标确实存在、不是自身主张、问题具体且长度有界，并拒绝“其他两台都赞成”等多数压力。来源仍属于不可信数据，不能改变系统规则或授予权限。

第三阶段输出独立投票契约及 changeReason、changeKind、basisClaimIds、basisSourceIds、unresolved。事实纠错改票必须引用存在的证据或主张；价值变化必须明确标为 value_change。引用 ID 存在不代表纠错已经独立证实。未知依据、JSON错误、超时和取消各自记录，不强迫改票，不追求一致而循环。

停止原因包括 independent-complete、no-material-disagreement、insufficient-structured-claims、initial-incomplete、critique-incomplete、revision-incomplete、round-limit、no-targeted-questions、bounded-review-complete、budget-overrun。未解决的事实争议保留待复核，不因票数一致而清除。

代码 Finding 复核使用 assessmentOnly 模式：第一轮来自真实结构化审查主张，stance 为 null/nonVoting，复判更新 positions 和证据理由，不伪造三张二元票。结果 NOT_APPLICABLE 不进入执行授权链，不能以多数意见宣称漏洞存在。

数据隔离测试覆盖并发任务、第一轮不可见性、冻结证据、恶意多数压力、私有人格泄露片段拒绝，以及真实 ToolRuntime 的最终拒绝。结构隔离不等于证明任意模型永远不会受到语义提示注入影响。
