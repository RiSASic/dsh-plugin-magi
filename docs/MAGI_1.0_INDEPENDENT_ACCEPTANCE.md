# MAGI 1.0.0 独立验收审计报告

- 审计性质：独立用户需求符合性验收（非开发、非修复、非发布）
- 审计日期：2026-10-29
- 正式版本：MAGI 1.0.0
- 宿主：DSH 0.2.1-rc.3（Node.js v22.23.2）
- 源码工作区：`/home/ritacuk/projects/ai/magi34-workspace`
- 最终源码提交：`bd9e51e65f5694999516f0ceb14e972087d430c0`
- 生产 Profile：`/home/ritacuk/.dsh/profiles/web`
- 生产 Web：`http://127.0.0.1:3080`（DSH 进程自 12:13 起运行，本轮未停止/重启/升级）
- 发布包来源：`/home/ritacuk/.dsh/packages/magi/1.0.0-bd9e51e/*.tgz`

**本轮边界**：未修改 MAGI 业务代码、未修改生产配置、未替换插件、未停止或重启生产 DSH、未推送 GitHub、未重发 Release、未放宽任何安全策略。审计产生的新文件仅为本报告与 `release-artifacts/magi100-acceptance/` 下的结果（该目录被 `.gitignore` 忽略，不会进入 `v1.0.0` 提交）。`git status` 审计前后均为干净。

---

## 0. 一句话总判断

**MAGI 1.0.0 已经真正取消了插件自身的 Token/费用预算与强制自动审议，Agent 主动调用可稳定得到三贤人真实结果；在本轮独立复核中未发现 P0，但存在 1 项重要的增强功能可靠性限制（默认选择性质询易判为未完成）以及若干发布/配置卫生问题（含随发布的组件升级验证工具过期），因此建议“继续日常使用”，但暂不宜把它标记为“长期稳定里程碑版”。**

---

## 1. 生产版本与私有发布一致性

| 项目 | 结果 | 证据 |
|---|---|---|
| 工作区 HEAD | `bd9e51e…` | `git rev-parse HEAD` |
| `v1.0.0` 标签类型/指向 | 附注标签 `0b66ec3…` → `bd9e51e…` | `git cat-file -t v1.0.0`；`git ls-remote` |
| 远程 origin | `Ritacuk/dsh-plugin-magi-private` | `git remote -v` |
| 仓库可见性 | **PRIVATE** | 只读 GitHub API GET（`private:true, visibility:"private"`） |
| Release | 已发布、非草稿、非预发布、11 个附件 | 只读 API GET `/releases/tags/v1.0.0` |
| 六包版本 | 全部 `1.0.0` | 六个 `package.json` |
| 生产归档 SHA256 | 与 `BUILD.json`、`dist/magi100/SHA256SUMS`、GitHub 附件逐一相同 | `sha256sum` 六包对比 |
| 生产代码 == 发布 == 源码 | 是 | 48/48 core `lib/*.js` 与全部组件 JS 在确定性构建变换后 0 差异 |
| 生产 Client 源码标记 | `data-magi-client-source=bd9e51e…` | 隔离浏览器实测 |
| upstream 公开仓库 | 推送 URL 已 `DISABLED` | `git remote show upstream` |

**发布一致性问题（均不阻断运行）**：

- Release 元数据 `target_commitish = magi3-local`，该分支并不包含 `bd9e51e`。GitHub 实际按 `v1.0.0` 附注标签绑定到 `bd9e51e`，所以**有效内容正确**，但该字段是陈旧/误导性元数据（P2）。
- `bd9e51e` 只存在于 `origin/release/magi-1.0.0` 与标签上，**不在 `origin/main`，也不在默认分支 `magi3-local`**（P2，可追溯性问题）。
- 六个组件包的 `package.json` 缺少 `repository` 字段，也未写 `private`（P2）。
- 五个非 UI 包未携带 `assets/fonts/OFL.txt`，但 `THIRD_PARTY_NOTICES.md` 统一引用该路径（P2，文档悬空引用）。
- 发布包内**未发现**凭据/私钥/GitHub Token；`release-artifacts/` 中的私人数据被 gitignore、未打包、未进入 Release。字体只分发 OFL 子集，FC 明朝体未分发。

---

## 2. 用户需求符合性矩阵

