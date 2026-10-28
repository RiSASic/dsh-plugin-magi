> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 阶段 C：有限交叉质询

MAGI 3.2 在 3.1 独立投票旁新增 DeliberationEngine。默认 independent 不改变旧用户的调用协议；selective_critique 依据结构化主张及冻结证据决定是否追加；full_critique 是显式的一轮质询加一次独立复判。最大九次模型调用，预算可进一步缩小，不能由单次任务扩大宿主上限。

优先级：单次请求 protocol > preferences32.deliberation.sceneProtocols[场景] > defaultProtocol。场景人格、Provider/Model、原始 System Prompt 来源、证据、政策哈希与预算在开始时冻结。首轮消息没有其他单元意见。后续仅分享公开短主张、Claim/Source ID、具体问题和不确定性，不共享原始 System Prompt、隐藏 reasoning 或会话私有上下文。

分歧分 fact/evidence/reasoning/risk/value/wording。确定性规则只比较共享 issueKey、相反 position、风险等级，以及 EvidenceBroker 的冲突/反证/缺失引用状态。标签来自模型时明确记录 model-reports，不能称为事实正确性证明。默认不为价值偏好和措辞差异追加质询。缺少结构化主张时 selective 标为信息不足，不能把无法检测说成事实一致。

DeliberationTrace schemaVersion=1：独立 ID、voteId、protocol、snapshotHash、profile、routes、sampling、policyHash/version、evidenceHash、预算、initialVotes、critiques、revisions、finalVotes、changedVotes、unresolvedDisagreements、stopReason、时间和用量。first/final 分开保存，复判失败保留原票且标 retainedAfterRevisionFailure；状态不能冒充正常 reject。独立模式保留旧 wire 中带 error/degraded 的保守兜底和旧 tally，另外提供 validVote/status/reportedStance、realTally 和真实失败轨迹，供新 UI 区分。

未传证据包的质询请求，通过已启用的 EvidenceBroker 建立用户输入来源包；不会自行启用证据设置或检索网络。模型自报证据支持不被当作事实已核验。

每阶段最多三次，最多一轮质询，最大调用、Token预留、费用、超时和取消均约束追加讨论。未知价格时，设置货币上限会在模型调用前拒绝；不把预留费用显示为真实成本。Token 使用 UTF-8 保守预留而非 Provider tokenizer。saveDetailedTrace=false 保留原/最终票、变更理由和问题哈希，不保留详细问题正文。

任何不完整质询都令 authorizationEligible=false；Gateway 在进入预授权或人工动作绑定前检查该字段。critical 仍须三票一致。没有新执行权限、白名单或 Approval 替代路径。

独立 3.1 路径保留原有有限重试和业务预算，不因安装 3.2 静默追加质询。新任务预算用于 C/D 协议；它不取代已有日/月预算及 DSH 安全机制。

## 3.2.0-alpha.2：可控自动质询

`preferences32.json` 仍是唯一权威来源，没有新增 crossExamination 文件或 Agent 设置写入接口。`deliberation.enabled` 默认 false；默认协议字段为 selective_critique，但总开关关闭时有效协议始终为 independent。关闭时显式 full/selective 请求也降为 independent，保留 requestedProtocol/reason/settingsRevision，不将正常独立投票标为失败。旧协议字符串保持可解析。

开启后，单次显式协议优先，其次场景规则，再次全局默认。sceneProtocols 支持 inherit/on/off，兼容已有三个协议值。off 关闭该场景自动质询；开启总开关后显式单次请求仍可选择协议。全局关闭时任何场景或单次请求均不能绕过。代码审查也使用相同解析器，旧 codeReview.protocol 仅在场景继承且未指定单次协议时保留其显式非 independent 设置。

创建任务立即复制 settings32 的 revision、规则和预算；模型、人格、证据与政策仍冻结在任务快照。保存只影响后续新任务，进行中任务不读取新设置。预算请求只能收紧资源数字，不能修改 enabled、triggers 或 requireComplete。

新增 DisagreementDetector（magi-disagreement-2.0.0）。相反的事实/前提必须关联可查看来源才自动追加；同一风险等级差至少两档；遗漏必须有来源；无效 Source ID 可以通过确定性定位检查触发。价值/措辞差异不触发。EvidenceBroker 的 conflicting/refuted 状态只有被本轮主张引用时才触发，受 checkCriticalEvidenceConflict 控制。confidence 和票数均不是触发器。源材料可查看不代表已经支持该主张，检测标签是待核验争议。

检测后的 triggerDecision 即使未触发也保存 trigger、reason、disagreementType、relatedClaimIds、relatedEvidenceIds、detectorVersion、budgetDecision。结构化主张缺失仍明确标信息不足。规则不具备通用语义推断能力：不同 issueKey 的同一问题可能漏检，模型标错类别也可能误触发。

第一轮三次；仅涉及两台的争议可为 3+2+2=7 次；三台参与或完整协议最多 3+3+3=9 次。无分歧仅三次。未被复判的单元保留原票，标 skipped 而非失败。预算耗尽停止新增调用并保留首轮；不完整结果仍不能进入依赖完整审议的自动放行。

质询前对已授权冻结证据做 Source ID、定位和 SHA256 确定性检查，结果作为不可信数据交给模型，明确不证明语义支持。预留 trusted verifyDisagreement 适配器（最多三个争议、受取消/超时限制），没有授权适配器时不会执行模型提出的命令。通用代码测试/数学证明自动调度尚未实现；Finding 原有宿主授权测试核验路径继续保留。
