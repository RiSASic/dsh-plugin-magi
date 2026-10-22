# MAGI 3.0 API 与工具契约

保留原 magi_vote/history/personas、HTTP GET/POST、SSE 和旧账本六字段意见。新字段均为兼容扩展。生产所有路由走 connection.requestRejection；写入额外要求有效同源 Origin、非 cross-site、application/json、大小/字段校验。未认证 401、跨站 403、错 Content-Type 415、revision 冲突 409、其他输入/策略拒绝 400。认证身份为宿主 operator，可管理其所有本地会话；Agent 不能用自报 sessionId 获得 operator 权限。

## 工具

- `magi_vote(question,context?,criticality?,label?,profileId?)`：本次显式场景，缺省按兼容/选择政策。仍是咨询投票。
- `magi_review_proposal(title,goal,candidate,profileId?,taskId?,alternatives?,assumptions?,evidence?,expectedBenefit?,constraints?,reversibility?,estimatedCost?,stage?,criticality?)`：文本字段类型化，真实身份从 exec.agent.session 取，taskId 只是业务标签，不决定预算身份。
- `magi_review_action(toolName,canonicalArgs,profileId?,impactScope?,dryRun?,backup?,rollback?,reason?,criticality?)`：强制 critical、默认 operations，仅返回 ADVISORY_ONLY 和 executionAuthorized=false，不执行工具。
- `magi_profiles_list/get`、`magi_policy_status`：只读。没有场景/政策写工具。启用网关时旧 magi_personas 的 export 写文件分支不享受内部只读豁免。

提案返回：vote_id、taskId、profileId/profile、votes、verdict、dissent、requestedEvidence、reworkHints、nextAction、reworkKind、revisionsRemaining、policyDecision。3:0/2:1 → PRESENT_TO_USER（critical 下 2:1 的票决仍为 VETO，呈现不等于通过）；1:2 最多一轮修订；0:3 最多两轮并要求可测新方案；无实质改变停止；异常 → INCOMPLETE。相同候选缓存，真实 session/turn 下的多次业务标签不能重置轮次。

Agent 联动开启后通过正式 systemPrompt.section 注入重要方案指导；Agent 仍须合作提交候选与修订，不 monkey-patch loop。返回的 nextAction 是编排建议，不是权限。用户回执只记录/展示，不自动唤醒一个新任务；需继续时在会话里给 Agent 发出明确要求。

## 新 HTTP 资源

统一 `/magi/api/v3?resource=...`，GET 读取，POST/PUT 执行受保护写操作：

| resource | GET | 写入 |
| --- | --- | --- |
| profiles | schemaVersion/revision/defaultProfile/compatibilityMode/autoMatch/sessionProfiles/profiles | 场景管理 |
| profile&id=...&draft=true | 单场景发布版/草稿 | 无 |
| preview&id=...&draft=true&criticality=... | 三份真实 system、hash、字数和明确标识的 token 估算 | 无 |
| policy | policy（含 revision/hash）与 capability | `{revision,policy}` 完整白名单政策 |
| proposal | 无 | 同 proposal 工具参数；operator 手动审议 |
| reviews&sessionId=... | revision 与最多100任务，按真实 session 过滤 | 无 |
| feedback | 无 | `{revision,taskId,decision:"accept"/"reject"/"rework"}` |
| pending | 最近100动作待决状态及参数、hash/nonce/归属/票 | 无 |
| decision | 无 | `{id,actionHash,nonce,sessionId,policyVersion,decision:"approve"/"reject"/"rework"}` |
| audit&sessionId=... | 最近200条审计，可按归属过滤 | 无 |

场景写入都必须提供清单 revision：

```json
{"action":"copy","revision":0,"sourceId":"research","id":"my-research"}
```

支持 action：copy/import/draft/publish/restore/rollback/select/pin/matching。draft/publish 携 profile；import 复制已导出的 profile 到新 ID；rollback 携历史 version；select 设全局默认；pin 携真实 sessionId 与场景 id（不发 id 时解除）；matching 携两个 boolean autoMatch/compatibilityMode。只能写服务器定义的数据文件，不接收文件路径。profile 内容为 id/name/description/overlays 三单元正文/unitRoutes/autoEnabled/defaultCriticality，附 schemaVersion/revision/updatedAt/source/sha256。

政策写入需要先 GET 获取 revision，去掉返回的 sha256/revision 元数据后提交 policy。enabled 等字段必须 boolean；自动修订最多2、投票最多3。预授权只允许已验证原生 write/edit，严格限定工具、工作区、路径、环境、额度和有效期。仅 operator 可以修改，写入立即使已有待决失效。

## 历史与审计

旧 JSONL 不迁移、不覆盖。新记录保留 stance/confidence/reason/key_factors/risks/caveats，并增加 profile id/revision/hash/selectionReason、policyHash/version、sessionId/taskId、实际 provider/model/attempts、core/overlay/system/persona/contract hash 与可靠 usage。没有价格时 cost=null。

审计状态：proposal-reviewed、proposal-user-feedback、policy-user-change、gate-audit-only、gate-budget-reserved、preauthorization-consumed、action-human-decision、action-reviewed（AUTHORIZED_NOT_EXECUTED）、action-result（EXECUTED 或 FAILED_OR_BLOCKED）。不能把“已批准”当“已执行”。恢复时未完成方案变成 INCOMPLETE，待决执行许可不跨进程复活。

SSE 继续原事件名；vote 增加 profile/policyHash。已认证 operator 的面板接收其本机事件；记录保留真实 session 归属。多任务以 id 区分，UI 不应把另一个任务的 unit 帧拼入当前任务。