| 用户原始要求 | 是否实现 | 是否真实验证 | 结果 | 残留风险 | 优先级 |
|---|---|---|---|---|---|
| 彻底取消 MAGI 任务/日/月 Token 与金额预算 | 是 | 源码 + 合成超标测试 + 真实 Provider | **PASS** | 生产配置仍保留惰性 `maxTokens` 字段，易误读 | P2 |
| 旧预算字段为零/超阈值不影响调用 | 是 | 合成适配器 393k Token、旧字段=1/0 | **PASS** | 无 | — |
| 不因未知价格拒绝请求 | 是 | 源码无定价路径 + 合成 pricing 抛错仍成功 | **PASS** | 无 | — |
| dsh-cost-meter 失效仍可审议 | 是 | 源码零引用 + 测试 | **PASS** | 无 | — |
| Bridge 只做工具发现/提醒/传递 | 是 | 源码 + 隔离原生 DSH 5 类 Agent | **PASS** | 外部 Codex 运行时不在覆盖内 | P2 |
| 删除关键词捕获/回合末补审/自动 critical 升级 | 是 | 源码无相关 Hook/调用；普通文本结束不触发工具 | **PASS** | 无 | — |
| Agent 主动调用可靠完成三模型审议 | 是 | 隔离原生 DSH + 真实 MiMo/GLM/Qwen | **PASS WITH LIMITATIONS** | Provider 过滤/超时/全部失败等真实技术失败 | P1 |
| 单模型失败保留其余两台意见、不伪造否决 | 是 | 合成 content_filter 场景 | **PASS** | 无 | — |
| 不完整审议明确标记 INCOMPLETE | 是 | 合成 + 源码 | **PASS** | 无 | — |
| 自由更换模型仍能识别真实失败原因 | 是 | MiMo 历史事件形状测试 + 真实 MiMo 成功 | **PASS WITH LIMITATIONS** | 任意模型不保证兼容；兼容检测单样本 | P2 |
| 交叉质询保留首轮、有界、可追踪 | 是 | 隔离 DSH 3+3+3 + 源码 | **PASS WITH LIMITATIONS** | 需要结构化 claims，真实模型常缺失 | **P1** |
| 第四综合器无第四票、不改三票、失败不破坏 | 是 | 隔离 DSH 综合完成 + 引用校验 | **PASS** | 无 | — |
| 公开主张与证据来源 ID 不混淆 | 是 | 源码分离校验 + 历史回归 | **PASS** | 无 | — |
| Gateway/Auto review/原生审批不被替代 | 是 | 19 项 Gateway 共存测试 + 源码 | **PASS** | 生产 `toolGate:false`，当前为被动模式 | — |
| 六组件运行期独立、可停用 | 是 | 测试循环启停 2 次 + 隔离浏览器 5 组件 | **PASS WITH LIMITATIONS** | 非独立 DSH bundle；升级钻取见 §9 | P2 |
| 独立升级 Synthesis 不重装 Core | 是 | 是（修正版钻取：替换/回滚后 Core inode/hash 不变） | **PASS** | 随发布工具本身过期，需修复 | P2 |
| 单一 MAGI 设置入口 + 五标签 | 是 | 隔离真实浏览器：1 个设置入口、5 标签 | **PASS** | 生产浏览器本轮未复跑 | P2 |
| 不再展示 Token/金额预算 | 是 | 隔离浏览器：0 个预算输入 | **PASS** | 无 | — |
| 端末固定日语 / 详情跟随语言 | 部分 | 源码 + 隔离英文环境 | **PASS WITH LIMITATIONS** | 英文 UI 下端末标签英文 | P2 |
| 历史/人格/路由/账本保留 | 是 | 生产账本 33 行、22 份审议、23 检查点 | **PASS** | 生产设置 revision 审计期间被宿主重写一次 | P2 |

---

## 3. Token / 费用限制清除验证（第一项，最高优先级）

### 3.1 源码事实

- `lib/model-json.js:44-56`：`CallGuard` 注释明确“Bounds recursive phases and retries, never Token usage or money”，构造只接受 `maxCalls / maxCallsPerRound / timeoutMs`，**不存在** Token 估算、预留、价格查询或费用阻断。`observe()` 只记录观测用量并返回 `null`。
- `lib/model-json.js:57-58`、`lib/usage-budget.js`、`lib/component-sdk.js:5`：`TaskBudget`/`UsageBudget` 仅为源码兼容再导出，不改变执行。
- `lib/usage-statistics.js:1,13,20,26-41`：历史计数器只做诊断；`reserve` 字段注释为“legacy counter name; counts attempted streams, never reserves resources”；统计写入失败只标记 `accountingDegraded`，不阻断流。
- `lib/routes.js:19`：`maxTokens` 仅被接受用于读取，**不转发为 MAGI 输出上限**。
- `lib/settings31.js:91-94`、`lib/settings32.js:25-26`：保存/快照时主动删除 `maxTokens`、`maxCost`、`callTokenLimit`。
- `lib/policy.js:25-26`：`maxTokensPerTask / maxAutoReviewsPerTask / maxVotesPerTask / reviewPlans / automation` 被 `currentPolicy()` 过滤，永不参与判定。
- `lib/eval-runner.js:26`、`lib/eval32.js:44`：评测预算同样删除 Token/金额字段；保留的 `maxCases/maxCalls/concurrency/timeoutMs` 属于测试框架上限，按任务允许。
- `lib/vote.js:122-134`：旧调用方传入的 `deliberationBudget` 只能**缩小**调用/超时保护，`maxTokens/maxCost` 被接受但忽略。
- 全仓库检索 `maxTokensPerTask`：仅 `lib/policy.js` 的兼容名单与测试使用，**无执行点**。

### 3.2 独立复验（不依赖项目自带测试）

用合成模型流（隔离脚本 `/tmp/magi-audit/probe.mjs`，非项目测试）构造超过旧 120,000 Token 阈值的场景：

- 每单元报告 131,000 Token，三单元合计 **393,000 Token**，上下文为 20,000 次重复中文科研材料。
- 结果：`calls=3`（三位单元全部发起请求）、`tally 3:0`、`coreStatus=complete`、结果中无 `budget` 错误/标志。
- 同时注入 `deliberationBudget:{maxTokens:1,maxCost:0}` 与历史零额度字段：仍完成三票。
- 未出现 `120000/2` 切分；不依赖任何 Token 预估公式；统计失效不阻断。

项目自带 `test/usage-budget.test.mjs`、`test/core-isolation.test.mjs`（pricing 抛错仍成功）、`test/v3-review.test.mjs`（`maxTokensPerTask=1` 仍成功）、`test/max-tokens33.test.mjs`（`maxTokens:2000` 不进入 `options`）也独立复跑通过，但我以上述自建探针为主要证据。

### 3.3 生产配置事实

生产 `policy.json` 仍存有历史字段 `maxTokensPerTask: 120000`；生产 `cordis.patch.yml` 的 `magi-core.config` 仍写有 `maxTokens: 2000`；`settings.json` 的 CASPER 路由仍有 `maxTokens: 6144`。三者均被上述代码路径过滤/忽略，**不影响实际调用**；真实三模型调用返回的输入/输出 Token 正常，未受 2000 限制。这属于配置卫生问题（P2），不是有效限制。

