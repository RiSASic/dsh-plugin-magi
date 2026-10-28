> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.0 API 与工具契约

保留原 magi_vote/history/personas、HTTP GET/POST、SSE 和旧账本六字段意见。新字段均为兼容扩展。生产所有路由走 connection.requestRejection；写入额外要求有效同源 Origin、非 cross-site、application/json、大小/字段校验。未认证 401、跨站 403、错 Content-Type 415、revision 冲突 409、其他输入/策略拒绝 400。认证身份为宿主 operator，可管理其所有本地会话；Agent 不能用自报 sessionId 获得 operator 权限。

## 工具

- `magi_vote(question,context?,criticality?,label?,profileId?,voteId?)`：本次显式场景，缺省按兼容/选择政策。仍是咨询投票。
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

## 投票提交、幂等与失败恢复（HTTP 500 修复）

`POST /magi/api/vote` 支持可选 `voteId`：以 `magi-` 开头，后接 1–100 个英文字母、数字或连字符。客户端生成的 ID 形如 `magi-client-<UUID>`。省略时继续使用原有服务器编号。提交仍返回 202；这只表示任务已受理，判决通过 SSE 和结果接口读取。

同一 voteId 绑定原请求与会话摘要。并发或失败重试先检查实际 JSONL、活动任务和恢复文件；已记录结果返回 `recovered:true`，不会重复调用模型或追加同一记录。不同请求复用同一 ID 返回 409 `VOTE_ID_CONFLICT`。未携带原 voteId 的新提交无法判断是否属于旧请求，调用方必须保存并沿用 ID。

`GET /magi/api/result?id=<voteId>` 返回结果及 `persistence.status`。`recorded` 表示实际账本可读取；`pending` 表示模型结果已保存到恢复文件、正式账本写入失败，此时 `authorizationEligible:false`。使用原请求及同一 voteId 重试只补写结果。恢复文件位于账本目录的 `vote-recovery/`，目录权限 0700、文件权限 0600；不会迁移或清空旧 JSONL。重启后仅有 running 检查点而没有完整结果时返回 409 `VOTE_INTERRUPTED`，阻止不确定状态下再次调用模型。

最终 `verdict` 事件在账本写入后广播。持久化失败通过 SSE `error` 事件报告 `stage:persistence` 和 `code:LEDGER_WRITE_FAILED`。202 已发送后不会把后台失败改写成 HTTP 状态；前端必须同时处理 SSE 和只读结果恢复。

质询协议不依赖 EvidenceBroker。没有证据包时，`arguments-only` 模式基于首轮公开论点进行有限质询和复判；不调用引用/外部来源核验，也不声称事实已验证。Broker 开启时可以创建/冻结证据包并进行引用定位、证据冲突识别。不会自动开启 Broker 或修改原预算、取消、路由与审批规则。

仅当请求显式指定 `evidencePacketId` 时，服务关闭返回 409 `EVIDENCE_DISABLED`，服务缺失返回 503 `EVIDENCE_UNAVAILABLE`，非法 ID 返回 400 `INVALID_EVIDENCE_PACKET`，包不存在返回 404，未通过完整性、访问或有效期检查返回 422 `EVIDENCE_PACKET_UNAVAILABLE`。这些错误都发生在模型调用前，不会静默忽略指定数据。单个模型失败保留空 stance 与 failed 状态，独立投票同样返回 `INCOMPLETE` 且 `authorizationEligible:false`，不制造反对票。

异常响应包含 `code`、`requestId`，已知时附带 `voteId` 与 `stage`；响应头提供 `x-request-id`。服务端记录关联编号和栈位置，不记录请求正文、Cookie 或凭据；未预期异常不会把原始提供方错误文本发给浏览器。非法 JSON 返回 400。前端展示后端诊断，提交新议题时撤下历史回填结果；响应丢失后仅通过 GET 恢复已落账结果，不自动重新提交模型调用。

质询预算耗尽、取消或复判不完整时，即使保留的真实首轮票数为 3:0，最终状态仍为 `INCOMPLETE`，不会显示承認或赋予自动放行资格。客户端对旧记录中 `deliberationComplete:false` 或 `authorizationEligible:false` 的数据也按未完成显示，不修改历史账本。

## 原生工具的无损 JSON 输出边界

`3.3.0-beta.2.json.4` 修复了 DSH 0.2.1-rc.3 严格校验下的 `value is not lossless JSON`。所有 MAGI 原生工具返回前，会省略对象中值为 undefined 的可选字段，递归保留显式 null、真实错误、票数和审批标记；NaN、无穷值、BigInt、稀疏数组、循环及非普通对象仍会报错，不静默编造替代值。提案正常返回、闭合任务缓存、重复候选及失败/预算未完成路径都符合原生契约。缓存复用仍不重新调用模型；不完整质询始终返回 INCOMPLETE 和 executionAuthorized:false。

`3.3.0-beta.2.json.5` 进一步缩减发送给质询/复判模型的重复元数据：分组键、日志版本和已由调用单元确定的身份仍完整保存在审议轨迹，模型输入保留原始意见、论点原文、立场、风险、来源引用、问题与不确定性。有冻结证据包时仍提供引用绑定和核验局限。没有提高预算、更改人格或减弱未完成时的审批限制；可用记录做零模型调用的预算回放。
