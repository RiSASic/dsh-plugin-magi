> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 Agent Bridge 触发报告

阶段 B 基于真实 DSH 0.2.1-rc.3 的运行时和类型定义，不修改宿主。宿主 API 的关键语义：

* agent/pre-step：可拒绝一个拟进入步骤，但此时通常没有候选，不提前三票空议题。
* agent/turn-stopping：serial、可等待，审议结束后用 agent.steer 把真实结果送入下一步；宿主检查 inbox 后决定继续/关闭。
* tools/pre-execute：异步 waterfall，等待候选审议；调用 next 继续原生权限链。
* tools.guard：同步单调拒绝，防止其他 pre Hook 的 allow 覆盖强制审议前提。
* session/event 和 agent/assistant-stream 为提交后/通知事件，不能冒充提交前否决点。没有可靠的独立“计划形成”事件。

## 配置与覆盖

原 integrationEnabled/reviewPlans 仍由同一 PolicyStore 管理，automation 是同一策略的增量字段，不新增配置权威。旧 reviewPlans=true 映射为 rules（实际 Bridge 规则），false 保持关闭。新 UI 内部「自动化」提供关/建议/按规则自动/强制，单独的保护工具名单、科研/架构范围、调用上限；不改 Gateway 或权限 preset。

Level 0：普通聊天、解释、只读勘察，无重要任务规则，不自动发起表决。默认 read/read_image/glob/grep 跳过；保护工具配置优先于此排除。

Level 1：用户明确“用 MAGI 审议/表决”；或用户任务符合 research（科研/实验 + 重要候选/假说/方案等）、architecture（重大/关键架构、迁移、重构）规则，且最新已提交 assistant message 已形成具体候选（至少80字符，明确方案/步骤等）。suggest 对普通 critical_plan 只回注建议；显式用户要求仍执行。候选尚未形成时继续收集背景，不空投票。显式要求但无法触发时回注 INCOMPLETE 和原因。

Level 2：显式 protectedTools，或 required 模式所选任务范围中的非排除工具。必须已有有效候选；审议完整、持久化前提满足、critical APPROVE 才具备这一额外前提。不完整、否决、预算耗尽、策略故障或候选缺失均 deny；最终 guard 检查同一次工具执行身份上的准入记录。仅用已注册的内部工具定义身份豁免 MAGI 咨询，不能用 magi_ 名称前缀绕过；人格 export 不豁免。

触发原因 user_explicit / critical_plan / protected_action；未触发原因含 disabled / ordinary_task / read_only_excluded / candidate_not_formed / scope_excluded / suggested_review / candidate_cached / result_already_delivered / BRIDGE_BUDGET。agent_requested 表示主动提案工具的真实结果。Bridge在tools/result仅观察自己登记的原生工具，回查Core记录，核对session/turn、候选、策略及保存配置，再复用同一候选，不能仅凭工具返回的自报信息放行。旧候选/任务/策略不会取得准入。未知usage保守占满本任务Token额度，已知用量保留真实统计。

**纯文本边界：候选在关闭回合前接受审议，但其正文可能已经流式显示。此机制不保证显示前审议，不撤回已显示内容，不把纯文本输出当作受保护执行。** 未匹配词法规则的语义重要方案可能不触发；没有额外付费语义分类器。可显式要求 MAGI、主动调用工具，或登记保护工具。进程外 Codex/其他外部子 Agent 不承诺覆盖；其实际宿主工具调用如经过同一 ToolRuntime 才适用工具关口。

## 去重与预算

身份取宿主 session + turn/start，不信任 Agent 自报 taskId。摘要绑定归一化候选文本、审议范围、策略 SHA、模型设置 revision、人格场景 revision、当前 Bridge 生命周期及有效期。不同任务不能共用；空白变化复用，内容变化保守重审（词义等价的重写仍可能多一次）；同一候选的并发请求合并一个 Promise。结果反馈后的普通总结不重复审议，明确修订方案再次判断。配置、重启/重新装载使旧准入失效。

每任务最多沿用 maxAutoReviewsPerTask（0–2）。调用前持久预留份额，单轮 maxTokens 不超过策略总额/轮数及原审议预算，并通过 runner 的 TaskBudget 约束首轮、修复、质询；未知 usage 不释放预留。业务日/月硬约束仍有效。文件写失败不准强制执行，不伪称审议成功。

## Auto review 与生命周期

MAGI 不授予权限；不会设置任何用户会话 preset。Auto 下 Bridge 对方案最多一次三路审议；官方 Auto review 仍按其原机制逐动作处理。原 Gateway 的 Auto 共存逻辑、硬策略和 guard 保留。

dispose 取消运行中的请求并卸载自己的 turn-stopping/pre/guard，不能留下重复 Hook。Core 普通手动表决不依赖 Bridge。组件卸载时强制策略的失效保护在组件化阶段单独验证，不将卸载等同解除用户策略。

## 实测证据

`release-artifacts/magi34/B/regression.log`：阶段 B 当时322 项通过，最终增加精确MiMo和主动工具复用后329项（含10项 Bridge 决策/真实 ToolRuntime 测试）。`B-suite-browser/scenarios.json`：真实隔离 DSH、真实 Agent Loop、真实浏览器、确定性合成 Adapter，外部调用0；最终Suite增加主动工具场景，共11项：

|场景|MAGI 模型调用|工具体|
|---|---:|---|
|普通聊天|0|无|
|普通只读勘察（真实 bridge_read）|0|只读|
|显式 MAGI|3|无|
|主动提案工具 + 回合结束|3|没有额外再投3次|
|科研候选|3|无|
|重大架构候选|3|无|
|已形成候选的保护工具|3|执行1次，仍经原生链|
|无候选的保护工具|0|未执行|
|同进程子 Agent|3|无|
|官方 Agent Team + spawn provider|3|无|
|Auto 模式保护工具|3|官方 Auto review 另1次，工具执行1次|

B/settings-browser/result.json 验证单一设置入口、五个内部页签、中英日文及自动化界面，浏览器异常0。所有“真实宿主”中的模型输出均是合成测试；阶段 A 的真实 Provider 结果独立存档，不混用。