### 3.4 判定

**PASS**。MAGI 自身不再存在任何有效的任务/日/月 Token 或金额预算。允许保留的只有：DSH/Provider 的上下文与输出能力、速率/账户额度、超时，以及 `maxCalls(1..9)`、`maxRounds(0..1)`、`maxCallsPerRound(1..3)` 这类**防无限循环的有界调用/重试上限**（用户明确允许）。

---

## 4. Agent Bridge 简化验证（第二项）

### 4.1 源码事实

`components/bridge/agent-bridge.js:1-15` 全文仅：注册一个 `systemPrompt.section`（`magi:agent-reminder`），文本为简洁使用提醒；`status()` 明确声明 `automaticReview:false, turnStopping:false, toolPreExecute:false, externalAgents:false, executionAuthorized:false`。没有关键词识别、候选捕获、回合末补审、自动 critical、自动次数切分、执行授权或工具前置拦截。`lib/agent-bridge.js` 只是再导出。

提醒文本本身满足要求：普通任务无需调用；重要科研/复杂代码/重大运维/人生决策建议调用；用户明确要求时直接调用原生工具；只凭真实结果报告，不得虚称已审议；失败如实说明。

### 4.2 隔离真实 DSH 验证

用正式生产归档（`/home/ritacuk/.dsh/packages/magi/1.0.0-bd9e51e`）在一次性 `DSH_HOME` 中启动真实 DSH 0.2.1-rc.3，通过确定性原生 Agent 驱动器调用：

- `magi_vote`、`magi_review_proposal` 均**可见**；
- 5 类上下文（主 Agent vote、主 Agent proposal、普通任务、进程内子 Agent、Agent Team）的提醒注入次数均为 **1**（`reminderCount===1`），无重复注入；
- 普通任务模式 `toolResult===null`，**没有**因 Bridge 自己的候选判断产生付费审议；
- 结果：`{"passed":true,"liveProviders":false,"checks":7}`（`release-artifacts/magi100-acceptance/isolated-native/result.json`）。

### 4.3 旧机制残留

- 关键词/候选/自动升级：仅 `lib/criticality.js` 注释与逻辑，明确“keyword classification never upgrades a request”；无调用点。
- `reviewPlans/automation/maxAutoReviewsPerTask/maxVotesPerTask`：只存在于 `lib/policy.js` 的兼容名单，`currentPolicy()` 过滤，`validatePolicy` 仅接受不执行。
- Bridge 关闭不影响 Core：Bridge 仅注册提示词；Core 工具在 `index.js:117-206` 独立注册。
- 旧强制 Bridge 策略已从 1.0.0 删除（这一点反而使一份旧隔离脚本失败，见 §12）。

### 4.4 判定

**PASS**（外部 Codex/独立运行时不在覆盖范围，属文档已声明的限制）。

---

## 5. 原生 Agent 工具调用可靠性（第三项）

### 5.1 隔离真实 DSH + 真实 Provider

- 隔离原生 DSH（正式归档）：
  - `magi_vote` → `isError:false`，3 条 `opinions`，`criticality:"normal"`，`deliberationComplete:true`；
  - `magi_review_proposal` → `isError:false`，3 票，`nextAction:"PRESENT_TO_USER"`；
  - 调用链：Agent → 原生工具 → Core → 三模型 → 结构化结果 → Agent，全部经真实宿主 ToolRuntime，`toolResult.value` 通过 lossless JSON 边界。
- 真实 Provider（本轮独立发起的**一次**最小三票，3 次模型调用，非压力测试）：
  - MELCHIOR-1 `xiaomi/mimo-v2.6-pro`：1 次尝试成功；
  - BALTHASAR-2 `zai/glm-5.3-flash`（reasoningEffort=high）：1 次尝试成功；
  - CASPER-3 `aliyun-bailian-payg/qwen3.8-flash`：1 次尝试成功；
  - 三条路由独立、`criticality:"normal"`、`executionAuthorized:false`、`stopReason:"independent-complete"`，无预算拒绝。
  - 证据：`release-artifacts/magi100-acceptance/live-min/result.json`。

### 5.2 失败语义（合成适配器，自建探针）

- 一个单元被 `content_filter`：另外两台有效意见保留；判决 `INCOMPLETE`；失败单元 `stance:null`，**不是反对票**；`errorKey:"error.contentFiltered"`，消息不含“JSON”。
- critical 2:1：判决 `VETO`，真实票数保留。
- 三台全失败：抛错且不造判决（`lib/vote.js:218-229`）。
- 同一 `voteId` 幂等：成功单元不重投（`lib/vote.js:112` 复用 `previous` 非 error 单元）；失败单元恢复有界（`result.unitRetries>=1` 拒绝）。
- 工具返回使用 `lib/tool-json.js` 的严格 lossless JSON 边界；NaN/Infinity/稀疏数组/访问器/非普通对象会被拒绝，不会伪造数据。

### 5.3 无法避免的失败条件（如实说明）

1. Provider 内容过滤、上下文窗口、输出上限、账户额度、速率限制、网络断流、超时；
2. 三台全部失败（无结果，直接报错）；
3. 显式指定但不存在/不可读/过期/场景不匹配的证据包（fail closed，不悄悄替换）；
4. 隐私预检命中密钥/凭据/身份信息（发模型前拒绝）；
5. 用户显式设置的 `maxCalls`/`maxRounds`/`timeoutMs` 有界保护被耗尽；
6. 模型未按契约返回可解析的 `stance/reason`（一次修复后仍失败则记失败，不伪造）。

### 5.4 判定

**PASS WITH LIMITATIONS**。核心使用要求“只要 Agent 主动调用，MAGI 就能可靠完成三贤人审议”在真实宿主 + 真实三模型上成立；上述 1–6 是真实技术/输入条件，不是 MAGI 人为预算。

