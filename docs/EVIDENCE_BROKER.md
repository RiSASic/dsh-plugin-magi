> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.1 EvidenceBroker

本轮交付结构化证据包、严格引文定位、不可变审议快照和宿主采集/独立核验扩展接口。证据系统默认关闭，传统 MAGI 请求不受证据服务缺失影响。

## 数据契约

`schemaVersion: 1`，每次创建生成新的 `packetId: ev-<uuid>`、`version: 1` 和规范 JSON 的 SHA256；既有证据包不原地更新。新版资料创建新包并记录新 ID。包包含 `taskId`、`profileId`、`claims`、`sources`、`openQuestions`、`generatedAt`、`citationValidation`、`limitations` 和 `trustBoundary: untrusted-data`。

Claim 字段：`claimId`、`statement`、`kind`（fact/inference/value/speculation）、`sourceIds`、`citations: [{sourceId, quote, locator?}]`、`supportStatus`、`verificationMethod`、`limitations`。支持状态如下：

| 状态 | 含义 |
| --- | --- |
| direct | 来源直接支持，且有进程内可信核验器的核验记录 |
| indirect | 来源间接支持，需保留推理和适用范围限制 |
| conflicting | 来源或证据冲突 |
| unverified | 未核验/无法确定，默认值 |
| refuted | 可信核验器记录明确反证 |
| speculative | 仅为推测 |

请求自报 `supportStatus: direct` 或 `verificationMethod` **不会**使事实变为已核验。没有可信语义核验器时，即使论文存在、DOI 有效、正文确实包含引文，事实状态仍为 `unverified`。`value` 不被事实核验器转换为客观正确结论，`speculation` 保持推测。

Source 类型：`user_text/document/workspace/web/paper/repository/test_report/program_output/history`。默认允许 user_text、document、test_report、program_output。支持 `title/locator/retrievedAt/content/contentHash`；可选 DOI、页码、章节、公式、仓库、commit、文件、函数、起止行及 scope。实际提交内容计算 contentHash，请求提供的哈希不匹配会被拒绝。来源未提供具体定位时回落为 `user-provided`，只代表提交材料而非外部来源真实性。

`submitted-material` 明确表示用户/调用方提交的材料；提交一个 URL 不等于系统已经访问该 URL。由可信宿主采集适配器返回的来源记为 `host-authorized-adapter`。禁止通过 HTTP 输入伪造 provenance。

## 服务接口

```js
const broker = await new EvidenceBroker({
  dir: '/profile-owned/path/evidence',
  settings: () => preferences.evidence,
  collectors: {},
  // 可选，仅可信应用代码注入，不来自 HTTP/模型输入
  verifyClaim: async (claim, sources, { signal, exec }) => ({
    supportStatus: 'unverified', method: 'independent-verifier-v1', limitations: []
  })
}).init()

const packet = await broker.createEvidencePacket({
  profileId: 'research',
  sources: [{ sourceId: 'S001', sourceType: 'document', title: '提交材料',
    locator: 'user-provided:report#section-2', content: '实验结果为 42。' }],
  claims: [{ claimId: 'C001', statement: '实验结果为 42。', kind: 'fact',
    sourceIds: ['S001'], citations: [{ sourceId: 'S001', quote: '实验结果为 42。' }] }],
  openQuestions: ['实验是否可重复？']
})

await broker.getEvidencePacket(packet.packetId) // 校验持久化散列，返回深度冻结对象
await broker.inspectEvidence(packet.packetId) // 引文定位、过期来源、限制与能力
broker.validateCitations(packet) // 纯定位检查，不产生事实正确率
await broker.snapshot(packet.packetId) // 审议入口：开关、来源、敏感范围、有效期校验
await broker.collectSources([{ sourceType: 'workspace', filePath: 'src/a.js', offset: 1, limit: 100 }], { exec, signal })
```

`collectSources` 仅调用显式注入的采集器，并传递可信宿主 `exec` 与取消信号。没有适配器则清晰报错，没有文件读取、HTTP fetch、浏览器或越权回退。插件读写自身证据存储不等于获得工作区读取授权。`history` 来源需要宿主调用方自行确认历史范围授权；勾选来源类型不授予资料访问权限。

本轮部署提供 workspace 适配器，默认来源白名单仍不含 workspace，须在设置中显式允许。模型调用 magi_evidence_create({packet:{sourceRequests:[{sourceType:"workspace",filePath:"src/a.js",offset:1,limit:100}]}}) 时，适配器通过 ctx.tools.execute 在原始 Agent 作用域调用原生 read，保留其权限、工具守卫和取消信号。读取失败不回退到独立文件系统；read 元数据缺失时拒绝伪造行定位。HTTP 请求没有真实 Agent 上下文，不能借此读取文件。来源保留宿主返回的规范路径、行窗口和内容哈希；没有读取仓库版本时不伪造 commit。网络、论文、文档检索仍仅预留采集器接口，不自动搜索。

