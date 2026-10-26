# Finding schema v1

必需数据：findingId(MAGI-CODE-六位序号)、fingerprint(SHA256)、semanticKey、repositoryId、commit、file、startLine/endLine、category、severity、ruleId、symbol、anchor、title、description、suggestedFix、sourceHash、diffHash、workspaceState、evidence、status、verification、occurrences、history、possibleDuplicates。

category：correctness/security/concurrency/performance/maintainability/testing。severity：critical/high/medium/low/info。status：open、acknowledged、fix_pending_verification、verified_fixed、still_present、false_positive、wontfix、needs_information。

指纹绑定仓库、文件、规则、类别、符号和规范化锚点，避免只依赖行号。规范化仅去空白，不声称通用语义等价。函数名可从简单 JS 声明验证；复杂语言/重构不能可靠确定时转人工候选。位置记录来自真实冻结代码窗口，出现多个相同锚点而无法定位时仅保留线索。

verification.location=verified-against-frozen-code 与 verification.status=verified 是不同含义。前者仅位置；后者只由 CodeReviewEngine 的原始条件检查、已授权 targeted/regression 证据及当前版本复核产生。HTTP状态更新无法直接设置 verified_fixed。

每次状态改变记录真实操作者身份（宿主会话或已认证DSH UI）、时间、原因、依据。原始 occurrence 保留不同 commit/代码哈希/证据包。修复提交使用 revision 检查，避免覆盖并发用户结论。false_positive/wontfix 是明确记录的人工决策，不是自动模型分数。