---

## 6. 多 Provider 兼容性（第四项）

- 历史 BUG（MiMo `content_filter` 被报成“返回值不是 JSON 对象”）：已修复。
  - `lib/model-output.js:9-26`：先判定终止原因，再解析文本；`content_filter`、`max_tokens`、`timeout`、`cancelled`、`invalid_structure`、`provider_error` 严格区分。
  - `lib/model-output.js:69-74`：取“最早的过滤/错误终止事件”，后到的 `stop` 不能抹掉过滤。
  - `test/model-adapter34.test.mjs:56-61` 精确复现 MiMo 形状（578 reasoning + 173 text + 两次 finish）得到 `CONTENT_FILTERED`，且消息不含“JSON”。
  - 本轮真实 MiMo 调用成功结构化输出（未触发过滤）。
- DeepSeek / GLM / Qwen：GLM、Qwen 在本轮真实调用成功；DeepSeek 作为综合器配置存在，本轮未单独发起真实综合调用（见 §7 的隔离 stub 综合）。
- `max-tokens`：只允许一次有界重试，且必须保留原立场；残缺 JSON 绝不解析为有效票（`test/max-tokens33.test.mjs`）。
- 超时/断流/取消：分别归类，不伪装为反对票。
- 混合 reasoning + text、重复 finish、usage 缺失：`readModelOutput` 用快照而非累加 usage，缺 usage 保持 `null`（未知），不变成 0。
- 私有参数不支持：`checkRoute` 在发送前校验 `reasoningEffort`，不支持则 `UNSUPPORTED_CAPABILITY`，不盲发。
- 兼容性检测过期：`lib/model-compatibility.js:7,16` 使用 7 天 TTL + `generation` + 适配器版本 + 配置 revision；路由/配置变化会判 `stale`。
- 路由切换后旧结果复用：`voteId` 绑定 `requestHash`（含输入与会话），不同请求复用同一 `voteId` 返回 409；模型路由在每次投票重新解析，不复用旧人格/旧模型。

**判定：PASS WITH LIMITATIONS**。任意模型不保证兼容；兼容性检测是单单元、单样本、显式触发，不覆盖全部人格与全部故障。

---

## 7. 交叉质询与第四综合器（第五项）

### 7.1 交叉质询

源码事实（`lib/deliberation.js`）：

- 首轮 3 票先完成并冻结；质询阶段失败不会重投首轮；
- `selective_critique` 仅在存在“可检验证据 + 实质分歧”时触发；缺少结构化主张时明确 `insufficient-structured-claims`；
- 质询/复判均有界：`maxRounds 0..1`、`maxCallsPerRound 1..3`、`maxCalls 1..9`；
- 质询失败 → `critique-incomplete`，保留首轮；复判失败 → 保留首轮并标 `retainedAfterRevisionFailure`；
- 改票必须给 `changeKind` 与依据；`basisClaimIds` 只能取公开主张 ID，`basisSourceIds` 只能取证据包 `sourceId`，**分别校验**，杜绝“公开主张/证据来源 ID 混淆”；
- 未完成时 `verdict:INCOMPLETE`、`authorizationEligible:false`。

隔离真实 DSH 实测：显式 `full_critique` 完成 `initial/critique/revision` 各 3 次，`stopReason:"bounded-review-complete"`，`deliberationComplete:true`，`executionAuthorized:false`（`isolated-native/result.json` 的 critique 检查）。

**重要限制（P1）**：生产 `preferences32.json` 为 `deliberation.enabled=true`、`defaultProtocol=selective_critique`。当任一初始单元没有返回可比较的 `claims` 数组时，整个增强会直接停在 `insufficient-structured-claims`，结果是 `complete:false / INCOMPLETE`，不产生任何质询或复判。我用合成适配器（合法 stance、无 claims）确定复现：

```json
{"complete":false,"stopReason":"insufficient-structured-claims",
 "verdict":"INCOMPLETE","authorizationEligible":false}
```

这不是伪造完成，而是 fail closed；但默认配置下真实模型漏交结构主张时，用户会看到“未完成”，增强功能价值不稳定。项目自己的测试报告也记录了同类现象。

### 7.2 第四综合器

- `on_demand` 只在显式请求时调用；`automatic` 需用户在设置中显式开启（`lib/vote.js:63-78`）。
- 不产生第四票、不改三票：综合报告单独存储；失败只把 `enhancements.synthesis` 标为 `degraded`，不改 `opinions/verdict/tally`。
- 证据引用：`components/synthesis/deliberator.js:39` 要求 `sourceId` 必须存在于冻结证据包，`claimId` 必须属于该 `sourceId`；无证据包时 `evidenceReferences` 必须为空数组；公开主张 ID、提案、文件名不能当证据来源。
- 独立组件停用后 Core 正常：`lib/vote.js:67` 早返回；组件恢复后可再次使用。
- 无 Token/费用预算：综合器 `CallGuard` 仅 `maxCalls:1`、超时；无价格/Token 门槛。

隔离真实 DSH 实测：综合器 `status:completed`、`canonical.positions.length===3`、`logicalCalls:1`、`cost:null`、`limits` 仅调用数与超时。

**判定：PASS WITH LIMITATIONS**（限制主要是 §7.1 的结构化主张依赖）。

---

## 8. 权限、Gateway 与 Auto review（第六项）