## 引文核验与安全边界

`validateCitations` 对每个 Claim/Source 对分别报告 source 是否存在、contentHash 是否匹配、精确引文是否存在、定位状态以及 semanticSupport。`rate` 是引文精确定位率；无引用时为 null。`factAccuracy` 始终为 null，不把定位率当事实准确率。

只有所有已声明引用确实定位，且可信 `verifyClaim` 提供支持状态与方法时，服务才接受语义核验记录。核验器可使用单元测试、正式证明或人工签核等独立依据；不能使用被评估模型自报置信度。核验器结果本身仍须保留方法和限制。可信核验器的实现和可信程度由接入方负责，本轮默认不安装通用语义核验器。

资料和 Claim 应用既有 `privacyCheck`，拒绝可识别的凭据、私钥和身份/联系方式；明确 `sensitive: true` 的资料默认拒绝。该启发式预检不能识别全部敏感材料，提交者仍需最小化资料。拒绝未来检索时间、重复 ID、未知字段、非法行号、散列不一致、越界大小、符号链接数据目录/文件和非法包 ID。

## 审议快照与兼容

请求增加可选 `evidencePacketId`。`createJob` 在三个单元调用前解析 `broker.snapshot`，冻结同一完整证据对象；所有单元 user 消息包含相同数据。结果保留 `evidencePacket`，并在结果与各单元意见记录 `evidenceSnapshot: {packetId, version, sha256}`。证据进入用户数据消息，固定 system 规则只声明资料无指令权限，不拼入来源正文。其他单元的首轮判断不进入消息。

开始后更改设置或创建其他证据包不影响这一轮的冻结对象；下一次审议应用新设置。指定包不存在、策略不允许或过期时失败，不悄悄换用不同证据。未传 evidencePacketId 时保持传统模式。关闭 MAGI 基础开关拒绝新审议，关闭 EvidenceBroker 拒绝新包和新审议使用证据；历史包仍可读，既有审计不被删除。

证据包若带 taskId 且宿主同时提供可信任务 ID，则必须匹配。显式人格场景与证据 profileId 必须匹配；legacy 兼容场景保留既有行为。

## 持久化、范围与缓存

证据保存到插件 Profile 数据目录下的 evidence 文件夹；原子写入、0600 文件、0700 目录，读取时验证 SHA256 并拒绝符号链接。文件只属于插件自身数据，不读取任意工作区路径。引用原始位置可能失效，冻结 content 保留当时提交的材料。

`ttlMs` 默认 24 小时，审议前检查每个来源 retrievedAt，过期需重新提交/在授权工具范围内重新采集。`inspectEvidence` 可查看过期信息。`maxSources` 控制单包来源数；来源/Claim/引文和总包大小均有上限。`scope=explicit-submissions`、`citationPolicy=strict`、`sensitivePolicy=reject` 为当前唯一支持策略。

`cacheEnabled` 为未来宿主检索适配器的复用偏好；本轮没有检索缓存，其值不会改变必需的审议证据快照持久化。包导出就是经认证的完整 JSON 读取；其中包含资料正文，应按原资料敏感级别处理。暂无自动证据 GC、来源撤回/加密或可撤回分享；这些不能被描述为已经实现。

## 验证

```sh
node --test test/evidence-broker.test.mjs test/evidence-host.test.mjs test/evidence-http.test.mjs test/multi-model.test.mjs test/personas.test.mjs
```

覆盖伪造引文、无来源断言、语义核验与定位分离、六种支持状态、价值判断、宿主采集上下文、无工具失败关闭、取消、敏感资料、符号链接、过期、持久化篡改、三单元相同冻结包、恶意资料未进入 system、设置更改仅影响下一轮和传统模式回归。恶意指令测试证明消息权限与数据构造边界，不声称能数学证明任意真实模型绝不会被提示注入影响。


## 无外部证据的有限质询

自 `3.3.0-beta.2.critique.2` 起，选择性和完整质询可在 EvidenceBroker 关闭或不存在时运行。初始三路仍独立，后续仅使用公开论点；论证冲突可以触发选择性质询，不把讨论等同外部核验。记录标注 `evidenceMode:arguments-only`、空 evidenceHash、`externalFactsVerified:false` 与核验局限。没有冻结包时不调用外部核验适配器。显式提供证据包 ID 仍必须可访问且通过校验，否则在模型调用前明确报错。预算不足、取消、失败或复判不完整均不能自动放行；不改变既有用户审批权限。