- DSH 原生 workspace-write/Auto review 独立工作：`lib/gateway.js:132-138` 只有当前会话 `permissionPresets.current(session)==='auto'` 才走 `preDelegated`，且 `preDelegated` **不调用三模型**，只做硬检查；因此 Auto 模式下**没有**重复的逐工具三模型审查。
- Gateway 关闭（`toolGate:false`）不影响 Agent 正常使用：`pre()` 直接 `next()`；MAGI 工具仍可用。
- Gateway 开启（enforce）保持硬策略：P0 只读放行、P2 需一致票 + 备份 + 预授权或人工审批、P3 每次人工、P4 原生拒绝不可覆盖（`lib/gateway.js:112-227`）。
- MAGI 方案赞成不代替 DSH 审批：`proof.humanApproved` 或 `preapproved` 才可能放行；`guard()` 校验会话/参数/环境/策略哈希/一次性消费。
- 不完整审议不授予执行权限：`lib/gateway.js:197-198` 遇 `unsaved`/`deliberationComplete===false`/`authorizationEligible===false`/任一单元异常即 `fail closed`。
- 原生审批拒绝不可被覆盖：`outcome!=='allowed-once'` 即失败。
- 强制安全检查失败不放行：策略不可读、审计不可用、环境无法复核均拒绝。
- Bridge 关闭不影响 Gateway；Gateway 关闭不影响手动三模型表决；代码审查组件关闭不影响普通表决。
- 隔离测试：`test/v3-gateway.test.mjs` 19 项（含 Auto 只审一次、原生最终 guard、opaque/敏感路径拒绝、TOCTOU、nonce/会话 replay）随 324 项回归全部通过；`test/components34.test.mjs:17` 覆盖 Bridge 缺失时 Gateway 独立强制。

**生产现状**：`policy.json` 为 `toolGate:false, gateMode:"audit"`，即当前 Gateway 处于关闭/被动模式，未修改。本轮未改变任何权限 preset、Policy 或白名单。

**判定：PASS**。

---

## 9. 六组件独立性（第七项）

### 9.1 运行期独立性（已验证）

- 六包：`core / ui / agent-bridge / synthesis / code-review / suite`，均 `1.0.0`；Suite 是纯组合（`components/suite/index.js` 的 `apply(){}`），依赖五个组件。
- 组件之间**没有**相互静态导入；可选组件只导入 Core 的公共 SDK（`dsh-plugin-magi-core/sdk`）。
- 每个组件通过 `assertComponentCompatibility` + `core.registerComponent(manifest, services)` 注册，重复注册抛 `COMPONENT_DUPLICATE`；未知服务缺失时 Proxy 抛 `COMPONENT_UNAVAILABLE`，不伪造成功（`lib/component-registry.js:3-30`、`lib/optional-capabilities.js:24-34`）。
- 隔离测试 `test/components34.test.mjs`：Core 在**无 webServer/UI/Bridge** 时可原生表决；组件连续注册/注销两轮无重复；不兼容版本拒绝；Bridge 缺失不影响 Core。
- 隔离真实浏览器：`components=5`，停用/启用循环在 3.4 时代脚本的前半段通过。

### 9.2 停用矩阵（代码 + 测试）

| 操作 | 预期 | 证据 | 结果 |
|---|---|---|---|
| 停用 Bridge | 手动表决继续 | Bridge 仅提示词；`components34`；隔离 DSH | PASS |
| 停用 Synthesis | 三贤人正常 | `lib/vote.js:67` 早返回 | PASS |
| 停用 Code Review | 普通审议继续 | 仅注册两工具；`components34` | PASS |
| 停用 UI | 核心工具可调 | UI 仅路由；`core-entry` 最小注入 | PASS |
| EvidenceBroker 失效 | 无证据表决继续 | `optionalService` + `lib/vote.js:122-129` | PASS |
| cost-meter 失效 | 所有审议继续 | 全仓库零引用 | PASS |
| Core 不可用 | 依赖组件明确报错 | `inject magiCore` + 503 Proxy | PASS（运行期未单独演练） |
| 多次启停 | 无重复工具/Hook | 两轮启停测试 | PASS |

### 9.3 独立升级 / 回滚（本轮实测）

- 设计上可行：组件是独立包，peer 依赖 Core `>=1.0.0 <2.0.0`，`assertComponentCompatibility` 按 `coreApi=1` 与 `coreLine='1.0'` 校验。
- 项目自带 `tools/test-components-runtime.mjs` 在 1.0.0 上**无法复现该声明**：它在第 185 行仍断言 3.4 时代的“Bridge 卸载后受保护工具被强制拒绝”行为，而 1.0.0 已按用户要求删除该强制机制，因此脚本在到达“独立升级/回滚”段之前就失败。这是**过期测试**，不是 1.0.0 回归（详见 §12）。
- 我移除该过期断言后单独运行（`release-artifacts/magi100-acceptance/components-upgrade.mjs`）：
  - **启停生命周期段通过**：synthesis / agent-bridge / code-review 各连续停用-启用 2 轮（共 6 轮），`components` 始终为 5，`codeTool` 随 code-review 正确出现/消失，历史记录 12 条保持不变。证据：`components-upgrade/lifecycle.json`、`suite-components.png`。
  - **独立升级/回滚段通过（修正版）**：该工具还有第二个过期假设——`meta.version + '.component-test.1'` 对稳定版 `1.0.0` 会生成非法 semver `1.0.0.component-test.1`，pnpm 报 `ERR_PNPM_BAD_PACKAGE_JSON`。我改为合法版本 `1.0.1-audit.1` 后重跑：code-review 独立升级、synthesis 独立升级并回滚到 1.0.0、不兼容组件（coreApi=99）被拒绝，全部通过；每次替换后 **Core 的 `package.json` inode 与 SHA256 完全不变**，历史记录 13→17 保留。产物：`components-upgrade/package-updates.json`、`result.json`。
  - 因此“独立升级 Synthesis 不需要重装 Core”为 **PASS**（修正版钻取），但**随发布脚本本身**在 1.0.0 上仍是坏的（过期断言 + 非法 semver），这是工具维护问题（P2-11），不是组件能力缺失。

### 9.4 判定

**PASS WITH LIMITATIONS**：运行期独立性与停用矩阵成立；但五个组件不是独立 DSH Bundle（只有 Suite 声明 `dsh.bundle.patch`，其余包的 `cordis.patch.yml` 未被引用），因此“单独作为 Bundle 安装/激活”不受支持，只能通过 Suite 的 patch 或手工 patch 行；独立升级/回滚已由修正版钻取验证（Core 未重装）。另有潜在风险：若把旧单体根包 `dsh-plugin-magi` 叠加在 Suite 之后，会重复注册 `magi_vote` 等工具（DSH 会 fail-loud）；生产当前没有该包，安全。

---

## 10. UI 使用要求符合性（第八项）

### 10.1 隔离真实浏览器实测（Chromium headless + 一次性 DSH）

| 要求 | 实测 | 结果 |
|---|---|---|
| 主插件名称显示 MAGI | 面板 `aria-label=MAGI`、`data-magi-client-version=1.0.0` | PASS |
| 只有一个 MAGI 设置入口 | 设置左栏含 MAGI 的按钮数 = **1** | PASS |
| 内部五个标签 | `Common / Models / Personas / Automation / Appearance` = **5** | PASS |
| 不展示 Token/金额预算 | 五个标签内匹配 Token/预算/费用 的输入 = **0**，面板文本命中 = `false` | PASS |
| 三个单元名称/组件中文名 | `components.name.*` 五组件中英日名称齐全 | PASS（代码） |
| 不再声称重要任务必定自动审议 | `automation.integrationHelp` 明确“Agent decides whether to call” | PASS（代码） |
| 自动保存 | 设置页无保存按钮，改动自动提交 | PASS（代码） |
| Client 源码提交 | `data-magi-client-source=bd9e51e…` | PASS |
| MAGI JS 异常 | 0 | PASS |

### 10.2 未完全满足项

- **“端末仍固定使用日语”**：在 `zh-CN/ja` 下，端末词（提訴/決議/承認/拒否/待機）确实是日语汉字；但在英文 UI 下，端末标签跟随英文（`verdict.APPROVE: "Approve"`、`main.proposal: "PROPOSAL"`、`main.standby: "── STANDBY ──"`）。隔离英文环境实测端末显示英文。若“固定日语”要求绝对成立，这是**部分未满足**（P2，生产语言为 `zh-CN`，实际显示仍为日语词）。
- 字体隔离：`@font-face` 与选择器均限定在 `.magi-panel`/`.magi-termin*`，代码层面不污染 DSH；但本轮**未**在浏览器中对 DSH 其他界面的 computed font 做逐项断言（NOT VERIFIED）。
- **未做生产 3080 的真实浏览器复跑**：生产 API 需要宿主认证，本轮未使用生产登录令牌，以免触碰生产会话；隔离浏览器已覆盖结构性 UI 要求。

### 10.3 判定

**PASS WITH LIMITATIONS**。

---

## 11. 历史、配置与数据完整性（第十二项）

- 生产账本 `/home/ritacuk/.magi/ledger.jsonl`：33 行，最后一条 `magi-release-1-0-bd9e51e`，`APPROVE`、`normal`、3:0；记录中**没有**任何 `maxTokensPerTask/reservedTokens/dailyMax/monthlyMax` 字段；`INCOMPLETE` 历史记录 10 条按原样保留。
- 恢复检查点：23 个。
- 生产审议轨迹 `v32/deliberations.json`：22 条；综合报告 `v33/syntheses.json` 存在。
- 人格文件 6 份、路由清单、`policy.json` 原字节未改动；本轮未写生产配置。
- 审计期间观察：生产 `preferences31.json` 在 12:17:40 被**运行中的宿主**从 revision 71 重写为 72（文件 1920→1918 字节），内容仍为用户既有配置（zh-CN、source-serif、deepseek-flash 综合器）。本轮审计未向生产路径发起任何写操作（未用生产 token、未调用生产写 API、未改文件）；这是宿主自身的一次文档重写，未造成可见配置变化。记录在此以便追溯。
- `business-usage.json` 中 `reservedTokens` 是历史兼容字段，新调用只增加 `observedTokens`；`snapshot()` 仍返回旧 `reservedTokens`，可能让诊断界面看到陈旧值（P2，诊断性）。

**判定：PASS（数据完整性）**，附上述观察。

---

## 12. 新发现缺陷与最小复现

### P0（必须修复，影响核心表决或安全）

**无。**

### P1（影响重要增强功能或组件可靠性）

**P1-1 默认选择性质询在缺少结构化 claims 时必然未完成**

- 现象：生产 `deliberation.enabled=true`、`defaultProtocol=selective_critique`。任一初始单元未返回 `claims` 数组时，增强直接停止，结果 `INCOMPLETE`，不产生质询/复判。
- 根因：`lib/deliberation.js:80-82` 的 `insufficient-structured-claims` 早返回；`includeClaims` 依赖模型遵守扩展契约。
- 最小复现（确定性，无真实模型）：
  ```js
  // 初始三票为合法 stance 但不含 claims
  const out = await engine.run({ protocol:'selective_critique', initialVotes, ... })
  // => { complete:false, stopReason:'insufficient-structured-claims',
  //      verdict:'INCOMPLETE', authorizationEligible:false }
  ```
  本报告作者用 `/tmp/magi-audit/critique-probe.mjs` 独立复现。
- 影响：不是核心三票失败（三票仍在），而是默认增强经常“白开”；用户会看到“质询未完成”。
- 建议（不在本轮实施）：默认协议改为 `independent`，或在 claims 缺失时降级为“无质询但仍完整”，或在 UI 明确提示该增强依赖模型契约。

### P2（非阻断的体验、诊断或维护问题）

1. **惰性预算字段仍在发布配置中**：`components/core/cordis.patch.yml`、`components/suite/cordis.patch.yml`、生产 `cordis.patch.yml` 写有 `maxTokens:2000`；生产 `settings.json` CASPER 路由有 `maxTokens:6144`；`policy.json` 有 `maxTokensPerTask:120000`。代码证明全部无效，但与“已移除”的叙述不一致，易误导用户/审计。
2. **端末非绝对日语**：英文 UI 下端末标签英文（见 §10.2）。
3. **Release 元数据 `target_commitish=magi3-local`**：该分支不含发布提交；有效绑定靠附注标签。建议记录为 SHA。
4. **发布提交不在 `origin/main`/默认分支**：只在 `release/magi-1.0.0` 与 tag 上。
5. **组件清单缺少 `repository`/`private`**：不利于溯源与误发布防护。
6. **OFL 路径悬空**：五个非 UI 包引用未随包的 `assets/fonts/OFL.txt`。
7. **Client 槽位 disposer 未显式持有**：`lib/client.js:3223-3242` 的 `safeRegister` 丢弃 `ctx.slots.inject` 返回的 disposer；生产已禁用 client HMR，风险低，但客户端插件重载时可能重复注册槽位（未验证）。
8. **旧单体根包叠加风险**：把 `dsh-plugin-magi` 叠加到 Suite 之后会重复注册工具（fail-loud）；生产当前无该包。
9. **陈旧开发脚本**：`tools/test-core-runtime.mjs` 默认寻找 `dist/dsh-plugin-magi-1.0.0.tgz`（不存在，只有 3.4.0-alpha.1）；`tools/core-fault-fixture.mjs` 对已不存在的 `UsageBudget.settle` 注入故障，`mode='usage'` 实际无效果。`npm run test:core:web` 在 1.0.0 上不可用；用量故障的真实覆盖在 `test/usage-budget.test.mjs`。
10. **诊断计数陈旧**：`business-usage.json` 的 `reservedTokens` 不再更新但仍在 `snapshot()` 中返回。
11. **随发布的组件升级验证脚本过期**：`tools/test-components-runtime.mjs:185` 仍断言 3.4 的强制 Bridge 策略（1.0.0 已删除），且在稳定版基线上构造非法 semver `1.0.0.component-test.1`（`ERR_PNPM_BAD_PACKAGE_JSON`）。修正这两点后，独立升级/回滚钻取 12 项全过（Core inode/hash 不变）。功能本身已 PASS，本项仅指随发布脚本。

---

## 13. 已验证与未验证的能力

### 已独立验证（本轮）

- 324/324 单元/集成测试（`node --test test/*.test.mjs`，独立复跑，非引用旧结果）。
- 393,000 Token 合成长输入三票（自建探针）。
- content_filter 部分失败保留两台意见、INCOMPLETE、不伪造否决（自建探针）。
- critical 2:1 → VETO（自建探针）。
- 三条独立路由 + 三套人格哈希（自建探针）。
- 隔离真实 DSH：原生 `magi_vote` / `magi_review_proposal` 成功、提醒唯一、子 Agent/Team 可见（正式归档）。
- 真实 Provider 一次三票：MiMo / GLM / Qwen 全部成功（3 次调用）。
- 隔离真实浏览器：单一 MAGI 设置入口、五标签、零预算控件、零 MAGI 异常、Client 提交正确。
- 生产归档 SHA256 == BUILD.json == GitHub 附件；生产代码 == 源码。
- 生产账本/轨迹/检查点/人格/路由/策略字节保留。
- 隔离 DSH 组件独立升级/回滚（code-review、synthesis）+ 不兼容组件拒绝，Core inode/hash 不变、历史保留。

### 未验证 / 证据不足

- 生产 3080 的**本轮真实浏览器复跑**（未使用生产登录令牌）。
- 生产环境中直接替换组件包的升级/回滚（本轮在隔离 DSH 中验证；生产本身未改动）。
- 真实 DeepSeek 综合器调用（本轮只做了隔离 stub 综合；生产综合器配置为 deepseek-flash）。
- 外部 Codex/独立运行时的工具与提示词覆盖（文档已声明不保证）。
- 任意第三方模型/Provider 的兼容性（只验证了 MiMo/GLM/Qwen + 合成故障矩阵）。
- 字体对 DSH 其他界面的逐项 computed-style 断言。
- 客户端插件重载后的槽位重复注册。
- 生产 Policy/Gateway 的 enforce 模式端到端演练（生产当前为 audit/off，未改动）。

---

## 14. 五个明确回答

**问题一：MAGI 是否彻底不再限制 Token 与费用？**

**是。** 源码中不存在任何有效的 MAGI 任务/日/月 Token 或金额预算；`CallGuard` 只限制调用次数/重试/超时；`maxTokens` 不再转发；旧字段只读且被过滤。自建探针在 393,000 Token 下三票完成，无预算错误；真实三模型调用正常。唯一残留是发布/生产配置里仍有**惰性**的 `maxTokens:2000/6144/120000` 字段（P2，已证明不生效）。

**问题二：Agent 只要主动调用 MAGI，是否可靠获得三贤人有效审议？有哪些无法避免的失败条件？**

**在真实宿主 + 真实三模型上可以。** 隔离 DSH 原生工具调用与真实 MiMo/GLM/Qwen 三票均成功，失败单元保留、未完成如实标记。无法避免的失败条件：Provider 内容过滤/上下文/输出上限/额度/速率/网络/超时；三台全失败；显式证据包不可用；隐私预检命中；用户设置的有界调用/超时耗尽；模型两次都不遵守输出契约。

**问题三：Agent Bridge 是否真正简化，是否还会在用户不要求时自行强制审议或重复调用？**

**已真正简化。** Bridge 只注册一个提示词 section，无关键词/候选/回合末补审/自动 critical/自动次数切分/执行授权；隔离 DSH 五类上下文提醒各 1 次、普通任务不产生工具结果；旧策略字段被过滤。不会再自行强制或重复付费审议。

**问题四：三贤人核心、交叉质询、第四综合器和可选组件是否真正独立？**

**运行期独立成立，打包独立性有限。** 停用 Bridge/Synthesis/Code Review/UI/EvidenceBroker/cost-meter 均不影响 Core；重复启停无重复注册；Core 缺失时组件明确 503。但只有 Suite 是 DSH Bundle，五个组件不能单独作为 Bundle 激活；独立升级/回滚已在隔离 DSH 中验证通过（修正版钻取，Core 未重装、历史保留），随发布脚本本身过期属 P2-11。

**问题五：现在的 MAGI 1.0.0 是否达到用户要求，可以作为长期日常使用的稳定版本？**

**核心要求已达到，可以继续日常使用；但暂不建议把它标记为“长期稳定里程碑版”。** 无 P0，Token/费用限制确已清除，Agent 调用可靠，权限边界清晰。需要先处理：默认选择性质询的结构化主张依赖（P1-1），以及发布元数据、惰性预算字段、端末语言、过期验证脚本等 P2。完成这些后，再宣称长期稳定更稳妥。

---

## 15. 建议

- **继续使用 1.0.0**：可以。核心表决、权限、历史、真实三模型均正常。
- **是否暂缓作为长期稳定发布版本**：**建议暂缓“长期稳定”标签**，而不是停止使用。先修复 P1-1 与 P2-1/P2-3/P2-4/P2-11，再打长期稳定标记。
- 不建议为了“看起来通过”而放宽任何校验或自动换模型绕过 Provider 过滤；本轮未这样做。

---

## 附录 A：本轮证据文件

- `release-artifacts/magi100-acceptance/isolated-native/result.json`：隔离真实 DSH 原生 Agent 7 项检查。
- `release-artifacts/magi100-acceptance/live-min/result.json`：真实 MiMo/GLM/Qwen 一次三票。
- `release-artifacts/magi100-acceptance/components-upgrade/result.json`：修正版组件独立升级/回滚钻取 12 项检查（Core inode/hash 不变、历史保留）。
- `release-artifacts/magi100-acceptance/components-upgrade/package-updates.json`：5 次包替换的 Core 指纹与历史计数。
- `release-artifacts/magi100-acceptance/probes/budget-and-failure-probe.mjs`：自建预算/失败/critical/路由探针。
- `release-artifacts/magi100-acceptance/probes/critique-incomplete-probe.mjs`：默认选择性质询未完成的确定性复现。
- `release-artifacts/magi100-acceptance/probes/isolated-browser-check.mjs`：隔离真实浏览器 UI 检查。
- 生产归档：`/home/ritacuk/.dsh/packages/magi/1.0.0-bd9e51e/`（SHA256 与 BUILD.json 一致）。

## 附录 B：关键源码位置

- 预算移除：`lib/model-json.js:44-58`、`lib/usage-statistics.js:1-44`、`lib/routes.js:19`、`lib/policy.js:25-26`、`lib/settings31.js:91-94`、`lib/settings32.js:25-26`。
- 失败语义：`lib/model-output.js:9-74`、`lib/errors.js:15-21`、`lib/vote-core.js:79-105`、`lib/vote.js:218-229`。
- 计票：`lib/tally.js:44-110`。
- 质询：`lib/deliberation.js:69-125`。
- 综合器：`components/synthesis/deliberator.js:29-39`。
- Bridge：`components/bridge/agent-bridge.js:1-15`。
- Gateway：`lib/gateway.js:112-296`。
- 组件注册：`lib/component-registry.js:20-32`、`lib/optional-capabilities.js:24-34`。
- UI：`lib/client.js:2223-2229`（五标签）、`lib/client.js:3213-3215`（单一设置入口）。

---

## 附录 C：组件升级/回滚复核结论

**运行环境**：一次性 `DSH_HOME`，正式生产归档 `/home/ritacuk/.dsh/packages/magi/1.0.0-bd9e51e`，DSH 0.2.1-rc.3，headless Chromium。

1. **启停独立性：通过。** `synthesis`、`agent-bridge`、`code-review` 各做 2 轮停用/启用；`state.components.length` 恒为 5，`codeTool` 正确切换，Core 未被替换，历史 12 条不变。产物：`release-artifacts/magi100-acceptance/components-upgrade/lifecycle.json`、`suite-components.png`。
2. **独立升级/回滚：通过（修正版钻取）。**
   - 随发布脚本 `tools/test-components-runtime.mjs` 在 1.0.0 上先因第 185 行的 3.4 时代断言失败；其变体版本构造 `1.0.0.component-test.1` 也不是合法 semver（`ERR_PNPM_BAD_PACKAGE_JSON`）。
   - 在审计副本中删除过期断言、改用合法版本 `1.0.1-audit.1` 后，12 项检查全部通过：code-review 独立升级、synthesis 独立升级并回滚到 1.0.0、不兼容组件（coreApi=99）被拒绝且 Core 仍可用、UI 回滚后 Core 原生工具仍可调用。
   - 每次替换后 Core `package.json` 的 **inode 与 SHA256 完全不变**（`coreStamp` 一致），历史记录从 13 增至 17 且未被清空；`externalModelCalls:0`、`browserErrors:[]`。
   - 产物：`components-upgrade/package-updates.json`、`result.json`、`lifecycle.json`、`suite-components.png`。
3. 结论：组件独立升级/回滚能力 **PASS**；随发布脚本本身在 1.0.0 上不可用是工具维护问题（P2-11），应修复但不否定该能力。
