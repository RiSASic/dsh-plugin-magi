window.__ModuleLoader__.load({
	id: "dsh-plugin-magi",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");
		const { useState, useEffect, useRef, useMemo, useCallback } = React;
		const h = React.createElement;
        // UI language follows DSH; prompt and stored evidence are never translated here.
        const MAGI_CLIENT_VERSION = '3.3.0-beta.1';
        let MAGI_UI_LANGUAGE = 'inherit';
        const MAGI_UI_LANGUAGE_LISTENERS = new Set();
        function acceptUiLanguage(value) {
            if (value === MAGI_UI_LANGUAGE) return;
            MAGI_UI_LANGUAGE = value;
            for (const listener of MAGI_UI_LANGUAGE_LISTENERS) listener();
        }
        const MAGI_LOCALES = {"zh-CN":{"settings.title":"MAGI 设置","models.units":"选择单元","group.basic":"基础","group.models":"模型与三贤人","group.personas":"人格库","group.agent":"Agent 联动与权限","group.evidence":"证据系统","group.evaluation":"评测","group.diagnostics":"费用与诊断","main.review":"审议记录","main.pending":"待决 / 审计","main.scene":"本次场景","main.inherit":"兼容 / 自动选择","main.authority":"模型意见 ≠ 执行授权 · 置信度不等于准确率","unknown":"未知","evidence.sources":"证据与来源","evidence.method":"核验方法","evidence.limitations":"局限","evidence.packetId":"证据包 ID","evidence.optional":"可选；留空使用传统模式","evidence.enabled":"启用 EvidenceBroker","evidence.permission":"仅使用宿主授权的来源；没有采集器时只接收显式提交材料。启用来源不会授予文件或网络权限。","evidence.allowed":"允许的来源","evidence.scope":"检索范围","evidence.ttl":"证据有效期（毫秒）","evidence.cache":"保留证据缓存","evidence.citation":"引用策略","evidence.strict":"严格核验；不将引用存在等同事实正确","evidence.sensitive":"敏感资料处理","evidence.reject":"拒绝敏感资料","evidence.redact":"脱敏","evidence.export":"导出证据包","support.direct":"直接支持","support.indirect":"间接支持","support.conflicting":"存在冲突","support.unverified":"未验证","support.refuted":"明确错误","support.speculative":"推测","eval.limitations":"离线 Mock 不代表真实模型表现。事实准确率需独立可核验标签；人生价值判断保留人工复核。小样本不宣称显著优势。费用未知时不按零费用计算。","eval.dataset":"题库","eval.mode":"运行模式","eval.mock":"离线 Mock","eval.live":"真实模型（需明确启动）","eval.confirm":"我明确启动真实模型调用并接受设置的预算限制","eval.protocols":"模型与协议","eval.repeats":"重复次数","eval.start":"开始评测","eval.failure":"失败率","eval.completed":"已完成记录","eval.cancel":"取消运行","eval.export":"导出报告","budget.maxCases":"最大测试数","budget.maxCalls":"最大模型调用数","budget.maxTokens":"最大 Token","budget.maxCost":"最大费用（留空表示未知价格；仅配对评测支持）","budget.concurrency":"并发上限","budget.timeoutMs":"超时（毫秒）","budget.callTokenLimit":"每次调用 Token 预留上界","settings.saved":"已保存 · 下次审议生效","settings.unsaved":"尚未保存","settings.loading":"载入设置…","settings.groups":"MAGI 设置分组","settings.readonly":"当前连接没有设置写入权限","settings.save":"保存设置","settings.refreshed":"已重新载入最新配置","settings.reload":"重新载入（丢弃未保存更改）","basic.enabled":"启用 MAGI","basic.defaultScene":"默认场景","basic.inheritance":"优先级：本次显式场景 > 会话固定 > 自动匹配 > 全局默认；兼容模式保留原有已保存人格。","basic.compatibility":"未指定场景时继承旧人格","basic.criticality":"默认审议档位","basic.weighted":"使用权重","basic.history":"历史保留数量","diagnostics.cost":"费用没有可信价格时显示未知。业务、证据和评测预算分开；诊断中的真实版本以当前已加载实例为准。","source.user_text":"用户文字","source.document":"文档","source.workspace":"工作区文件","source.web":"网页","source.paper":"论文","source.repository":"代码仓库","source.test_report":"测试报告","source.program_output":"程序输出","source.history":"历史审议（经许可）","legacy.358c3e0b1a":"请求失败 ","legacy.25e3a42246":"已载入","legacy.520b00e114":"尚未保存","legacy.ff509c9ba0":"保存中…","legacy.799657a535":"默认人格已保存 · 路由更改请另行保存","legacy.3dfaa5d45f":"已保存 · 下次投票生效","legacy.6ade7baf87":"保存失败：","legacy.5ed033a652":"已保存路由：","legacy.90fa450597":"路由模式","legacy.09c7a2dd0b":"继承旧全局配置（空时跟随 DSH）","legacy.2e020fc172":"跟随 DSH 默认模型","legacy.9c51f0077c":"固定独立模型","legacy.42b52bc0cd":"手动输入 ID","legacy.295f21535b":"选择 Provider","legacy.49450d62aa":"（当前未注册）","legacy.eeaee4a287":"选择 Model","legacy.38ca9b326d":"（目录未找到）","legacy.226470da10":"推理参数","legacy.b4cdd44ef8":"使用模型默认","legacy.44ab7e6e95":"无已确认的支持参数","legacy.223d687922":"System Prompt · 人格正文","legacy.6181ed6f97":"来源：","legacy.39932f24fe":"文件","legacy.95e35aabd9":"内置","legacy.691428e691":"保存本单元","legacy.5d67fb507a":"恢复默认人格","legacy.df76a4cc13":"三台独立调用；保存后下次投票生效。人格正文会自动附加公共输出契约。费用无可信价格时显示未知。","legacy.782067e40e":"载入设置…","legacy.5931b694c6":"宿主认证保存服务不可用：当前只读","legacy.de38449460":"公共输出契约 · 只读 · ","legacy.8f2cd1c119":"场景模型路由","legacy.e85e589735":"继承已保存的单元路由","legacy.76f3d60bb7":"场景固定模型","legacy.7b7bf8ab6d":"DSH 默认","legacy.6542c10ddb":"旧全局配置","legacy.9a36b187ce":"模型默认","legacy.a3f7a70d76":"载入人格…","legacy.ffbfd010e2":"无正文差异","legacy.7f72f06a88":"场景","legacy.21a35402c2":"设为全局默认","legacy.58fe957c2b":"新场景 ID，例如 my-research","legacy.e41da2047f":"复制 / 新建自定义","legacy.c9431a0d83":"当前发布版本 ","legacy.d44e9b3d3b":"名称","legacy.4262c45dc7":"说明","legacy.a0e055a4b2":"允许 Agent 自动匹配此场景","legacy.6f4febb1fc":"默认审议档位","legacy.729a62eb6a":"critical · 三票一致","legacy.c508ee8267":"编辑场景增量；核心人格仍独立继承，不覆盖旧人格文件","legacy.05d33acf4d":" 场景增量","legacy.5329e3f0ee":"保存草稿","legacy.5e47b461ff":"发布场景版本","legacy.32aeb206c6":"恢复内置模板","legacy.5d890b2d78":"预览真实 system","legacy.fc9db77d92":"选择历史版本 / 比较差异","legacy.d0e1a5a648":"回退到选定版本","legacy.4f3ce0a503":" 字符 · Token ","legacy.c5f8b850a8":"（估算） · ","legacy.03181be82a":"导入 / 导出 / 会话与分类选择规则","legacy.17fa3612cf":"优先级：本次显式 > 会话固定 > 已启用的自动匹配建议 > 全局默认。模糊匹配在结果说明判据，永不静默改全局。","legacy.a0aa6149d1":"导出已发布 JSON","legacy.6217492182":"粘贴导出的场景 JSON；在上方输入新场景 ID","legacy.05a3620cf6":"导入为新场景","legacy.180580e6b9":"自动匹配建议","legacy.1aff5c262a":"旧 magi_vote 缺省兼容已保存人格","legacy.1e9e6e2ecb":"公开规则：科研/实验/假说/理论/数值/文献→research；代码/架构/迁移/接口→code；部署/运维/权限/生产→operations；人生/职业/家庭/关系→life。","legacy.3ff48f7f19":"真实 DSH 会话 ID","legacy.c5b29318ac":"为此会话固定场景","legacy.f69d77af48":"Agent 联动总开关","legacy.4efa98ffee":"重要方案自动建议审议","legacy.c1f335e98e":"真实工具执行网关","legacy.8bd8acf2a0":"预授权动作三票一致后自动放行","legacy.43488cb292":"密钥 / 隐私外发预检（强制开启）","legacy.fc88506993":"模型赞成不是执行授权。所有自动联动默认关闭。P3 危险操作必须真实用户审批；原生拒绝永远有效。","legacy.a74ac5be9c":"宿主能力：","legacy.28948d435e":"网关模式","legacy.da017817d5":"仅记录 · 不提供强制拦截","legacy.96fc9bdebf":"强制拦截 · 失败时拒绝","legacy.b6cfb518a1":"费用缺少可信价格，无法提供可靠货币预算；以 token 预留上界、轮次和超时限制调用。未知 usage 保守计入预留额度。","legacy.cc5631c245":"预授权白名单（JSON）","legacy.9c2b6efb45":"仅支持已核实的原生 write/edit。每条必须有 id、toolName、绝对 workspace/pathRoot、environment=\"local-reversible\"、maxBytes、maxUses、expiresAt；可限定 backupSha256。现存文件会真实备份；规则不允许 shell/MCP 自动放行。","legacy.c49a7c1279":"保存联动策略","legacy.d1338bf046":"P0 已识别只读：保留原生路径，零额外模型调用\nP1 有界可逆：保留宿主政策\nP2 写入/编辑：三票一致 + 显式范围预授权 + 备份 + 宿主许可，或人工批准\nP3 动态命令/高危：每次人工审批；无法核实环境则拒绝\nP4 原生无权：拒绝，MAGI 和人工按钮均不能覆盖","legacy.62d142360c":"已保存 · 下次审议生效","legacy.7016fd9964":"← 返回三盾审议","legacy.f30be77175":"载入 MAGI 3.0…","legacy.b0e0cc656b":"手动表决始终可用。置信度不等于准确率；三票通过不代表执行获授权。","legacy.68634277ce":"返回手动投票","legacy.e7a4d34204":"Agent 重要方案审议","legacy.81fbca77b6":"科研/代码等重要候选方案由 Agent 调用 magi_review_proposal；反对时按有限轮次修改，支持后呈现用户。这里可查看真实历史与回执。","legacy.40795b78a8":"等待用户决定","legacy.b542e92e83":"接受审议建议（非执行授权）","legacy.e0a3b21c21":"拒绝方案","legacy.881abdcf90":"要求重新方案","legacy.038cd527df":"待决动作 · 批准只消费一次，仍须宿主许可","legacy.64d26a4dd0":"会话 ","legacy.32ef9f20da":" · 有效期 ","legacy.6b49340edd":"批准这一次","legacy.136de7a8c4":"拒绝","legacy.79ab08ec06":"当前无待决动作。界面关闭/无人应答会到期拒绝。","legacy.863c1e10ad":"审计记录","legacy.7c68e92610":"投票历史","meta":{"title":"MAGI 三贤人","description":"三单元独立审议与证据系统。"},"models.testConnection":"测试连接（调用模型）","models.testing":"正在测试已保存路由…","models.savedRoute":"测试当前已保存的路由；请先保存未提交的模型更改。点击后可能产生真实模型费用。","models.stubResult":"离线 Stub 测试通过；未连接真实模型，不能代表真实连接性能。","models.liveResult":"已保存路由连接成功。Token 以宿主返回为准；费用未知时显示 null。","models.notConnected":"宿主未确认连接成功","models.testFailed":"连接测试失败","language.ui":"MAGI 界面语言","language.inherit":"跟随 DSH","language.separation":"保存后生效；只改变界面语言，不翻译或覆盖人格 Prompt、用户输入与历史记录。","billing.title":"业务日/月预算（UTC）","billing.explain":"留空表示不设此上限。Token采用保守预留；未知用量保留额度。费用没有可信价格时，设置任何费用上限都会拒绝业务模型调用。评测另行计费和限额。","billing.dailyMaxCalls":"每日模型调用上限","billing.monthlyMaxCalls":"每月模型调用上限","billing.dailyMaxTokens":"每日 Token 预留上限","billing.monthlyMaxTokens":"每月 Token 预留上限","billing.dailyMaxCost":"每日费用上限（价格未知时拒绝调用）","billing.monthlyMaxCost":"每月费用上限（价格未知时拒绝调用）","group.deliberation":"审议协议","group.codeReview":"代码审查","protocol.independent":"独立投票","protocol.selective_critique":"选择性交叉质询","protocol.full_critique":"完整交叉质询","cd.trace":"交叉质询轨迹","cd.evidenceHash":"冻结证据 SHA256","cd.unit":"单元","cd.initial":"第一轮","cd.final":"最终","cd.change":"变化原因","cd.unchanged":"保留原票","cd.critiques":"针对性质询","cd.unresolved":"未解决分歧","cd.usage":"用量与预算","cd.incomplete":"审议未完整结束；不能据此自动执行。","cd.suggestedFix":"修复建议","cd.verification":"修复验证方式/状态","cd.history":"状态历史与验证依据","cd.status":"Finding状态","cd.reason":"操作者理由","cd.updateStatus":"更新Finding状态","cd.findings":"代码 Finding","cd.findingWarning":"定位已核对不等于缺陷已证实。修复必须通过当前Agent原生检查，模型共识不产生执行权限。","cd.cleanup":"清理此审查快照（保留Finding及证据）","cd.permission":"默认独立投票。质询和代码审查需要启用证据系统，未完成质询失败关闭；不会修改DSH权限。检查器必须由用户保存，模型只能选择ID。","cd.invalidJson":"JSON尚未有效，草稿保留，暂不能保存","cd.progress":"质询进度","cd.protocol":"本次协议","cd.defaultProtocol":"全局默认协议","cd.sceneProtocols":"场景覆盖规则","cd.triggers":"实质分歧触发类型（逗号分隔）","cd.maxRounds":"最大质询轮数（0–1）","cd.maxCallsPerRound":"每阶段最大调用数","cd.maxCalls":"任务最大调用数","cd.maxTokens":"任务Token预留上限","cd.maxCost":"任务费用上限（空白为未设置；缺可信价格时限额任务拒绝调用）","cd.timeoutMs":"任务超时（毫秒）","cd.requireComplete":"完整质询后才能进入执行审批","cd.saveDetailedTrace":"保存详细公开质询摘要","cd.enabled":"启用Finding系统","cd.scope":"默认审查范围","cd.severity":"严重度过滤（逗号分隔）","cd.deduplication":"去重方式","cd.maxFiles":"每次最大文件数","cd.maxBytes":"最大代码资料字节数","cd.maxFindings":"每单元Finding上限","cd.maxStoredReviews":"审查快照保留数量上限（达限停止，不自动删除）","cd.checks":"用户授权检查器（JSON：id、role、command；仅node --test明确文件）","cd.nonVoting":"代码主张（不计票）","cd.crossEnabled":"启用自动交叉质询","cd.checkCriticalEvidenceConflict":"检查关键证据冲突（包括全票一致）","cd.scene.inherit":"继承","cd.scene.on":"开启（继承默认协议）","cd.scene.off":"关闭自动质询","cd.crossOn":"质询：已启用","cd.crossOff":"质询：总开关关闭","cd.noMaterial":"已完成独立投票，本轮未发现需要质询的实质分歧。","cd.crossSceneOff":"质询：本场景自动质询关闭","eval.crossDataset":"有限质询配对评测 v2 · 科研 / 代码 / 一般 / 安全","cd.noVerifiableEvidence":"已完成独立投票；争议缺少可检验资料，未追加质询。","cd.triggerDisabled":"已完成独立投票；本轮分歧不在已启用的触发类型中。","group.synthesisLanguage":"综合器与语言","language.output":"模型回答语言","language.input":"跟随用户输入","language.dsh":"跟随 DSH 界面语言","language.zh-CN":"简体中文","language.en":"English","language.ja":"日本語","language.persona":"人格文本保留原版本；语言约束只控制回答，不改投票与权限。","synthesis.title":"综合报告 / DELIBERATOR","synthesis.configuration":"第四综合器 · 不参与投票","synthesis.enabled":"启用第四综合器","synthesis.mode":"调用方式","synthesis.off":"关闭","synthesis.on_demand":"按需（用户点击才调用）","synthesis.automatic":"自动（审议结束后调用）","synthesis.prompt":"综合器独立 System Prompt","synthesis.restore":"恢复默认综合器 Prompt","synthesis.timeoutMs":"综合器超时（毫秒）","synthesis.maxTokens":"综合器最大输出 Token","synthesis.maxInputTokens":"综合器输入预留上限（保守估算）","synthesis.maxCost":"综合器费用上限（留空为未知价格；设限须有可信价格）","synthesis.passTemperature":"发送温度参数（仅支持的 Provider）","synthesis.temperature":"温度","synthesis.boundary":"综合报告不增加第四票，不改变三贤人结论或执行权限。自动调用只能在此由用户开启，可能产生额外费用。","synthesis.generate":"生成综合报告","synthesis.copy":"复制报告","synthesis.copied":"已复制","synthesis.export":"导出综合报告","synthesis.summary":"执行摘要","synthesis.unitSummaries":"三台真实立场","synthesis.dissentSummary":"少数意见","synthesis.agreements":"共识","synthesis.disagreements":"核心争议","synthesis.factualDisputes":"事实争议","synthesis.methodDisputes":"方法争议","synthesis.valueDisputes":"价值争议","synthesis.evidenceGaps":"证据缺口","synthesis.recommendedNextSteps":"建议下一步","synthesis.questionsForUser":"需要用户决定","synthesis.limitations":"限制与待核验事项","synthesis.evidenceReferences":"证据引用","synthesis.disclaimer":"综合文本是模型解释，不是独立事实核验或执行授权。三台原始意见和少数反对理由仍以原记录为准。","synthesis.fallback":"综合器未成功；以下为原记录的确定性摘要。","synthesis.incomplete":"原审议不完整，综合报告不能改变该状态。","synthesis.failed":"综合器失败，原投票保留。","synthesis.timeout":"综合器超时，原投票保留。","synthesis.cancelled":"综合器已取消，原投票保留。","synthesis.budget_exhausted":"综合器预算不足，未继续调用。","error.authentication":"宿主认证或浏览器信任检查未通过。","error.conflict":"配置已更新，请重新载入后核对再保存。","error.permission":"当前请求没有所需写入权限或不满足同源要求。","error.budget":"预算或可信价格条件不满足；没有扩大调用额度。","error.timeout":"调用超时，请检查状态后重试。","error.cancelled":"操作已取消。","error.notFound":"找不到请求的记录。","error.disabled":"该功能尚未启用，请检查原生设置。","error.unavailable":"所需服务暂不可用，请检查诊断。","error.invalid":"输入或配置无效；原设置未被替换。","error.request":"请求失败；请查看诊断或原始记录。","error.failureMarker":"失败","status.queued":"等待中","status.running":"处理中","status.completed":"已完成","status.failed":"失败","status.timeout":"超时","status.cancelled":"已取消","status.interrupted":"宿主重启中断","status.budget_exhausted":"预算耗尽","status.incomplete":"未完成","status.open":"待处理","status.acknowledged":"已确认","status.fix_pending_verification":"修复待验证","status.verified_fixed":"已验证修复","status.still_present":"问题仍存在","status.false_positive":"误报","status.wontfix":"有意识不修复","status.needs_information":"证据不足","scene.general":"通用决策","scene.life":"人生决策","scene.research":"科研决策","scene.code":"代码工程","scene.operations":"危险操作与权限","persona.scientist":"科学家","persona.mother":"母亲","persona.woman":"女人","stance.approve":"承認","stance.reject":"拒否","stance.failed":"失败/未完成","verdict.VETO":"否決","verdict.INCOMPLETE":"未完成","main.status":"状态: ","main.standby":"── 待機 ──","main.skip":"跳过动画 ▸▸","main.unknownProvider":"未知 Provider","main.unknownModel":"未知 Model","main.personaHash":"人格 SHA256 ","main.tokens":"Token 输入/输出：","main.unknownCost":" · 费用：未知","main.failedVote":"调用失败后的保守拒否","main.pendingVote":"── 待决 ──","main.pendingLabel":"待决","main.criticalRule":"CRITICAL · 三票一致；执行仍需原生授权","main.shortPlaceholder":"待决事项…（Enter 执行）","main.questionLabel":"议题","main.normal":"通常","main.critical":"重要","main.voting":"表决中…","main.submit":"执行","main.back":"← 返回会话","main.question":"议题 / QUESTION","main.placeholder":"待决事项…（Enter 执行 / Shift+Enter 换行）","main.context":"上下文 / CONTEXT","main.filled":" · 已填寫","main.contextPlaceholder":"背景、约束、已知数据…","main.contextLabel":"上下文","main.failure":"故障","main.proposal":"提訴","main.verdict":"決議","main.unanimous":" · 一致","main.thinking":"思考中","main.display":"显示模式","main.detail":"詳細","main.terminal":"端末","main.ledgerError":"无法读取账本：","main.noSse":"此环境不支持 EventSource，SSE 已停用。","main.reconnecting":"SSE 连接中断，正在自动重连…","main.sseError":"SSE 连接失败：","main.voteError":"表决请求失败：","main.returnError":"无法返回会话视图：","main.empty":"SYSTEM STANDBY — 输入议题以召请三贤人","main.hint":"三台单元独立表决，通常事项多数决（critical 需三票一致）。Enter 执行 / Shift+Enter 换行。","main.noOutput":"（无输出）","main.result":"MAGI 表决結果","main.openTitle":"召请 MAGI 三贤人（主视图面板）","main.open":"召请 MAGI 三贤人","main.sidebar":"MAGI 三贤人","verdict.APPROVE":"承認","verdict.REJECT":"拒否","diagnostics.original":"原始诊断","severity.critical":"危急","severity.high":"高","severity.medium":"中","severity.low":"低","severity.info":"提示","phase.initial":"独立盲投","phase.disagreement-detection":"分歧检测","phase.critique":"针对性质询","phase.revision":"独立复判","phase.finished":"已结束","synthesis.originalDissent":"原始反对理由（未改写）","protocol.triad-synthesizer":"三台独立投票 + 综合器","export.caseVersion":"题库版本","export.rows":"记录数","export.contract":"输出契约有效率","export.latency":"平均延迟（毫秒）","export.fingerprint":"语义指纹"},"en":{"settings.title":"MAGI Settings","models.units":"Select unit","group.basic":"Basic","group.models":"Models & units","group.personas":"Personas","group.agent":"Agent & permissions","group.evidence":"Evidence","group.evaluation":"Evaluation","group.diagnostics":"Costs & diagnostics","main.review":"Reviews","main.pending":"Approvals / audit","main.scene":"Scenario","main.inherit":"Inherit / automatic","main.authority":"Model opinions do not authorize execution; confidence is subjective","unknown":"Unknown","evidence.sources":"Evidence & sources","evidence.method":"Verification method","evidence.limitations":"Limitations","evidence.packetId":"Evidence packet ID","evidence.optional":"Optional; empty uses legacy mode","evidence.enabled":"Enable EvidenceBroker","evidence.permission":"Uses Host-authorized sources. Without collectors, only explicitly submitted materials are accepted. Selecting a source grants no file or network access.","evidence.allowed":"Allowed sources","evidence.scope":"Collection scope","evidence.ttl":"Evidence lifetime (ms)","evidence.cache":"Keep evidence cache","evidence.citation":"Citation policy","evidence.strict":"Strict; citation existence is not factual verification","evidence.sensitive":"Sensitive material policy","evidence.reject":"Reject sensitive materials","evidence.redact":"Redact","evidence.export":"Export packet","support.direct":"Direct support","support.indirect":"Indirect support","support.conflicting":"Conflicting","support.unverified":"Unverified","support.refuted":"Refuted","support.speculative":"Speculative","eval.limitations":"Offline mocks are not model performance. Factual accuracy requires independent labels; value judgments require human review. Small samples do not establish superiority. Unknown cost is not zero.","eval.dataset":"Case set","eval.mode":"Run mode","eval.mock":"Offline mock","eval.live":"Live models (explicit start)","eval.confirm":"Explicitly start live model calls within the specified budget","eval.protocols":"Models & protocols","eval.repeats":"Repeats","eval.start":"Start evaluation","eval.failure":"Failure rate","eval.completed":"Completed rows","eval.cancel":"Cancel run","eval.export":"Export report","budget.maxCases":"Maximum cases","budget.maxCalls":"Maximum model calls","budget.maxTokens":"Maximum tokens","budget.maxCost":"Maximum cost (live runs require trusted pricing)","budget.concurrency":"Concurrency","budget.timeoutMs":"Timeout (ms)","budget.callTokenLimit":"Reserved token ceiling per call","settings.saved":"Saved; effective for the next review","settings.unsaved":"Unsaved","settings.loading":"Loading settings…","settings.groups":"MAGI settings groups","settings.readonly":"This connection cannot write settings","settings.save":"Save settings","settings.refreshed":"Reloaded latest configuration","settings.reload":"Reload (discard unsaved changes)","basic.enabled":"Enable MAGI","basic.defaultScene":"Default scenario","basic.inheritance":"Priority: explicit scenario > pinned session > automatic match > global default. Compatibility mode preserves saved legacy personas.","basic.compatibility":"Inherit legacy personas without an explicit scenario","basic.criticality":"Default voting mode","basic.weighted":"Use weights","basic.history":"History retention count","diagnostics.cost":"Costs remain unknown without trusted pricing. Business, evidence and evaluation accounting stay separate. Loaded instance diagnostics determine the actual version.","source.user_text":"User text","source.document":"Documents","source.workspace":"Workspace files","source.web":"Web pages","source.paper":"Papers","source.repository":"Repositories","source.test_report":"Test reports","source.program_output":"Program output","source.history":"Review history (authorized)","legacy.358c3e0b1a":"Request failed ","legacy.25e3a42246":"Loaded","legacy.520b00e114":"Unsaved changes","legacy.ff509c9ba0":"Saving…","legacy.799657a535":"Default persona saved; save route changes separately","legacy.3dfaa5d45f":"Saved; applies to the next vote","legacy.6ade7baf87":"Save failed: ","legacy.5ed033a652":"Saved route: ","legacy.90fa450597":"Routing mode","legacy.09c7a2dd0b":"Inherit legacy configuration (otherwise DSH default)","legacy.2e020fc172":"Use DSH default model","legacy.9c51f0077c":"Fixed independent model","legacy.42b52bc0cd":"Enter IDs manually","legacy.295f21535b":"Choose Provider","legacy.49450d62aa":" (not registered)","legacy.eeaee4a287":"Choose Model","legacy.38ca9b326d":" (not in catalog)","legacy.226470da10":"Reasoning parameters","legacy.b4cdd44ef8":"Model default","legacy.44ab7e6e95":"No confirmed supported parameters","legacy.223d687922":"System Prompt · persona text","legacy.6181ed6f97":"Source: ","legacy.39932f24fe":"File","legacy.95e35aabd9":"Built-in","legacy.691428e691":"Save this unit","legacy.5d67fb507a":"Restore default persona","legacy.df76a4cc13":"Three independent calls. Saved changes apply to the next vote. The shared output contract is appended to the persona. Costs are unknown without trusted pricing.","legacy.782067e40e":"Loading settings…","legacy.5931b694c6":"Authenticated settings service unavailable; read only","legacy.de38449460":"Shared output contract · read only · ","legacy.8f2cd1c119":"Scene model route","legacy.e85e589735":"Inherit saved unit route","legacy.76f3d60bb7":"Fixed model for this scene","legacy.7b7bf8ab6d":"DSH default","legacy.6542c10ddb":"Legacy global configuration","legacy.9a36b187ce":"Model default","legacy.a3f7a70d76":"Loading personas…","legacy.ffbfd010e2":"No text differences","legacy.7f72f06a88":"Scene","legacy.21a35402c2":"Set as global default","legacy.58fe957c2b":"New scene ID, e.g. my-research","legacy.e41da2047f":"Copy / create custom scene","legacy.c9431a0d83":"Current published version ","legacy.d44e9b3d3b":"Name","legacy.4262c45dc7":"Description","legacy.a0e055a4b2":"Allow Agent to suggest this scene automatically","legacy.6f4febb1fc":"Default criticality","legacy.729a62eb6a":"critical · unanimity required","legacy.c508ee8267":"Edit scene overlays; inherit core personas without overwriting existing files","legacy.05d33acf4d":" scene overlay","legacy.5329e3f0ee":"Save draft","legacy.5e47b461ff":"Publish scene version","legacy.32aeb206c6":"Restore built-in template","legacy.5d890b2d78":"Preview actual system prompt","legacy.fc9db77d92":"Select historical version / compare","legacy.d0e1a5a648":"Revert to selected version","legacy.4f3ce0a503":" characters · Token ","legacy.c5f8b850a8":" (estimated) · ","legacy.03181be82a":"Import / export / session and classification rules","legacy.17fa3612cf":"Priority: task selection > pinned session > enabled matching suggestion > global default. Ambiguous matching is explained and never silently changes the global default.","legacy.a0aa6149d1":"Export published JSON","legacy.6217492182":"Paste exported scene JSON and enter a new scene ID above","legacy.05a3620cf6":"Import as new scene","legacy.180580e6b9":"Automatic scene suggestions","legacy.1aff5c262a":"Legacy magi_vote inherits saved persona by default","legacy.1e9e6e2ecb":"Explicit classifier rules map research, engineering, operations and life keywords to their scenes; uncertain matches remain suggestions.","legacy.3ff48f7f19":"Actual DSH session ID","legacy.c5b29318ac":"Pin scene for this session","legacy.f69d77af48":"Enable Agent integration","legacy.4efa98ffee":"Suggest deliberation for important plans","legacy.c1f335e98e":"Tool execution gateway","legacy.8bd8acf2a0":"Release preauthorized actions after unanimous approval","legacy.43488cb292":"Credential / privacy outbound check (mandatory)","legacy.fc88506993":"Model approval is not execution authorization. Automatic integration defaults off. Dangerous P3 actions require actual user approval; native denial always applies.","legacy.a74ac5be9c":"Host capabilities: ","legacy.28948d435e":"Gateway mode","legacy.da017817d5":"Audit only · no enforced interception","legacy.96fc9bdebf":"Enforce · deny on failure","legacy.b6cfb518a1":"Without trusted prices, use token reservations, call limits and timeouts. Unknown usage retains its reservation; no reliable monetary estimate is available.","legacy.cc5631c245":"Preauthorization allowlist (JSON)","legacy.9c2b6efb45":"Only verified native write/edit actions are supported. Each rule needs id, toolName, absolute workspace/pathRoot, environment=\"local-reversible\", maxBytes, maxUses, expiresAt; backupSha256 is optional. Existing files are backed up. Shell/MCP actions cannot be auto-released.","legacy.c49a7c1279":"Save integration policy","legacy.d1338bf046":"P0 known read-only: native path, no extra model calls. P1 bounded/reversible: host policy. P2 write/edit: unanimous votes + explicit scope + backup + host permission, or user approval. P3 dynamic/dangerous: user approval each time; unknown environment denies. P4 native denial: cannot be overridden.","legacy.62d142360c":"Saved; applies to the next deliberation","legacy.7016fd9964":"← Back to three-unit deliberation","legacy.f30be77175":"Loading MAGI…","legacy.b0e0cc656b":"Manual voting remains available. Confidence is not accuracy; three approvals do not authorize execution.","legacy.68634277ce":"Back to manual voting","legacy.e7a4d34204":"Agent plan review","legacy.81fbca77b6":"Agent uses magi_review_proposal for important research/engineering plans, with bounded revisions after dissent. Inspect recorded proposals and user feedback here.","legacy.40795b78a8":"Awaiting user decision","legacy.b542e92e83":"Accept recommendation (not execution authorization)","legacy.e0a3b21c21":"Reject plan","legacy.881abdcf90":"Request revised plan","legacy.038cd527df":"Pending actions · approval is single-use and still needs host permission","legacy.64d26a4dd0":"Session ","legacy.32ef9f20da":" · expires ","legacy.6b49340edd":"Approve once","legacy.136de7a8c4":"Reject","legacy.79ab08ec06":"No pending actions. Requests expire as denied if nobody responds.","legacy.863c1e10ad":"Audit log","legacy.7c68e92610":"Vote history","meta":{"title":"MAGI (Three Magi)","description":"Submit a decision to MELCHIOR-1 (scientist), BALTHASAR-2 (mother) and CASPER-3 (woman). Ordinary matters pass by majority; sensitive matters require unanimity."},"models.testConnection":"Test connection (calls model)","models.testing":"Testing saved route…","models.savedRoute":"Tests the saved route. Save pending model changes first. Clicking may incur model charges.","models.stubResult":"Offline stub test passed; no real model was contacted. This does not measure live connectivity.","models.liveResult":"Saved route connected. Tokens reflect Host usage; unknown cost is null.","models.notConnected":"Host did not confirm a successful connection","models.testFailed":"Connection test failed","language.ui":"MAGI interface language","language.inherit":"Follow DSH","language.separation":"Applies after saving. Only UI language changes; persona prompts, user input and history are preserved.","billing.title":"Business daily / monthly budgets (UTC)","billing.explain":"Leave empty for no cap. Tokens use conservative reservations; unknown usage retains the reservation. Setting a cost cap blocks business model calls while trusted prices are unavailable. Evaluations have separate budgets.","billing.dailyMaxCalls":"Daily model call cap","billing.monthlyMaxCalls":"Monthly model call cap","billing.dailyMaxTokens":"Daily token reservation cap","billing.monthlyMaxTokens":"Monthly token reservation cap","billing.dailyMaxCost":"Daily cost cap (blocks calls if prices are unknown)","billing.monthlyMaxCost":"Monthly cost cap (blocks calls if prices are unknown)","group.deliberation":"Deliberation protocols","group.codeReview":"Code review","protocol.independent":"Independent vote","protocol.selective_critique":"Selective critique","protocol.full_critique":"Full critique","cd.trace":"Deliberation trace","cd.evidenceHash":"Frozen evidence SHA256","cd.unit":"Unit","cd.initial":"First round","cd.final":"Final","cd.change":"Reason for change","cd.unchanged":"Original vote retained","cd.critiques":"Targeted critiques","cd.unresolved":"Unresolved disagreements","cd.usage":"Usage and budget","cd.incomplete":"Deliberation is incomplete; it cannot enable automatic execution.","cd.suggestedFix":"Suggested fix","cd.verification":"Verification method/status","cd.history":"State history and verification evidence","cd.status":"Finding status","cd.reason":"Operator reason","cd.updateStatus":"Update Finding status","cd.findings":"Code findings","cd.findingWarning":"A valid location does not prove a defect. Repair verification requires native checks; model consensus grants no execution rights.","cd.cleanup":"Remove this review snapshot (retain findings/evidence)","cd.permission":"Independent voting is the default. Critique and code review require enabled evidence. Incomplete critique fails closed and never changes DSH permissions. Users save checkers; models select IDs only.","cd.invalidJson":"Invalid JSON draft retained; save is disabled","cd.progress":"Critique progress","cd.protocol":"Protocol for this task","cd.defaultProtocol":"Global default protocol","cd.sceneProtocols":"Scene override rules","cd.triggers":"Material disagreement types (comma-separated)","cd.maxRounds":"Maximum critique rounds (0–1)","cd.maxCallsPerRound":"Maximum calls per phase","cd.maxCalls":"Maximum calls per task","cd.maxTokens":"Task token reservation limit","cd.maxCost":"Task cost cap (blank: unset; missing prices block capped calls)","cd.timeoutMs":"Task timeout (ms)","cd.requireComplete":"Require completed critique before execution approval","cd.saveDetailedTrace":"Retain detailed public critique summaries","cd.enabled":"Enable Finding system","cd.scope":"Default review scope","cd.severity":"Severity filter (comma-separated)","cd.deduplication":"Deduplication method","cd.maxFiles":"Maximum files per review","cd.maxBytes":"Maximum code material bytes","cd.maxFindings":"Maximum findings per unit","cd.maxStoredReviews":"Retained review limit (stop at limit; no automatic deletion)","cd.checks":"User-authorized checkers (JSON id/role/command; explicit node --test files only)","cd.nonVoting":"Finding assessment (not a vote)","cd.crossEnabled":"Enable automatic cross examination","cd.checkCriticalEvidenceConflict":"Check critical evidence conflicts, including unanimous votes","cd.scene.inherit":"Inherit","cd.scene.on":"On (default protocol)","cd.scene.off":"Off for automatic critique","cd.crossOn":"Critique: enabled","cd.crossOff":"Critique: master switch off","cd.noMaterial":"Independent voting completed. No material disagreement required critique.","cd.crossSceneOff":"Critique: automatic critique off for this scene","eval.crossDataset":"Bounded critique paired evaluation v2 · research / code / general / operations","cd.noVerifiableEvidence":"Independent voting completed. Disputes lack inspectable material, so no critique was added.","cd.triggerDisabled":"Independent voting completed. The disagreement type is disabled in the trigger settings.","group.synthesisLanguage":"Synthesis and language","language.output":"Model output language","language.input":"Follow user input","language.dsh":"Follow DSH UI language","language.zh-CN":"简体中文","language.en":"English","language.ja":"日本語","language.persona":"Persona text retains its version. Language controls presentation, never votes or permissions.","synthesis.title":"Synthesis report / DELIBERATOR","synthesis.configuration":"Fourth synthesizer · no vote","synthesis.enabled":"Enable Deliberator","synthesis.mode":"Invocation mode","synthesis.off":"Off","synthesis.on_demand":"On demand (user initiated)","synthesis.automatic":"Automatic (after deliberation)","synthesis.prompt":"Independent synthesizer System Prompt","synthesis.restore":"Restore default synthesis prompt","synthesis.timeoutMs":"Synthesizer timeout (ms)","synthesis.maxTokens":"Maximum synthesis output tokens","synthesis.maxInputTokens":"Input reservation cap (conservative estimate)","synthesis.maxCost":"Cost cap (blank for unknown pricing; caps require trusted prices)","synthesis.passTemperature":"Send temperature (supported providers only)","synthesis.temperature":"Temperature","synthesis.boundary":"Reports add no fourth vote and change neither verdict nor authority. Only a user can enable automatic calls here; extra costs may apply.","synthesis.generate":"Generate synthesis report","synthesis.copy":"Copy report","synthesis.copied":"Copied","synthesis.export":"Export synthesis report","synthesis.summary":"Executive summary","synthesis.unitSummaries":"Recorded unit positions","synthesis.dissentSummary":"Dissenting opinions","synthesis.agreements":"Agreements","synthesis.disagreements":"Disagreements","synthesis.factualDisputes":"Factual disputes","synthesis.methodDisputes":"Method disputes","synthesis.valueDisputes":"Value disputes","synthesis.evidenceGaps":"Evidence gaps","synthesis.recommendedNextSteps":"Recommended next steps","synthesis.questionsForUser":"Questions for the user","synthesis.limitations":"Limitations and verification needs","synthesis.evidenceReferences":"Evidence references","synthesis.disclaimer":"Narrative is model interpretation, not independent verification or execution authority. Original votes and dissent remain authoritative.","synthesis.fallback":"Synthesis did not succeed. Showing a deterministic view of the original record.","synthesis.incomplete":"The original deliberation is incomplete. Synthesis cannot change that status.","synthesis.failed":"Synthesizer failed; original votes retained.","synthesis.timeout":"Synthesizer timed out; original votes retained.","synthesis.cancelled":"Synthesis cancelled; original votes retained.","synthesis.budget_exhausted":"Synthesis budget exhausted; no further calls.","error.authentication":"Host authentication or browser trust check failed.","error.conflict":"Settings changed. Reload and review before saving.","error.permission":"Write permission or same-origin requirements are not satisfied.","error.budget":"Budget or trusted-pricing requirements are not met; limits were not raised.","error.timeout":"The call timed out. Check its status before retrying.","error.cancelled":"Operation cancelled.","error.notFound":"The requested record was not found.","error.disabled":"This feature is disabled. Check native settings.","error.unavailable":"The required service is unavailable. Check diagnostics.","error.invalid":"Invalid input or configuration; existing settings were retained.","error.request":"Request failed. Check diagnostics or the original record.","error.failureMarker":"failed","status.queued":"Queued","status.running":"Running","status.completed":"Completed","status.failed":"Failed","status.timeout":"Timed out","status.cancelled":"Cancelled","status.interrupted":"Interrupted by host restart","status.budget_exhausted":"Budget exhausted","status.incomplete":"Incomplete","status.open":"Open","status.acknowledged":"Acknowledged","status.fix_pending_verification":"Fix pending verification","status.verified_fixed":"Verified fixed","status.still_present":"Still present","status.false_positive":"False positive","status.wontfix":"Won’t fix","status.needs_information":"Needs information","scene.general":"General decisions","scene.life":"Life decisions","scene.research":"Research decisions","scene.code":"Code engineering","scene.operations":"Operations and permissions","persona.scientist":"Scientist","persona.mother":"Mother","persona.woman":"Woman","stance.approve":"Approve","stance.reject":"Reject","stance.failed":"Failed / incomplete","verdict.VETO":"Veto","verdict.INCOMPLETE":"Incomplete","main.status":"Status: ","main.standby":"── STANDBY ──","main.skip":"Skip animation ▸▸","main.unknownProvider":"Unknown Provider","main.unknownModel":"Unknown Model","main.personaHash":"Persona SHA256 ","main.tokens":"Token input/output: ","main.unknownCost":" · Cost: unknown","main.failedVote":"Failed call; legacy conservative fallback, not a real rejection","main.pendingVote":"── PENDING ──","main.pendingLabel":"Pending","main.criticalRule":"CRITICAL · unanimous votes; native permission still required","main.shortPlaceholder":"Decision question… (Enter to vote)","main.questionLabel":"Question","main.normal":"Normal","main.critical":"Critical","main.voting":"Voting…","main.submit":"Vote","main.back":"← Back to conversation","main.question":"Question","main.placeholder":"Decision question… (Enter to vote / Shift+Enter for newline)","main.context":"Context","main.filled":" · filled","main.contextPlaceholder":"Background, constraints and known information…","main.contextLabel":"Context","main.failure":"Failure","main.proposal":"PROPOSAL","main.verdict":"DECISION","main.unanimous":" · unanimous","main.thinking":"Analyzing","main.display":"Display mode","main.detail":"Details","main.terminal":"Terminal","main.ledgerError":"Unable to read history: ","main.noSse":"EventSource is unavailable; live updates are disabled.","main.reconnecting":"Live connection interrupted; reconnecting…","main.sseError":"Live connection failed: ","main.voteError":"Vote request failed: ","main.returnError":"Unable to return to conversation: ","main.empty":"SYSTEM STANDBY — enter a question for the three units","main.hint":"Three independent votes. Normal: majority; critical: unanimity. Enter to vote / Shift+Enter for newline.","main.noOutput":"(No output)","main.result":"MAGI vote result","main.openTitle":"Open MAGI three-unit panel","main.open":"Open MAGI","main.sidebar":"MAGI Three Units","verdict.APPROVE":"Approve","verdict.REJECT":"Reject","diagnostics.original":"Original diagnostic","severity.critical":"Critical","severity.high":"High","severity.medium":"Medium","severity.low":"Low","severity.info":"Info","phase.initial":"Independent votes","phase.disagreement-detection":"Disagreement detection","phase.critique":"Targeted critique","phase.revision":"Independent revision","phase.finished":"Finished","synthesis.originalDissent":"Original dissent (unchanged)","protocol.triad-synthesizer":"Independent triad + synthesizer","export.caseVersion":"Case version","export.rows":"Rows","export.contract":"Contract validity","export.latency":"Mean latency (ms)","export.fingerprint":"Fingerprint"},"ja":{"settings.title":"MAGI 設定","models.units":"ユニットを選択","group.basic":"基本","group.models":"モデルと三賢人","group.personas":"人格ライブラリ","group.agent":"Agent 連携と権限","group.evidence":"エビデンス","group.evaluation":"評価","group.diagnostics":"費用と診断","main.review":"審議記録","main.pending":"承認待ち・監査","main.scene":"今回のシナリオ","main.inherit":"継承・自動選択","main.authority":"モデルの意見は実行許可ではありません。確信度は主観値です","unknown":"不明","evidence.sources":"エビデンスと出典","evidence.method":"検証方法","evidence.limitations":"限界","evidence.packetId":"エビデンスパケット ID","evidence.optional":"任意・空欄で従来モード","evidence.enabled":"EvidenceBroker を有効化","evidence.permission":"ホストで許可された出典のみ使用します。コレクター未接続時は明示的に提出された資料のみ受け付けます。出典の選択で権限は付与されません。","evidence.allowed":"許可する出典","evidence.scope":"取得範囲","evidence.ttl":"有効期間（ミリ秒）","evidence.cache":"キャッシュを保持","evidence.citation":"引用ポリシー","evidence.strict":"厳格・引用の存在を事実検証と見なしません","evidence.sensitive":"機密情報の処理","evidence.reject":"機密情報を拒否","evidence.redact":"マスキング","evidence.export":"パケットを書き出す","support.direct":"直接的な裏付け","support.indirect":"間接的な裏付け","support.conflicting":"矛盾あり","support.unverified":"未検証","support.refuted":"反証済み","support.speculative":"推測","eval.limitations":"オフライン Mock は実モデルの性能を表しません。事実精度は独立した検証基準、価値判断は人のレビューを要します。少数標本で優位性を主張しません。不明な費用はゼロではありません。","eval.dataset":"問題セット","eval.mode":"実行モード","eval.mock":"オフライン Mock","eval.live":"実モデル（明示的に開始）","eval.confirm":"設定した予算内で実モデル呼び出しを明示的に開始します","eval.protocols":"モデルとプロトコル","eval.repeats":"繰り返し回数","eval.start":"評価を開始","eval.failure":"失敗率","eval.completed":"完了した記録","eval.cancel":"実行を中止","eval.export":"レポートを書き出す","budget.maxCases":"最大問題数","budget.maxCalls":"最大モデル呼び出し数","budget.maxTokens":"最大トークン数","budget.maxCost":"最大費用（実行には信頼できる料金が必要）","budget.concurrency":"同時実行数","budget.timeoutMs":"タイムアウト（ミリ秒）","budget.callTokenLimit":"呼び出しごとの予約トークン上限","settings.saved":"保存済み・次回審議から適用","settings.unsaved":"未保存","settings.loading":"設定を読み込み中…","settings.groups":"MAGI 設定グループ","settings.readonly":"現在の接続では設定を変更できません","settings.save":"設定を保存","settings.refreshed":"最新の設定を再読み込みしました","settings.reload":"再読み込み（未保存の変更を破棄）","basic.enabled":"MAGI を有効化","basic.defaultScene":"既定のシナリオ","basic.inheritance":"優先順位：今回の指定 > セッション固定 > 自動選択 > 全体の既定値。互換モードでは保存済みの従来人格を維持します。","basic.compatibility":"シナリオ未指定時に従来人格を継承","basic.criticality":"既定の投票モード","basic.weighted":"重みを使用","basic.history":"履歴保持件数","diagnostics.cost":"信頼できる料金がない費用は不明と表示します。業務・エビデンス・評価を個別に計上します。実バージョンはロード済みインスタンスの診断を参照します。","source.user_text":"ユーザーの文章","source.document":"文書","source.workspace":"ワークスペース","source.web":"ウェブページ","source.paper":"論文","source.repository":"リポジトリ","source.test_report":"テストレポート","source.program_output":"プログラム出力","source.history":"審議履歴（許可済み）","legacy.358c3e0b1a":"リクエストに失敗しました ","legacy.25e3a42246":"読み込み済み","legacy.520b00e114":"未保存の変更","legacy.ff509c9ba0":"保存中…","legacy.799657a535":"既定人格を保存しました。経路の変更は別途保存してください","legacy.3dfaa5d45f":"保存済み・次の投票から適用","legacy.6ade7baf87":"保存失敗：","legacy.5ed033a652":"保存済みの経路：","legacy.90fa450597":"経路モード","legacy.09c7a2dd0b":"従来の全体設定を継承（未設定時はDSH既定）","legacy.2e020fc172":"DSHの既定モデルを使用","legacy.9c51f0077c":"独立した固定モデル","legacy.42b52bc0cd":"IDを手動入力","legacy.295f21535b":"Providerを選択","legacy.49450d62aa":"（未登録）","legacy.eeaee4a287":"Modelを選択","legacy.38ca9b326d":"（カタログにありません）","legacy.226470da10":"推論パラメーター","legacy.b4cdd44ef8":"モデルの既定値","legacy.44ab7e6e95":"対応が確認されたパラメーターなし","legacy.223d687922":"System Prompt・人格本文","legacy.6181ed6f97":"出典：","legacy.39932f24fe":"ファイル","legacy.95e35aabd9":"組み込み","legacy.691428e691":"このユニットを保存","legacy.5d67fb507a":"既定の人格を復元","legacy.df76a4cc13":"3ユニットは独立して呼び出されます。保存内容は次の投票から適用されます。人格に共通出力契約を付加します。信頼できる料金情報がなければ費用は不明です。","legacy.782067e40e":"設定を読み込み中…","legacy.5931b694c6":"認証済み設定サービスを使用できないため読み取り専用です","legacy.de38449460":"共通出力契約・読み取り専用・","legacy.8f2cd1c119":"シーンのモデル経路","legacy.e85e589735":"保存済みユニット経路を継承","legacy.76f3d60bb7":"このシーンの固定モデル","legacy.7b7bf8ab6d":"DSH既定","legacy.6542c10ddb":"従来の全体設定","legacy.9a36b187ce":"モデルの既定値","legacy.a3f7a70d76":"人格を読み込み中…","legacy.ffbfd010e2":"本文の差分なし","legacy.7f72f06a88":"シーン","legacy.21a35402c2":"全体の既定に設定","legacy.58fe957c2b":"新しいシーンID（例：my-research）","legacy.e41da2047f":"複製・カスタムシーン作成","legacy.c9431a0d83":"現在の公開バージョン ","legacy.d44e9b3d3b":"名前","legacy.4262c45dc7":"説明","legacy.a0e055a4b2":"Agentによるこのシーンの自動候補選択を許可","legacy.6f4febb1fc":"既定の重要度","legacy.729a62eb6a":"critical・全員一致が必要","legacy.c508ee8267":"シーンの追加指示を編集します。既存ファイルを上書きせず核心人格を継承します","legacy.05d33acf4d":" シーンの追加指示","legacy.5329e3f0ee":"下書きを保存","legacy.5e47b461ff":"シーンのバージョンを公開","legacy.32aeb206c6":"組み込みテンプレートを復元","legacy.5d890b2d78":"実際のsystemプロンプトを確認","legacy.fc9db77d92":"履歴バージョンの選択・比較","legacy.d0e1a5a648":"選択したバージョンに戻す","legacy.4f3ce0a503":" 文字・Token ","legacy.c5f8b850a8":"（推定）・","legacy.03181be82a":"インポート・エクスポート・セッションと分類規則","legacy.17fa3612cf":"優先順位：今回の指定 > セッション固定 > 有効な分類候補 > 全体既定。曖昧な分類は理由を表示し、全体既定を黙って変更しません。","legacy.a0aa6149d1":"公開済みJSONを出力","legacy.6217492182":"出力したシーンJSONを貼り付け、上で新しいIDを入力してください","legacy.05a3620cf6":"新しいシーンとして取り込む","legacy.180580e6b9":"シーンの自動候補","legacy.1aff5c262a":"従来のmagi_voteは既定で保存済み人格を継承","legacy.1e9e6e2ecb":"公開分類規則で研究・コード・運用・人生のキーワードを対応シーンに分類します。不確かな分類は候補にとどめます。","legacy.3ff48f7f19":"実際のDSHセッションID","legacy.c5b29318ac":"このセッションのシーンを固定","legacy.f69d77af48":"Agent連携を有効化","legacy.4efa98ffee":"重要な計画の審議を自動提案","legacy.c1f335e98e":"ツール実行ゲートウェイ","legacy.8bd8acf2a0":"全員一致後に事前承認済み操作を実行へ進める","legacy.43488cb292":"認証情報・プライバシーの送信前確認（必須）","legacy.fc88506993":"モデルの賛成は実行権限ではありません。自動連携は既定で無効です。危険なP3操作には実際のユーザー承認が必要で、宿主の拒否は常に優先されます。","legacy.a74ac5be9c":"宿主の機能：","legacy.28948d435e":"ゲートウェイの動作","legacy.da017817d5":"記録のみ・強制遮断なし","legacy.96fc9bdebf":"強制適用・失敗時は拒否","legacy.b6cfb518a1":"信頼できる料金がない場合はToken予約・呼び出し上限・タイムアウトで制限します。使用量不明の場合も予約を保持し、金額は不明とします。","legacy.cc5631c245":"事前承認の許可リスト（JSON）","legacy.9c2b6efb45":"確認済みの宿主write/editのみ対応します。各規則にはid、toolName、絶対workspace/pathRoot、environment=\"local-reversible\"、maxBytes、maxUses、expiresAtが必要です。backupSha256は任意です。既存ファイルはバックアップされ、shell/MCPは自動承認できません。","legacy.c49a7c1279":"連携ポリシーを保存","legacy.d1338bf046":"P0既知の読み取り専用：宿主経路、追加モデルなし。P1限定的・可逆：宿主ポリシー。P2書き込み：全員一致＋明示的範囲＋バックアップ＋宿主権限、またはユーザー承認。P3動的・危険：毎回承認、環境不明なら拒否。P4宿主の拒否：上書き不可。","legacy.62d142360c":"保存済み・次の審議から適用","legacy.7016fd9964":"← 三賢者の審議に戻る","legacy.f30be77175":"MAGIを読み込み中…","legacy.b0e0cc656b":"手動投票は引き続き使用できます。確信度は正確さではなく、全員の賛成も実行権限を付与しません。","legacy.68634277ce":"手動投票に戻る","legacy.e7a4d34204":"Agentの計画審議","legacy.81fbca77b6":"Agentは重要な研究・工程計画にmagi_review_proposalを使用し、反対後は限られた回数で改訂します。ここで計画履歴とユーザー回答を確認できます。","legacy.40795b78a8":"ユーザーの判断待ち","legacy.b542e92e83":"提案を受け入れる（実行許可ではありません）","legacy.e0a3b21c21":"計画を拒否","legacy.881abdcf90":"計画の改訂を依頼","legacy.038cd527df":"保留中の操作・承認は1回限りで宿主権限も必要","legacy.64d26a4dd0":"セッション ","legacy.32ef9f20da":"・有効期限 ","legacy.6b49340edd":"今回だけ承認","legacy.136de7a8c4":"拒否","legacy.79ab08ec06":"保留中の操作はありません。応答がなければ期限切れで拒否されます。","legacy.863c1e10ad":"監査記録","legacy.7c68e92610":"投票履歴","meta":{"title":"MAGI 三賢人","description":"三つのユニットによる独立審議とエビデンスシステム。"},"models.testConnection":"接続をテスト（モデルを呼び出す）","models.testing":"保存済みルートをテスト中…","models.savedRoute":"保存済みルートをテストします。モデルの変更を先に保存してください。クリックするとモデル料金が発生する場合があります。","models.stubResult":"オフライン Stub テスト成功。実モデルには接続していないため、実接続の性能は示しません。","models.liveResult":"保存済みルートへの接続成功。トークン数はホストの値を使用し、不明な費用は null と表示します。","models.notConnected":"ホストが接続成功を確認していません","models.testFailed":"接続テスト失敗","language.ui":"MAGI の表示言語","language.inherit":"DSH に従う","language.separation":"保存後に適用。表示言語のみ変更し、人格プロンプト、入力、履歴を翻訳・上書きしません。","billing.title":"業務の日次・月次予算（UTC）","billing.explain":"空欄は制限なし。Tokenは保守的に予約し、不明な使用量は予約を維持します。信頼できる価格がない場合、費用上限を設定すると業務モデル呼出しを拒否します。評価予算は別管理です。","billing.dailyMaxCalls":"日次モデル呼出し上限","billing.monthlyMaxCalls":"月次モデル呼出し上限","billing.dailyMaxTokens":"日次Token予約上限","billing.monthlyMaxTokens":"月次Token予約上限","billing.dailyMaxCost":"日次費用上限（価格不明時は拒否）","billing.monthlyMaxCost":"月次費用上限（価格不明時は拒否）","group.deliberation":"審議プロトコル","group.codeReview":"コードレビュー","protocol.independent":"独立投票","protocol.selective_critique":"選択的相互批評","protocol.full_critique":"完全相互批評","cd.trace":"審議の軌跡","cd.evidenceHash":"凍結証拠のSHA256","cd.unit":"ユニット","cd.initial":"初回","cd.final":"最終","cd.change":"変更理由","cd.unchanged":"元の投票を保持","cd.critiques":"対象を絞った質疑","cd.unresolved":"未解決の相違","cd.usage":"使用量と予算","cd.incomplete":"審議は未完了です。自動実行には進めません。","cd.suggestedFix":"修正案","cd.verification":"検証方法・状態","cd.history":"状態履歴と検証根拠","cd.status":"Findingの状態","cd.reason":"操作者の理由","cd.updateStatus":"Findingの状態を更新","cd.findings":"コード Finding","cd.findingWarning":"位置が正しくても欠陥の証明にはなりません。修正の検証には宿主の検査が必要で、モデルの合意は実行権限を付与しません。","cd.cleanup":"この審査スナップショットを削除（Findingと証拠は保持）","cd.permission":"既定では独立投票です。質疑とコード審査には証拠機能の有効化が必要です。未完了なら実行を拒否し、DSH権限は変更しません。検査器はユーザーが保存し、モデルはIDのみ選択します。","cd.invalidJson":"無効なJSONの下書きを保持しました。保存できません","cd.progress":"質疑の進捗","cd.protocol":"今回の方式","cd.defaultProtocol":"全体の既定方式","cd.sceneProtocols":"シーンの上書き規則","cd.triggers":"実質的相違の種類（カンマ区切り）","cd.maxRounds":"質疑の最大回数（0〜1）","cd.maxCallsPerRound":"各段階の最大呼び出し数","cd.maxCalls":"タスクの最大呼び出し数","cd.maxTokens":"タスクのToken予約上限","cd.maxCost":"タスク費用上限（空欄は未設定・料金不明なら制限付き呼び出しを拒否）","cd.timeoutMs":"タスクのタイムアウト（ミリ秒）","cd.requireComplete":"実行承認へ進む前に質疑完了を必須にする","cd.saveDetailedTrace":"公開された質疑の詳細を保存","cd.enabled":"Findingシステムを有効化","cd.scope":"既定の審査範囲","cd.severity":"重大度フィルター（カンマ区切り）","cd.deduplication":"重複の照合方法","cd.maxFiles":"審査あたりの最大ファイル数","cd.maxBytes":"コード資料の最大バイト数","cd.maxFindings":"ユニットあたりのFinding上限","cd.maxStoredReviews":"審査履歴の上限（到達時は停止・自動削除なし）","cd.checks":"ユーザー承認済み検査器（JSON id/role/command・明示したnode --testファイルのみ）","cd.nonVoting":"コード主張（投票なし）","cd.crossEnabled":"自動相互質疑を有効にする","cd.checkCriticalEvidenceConflict":"全員一致でも重要な証拠の矛盾を確認","cd.scene.inherit":"継承","cd.scene.on":"有効（既定の方式）","cd.scene.off":"自動質疑を無効","cd.crossOn":"質疑：有効","cd.crossOff":"質疑：全体設定で無効","cd.noMaterial":"独立投票が完了しました。質疑が必要な実質的相違はありませんでした。","cd.crossSceneOff":"質疑：このシーンでは自動質疑が無効","eval.crossDataset":"有限質疑の対照評価 v2 · 研究 / コード / 一般 / 安全","cd.noVerifiableEvidence":"独立投票が完了しました。争点を検証できる資料がないため質疑を追加しませんでした。","cd.triggerDisabled":"独立投票が完了しました。この相違の種類は設定された質疑の対象外です。","group.synthesisLanguage":"統合と言語","language.output":"モデルの回答言語","language.input":"ユーザー入力に合わせる","language.dsh":"DSHの表示言語に合わせる","language.zh-CN":"简体中文","language.en":"English","language.ja":"日本語","language.persona":"人格本文のバージョンは保持されます。言語設定は回答表現のみを変え、投票や権限を変えません。","synthesis.title":"統合報告 / DELIBERATOR","synthesis.configuration":"第4統合器・投票権なし","synthesis.enabled":"統合器を有効化","synthesis.mode":"呼び出し方式","synthesis.off":"無効","synthesis.on_demand":"オンデマンド（ユーザーが開始）","synthesis.automatic":"自動（審議の完了後）","synthesis.prompt":"統合器専用のSystem Prompt","synthesis.restore":"統合器の既定プロンプトを復元","synthesis.timeoutMs":"統合器タイムアウト（ミリ秒）","synthesis.maxTokens":"統合器の最大出力Token","synthesis.maxInputTokens":"入力予約上限（保守的な推定）","synthesis.maxCost":"費用上限（空欄は料金不明・上限には信頼できる料金が必要）","synthesis.passTemperature":"温度を送信（対応Providerのみ）","synthesis.temperature":"温度","synthesis.boundary":"統合報告は第4票を追加せず、結論や権限を変更しません。自動呼び出しはここでユーザーが有効化し、追加費用が発生し得ます。","synthesis.generate":"統合報告を生成","synthesis.copy":"報告をコピー","synthesis.copied":"コピー済み","synthesis.export":"統合報告を出力","synthesis.summary":"要約","synthesis.unitSummaries":"記録された各ユニットの立場","synthesis.dissentSummary":"少数意見","synthesis.agreements":"一致点","synthesis.disagreements":"主要な相違","synthesis.factualDisputes":"事実の争点","synthesis.methodDisputes":"方法の争点","synthesis.valueDisputes":"価値観の争点","synthesis.evidenceGaps":"証拠の不足","synthesis.recommendedNextSteps":"推奨する次の手順","synthesis.questionsForUser":"ユーザーへの確認事項","synthesis.limitations":"制限と追加検証","synthesis.evidenceReferences":"証拠の参照","synthesis.disclaimer":"文章はモデルの解釈であり、独立した事実検証や実行許可ではありません。元の投票と反対理由が基準です。","synthesis.fallback":"統合に成功しませんでした。元の記録から決定的な要約を表示します。","synthesis.incomplete":"元の審議は未完了です。統合報告はその状態を変えません。","synthesis.failed":"統合に失敗しました。元の投票は保持されます。","synthesis.timeout":"統合器がタイムアウトしました。元の投票は保持されます。","synthesis.cancelled":"統合を中止しました。元の投票は保持されます。","synthesis.budget_exhausted":"統合器の予算を超えたため追加呼び出しを停止しました。","error.authentication":"宿主認証またはブラウザー信頼確認に失敗しました。","error.conflict":"設定が更新されました。再読み込みして確認後に保存してください。","error.permission":"書き込み権限または同一オリジンの条件を満たしていません。","error.budget":"予算または料金の確認条件を満たしていません。上限は拡大されていません。","error.timeout":"呼び出しがタイムアウトしました。状態を確認してから再試行してください。","error.cancelled":"操作を中止しました。","error.notFound":"指定された記録が見つかりません。","error.disabled":"この機能は無効です。宿主設定を確認してください。","error.unavailable":"必要なサービスを使用できません。診断を確認してください。","error.invalid":"入力または設定が無効です。元の設定は保持されています。","error.request":"リクエストに失敗しました。診断または元の記録を確認してください。","error.failureMarker":"失敗","status.queued":"待機中","status.running":"実行中","status.completed":"完了","status.failed":"失敗","status.timeout":"タイムアウト","status.cancelled":"中止","status.interrupted":"宿主再起動で中断","status.budget_exhausted":"予算超過","status.incomplete":"未完了","status.open":"未対応","status.acknowledged":"確認済み","status.fix_pending_verification":"修正の検証待ち","status.verified_fixed":"修正検証済み","status.still_present":"問題が残存","status.false_positive":"誤検知","status.wontfix":"修正しない","status.needs_information":"情報不足","scene.general":"一般的な判断","scene.life":"人生の判断","scene.research":"研究の判断","scene.code":"コード開発","scene.operations":"危険な操作と権限","persona.scientist":"科学者","persona.mother":"母親","persona.woman":"女性","stance.approve":"承認","stance.reject":"拒否","stance.failed":"失敗・未完了","verdict.VETO":"否決","verdict.INCOMPLETE":"未完了","main.status":"状態：","main.standby":"── 待機 ──","main.skip":"アニメーションを省略 ▸▸","main.unknownProvider":"不明なProvider","main.unknownModel":"不明なModel","main.personaHash":"人格 SHA256 ","main.tokens":"Token 入力/出力：","main.unknownCost":"・費用：不明","main.failedVote":"呼び出し失敗・従来の保守的処理であり実際の反対票ではありません","main.pendingVote":"── 判断待ち ──","main.pendingLabel":"判断待ち","main.criticalRule":"CRITICAL・全員一致かつ宿主の許可が必要","main.shortPlaceholder":"審議事項…（Enterで投票）","main.questionLabel":"議題","main.normal":"通常","main.critical":"重要","main.voting":"投票中…","main.submit":"投票","main.back":"← 会話に戻る","main.question":"議題","main.placeholder":"審議事項…（Enterで投票・Shift+Enterで改行）","main.context":"背景","main.filled":"・入力済み","main.contextPlaceholder":"背景・制約・既知の情報…","main.contextLabel":"背景","main.failure":"故障","main.proposal":"提訴","main.verdict":"決議","main.unanimous":"・全員一致","main.thinking":"分析中","main.display":"表示モード","main.detail":"詳細","main.terminal":"端末","main.ledgerError":"履歴を読み込めません：","main.noSse":"EventSourceを使用できないためライブ更新は無効です。","main.reconnecting":"ライブ接続が切断されました。再接続中…","main.sseError":"ライブ接続失敗：","main.voteError":"投票リクエスト失敗：","main.returnError":"会話に戻れません：","main.empty":"SYSTEM STANDBY — 三賢者への議題を入力してください","main.hint":"3ユニットが独立投票します。通常は多数決、重要事項は全員一致。Enterで投票・Shift+Enterで改行。","main.noOutput":"（出力なし）","main.result":"MAGI投票結果","main.openTitle":"MAGI三賢者パネルを開く","main.open":"MAGIを開く","main.sidebar":"MAGI 三賢者","verdict.APPROVE":"承認","verdict.REJECT":"拒否","diagnostics.original":"元の診断","severity.critical":"致命的","severity.high":"高","severity.medium":"中","severity.low":"低","severity.info":"情報","phase.initial":"独立投票","phase.disagreement-detection":"相違の検出","phase.critique":"対象を絞った質疑","phase.revision":"独立した再判断","phase.finished":"終了","synthesis.originalDissent":"元の反対理由（変更なし）","protocol.triad-synthesizer":"独立3ユニット＋統合器","export.caseVersion":"題庫バージョン","export.rows":"記録数","export.contract":"出力契約の有効率","export.latency":"平均遅延（ミリ秒）","export.fingerprint":"指紋"}};
        function currentDshLanguage(){let active='zh-CN';try{active=HOST_CTX?.locale?.getSnapshot?.().active||navigator.language||active;}catch(_){}return /^ja/i.test(active)?'ja':/^en/i.test(active)?'en':'zh-CN';}
        function currentUiLanguage(){
            if (MAGI_UI_LANGUAGE !== 'inherit') return MAGI_UI_LANGUAGE;
            let active='zh-CN';
            try { active=HOST_CTX?.locale?.getSnapshot?.().active || navigator.language || active; } catch (_) {}
            return /^ja/i.test(active)?'ja':/^en/i.test(active)?'en':'zh-CN';
        }
        function t(key){if(MAGI_UI_LANGUAGE==='inherit'&&typeof HOST_CTX?.locale?.bind==='function'){const value=HOST_CTX.locale.bind('dsh-plugin-magi')(key);if(typeof value==='string'&&value!==key)return value;}const locale=MAGI_LOCALES[currentUiLanguage()];const value=locale[key]||MAGI_LOCALES['zh-CN'][key];return typeof value==='string'?value:(locale['error.unavailable']||'Unavailable');}


		/* ------------------------------------------------------------------ *
		 * Styles. Injected at runtime into a dedicated style[data-plugin-css]  *
		 * tag, exactly like the official client plugins. Only --magi-* custom  *
		 * properties are declared; no global --dsw-* token is ever written.    *
		 * ------------------------------------------------------------------ */
		const CSS = [
            '.magi-synthesis{overflow-wrap:anywhere}.magi-synthesis pre{white-space:pre-wrap;overflow-wrap:anywhere}.magi-deliberator-settings{margin-top:24px;min-width:0}.magi-deliberator-settings textarea{width:100%;box-sizing:border-box}.magi-native-settings select,.magi-native-settings input{max-width:100%}',
            '.magi-evidence button,.magi-evidence input,.magi-evidence select{background:#070a08;color:#39ff14;border:1px solid #1b4a2e;font:inherit;padding:4px 6px}.magi-deliberation td,.magi-deliberation th{text-align:left;padding:3px 8px;vertical-align:top}',
            '.magi-v3-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:9px 12px;border-bottom:1px solid var(--magi-line)}.magi-v3-section{padding:12px}.magi-v3 fieldset{border:0;padding:0;min-width:0}.magi-v3 button,.magi-v3-toolbar button{background:#0b0f0c;color:#39ff14;border:1px solid #1b4a2e;padding:6px 10px;cursor:pointer}.magi-v3 button:disabled{opacity:.45;cursor:default}.magi-v3 button[aria-pressed=true]{border-color:#39ff14}.magi-v3 input,.magi-v3 select,.magi-v3 textarea,.magi-v3-toolbar select{max-width:100%;background:#070a08;color:#39ff14;border:1px solid #1b4a2e;padding:6px;font:inherit}.magi-v3 textarea{width:100%}.magi-v3 label{display:flex;gap:6px;flex-direction:column;margin:6px 0}.magi-v3 .magi-v3-toggle{flex-direction:row}.magi-v3 pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;padding:8px;border:1px solid #123021}.magi-v3 h3,.magi-v3 h4{color:#39ff14}.magi-v3 article{margin:12px 0}',

            '.magi-settings{align-items:start}.magi-setting-card{gap:10px}.magi-setting-card fieldset{border:0;padding:0;min-width:0}.magi-setting-field{display:flex;flex-direction:column;gap:4px;margin-bottom:12px}.magi-setting-field input,.magi-setting-field select,.magi-setting-field textarea{width:100%;background:#070a08;color:#39ff14;border:1px solid #1b4a2e;border-radius:2px;padding:7px;font:inherit}.magi-setting-field input[type=checkbox]{width:auto;align-self:start}.magi-setting-card .magi-facts{overflow-wrap:anywhere}.magi-setting-card button{margin:4px}.magi-setting-card fieldset:disabled{opacity:.55}@media(max-width:850px){.magi-units.magi-settings{grid-template-columns:1fr}}',

			'.magi-panel{--magi-bg:#070a08;--magi-panel:#0b0f0c;--magi-panel-2:#0d130f;--magi-line:#123021;--magi-line-2:#1b4a2e;--magi-green:#39ff14;--magi-green-dim:#2fd44b;--magi-green-dark:#1f7a35;--magi-red:#ff2b2b;--magi-orange:#ff8c00;--magi-cyan:#35d6d6;--magi-font:var(--ds-font-family-code,Consolas,monospace);box-sizing:border-box;position:relative;isolation:isolate;background:var(--magi-bg);color:var(--magi-green-dim);border:1px solid var(--magi-line);border-radius:2px;font-family:var(--magi-font);font-size:13px;line-height:1.55;padding:0;overflow:hidden;text-align:left}',
			'.magi-panel *,.magi-card *{box-sizing:border-box}',
			'.magi-panel::after{content:"";position:absolute;inset:0;z-index:5;pointer-events:none;background:repeating-linear-gradient(to bottom,rgba(57,255,20,.05) 0 1px,rgba(0,0,0,0) 1px 3px)}',
			'.magi-panel[data-crt="off"]::after{display:none}',
			'.magi-panel[data-crt="on"]{text-shadow:0 0 6px rgba(57,255,20,.35)}',
			'.magi-body{position:relative;z-index:1}',
			'.magi-header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--magi-line);background:linear-gradient(180deg,var(--magi-panel-2),var(--magi-panel));padding:9px 12px}',
			'.magi-header-left{display:flex;align-items:center;gap:10px;min-width:0}',
			'.magi-system{color:var(--magi-green);font-weight:700;letter-spacing:.22em;font-size:14px;text-shadow:0 0 10px rgba(57,255,20,.45)}',
			'.magi-header-right{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;font-size:11.5px}',
			'.magi-decision{color:var(--magi-green-dim);letter-spacing:.06em}',
			'.magi-decision b{color:var(--magi-green);font-weight:600}',
			'.magi-timestamp{color:var(--magi-cyan);font-variant-numeric:tabular-nums;letter-spacing:.04em}',
			'.magi-alertbar{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--magi-red);background:rgba(255,43,43,.09);color:var(--magi-red);padding:7px 12px;font-size:12px;font-weight:600;letter-spacing:.1em}',
			'.magi-alertbar-dot{width:8px;height:8px;flex:none;background:var(--magi-red);box-shadow:0 0 8px var(--magi-red);animation:magi-pulse 1.1s steps(2,end) infinite}',
			'.magi-units{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--magi-line)}',
			'.magi-unit{background:var(--magi-panel);padding:9px 10px 11px;min-width:0;display:flex;flex-direction:column;gap:7px;position:relative}',
			'.magi-unit[data-state="analyzing"]{background:linear-gradient(180deg,rgba(255,140,0,.06),var(--magi-panel))}',
			'.magi-unit[data-state="output"]{background:linear-gradient(180deg,rgba(57,255,20,.05),var(--magi-panel))}',
			'.magi-unit[data-state="error"]{background:linear-gradient(180deg,rgba(255,43,43,.08),var(--magi-panel))}',
			'.magi-unit.flash{animation:magi-flash .18s steps(2,end) 1}',
			'.magi-unit-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}',
			'.magi-unit-name{color:var(--magi-green);font-weight:700;letter-spacing:.08em;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
			'.magi-unit-role{color:var(--magi-green-dim);font-size:11.5px;letter-spacing:.22em;opacity:.85}',
			'.magi-lamp{display:flex;align-items:center;gap:5px;flex:none;font-size:10.5px;letter-spacing:.1em}',
			'.magi-lamp i{width:9px;height:9px;border-radius:50%;background:var(--magi-green-dark);display:inline-block}',
			'.magi-lamp[data-state="standby"]{color:var(--magi-green-dark)}',
			'.magi-lamp[data-state="analyzing"]{color:var(--magi-orange)}',
			'.magi-lamp[data-state="analyzing"] i{background:var(--magi-orange);box-shadow:0 0 8px var(--magi-orange);animation:magi-pulse .5s steps(2,end) infinite}',
			'.magi-lamp[data-state="output"]{color:var(--magi-green)}',
			'.magi-lamp[data-state="output"] i{background:var(--magi-green);box-shadow:0 0 8px var(--magi-green)}',
			'.magi-lamp[data-state="error"]{color:var(--magi-red)}',
			'.magi-lamp[data-state="error"] i{background:var(--magi-red);box-shadow:0 0 8px var(--magi-red)}',
			'.magi-reason{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--magi-green-dim);font-size:12px;min-height:74px;max-height:190px;overflow-y:auto;scrollbar-width:thin}',
			'.magi-caret{display:inline-block;width:7px;height:13px;margin-left:1px;background:var(--magi-green);vertical-align:-2px;animation:magi-blink .9s steps(2,end) infinite}',
			'.magi-muted{color:var(--magi-green-dark)}',
			'.magi-facts{display:flex;flex-direction:column;gap:4px;font-size:11px}',
			'.magi-facts summary{cursor:pointer;color:var(--magi-green-dark);letter-spacing:.06em;outline:none}',
			'.magi-facts summary:hover{color:var(--magi-green-dim)}',
			'.magi-facts ul{margin:4px 0 0;padding-left:14px}',
			'.magi-facts li{color:var(--magi-green-dark);overflow-wrap:anywhere}',
			'.magi-facts li b{color:var(--magi-red);font-weight:500}',
			'.magi-stance{align-self:flex-start;border:1px solid var(--magi-line-2);padding:1px 9px;font-size:12px;font-weight:700;letter-spacing:.16em}',
			'.magi-stance[data-stance="approve"]{color:var(--magi-green);border-color:var(--magi-green);box-shadow:inset 0 0 12px rgba(57,255,20,.12)}',
			'.magi-stance[data-stance="reject"]{color:var(--magi-red);border-color:var(--magi-red);box-shadow:inset 0 0 12px rgba(255,43,43,.14)}',
			'.magi-stance[data-stance="none"]{color:var(--magi-green-dark);border-color:var(--magi-line);letter-spacing:.1em}',
			'.magi-stance small{font-size:10px;letter-spacing:.08em;margin-left:5px;opacity:.85}',
			'.magi-conf{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--magi-green-dark);letter-spacing:.06em}',
			'.magi-conf-bar{flex:1;height:4px;background:#0a1a0f;border:1px solid var(--magi-line);position:relative;min-width:30px}',
			'.magi-conf-bar i{position:absolute;inset:0 auto 0 0;background:var(--magi-green-dark)}',
			'.magi-summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid var(--magi-line);border-bottom:1px solid var(--magi-line);background:var(--magi-panel-2);padding:8px 12px;font-size:12px}',
			'.magi-tally{display:flex;align-items:center;gap:6px;color:var(--magi-green-dim);letter-spacing:.14em;font-weight:700}',
			'.magi-tally .magi-dots{display:flex;gap:3px}',
			'.magi-tally .magi-dots i{width:9px;height:9px;display:inline-block;border:1px solid var(--magi-line-2)}',
			'.magi-tally .magi-dots i[data-stance="approve"]{background:var(--magi-green)}',
			'.magi-tally .magi-dots i[data-stance="reject"]{background:var(--magi-red)}',
			'.magi-verdict{display:flex;align-items:baseline;gap:6px;font-weight:700;letter-spacing:.1em}',
			'.magi-verdict[data-verdict="APPROVE"]{color:var(--magi-green)}',
			'.magi-verdict[data-verdict="REJECT"]{color:var(--magi-red)}',
			'.magi-verdict[data-verdict="VETO"]{color:var(--magi-red);text-shadow:0 0 10px rgba(255,43,43,.5)}',
			'.magi-verdict small{font-size:11px;letter-spacing:.14em;opacity:.85}',
			'.magi-chip{border:1px solid var(--magi-line-2);color:var(--magi-green-dim);padding:0 6px;font-size:10.5px;letter-spacing:.14em}',
			'.magi-chip[data-kind="critical"]{border-color:var(--magi-red);color:var(--magi-red)}',
			'.magi-chip[data-kind="unanimous"]{border-color:var(--magi-green);color:var(--magi-green);box-shadow:inset 0 0 10px rgba(57,255,20,.14)}',
			'.magi-chip[data-kind="meta"]{border-color:var(--magi-line);color:var(--magi-green-dark)}',
			'.magi-notes{margin:0;padding:6px 12px 8px;list-style:none;font-size:11px;color:var(--magi-green-dark);border-bottom:1px solid var(--magi-line)}',
			'.magi-notes li::before{content:"// ";color:var(--magi-green-dark)}',
			'.magi-composer{display:flex;flex-direction:column;gap:8px;padding:10px 12px;background:var(--magi-panel-2)}',
			'.magi-composer label.magi-field{display:flex;flex-direction:column;gap:4px;font-size:10.5px;letter-spacing:.18em;color:var(--magi-green-dark)}',
			'.magi-textarea{width:100%;background:#060807;color:var(--magi-green);border:1px solid var(--magi-line);border-radius:1px;font-family:var(--magi-font);font-size:12.5px;padding:6px 8px;outline:none;resize:vertical}',
			'.magi-textarea:focus{border-color:var(--magi-green-dark);box-shadow:0 0 0 1px rgba(47,212,75,.25)}',
			'.magi-textarea::placeholder{color:#17422a}',
			/* 入口按钮渲染在会话输入区（.magi-panel 之外），所以变量要在这里再声明一次 */
			'.magi-dock{--magi-panel:#0b0f0c;--magi-line-2:#1b4a2e;--magi-green:#39ff14;--magi-font:var(--ds-font-family-code,Consolas,monospace);display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid var(--magi-line-2);border-radius:2px;background:var(--magi-panel);color:var(--magi-green);font-family:var(--magi-font);font-size:11.5px;letter-spacing:.16em;cursor:pointer;transition:background .15s ease,border-color .15s ease}',
			'.magi-dock:hover{background:rgba(57,255,20,.08);border-color:var(--magi-green)}',
			'.magi-dock:focus-visible{outline:1px solid var(--magi-green);outline-offset:1px}',
			'.magi-dock-dot{width:7px;height:7px;border-radius:50%;background:var(--magi-green);box-shadow:0 0 6px var(--magi-green);display:inline-block;flex:none}',
			'.magi-context-toggle{align-self:flex-start;background:none;border:0;color:var(--magi-green-dark);font-family:var(--magi-font);font-size:11px;cursor:pointer;padding:0;letter-spacing:.08em}',
			'.magi-context-toggle:hover{color:var(--magi-green-dim)}',
			'.magi-composer-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
			'.magi-seg{display:flex;align-items:center;gap:0;border:1px solid var(--magi-line)}',
			'.magi-seg button{background:none;border:0;color:var(--magi-green-dark);font-family:var(--magi-font);font-size:11.5px;padding:4px 12px;cursor:pointer;letter-spacing:.1em}',
			'.magi-seg button+button{border-left:1px solid var(--magi-line)}',
			'.magi-seg button[aria-pressed="true"]{background:rgba(57,255,20,.1);color:var(--magi-green)}',
			'.magi-seg button[aria-pressed="true"][data-crit="critical"]{background:rgba(255,43,43,.12);color:var(--magi-red)}',
			'.magi-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
			'.magi-btn{background:none;border:1px solid var(--magi-green-dark);color:var(--magi-green);font-family:var(--magi-font);font-size:12px;font-weight:700;letter-spacing:.22em;padding:5px 18px;cursor:pointer}',
			'.magi-btn:hover:not(:disabled){background:rgba(57,255,20,.1)}',
			'.magi-btn:disabled{border-color:var(--magi-line);color:var(--magi-green-dark);cursor:not-allowed}',
			'.magi-btn[data-variant="ghost"]{border-color:var(--magi-line-2);color:var(--magi-green-dim);font-weight:500;letter-spacing:.1em;padding:4px 10px}',
			'.magi-hint{font-size:10.5px;color:var(--magi-green-dark);letter-spacing:.04em}',
			'.magi-error{margin:8px 12px;border:1px solid var(--magi-red);color:var(--magi-red);background:rgba(255,43,43,.08);padding:6px 8px;font-size:11.5px;overflow-wrap:anywhere}',
			'.magi-empty{padding:22px 12px;text-align:center;color:var(--magi-green-dark);letter-spacing:.24em;font-size:12px}',
			'.magi-card{background:var(--magi-panel);border:1px solid var(--magi-line);color:var(--magi-green-dim);font-family:var(--magi-font);font-size:12px;padding:8px 10px;display:flex;flex-direction:column;gap:7px;text-align:left}',
			'.magi-card-title{display:flex;align-items:center;gap:8px;font-size:10.5px;letter-spacing:.2em;color:var(--magi-green);border-bottom:1px solid var(--magi-line);padding-bottom:5px}',
			'.magi-card-title .magi-spacer{flex:1}',
			'.magi-card-q{color:var(--magi-green-dim);font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}',
			'.magi-card-units{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
			'.magi-card-unit{border:1px solid var(--magi-line);padding:5px 6px;display:flex;flex-direction:column;gap:4px;min-width:0}',
			'.magi-card-unit b{color:var(--magi-green);font-size:10.5px;letter-spacing:.06em;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.magi-card-reason{color:var(--magi-green-dark);font-size:11px;max-height:66px;overflow:hidden;overflow-wrap:anywhere}',
			'.magi-pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--magi-green-dim);font-family:var(--magi-font);font-size:11.5px;max-height:300px;overflow:auto}',
			'.magi-panel[data-theme="light"]{--magi-bg:#101312;--magi-panel:#141917;--magi-panel-2:#161c19;text-shadow:none}',
			'.magi-panel[data-theme="light"]::after{opacity:.35}',
			'.magi-panel[data-reduced="true"]::after,.magi-panel[data-reduced="true"] .magi-alertbar-dot,.magi-panel[data-reduced="true"] .magi-lamp i,.magi-panel[data-reduced="true"] .magi-caret{animation:none}',
			'.magi-panel[data-reduced="true"] .magi-unit.flash{animation:none}',
			'@keyframes magi-pulse{0%,49%{opacity:1}50%,100%{opacity:.25}}',
			'@keyframes magi-blink{0%,49%{opacity:1}50%,100%{opacity:0}}',
			'@keyframes magi-flash{0%{box-shadow:inset 0 0 0 1px var(--magi-green),0 0 18px rgba(57,255,20,.45)}100%{box-shadow:none}}',
			'@media (max-width:640px){.magi-units,.magi-card-units{grid-template-columns:1fr}}',
			'@media (prefers-reduced-motion:reduce){.magi-panel::after,.magi-alertbar-dot,.magi-lamp i,.magi-caret,.magi-unit.flash,.magi-term-shape.is-thinking{animation:none}}',
			/* ── 铺满主视图区 ────────────────────────────────────────────────
			 * 宿主中间栏（.BynINW_centerCol）是 flex 列、底色取自当前主题（浅色主题＝白），
			 * 而槽贴片外层是 display:contents —— 面板本身就是中间栏的 flex 子项。
			 * 面板默认只有内容高度，下方于是露出一大块宿主底色。这里让面板撑满：
			 * 内容不足时占满整栏，内容过高时由棋盘区内部滚动。
			 * 面板自身继续保持 overflow:hidden，CRT 扫描线覆盖层才会固定在可视区、不被滚走。 */
			'.magi-panel{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}',
			'.magi-panel>*{flex:0 0 auto}',
			'.magi-panel>.magi-body{flex:1 1 auto;min-height:0;overflow:auto}',
			'.magi-panel>.magi-empty{flex:1 1 auto;display:flex;align-items:center;justify-content:center}',
			/* ── 端末模式（terminal）──────────────────────────────────────────
			 * 参考原作的三盾三角盘面：蓝＝承認、红＝拒否、琥珀＝待決，
			 * 橙色连线汇到中心 MAGI。此模式不输出理由，颜色即结论。 */
			'.magi-panel[data-mode="terminal"]{--magi-amber:#ff8c00}',
			'.magi-term{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:10px 12px 0;gap:6px}',
			'.magi-term-top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;border-bottom:2px solid var(--magi-amber);padding-bottom:6px}',
			'.magi-term-top .magi-mode{align-self:center;margin-top:8px}',
			'.magi-term-top .magi-mode button{border-color:rgba(255,140,0,.5);color:#c98a3c}',
			'.magi-term-top .magi-mode button[aria-pressed="true"]{background:rgba(255,140,0,.16);border-color:var(--magi-amber);color:#ffd08a}',
			'.magi-term-brief{min-width:0}',
			'.magi-term-verdict{flex:0 0 auto;text-align:right}',
			'.magi-term-kanji{color:var(--magi-amber);font-size:22px;font-weight:700;letter-spacing:.34em;line-height:1.1;text-shadow:0 0 10px rgba(255,140,0,.45)}',
			'.magi-term-rows{margin-top:3px}',
			'.magi-term-row{display:flex;gap:6px;font-size:11px;line-height:1.45;letter-spacing:.1em;color:var(--magi-amber);white-space:nowrap}',
			'.magi-term-key{opacity:.72}',
			'.magi-term-val{color:#ffd08a}',
			'.magi-term-question{margin-top:5px;max-width:54ch;font-size:11.5px;line-height:1.45;color:#9a7638;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
			'.magi-term-slot{margin-top:4px;min-width:108px;padding:5px 14px;border:2px solid;font-size:19px;font-weight:700;letter-spacing:.26em;text-align:center;text-shadow:none}',
			'.magi-term-sub{margin-top:4px;font-size:10.5px;letter-spacing:.14em;color:var(--magi-amber);opacity:.8}',
			'.magi-term-board{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center}',
			'.magi-term-svg{width:100%;height:100%;max-height:100%}',
			'.magi-term-magi{font-family:var(--magi-font);font-size:24px;font-weight:700;letter-spacing:.2em;fill:#ff8c00}',
			'.magi-term-name{font-family:var(--magi-font);font-size:22px;font-weight:700}',
			'.magi-term-stance{font-family:var(--magi-font);font-size:13.5px;letter-spacing:.2em;opacity:.9}',
			'.magi-term-shape{transition:fill .25s ease}',
			/* 思考中：浅绿 ↔ 黑 高频闪烁；周期与相位由 beat 随机给定，三台互不同步。
			 * 文字加一圈深色描边，才能在这种底色上始终读得清。 */
			'@keyframes magi-think-fill{0%,22%{fill:#5ef07a}22.5%,46%{fill:#04120a}46.5%,66%{fill:#9cffb2}66.5%,86%{fill:#04120a}86.5%,100%{fill:#5ef07a}}',
			'.magi-term-shape.is-thinking{stroke:#5ef07a;animation-name:magi-think-fill;animation-timing-function:linear;animation-iteration-count:infinite}',
			'.magi-term-name.on-flicker,.magi-term-stance.on-flicker{fill:#ffffff;stroke:#04120a;stroke-width:3px;paint-order:stroke;stroke-linejoin:round}',
			'.magi-term-shape.is-live{animation:magi-term-pulse 1.1s ease-in-out infinite}',
			'@keyframes magi-term-pulse{0%,100%{opacity:1}50%{opacity:.55}}',
			'.magi-composer-compact{border-top:1px solid var(--magi-line);padding:8px 12px 9px}',
			'.magi-composer-compact .magi-input-line{flex:1 1 auto;min-width:0;height:30px;resize:none}',
			'.magi-panel>.magi-term{flex:1 1 auto;min-height:0}',
            '.magi-native-settings{color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.6;min-width:0}.magi-native-settings *{box-sizing:border-box}.magi-native-settings h2{font-size:18px;margin:0 0 16px}.magi-native-settings h3{font-size:15px;color:inherit;margin:12px 0}.magi-native-settings nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}.magi-native-settings label,.magi-native-settings .magi-setting-field{display:flex;flex-direction:column;gap:5px;margin:10px 0}.magi-native-settings input,.magi-native-settings select,.magi-native-settings textarea,.magi-native-settings button{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);padding:7px 10px;font:inherit;max-width:100%}.magi-native-settings textarea{width:100%;resize:vertical;min-height:160px}.magi-native-settings input[type=checkbox]{align-self:start}.magi-native-settings button{cursor:pointer;margin:3px}.magi-native-settings button:hover,.magi-native-settings button[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover)}.magi-native-settings button:disabled{cursor:default;opacity:.55}.magi-native-settings :focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}.magi-native-settings fieldset{border:0;min-width:0;padding:0}.magi-native-settings .magi-units,.magi-native-settings .magi-unit,.magi-native-settings .magi-setting-card{display:block;background:transparent;color:inherit;border:0;padding:0}.magi-native-settings .magi-unit-name,.magi-native-settings .magi-facts,.magi-native-settings .magi-notes,.magi-native-settings .magi-v3-section,.magi-native-settings .magi-v3-toolbar{color:inherit;font:inherit;background:none;border:0;padding:0;letter-spacing:normal}.magi-native-settings .magi-v3-toolbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.magi-native-settings pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;font-size:12px}.magi-native-settings [role=alert]{color:var(--dsw-alias-label-error,#d33)}.magi-native-settings .magi-v3-toggle{flex-direction:row;align-items:center}.magi-native-settings .magi-v3-toggle input{align-self:center}.magi-evidence{padding:10px 12px;overflow-wrap:anywhere}.magi-evidence details{margin:8px 0}.magi-evidence pre{white-space:pre-wrap}.magi-eval-chart{display:grid;grid-template-columns:auto minmax(30px,1fr);gap:8px;align-items:center}.magi-eval-chart meter{width:100%}@media(max-width:520px){.magi-native-settings nav{gap:2px}.magi-native-settings button{padding:6px}.magi-native-settings .magi-v3-toolbar{display:block}}',
		].join("\n");

		const tagId = "dsh-plugin-magi/MagiPanel.module.css";
		if (typeof document !== "undefined" && document.querySelector('style[data-plugin-css=' + JSON.stringify(tagId) + ']') === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-plugin-magi";
			tag.dataset.pluginCss = tagId;
			tag.textContent = CSS;
			document.head.appendChild(tag);
		}

		/* ------------------------------------------------------------------ *
		 * Vocabulary — must stay byte-aligned with MAGI-数据模型.md            *
		 * ------------------------------------------------------------------ */
		const UNITS = [
			{ unit: "MELCHIOR-1", role: 'persona.scientist' },
			{ unit: "BALTHASAR-2", role: 'persona.mother' },
			{ unit: "CASPER-3", role: 'persona.woman' },
		];
		const UNIT_NAMES = UNITS.map((entry) => entry.unit);
		const UNIT_STATES = ["standby", "analyzing", "output", "error"];
		const STANCE_EN = {approve:'YES',reject:'NO',failed:'FAILED'};
        function stanceLabel(stance){return ['approve','reject','failed'].includes(stance)?t('stance.'+stance):String(stance);}
        const VERDICT_LABEL={APPROVE:true,REJECT:true,VETO:true,INCOMPLETE:true};
        function verdictLabel(verdict){return {zh:VERDICT_LABEL[verdict]?t('verdict.'+verdict):String(verdict),en:String(verdict)};}
        const TYPE_INTERVAL_MS = 1000 / 35;
		const MAX_CHUNK = 6;

		/**
		 * Layout service handle, captured when the root context exposes one. It is never
		 * assumed to exist: the "转到主视图" button renders only when `selectPanel` is
		 * actually callable on this object.
		 */
		var LAYOUT = null;
		/** Root context kept for lazy service lookup (a service may be provided after apply()). */
		var HOST_CTX = null;

		/** Resolve the layout service lazily; never assume it exists. */
		function layoutFace() {
			if (LAYOUT !== null && typeof LAYOUT.selectPanel === "function") return LAYOUT;
			try {
				const candidate = HOST_CTX === null ? undefined : HOST_CTX.layout;
				if (candidate !== null && candidate !== undefined && typeof candidate.selectPanel === "function") {
					LAYOUT = candidate;
					return LAYOUT;
				}
			} catch (error) {
				// 宿主没有 layout 服务时静默降级：按钮不渲染
			}
			return null;
		}

		/* ------------------------------------------------------------------ *
		 * Small pure helpers                                                   *
		 * ------------------------------------------------------------------ */
		function pad(value, width) {
			let text = String(value);
			while (text.length < width) text = "0" + text;
			return text;
		}

		/** Render an id (`MAGI-DECISION No.0007` or a bare `id`) for the header. */
		function sceneLabel(profile){return ['general','life','research','code','operations'].includes(profile.id)&&profile.name===MAGI_LOCALES['zh-CN']['scene.'+profile.id]?t('scene.'+profile.id):profile.name;}
        function decisionLabel(id) {
			if (typeof id !== "string" || id === "") return "MAGI DECISION No.----";
			const match = /No\.?\s*(\d+)/i.exec(id);
			if (match !== null) return "MAGI DECISION No." + pad(match[1], 4);
			if (/^[0-9]+$/.test(id)) return "MAGI DECISION No." + pad(id, 4);
			return id;
		}

		/** `2026-02-11 09:41:07` in local time; empty string when unparsable. */
		function formatTimestamp(value) {
			if (value === undefined || value === null || value === "") return "";
			const date = new Date(value);
			if (Number.isNaN(date.getTime())) return String(value);
			return (
				date.getFullYear() +
				"-" + pad(date.getMonth() + 1, 2) +
				"-" + pad(date.getDate(), 2) +
				" " + pad(date.getHours(), 2) +
				":" + pad(date.getMinutes(), 2) +
				":" + pad(date.getSeconds(), 2)
			);
		}

		function formatElapsed(ms) {
			if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "--";
			if (ms < 1000) return Math.round(ms) + "ms";
			return (ms / 1000).toFixed(1) + "s";
		}

		function formatConfidence(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return "--";
			return value.toFixed(2);
		}

		function confidencePercent(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return 0;
			return Math.max(0, Math.min(100, Math.round(value * 100)));
		}

		function emptyTally() {
			return { approve: 0, reject: 0 };
		}

		function tallyOf(opinions) {
			const tally = emptyTally();
			for (const opinion of opinions) {
				if (opinion !== null && opinion !== undefined && Object.prototype.hasOwnProperty.call(tally, opinion.stance)) tally[opinion.stance] += 1;
			}
			return tally;
		}

		function tallyText(tally) {
			return tally.approve + " : " + tally.reject;
		}

		function averageConfidence(opinions) {
			let total = 0;
			let count = 0;
			for (const opinion of opinions) {
				if (opinion !== null && opinion !== undefined && typeof opinion.confidence === "number" && Number.isFinite(opinion.confidence)) {
					total += opinion.confidence;
					count += 1;
				}
			}
			return count === 0 ? 0 : total / count;
		}

		function asStringArray(value) {
			if (!Array.isArray(value)) return [];
			const out = [];
			for (const item of value) {
				if (typeof item === "string" && item !== "") out.push(item);
				else if (item !== null && item !== undefined) out.push(String(item));
			}
			return out;
		}

		function normalizeTally(value) {
			if (value === null || typeof value !== "object") return emptyTally();
			return {
				approve: Number(value.approve) || 0,
				reject: Number(value.reject) || 0,
			};
		}

		/** Coerce one wire opinion into the shapes the view depends on. Never throws. */
		function normalizeOpinion(raw, fallbackUnit) {
			const source = raw !== null && typeof raw === "object" ? raw : {};
			const unit = typeof source.unit === "string" && source.unit !== "" ? source.unit : fallbackUnit;
			const stance = source.status && source.status!=="completed" ? "failed" : source.stance === "approve" ? "approve" : source.stance === "abstain" ? "abstain" : "reject";
			return {
				unit: unit,
				provider: source.provider, model: source.model, degraded: source.degraded, personaSha256: source.personaSha256,
				stance: stance,
				confidence: typeof source.confidence === "number" && Number.isFinite(source.confidence) ? source.confidence : 0,
				reason: typeof source.reason === "string" ? source.reason : "",
				key_factors: asStringArray(source.key_factors),
				risks: asStringArray(source.risks),
				caveats: typeof source.caveats === "string" ? source.caveats : "",
				latencyMs: typeof source.latencyMs === "number" ? source.latencyMs : undefined,
				tokens: source.tokens !== null && typeof source.tokens === "object" ? source.tokens : undefined,
				error: typeof source.error === "string" && source.error !== "" ? source.error : undefined,
			};
		}

		/** Coerce a whole wire result into a MagiResult-ish record. Never throws. */
		function normalizeResult(raw) {
			if (raw === null || typeof raw !== "object") return null;
			const opinions = Array.isArray(raw.opinions)
				? raw.opinions.slice(0, 3).map((opinion, index) => normalizeOpinion(opinion, UNIT_NAMES[index]))
				: [];
			const tally = raw.tally !== null && typeof raw.tally === "object" ? normalizeTally(raw.realTally??raw.tally) : tallyOf(opinions);
			const verdict = typeof raw.verdict === "string" && VERDICT_LABEL[raw.verdict] ? raw.verdict : "REJECT";
			const criticality = raw.criticality === "critical" ? "critical" : "normal";
			// 缺少该字段时按「三票完全一致」推断（全票承認 或 全票否決）
			const unanimity = typeof raw.unanimity === "boolean" ? raw.unanimity : tally.approve === 3 || tally.reject === 3;
			return {
				profile: raw.profile,
                evidencePacket: raw.evidencePacket,
                voteId:raw.key||raw.deliberationTrace?.voteId,protocol:raw.protocol,deliberationTrace:raw.deliberationTrace,
                id: typeof raw.id === "string" || typeof raw.id === "number" ? String(raw.id) : "",
				createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
				question: typeof raw.question === "string" ? raw.question : "",
				context: typeof raw.context === "string" ? raw.context : undefined,
				criticality: criticality,
				criticalitySource: typeof raw.criticalitySource === "string" ? raw.criticalitySource : "default",
				matchedKeywords: asStringArray(raw.matchedKeywords),
				opinions: opinions,
				tally: tally,
				verdict: verdict,
				unanimity: unanimity,
				confidenceAvg: typeof raw.confidenceAvg === "number" && Number.isFinite(raw.confidenceAvg) ? raw.confidenceAvg : averageConfidence(opinions),
				elapsedMs: typeof raw.elapsedMs === "number" ? raw.elapsedMs : 0,
				notes: asStringArray(raw.notes),
			};
		}

		/** Tool-card payload: a MagiResult, or `{ result }` / `{ id, result }` wrapped. */
		function pickResult(payload) {
			if (payload === null || typeof payload !== "object") return null;
			if (payload.result !== null && typeof payload.result === "object") return normalizeResult(payload.result);
			if (Array.isArray(payload.opinions)) return normalizeResult(payload);
			if (payload.data !== null && typeof payload.data === "object") return pickResult(payload.data);
			return null;
		}

		/** Parse a tool block's text; returns `{ ok, value }` and never throws. */
		function parseBlockText(text) {
			if (typeof text !== "string") return { ok: false, value: null };
			const trimmed = text.trim();
			if (trimmed === "" || (trimmed.charAt(0) !== "{" && trimmed.charAt(0) !== "[")) return { ok: false, value: null };
			try {
				return { ok: true, value: JSON.parse(trimmed) };
			} catch (error) {
				return { ok: false, value: null };
			}
		}

		/** Id out of the tool result, accepting `id` or an id embedded in the label. */
		function resultIdOf(value) {
			if (value === null || typeof value !== "object") return "";
			if (typeof value.id === "string" || typeof value.id === "number") return String(value.id);
			if (value.result !== null && typeof value.result === "object") return resultIdOf(value.result);
			return "";
		}

		function prefersReducedMotion() {
			if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
			try {
				return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			} catch (error) {
				return false;
			}
		}

		/** requestAnimationFrame typewriter. Returns `[visibleText, skip]`. */
		function useTypewriter(fullText, active, instant) {
			const text = typeof fullText === "string" ? fullText : "";
			const [visible, setVisible] = useState(text);
			const reduced = useMemo(prefersReducedMotion, []);
			const animate = active === true && instant !== true && reduced !== true;

			useEffect(function () {
				if (!animate) {
					setVisible(text);
					return undefined;
				}
				if (text === "") {
					setVisible("");
					return undefined;
				}
				setVisible(text.slice(0, 1));
				let shown = 1;
				let handle = 0;
				let last = 0;
				const step = function (time) {
					if (last === 0) last = time;
					const budget = Math.max(1, Math.floor((time - last) / TYPE_INTERVAL_MS));
					if (budget >= 1) {
						last = time;
						shown = Math.min(text.length, shown + Math.min(budget, MAX_CHUNK));
						setVisible(text.slice(0, shown));
					}
					if (shown < text.length) handle = window.requestAnimationFrame(step);
				};
				handle = window.requestAnimationFrame(step);
				return function () {
					if (handle !== 0) window.cancelAnimationFrame(handle);
				};
			}, [text, animate, active]);

			const skip = useCallback(function () { setVisible(text); }, [text]);
			const done = animate !== true || visible.length >= text.length;
			return [visible, skip, done];
		}

		/* ------------------------------------------------------------------ *
		 * Presentation pieces                                                  *
		 * ------------------------------------------------------------------ */
		function UnitColumn(props) {
			const view = props.view;
			const reduced = props.reduced;
			const typed = useTypewriter(view.text, view.state === "output", false);
			const visible = typed[0];
			const skip = typed[1];
			const typing = view.state === "output" && typed[2] !== true;
			const reasonRef = useRef(null);

			useEffect(function () {
				const node = reasonRef.current;
				if (node !== null && view.state === "output") node.scrollTop = node.scrollHeight;
			}, [visible, view.state]);

			const children = [];
			children.push(
				h("div", { key: "head", className: "magi-unit-head" },
					h("div", { style: { minWidth: 0 } },
						h("div", { className: "magi-unit-name" }, view.unit),
						h("div", { className: "magi-unit-role" }, t(view.role))
					),
					h("div", { className: "magi-lamp", "data-state": view.state, title: t('main.status') + view.state.toUpperCase() },
						h("i", null),
						h("span", null, view.state.toUpperCase())
					)
				)
			);
			const reasonChildren = [h("span", { key: "t" }, visible)];
			if (typing) reasonChildren.push(h("span", { key: "c", className: "magi-caret", "aria-hidden": "true" }));
			children.push(
				h("div", {
					key: "reason",
					className: "magi-reason",
					ref: reasonRef,
					"aria-live": view.state === "output" ? "polite" : "off",
				}, reasonChildren.length === 1 && visible === "" ? h("span", { className: "magi-muted" }, t('main.standby')) : reasonChildren)
			);
			if (typing) children.push(h("button", { key: "skip", type: "button", className: "magi-context-toggle", onClick: skip }, t('main.skip')));

			const facts = [];
			if (view.opinion) {
				facts.push(h('div', { key: 'route', className: 'magi-facts' }, (view.opinion.provider || t('main.unknownProvider')) + ' / ' + (view.opinion.model || t('main.unknownModel'))));
				if (view.opinion.personaSha256) facts.push(h('div', { key: 'sha', className: 'magi-facts magi-muted' }, t('main.personaHash') + view.opinion.personaSha256));
				facts.push(h('div', { key: 'usage', className: 'magi-facts magi-muted' }, t('main.tokens') + (view.opinion.tokens ? ((view.opinion.tokens.inputTokens ?? '?') + '/' + (view.opinion.tokens.outputTokens ?? '?')) : t('unknown')) + t('main.unknownCost')));
				if (view.opinion.degraded) facts.push(h('div', { key: 'degraded', className: 'magi-error' }, t('main.failedVote')));
			}
			if (view.opinion !== null && view.opinion.key_factors.length > 0) {
				facts.push(h("details", { key: "kf", className: "magi-facts" },
					h("summary", null, "key_factors · " + view.opinion.key_factors.length),
					h("ul", null, view.opinion.key_factors.map(function (item, index) { return h("li", { key: index }, item); }))
				));
			}
			if (view.opinion !== null && view.opinion.risks.length > 0) {
				facts.push(h("details", { key: "rk", className: "magi-facts" },
					h("summary", null, "risks · " + view.opinion.risks.length),
					h("ul", null, view.opinion.risks.map(function (item, index) { return h("li", { key: index }, h("b", null, "! "), item); }))
				));
			}
			if (view.opinion !== null && view.opinion.caveats !== "") {
				facts.push(h("div", { key: "cv", className: "magi-facts magi-muted" }, "caveats: " + view.opinion.caveats));
			}
			if (view.opinion !== null && view.opinion.error !== undefined) {
				facts.push(h("div", { key: "er", className: "magi-facts", style: { color: "var(--magi-red)" } }, "error: " + view.opinion.error));
			}
			if (view.opinion !== null && view.opinion.latencyMs !== undefined) {
				facts.push(h("div", { key: "lat", className: "magi-facts magi-muted" }, "latency " + formatElapsed(view.opinion.latencyMs)));
			}
			if (facts.length > 0) children.push(h("div", { key: "facts", style: { display: "flex", flexDirection: "column", gap: "4px" } }, facts));

			const stance = view.stance;
			children.push(
				h("div", { key: "stance", className: "magi-stance", "data-stance": stance === null ? "none" : stance },
					stance === null ? t('main.pendingVote') : stanceLabel(stance),
					stance === null ? null : h("small", null, STANCE_EN[stance])
				)
			);
			if (stance !== null && view.confidence !== null) {
				children.push(
					h("div", { key: "conf", className: "magi-conf" },
						h("span", null, "CONF"),
						h("span", { className: "magi-conf-bar" }, h("i", { style: { width: confidencePercent(view.confidence) + "%" } })),
						h("span", null, formatConfidence(view.confidence))
					)
				);
			}
			return h("section", {
				className: "magi-unit" + (props.flash === true && reduced !== true ? " flash" : ""),
				"data-state": view.state,
				"aria-label": view.unit + " " + t(view.role),
			}, children);
		}

		function TallyBar(props) {
			const dots = UNIT_NAMES.map(function (name, index) {
				const stance = props.stances[index];
				return h("i", { key: name, "data-stance": stance === null ? "none" : stance, title: name + " " + (stance === null ? t('main.pendingLabel') : stanceLabel(stance)) });
			});
			const children = [
				h("span", { key: "v", className: "magi-tally" }, "VOTE ", h("span", null, tallyText(props.tally))),
				h("span", { key: "d", className: "magi-dots" }, dots),
			];
			if (props.verdict !== null) {
				const label = verdictLabel(props.verdict);
				children.push(h("span", { key: "r", className: "magi-verdict", "data-verdict": props.verdict }, label.zh, h("small", null, "/ " + label.en)));
			}
			if (props.unanimity === true) children.push(h("span", { key: "u", className: "magi-chip", "data-kind": "unanimous" }, "UNANIMOUS " + tallyText(props.tally)));
			children.push(h("span", { key: "c", className: "magi-chip", "data-kind": "meta" }, "CONF AVG " + formatConfidence(props.confidenceAvg)));
			children.push(h("span", { key: "e", className: "magi-chip", "data-kind": "meta" }, "ELAPSED " + formatElapsed(props.elapsedMs)));
			return h("div", { className: "magi-summary" }, children);
		}

		function CriticalBar(props) {
			if (props.criticality !== "critical") return null;
			const keywords = asStringArray(props.matchedKeywords);
			return h("div", { className: "magi-alertbar", role: "alert" },
				h("span", { className: "magi-alertbar-dot", "aria-hidden": "true" }),
				h("span", null, t('main.criticalRule')),
				props.criticalitySource !== undefined ? h("span", { className: "magi-chip", "data-kind": "critical" }, "SOURCE " + String(props.criticalitySource)) : null,
				keywords.length > 0 ? h("span", { className: "magi-chip", "data-kind": "critical" }, "KEYWORDS " + keywords.join(",")) : null
			);
		}

		/* ------------------------------------------------------------------ *
		 * Header / composer                                                    *
		 * ------------------------------------------------------------------ */
		function MagiHeader(props) {
			return h("header", { className: "magi-header" },
				h("div", { className: "magi-header-left" },
					h("span", { className: "magi-system" }, "MAGI SYSTEM"),
					h("span", { className: "magi-muted", style: { fontSize: "10.5px", letterSpacing: ".18em" } }, "DECISION PROTOCOL v1")
				),
				h("div", { className: "magi-header-right" },
					props.mode === undefined ? null : h(ModePick, { mode: props.mode, onChange: props.onMode }),
					h("span", { className: "magi-decision" }, decisionLabel(props.id)),
					props.criticality === "critical" ? h("span", { className: "magi-chip", "data-kind": "critical" }, "CRITICAL") : null,
					h("span", { className: "magi-timestamp" }, props.timestamp === "" ? "---------- --:--:--" : props.timestamp)
				)
			);
		}

		function MagiComposer(props) {
			const [question, setQuestion] = useState("");
			const [context, setContext] = useState("");
			const [contextOpen, setContextOpen] = useState(false);
			const [criticality, setCriticality] = useState("normal");

			const submit = function () {
				const trimmed = question.trim();
				if (trimmed === "" || props.busy === true) return;
				props.onSubmit({ question: trimmed, context: context.trim() === "" ? undefined : context, criticality: criticality });
			};
			const onKeyDown = function (event) {
				if (event.key !== "Enter") return;
				if (event.shiftKey === true) return;
				event.preventDefault();
				submit();
			};

			// 端末模式：单行输入，尽量不占版面
			if (props.compact === true) {
				return h("div", { className: "magi-composer magi-composer-compact" },
					h("div", { className: "magi-composer-row" },
						h("input", {
							className: "magi-textarea magi-input-line",
							type: "text",
							value: question,
							placeholder: t('main.shortPlaceholder'),
							"aria-label": t('main.questionLabel'),
							onChange: function (event) { setQuestion(event.target.value); },
							onKeyDown: onKeyDown,
						}),
						h("div", { className: "magi-seg", role: "group", "aria-label": "criticality" },
							h("button", { type: "button", "data-crit": "normal", "aria-pressed": criticality === "normal", onClick: function () { setCriticality("normal"); } }, t('main.normal')),
							h("button", { type: "button", "data-crit": "critical", "aria-pressed": criticality === "critical", onClick: function () { setCriticality("critical"); } }, t('main.critical'))
						),
						h("button", {
							type: "button",
							className: "magi-btn",
							disabled: props.busy === true || question.trim() === "",
							onClick: submit,
						}, props.busy === true ? t('main.voting') : t('main.submit')),
						props.onExitPanel !== undefined
							? h("button", { type: "button", className: "magi-btn", "data-variant": "ghost", onClick: props.onExitPanel }, t('main.back'))
							: null
					)
				);
			}

			return h("div", { className: "magi-composer" },
				h("label", { className: "magi-field" },
					h("span", null, t('main.question')),
					h("textarea", {
						className: "magi-textarea",
						rows: 2,
						value: question,
						placeholder: t('main.placeholder'),
						"aria-label": t('main.questionLabel'),
						onChange: function (event) { setQuestion(event.target.value); },
						onKeyDown: onKeyDown,
					})
				),
				h("button", {
					type: "button",
					className: "magi-context-toggle",
					"aria-expanded": contextOpen === true,
					onClick: function () { setContextOpen(function (open) { return open !== true; }); },
				}, (contextOpen === true ? "▾ " : "▸ ") + t('main.context') + (context.trim() === "" ? "" : t('main.filled'))),
				contextOpen === true
					? h("textarea", {
						className: "magi-textarea",
						rows: 3,
						value: context,
						placeholder: t('main.contextPlaceholder'),
						"aria-label": t('main.contextLabel'),
						onChange: function (event) { setContext(event.target.value); },
					})
					: null,
				h("div", { className: "magi-composer-row" },
					h("div", { className: "magi-seg", role: "group", "aria-label": "criticality" },
						h("button", { type: "button", "data-crit": "normal", "aria-pressed": criticality === "normal", onClick: function () { setCriticality("normal"); } }, t('main.normal')),
						h("button", { type: "button", "data-crit": "critical", "aria-pressed": criticality === "critical", onClick: function () { setCriticality("critical"); } }, t('main.critical'))
					),
					h("div", { className: "magi-actions" },
						props.onExitPanel !== undefined
							? h("button", { type: "button", className: "magi-btn", "data-variant": "ghost", onClick: props.onExitPanel }, t('main.back'))
							: null,
						h("button", {
							type: "button",
							className: "magi-btn",
							disabled: props.busy === true || question.trim() === "",
							onClick: submit,
						}, props.busy === true ? t('main.voting') : t('main.submit'))
					)
				),
				h("div", { className: "magi-hint" }, props.hint)
			);
		}

		/* ------------------------------------------------------------------ *
		 * Board — the shared unit grid used by the panel and the tool card     *
		 * ------------------------------------------------------------------ */
		function buildViews(record) {
			const states = record.states;
			const texts = record.texts;
			const opinions = record.opinions;
			return UNITS.map(function (entry, index) {
				const opinion = opinions[index] !== undefined ? opinions[index] : null;
				const streaming = texts[entry.unit] !== undefined ? texts[entry.unit] : "";
				let state = states[entry.unit] !== undefined ? states[entry.unit] : "standby";
				let text = "";
				if (state === "error") {
					text = opinion !== null && opinion.error !== undefined ? opinion.error : streaming;
				} else if (opinion !== null) {
					text = opinion.reason;
					if (state === "standby" || state === "analyzing") state = "output";
				} else if (streaming !== "") {
					text = streaming;
					if (state === "standby" || state === "analyzing") state = "output";
				} else if (state === "output") {
					text = "";
				}
				return {
					unit: entry.unit,
					role: entry.role,
					state: state,
					text: text,
					opinion: opinion,
					stance: opinion !== null ? opinion.stance : null,
					confidence: opinion !== null ? opinion.confidence : null,
				};
			});
		}

		function MagiBoard(props) {
			const record = props.record;
			const reduced = props.reduced;
			const views = buildViews(record);
			const columns = views.map(function (view) {
				return h(UnitColumn, { key: view.unit, view: view, reduced: reduced, flash: props.flash });
			});
			const children = [h("div", { key: "units", className: "magi-units" }, columns)];
			if (record.verdict !== null) {
				children.push(h(TallyBar, {
					key: "tally",
					tally: record.tally,
					stances: views.map(function (view) { return view.stance; }),
					verdict: record.verdict,
					unanimity: record.unanimity,
					confidenceAvg: record.confidenceAvg,
					elapsedMs: record.elapsedMs,
				}));
			}
			if (record.notes.length > 0) {
				children.push(h("ul", { key: "notes", className: "magi-notes" }, record.notes.map(function (note, index) { return h("li", { key: index }, note); })));
			}
			return h("div", { className: "magi-body" }, children);
		}

		/* ------------------------------------------------------------------ *
		 * 端末模式（terminal）—— 参考原作的三盾三角盘面：                  *
		 * 蓝＝承認、红＝拒否、琥珀＝待決；橙色连线汇到中心的 MAGI。           *
		 * 这一模式**不输出理由**，只用颜色与判决词表示结果。                 *
		 * ------------------------------------------------------------------ */

		const TERM_TONE = {
			approve: { fill: "#5aa7dd", edge: "#cfe9fa", ink: "#082741", label: 'stance.approve' },
			reject: { fill: "#c1121f", edge: "#ff8a8a", ink: "#2b0407", label: 'stance.reject' },
			pending: { fill: "#221d10", edge: "#ff8c00", ink: "#ffb347", label: 'main.pendingLabel' },
			error: { fill: "#2a0f10", edge: "#ff2b2b", ink: "#ff9c9c", label: 'main.failure' },
		};

		/**
		 * 三块面板的位置与外形（viewBox 600×460）：
		 * - 上面那台（BALTHASAR-2）是**平底盾形**：上边两个直角，下边两个角被削掉；
		 * - 下面两台是**缺一角的长方形**：缺的角朝上、朝内（对着上面那台）。
		 *
		 * 缺角的斜边方向**由三角形连线算出**（`notchRatio`）—— 所以相邻两块缺的角彼此平行、
		 * 对得起来，琥珀色连线正好从两两相对的缺口之间穿过。位置一改，斜边跟着改，不会各切各的 45°。
		 * 下面两台：MELCHIOR-1 在左下、CASPER-3 在右下。
		 */
		const TERM_CENTERS = {
			top: { x: 340, y: 160 },
			left: { x: 157, y: 320 },
			right: { x: 523, y: 320 },
		};
		/** 缺角斜边的「横 : 竖」比 = 上→下连线的斜率，故斜边与连线严格平行。 */
		const notchRatio = Math.abs(TERM_CENTERS.left.x - TERM_CENTERS.top.x) /
			Math.abs(TERM_CENTERS.left.y - TERM_CENTERS.top.y);

		const TERM_SHAPES = [
			{
				// 2：底边两个角切得更深，矩形（含切角前的那块）纵向拉长
				unit: "BALTHASAR-2", kind: "shield",
				cx: TERM_CENTERS.top.x, cy: TERM_CENTERS.top.y, hw: 138, hh: 74,
				cutV: 78, nameDy: -12, stanceDy: 30,
			},
			{
				// 1：矩形纵向拉长；位置整体上移
				unit: "MELCHIOR-1", kind: "rect", notch: "top-right",
				cx: TERM_CENTERS.left.x, cy: TERM_CENTERS.left.y, hw: 148, hh: 82,
				cutV: 76, nameDy: -4, stanceDy: 32,
			},
			{
				// 3：与 1 对称
				unit: "CASPER-3", kind: "rect", notch: "top-left",
				cx: TERM_CENTERS.right.x, cy: TERM_CENTERS.right.y, hw: 148, hh: 82,
				cutV: 76, nameDy: -4, stanceDy: 32,
			},
		];
		/**
		 * `MAGI` 标签落点：2 下移后它与下方两台的竖直空档只剩几像素，所以标签改放在
		 * 下方两台的**中央通道**里 —— 缺角让那里反而有 ~83px 空间，且正对连线交汇处。
		 */
		const TERM_CENTER = { x: 340, y: 274 };

		/** 各外形的顶点；缺角斜边的横边长度 = 竖边长度 × notchRatio（因此与连线平行）。 */
		const shapePoints = function (shape) {
			const { cx, cy, hw, hh } = shape;
			const t2 = shape.cutV;
			const t1 = t2 * notchRatio;
			if (shape.kind === "shield") {
				return [
					[cx - hw, cy - hh],           // 左上直角
					[cx + hw, cy - hh],           // 右上直角
					[cx + hw, cy + hh - t2],      // 右边直下
					[cx + hw - t1, cy + hh],      // 右下缺角
					[cx - hw + t1, cy + hh],      // 左下缺角
					[cx - hw, cy + hh - t2],      // 左边直上
				];
			}
			if (shape.notch === "top-left") {
				return [
					[cx - hw + t1, cy - hh],      // 缺掉的左上角
					[cx + hw, cy - hh],
					[cx + hw, cy + hh],
					[cx - hw, cy + hh],
					[cx - hw, cy - hh + t2],
				];
			}
			return [
				[cx - hw, cy - hh],
				[cx + hw - t1, cy - hh],        // 缺掉的右上角
				[cx + hw, cy - hh + t2],
				[cx + hw, cy + hh],
				[cx - hw, cy + hh],
			];
		};

		const pointsAttr = (shape) => shapePoints(shape)
			.map(function (point) { return point.join(","); })
			.join(" ");

		const toneOf = function (view) {
			if (view.state === "error") return TERM_TONE.error;
			if (view.stance === "approve") return TERM_TONE.approve;
			if (view.stance === "reject") return TERM_TONE.reject;
			return TERM_TONE.pending;
		};

		/** 左上「提訴」：把真实数据映射成原作那五行终端读数。 */
		function TermBrief(props) {
			const record = props.record;
			const digits = String(record.id).replace(/[^0-9]/g, "");
			const rows = [
				["CODE", digits === "" ? "----" : digits.replace(/^0+(?=\d)/, "").padStart(4, "0")],
				["FILE", "MAGI_SYS"],
				["EXTENTION", tallyText(record.tally)],
				["EX_MODE", props.crt === true ? "ON" : "OFF"],
				["PRIORITY", record.criticality === "critical" ? "AAA" : "AA"],
			];
			return h("div", { className: "magi-term-brief" },
				h("div", { className: "magi-term-kanji" }, t('main.proposal')),
				h("div", { className: "magi-term-rows" }, rows.map(function (row) {
					return h("div", { key: row[0], className: "magi-term-row" },
						h("span", { className: "magi-term-key" }, row[0] + " :"),
						h("span", { className: "magi-term-val" }, row[1])
					);
				})),
				record.question === "" ? null : h("div", { className: "magi-term-question" }, record.question)
			);
		}

		/** 右上「決議」：判决词，颜色即结论。 */
		function TermVerdict(props) {
			const record = props.record;
			const kind = record.verdict === "APPROVE" ? "approve" : (record.verdict === null ? "pending" : "reject");
			const tone = TERM_TONE[kind];
			return h("div", { className: "magi-term-verdict" },
				h("div", { className: "magi-term-kanji" }, t('main.verdict')),
				h("div", {
					className: "magi-term-slot",
					"data-kind": kind,
					style: kind === "pending"
						? { borderColor: tone.edge, color: tone.edge }
						: { borderColor: tone.edge, background: tone.fill, color: "#ffffff" },
				}, record.verdict === null ? "──" : verdictLabel(record.verdict).zh),
				h("div", { className: "magi-term-sub" },
					"VOTE " + tallyText(record.tally) + (record.unanimity === true ? t('main.unanimous') : ""))
			);
		}

		function MagiTerminal(props) {
			const record = props.record;
			const views = buildViews(record);
			const byUnit = new Map(views.map(function (view) { return [view.unit, view]; }));
			const svg = [];
			const edges = [
				[TERM_SHAPES[0], TERM_SHAPES[1]],
				[TERM_SHAPES[1], TERM_SHAPES[2]],
				[TERM_SHAPES[2], TERM_SHAPES[0]],
			];
			for (const pair of edges) {
				svg.push(h("line", {
					key: pair[0].unit + pair[1].unit,
					x1: pair[0].cx, y1: pair[0].cy, x2: pair[1].cx, y2: pair[1].cy,
					stroke: "#ff8c00", strokeWidth: 5, strokeLinecap: "square",
				}));
			}
			svg.push(h("text", {
				key: "magi", x: TERM_CENTER.x, y: TERM_CENTER.y + 7,
				textAnchor: "middle", className: "magi-term-magi",
			}, "MAGI"));
			for (const shape of TERM_SHAPES) {
				const view = byUnit.get(shape.unit);
				const tone = toneOf(view);
				// 思考中：盾形底色在浅绿与黑之间高频闪烁（每台周期/相位不同 → 看起来随机不同步）
				const thinking = props.thinking === true && view.stance === null && view.state !== "error";
				const beat = thinking && props.beat !== undefined ? props.beat[shape.unit] : null;
				svg.push(h("polygon", {
					key: shape.unit + "-shape",
					points: pointsAttr(shape),
					fill: tone.fill, stroke: tone.edge, strokeWidth: 2,
					className: "magi-term-shape" + (thinking ? " is-thinking" : ""),
					style: beat === null || beat === undefined
						? undefined
						: { animationDuration: beat.duration + "ms", animationDelay: beat.delay + "ms" },
				}));
				svg.push(h("text", {
					key: shape.unit + "-name", x: shape.cx, y: shape.cy + (shape.nameDy === undefined ? -3 : shape.nameDy),
					textAnchor: "middle",
					className: "magi-term-name" + (thinking ? " on-flicker" : ""),
					fill: tone.ink,
				}, shape.unit));
				svg.push(h("text", {
					key: shape.unit + "-stance", x: shape.cx, y: shape.cy + (shape.stanceDy === undefined ? 28 : shape.stanceDy),
					textAnchor: "middle",
					className: "magi-term-stance" + (thinking ? " on-flicker" : ""),
					fill: tone.ink,
				}, thinking ? t('main.thinking') : t(tone.label)));
			}
			return h("div", { className: "magi-term" },
				h("div", { className: "magi-term-top" },
					h(TermBrief, { record: record, crt: props.crt }),
					h(ModePick, { mode: props.mode, onChange: props.onMode }),
					h(TermVerdict, { record: record })
				),
				h("div", { className: "magi-term-board" },
					h("svg", { viewBox: "0 62 680 364", preserveAspectRatio: "xMidYMid meet", className: "magi-term-svg" }, svg)
				)
			);
		}

		/** 詳細 / 端末 的显示模式开关（记住选择）。 */
		const MODE_KEY = "magi-panel-mode";

		function usePanelMode() {
			const [mode, setMode] = useState(function () {
				try {
					return window.localStorage.getItem(MODE_KEY) === "terminal" ? "terminal" : "detail";
				} catch (error) {
					return "detail";
				}
			});
			const change = useCallback(function (next) {
				setMode(next);
				try {
					window.localStorage.setItem(MODE_KEY, next);
				} catch (error) {
					// 隐私模式等场景下写不了就只在本次会话内有效
				}
			}, []);
			return [mode, change];
		}

		function ModePick(props) {
			return h("div", { className: "magi-seg magi-mode", role: "group", "aria-label": t('main.display') },
				h("button", { type: "button", "aria-pressed": props.mode === "detail", onClick: function () { props.onChange("detail"); } }, t('main.detail')),
				h("button", { type: "button", "aria-pressed": props.mode === "terminal", onClick: function () { props.onChange("terminal"); } }, t('main.terminal'))
			);
		}

		/** Live vote record driven by SSE; keeps partial text per unit. */
		function liveRecord(live, fallback) {
			if (live === null) return null;
			const opinions = [null, null, null];
			for (let index = 0; index < UNITS.length; index += 1) {
				const name = UNITS[index].unit;
				if (live.opinions[name] !== undefined && live.opinions[name] !== null) opinions[index] = normalizeOpinion(live.opinions[name], name);
			}
			const result = live.result !== null ? normalizeResult(live.result) : null;
			const finalOpinions = result !== null && result.opinions.length === 3 ? result.opinions : opinions;
			const tally = result !== null ? result.tally : tallyOf(finalOpinions.filter(Boolean));
			return {
                profile: result?.profile || live.profile,
                evidencePacket: result?.evidencePacket,
                voteId:result?.voteId,protocol:result?.protocol,deliberationTrace:result?.deliberationTrace,
				id: live.id !== "" ? live.id : result !== null ? result.id : fallback !== null ? fallback.id : "",
				createdAt: live.startedAt !== "" ? live.startedAt : result !== null ? result.createdAt : fallback !== null ? fallback.createdAt : "",
				criticality: result !== null ? result.criticality : live.criticality,
				criticalitySource: result !== null ? result.criticalitySource : live.criticalitySource,
				matchedKeywords: result !== null ? result.matchedKeywords : live.matchedKeywords,
				question: live.question !== "" ? live.question : result !== null ? result.question : "",
				states: live.states,
				texts: live.texts,
				opinions: finalOpinions,
				tally: tally,
				verdict: result !== null ? result.verdict : null,
				unanimity: result !== null ? result.unanimity : false,
				confidenceAvg: result !== null ? result.confidenceAvg : averageConfidence(finalOpinions.filter(Boolean)),
				elapsedMs: result !== null ? result.elapsedMs : live.elapsedMs,
				notes: result !== null ? result.notes : live.error !== "" ? ["// " + live.error] : [],
			};
		}

		function historyRecord(result, startAt) {
			if (result === null) return null;
			const states = {};
			const texts = {};
			for (const name of UNIT_NAMES) {
				states[name] = "output";
				texts[name] = "";
			}
			return {
				profile: result.profile,
                evidencePacket: result.evidencePacket,
                voteId:result.voteId,protocol:result.protocol,deliberationTrace:result.deliberationTrace,
                id: result.id,
				createdAt: result.createdAt,
				criticality: result.criticality,
				criticalitySource: result.criticalitySource,
				matchedKeywords: result.matchedKeywords,
				question: result.question,
				states: states,
				texts: texts,
				opinions: result.opinions,
				tally: result.tally,
				verdict: result.verdict,
				unanimity: result.unanimity,
				confidenceAvg: result.confidenceAvg,
				elapsedMs: result.elapsedMs,
				notes: result.notes,
				startAt: startAt === true,
			};
		}

		const EMPTY_RECORD = {
			id: "",
			createdAt: "",
			criticality: "normal",
			criticalitySource: "default",
			matchedKeywords: [],
			question: "",
			states: { "MELCHIOR-1": "standby", "BALTHASAR-2": "standby", "CASPER-3": "standby" },
			texts: {},
			opinions: [null, null, null],
			tally: emptyTally(),
			verdict: null,
			unanimity: false,
			confidenceAvg: 0,
			elapsedMs: 0,
			notes: [],
		};

		/* ------------------------------------------------------------------ *
		 * The main (root) panel                                                *
		 * ------------------------------------------------------------------ */
		async function settingsFetch(path, options) {
			const response = await fetch('/magi/api/' + path, Object.assign({ credentials: 'same-origin' }, options));
			const data = await response.json();
			if (!response.ok){const error=new Error(t(data.errorKey||({401:'error.authentication',403:'error.permission',409:'error.conflict',400:'error.invalid',404:'error.notFound',503:'error.unavailable'}[response.status])||'error.request')+(data.error?' · '+t('diagnostics.original')+': '+data.error:''));error.details=data.error;error.status=response.status;throw error;}
			return data;
		}
		function UnitSettings(props) {
			const unit = props.persona, initial = props.route || { mode: 'legacy' };
			const [mode, setMode] = useState(initial.mode);
			const [provider, setProvider] = useState(initial.provider || '');
			const [model, setModel] = useState(initial.model || '');
			const [effort, setEffort] = useState(initial.reasoningEffort || '');
			const [prompt, setPrompt] = useState(unit.prompt);
			const [manual, setManual] = useState(props.catalog.manual === true);
			const [status, setStatus] = useState(t('legacy.25e3a42246'));
			const [busy, setBusy] = useState(false);
			const providers = props.catalog.providers || [];
			const selected = providers.find(function (p) { return p.id === provider; });
			const models = selected ? selected.models : [];
			const selectedModel = models.find(function (m) { return m.id === model; });
			const efforts = selectedModel ? selectedModel.efforts : [];
			const changed = function (fn, value) { fn(value); setStatus(t('legacy.520b00e114')); };
			const save = async function (reset) {
				setBusy(true); setStatus(t('legacy.ff509c9ba0'));
				try {
					const route = { mode: mode };
					if (mode === 'fixed') { route.provider = provider; route.model = model; }
					if (effort) route.reasoningEffort = effort;
					const result = await props.onSave(reset ? { unit: unit.fileKey, reset: true } : { unit: unit.fileKey, route: route, prompt: prompt });
					if (reset) setPrompt(result.units.find(function (u) { return u.fileKey === unit.fileKey; }).prompt);
					setStatus(reset ? t('legacy.799657a535') : t('legacy.3dfaa5d45f'));
				} catch (e) { setStatus(t('legacy.6ade7baf87') + e.message); } finally { setBusy(false); }
			};
            const testConnection = async function () {
                setBusy(true); setStatus(t('models.testing'));
                try {
                    const result = await settingsFetch('models', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({unit:unit.fileKey})});
                    if (!result.connected) throw new Error(t('models.notConnected'));
                    setStatus(t(result.mode==='stub'?'models.stubResult':'models.liveResult')+'\n'+JSON.stringify(result,null,2));
                } catch (error) { setStatus(t('models.testFailed')+': '+error.message); }
                finally { setBusy(false); }
            };
			const field = function (name, child) { return h('label', { className: 'magi-setting-field' }, name, child); };
			return h('section', { className: 'magi-unit magi-setting-card' },
				h('h3', { className: 'magi-unit-name' }, unit.unit),
				h('div', { className: 'magi-facts' }, t('legacy.5ed033a652') + (props.effective.error || ((props.effective.provider || '?') + ' / ' + (props.effective.model || '?')))),
				h('fieldset', { disabled: busy || !props.writable },
					field(t('legacy.90fa450597'), h('select', { value: mode, onChange: function (e) { changed(setMode, e.target.value); setEffort(''); } },
						h('option', { value: 'legacy' }, t('legacy.09c7a2dd0b')), h('option', { value: 'default' }, t('legacy.2e020fc172')), h('option', { value: 'fixed' }, t('legacy.9c51f0077c')))),
					mode !== 'fixed' ? null : h(React.Fragment, null,
						field(t('legacy.42b52bc0cd'), h('input', { type: 'checkbox', checked: manual, onChange: function (e) { setManual(e.target.checked); } })),
						field('Provider', manual ? h('input', { value: provider, maxLength: 256, onChange: function (e) { changed(setProvider, e.target.value); setModel(''); setEffort(''); } }) : h('select', { value: provider, onChange: function (e) { changed(setProvider, e.target.value); setModel(''); setEffort(''); } }, h('option', { value: '' }, t('legacy.295f21535b')), providers.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name + ' · ' + p.id); }), provider && !selected ? h('option', { value: provider }, provider + t('legacy.49450d62aa')) : null)),
						field('Model', manual || models.length === 0 ? h('input', { value: model, maxLength: 256, onChange: function (e) { changed(setModel, e.target.value); setEffort(''); } }) : h('select', { value: model, onChange: function (e) { changed(setModel, e.target.value); setEffort(''); } }, h('option', { value: '' }, t('legacy.eeaee4a287')), models.map(function (m) { return h('option', { key: m.id, value: m.id }, m.name + ' · ' + m.id); }), model && !selectedModel ? h('option', { value: model }, model + t('legacy.38ca9b326d')) : null)),
						field(t('legacy.226470da10'), h('select', { value: effort, disabled: !efforts.length, onChange: function (e) { changed(setEffort, e.target.value); } }, h('option', { value: '' }, efforts.length ? t('legacy.b4cdd44ef8') : t('legacy.44ab7e6e95')), efforts.map(function (e) { return h('option', { key: e.id, value: e.id }, e.name); })))
					),
					field(t('legacy.223d687922'), h('textarea', { value: prompt, rows: 17, maxLength: 32000, spellCheck: false, onChange: function (e) { changed(setPrompt, e.target.value); } })),
					h('div', { className: 'magi-facts' }, t('legacy.6181ed6f97') + (unit.source === 'file' ? t('legacy.39932f24fe') : t('legacy.95e35aabd9')) + ' · SHA256 ' + unit.sha256),
					h('button', { type: 'button', className: 'magi-context-toggle', onClick: function () { save(false); } }, t('legacy.691428e691')),
					h('button', { type: 'button', className: 'magi-context-toggle', onClick: function () { save(true); } }, t('legacy.5d67fb507a')),
                    h('button',{type:'button',onClick:testConnection,title:t('models.savedRoute')},t('models.testConnection'))
				),
				h('div', { role: 'status', style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}, className: status.toLowerCase().indexOf(t('error.failureMarker').toLowerCase()) >= 0 ? 'magi-error' : 'magi-facts' }, status)
			);
		}
		function MagiSettings(props) {
			const [data, setData] = useState(null), [error, setError] = useState(''), [selectedUnit,setSelectedUnit]=useState('melchior');
			const revision = useRef(0);
			useEffect(function () {
				let active = true;
				Promise.all([settingsFetch('config'), settingsFetch('personas'), settingsFetch('models')]).then(function (items) {
					if (active) { revision.current = items[0].revision; setData({ config: items[0], personas: items[1], catalog: items[2] }); }
				}).catch(function (e) { if (active) setError(e.message); });
				return function () { active = false; };
			}, []);
			const save = async function (payload) {
				await settingsFetch('config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({}, payload, { revision: revision.current })) });
				const items = await Promise.all([settingsFetch('config'), settingsFetch('personas')]);
				revision.current = items[0].revision;
				setData(function (prev) { return Object.assign({}, prev, { config: items[0], personas: items[1] }); });
				return items[1];
			};
			return h('div', { className: 'magi-native-models' },
                h('nav', {'aria-label':t('models.units')}, ['melchior','balthasar','casper'].map(function(k){return h('button',{key:k,type:'button','aria-pressed':selectedUnit===k,onClick:function(){setSelectedUnit(k);}},k.toUpperCase());})),
				h('div', { className: 'magi-notes' }, t('legacy.df76a4cc13')),
				error ? h('div', { className: 'magi-error', role: 'alert' }, error) : null,
				!data ? h('div', { className: 'magi-empty' }, t('legacy.782067e40e')) : h(React.Fragment, null,
					!data.config.writable ? h('div', { className: 'magi-error' }, t('legacy.5931b694c6')) : null,
					data.catalog.warning ? h('div', { className: 'magi-notes' }, data.catalog.warning) : null,
					h('div', { className: 'magi-units magi-settings' }, data.personas.units.filter(function(unit){return unit.fileKey===selectedUnit;}).map(function (unit) { return h(UnitSettings, { key: unit.fileKey, persona: unit, route: data.config.config.unitRoutes[unit.fileKey], effective: data.config.routes[unit.fileKey], catalog: data.catalog, writable: data.config.writable, onSave: save }); })),
					h('details', { className: 'magi-notes' }, h('summary', null, t('legacy.de38449460') + data.personas.contract.source + ' · SHA256 ' + data.personas.contract.sha256), h('pre', { style: { whiteSpace: 'pre-wrap' } }, data.personas.contract.prompt))
				)
			);
		}

        function useMagiLocale(){const [,update]=useState(0);useEffect(function(){const listener=function(){update(function(x){return x+1;});};MAGI_UI_LANGUAGE_LISTENERS.add(listener);const dispose=HOST_CTX?.locale?.subscribe(listener);return function(){MAGI_UI_LANGUAGE_LISTENERS.delete(listener);dispose?.();};},[]);}
        function EvidenceDetails(props){
            const packet=props.packet;if(!packet)return null;
            const safeLocator=function(value){return /^https?:\/\//i.test(value||'')?h('a',{href:value,target:'_blank',rel:'noreferrer noopener'},value):value;};
            return h('details',{className:'magi-evidence'},h('summary',null,t('evidence.sources')),
                h('div',null,packet.packetId+' · v'+packet.version+' · SHA256 '+packet.sha256),
                (packet.claims||[]).map(function(c){return h('details',{key:c.claimId,id:'magi-claim-'+c.claimId},h('summary',null,c.claimId+' · '+t('support.'+c.supportStatus)+' · '+c.statement),
                    h('p',null,t('evidence.method')+': '+(c.verificationMethod||t('unknown'))),
                    h('p',null,t('evidence.limitations')+': '+(c.limitations||[]).join('; ')),
                    (c.sourceIds||[]).map(function(id){const source=(packet.sources||[]).find(function(s){return s.sourceId===id;});if(!source)return h('p',{key:id},id+' · '+t('support.unverified'));return h('article',{key:id},h('b',null,id+' · '+source.title),h('p',null,safeLocator(source.locator)),h('pre',null,JSON.stringify({provenance:source.provenance,sourceType:source.sourceType,doi:source.doi,page:source.page,section:source.section,equation:source.equation,repository:source.repository,commit:source.commit,filePath:source.filePath,functionName:source.functionName,lineStart:source.lineStart,lineEnd:source.lineEnd,retrievedAt:source.retrievedAt,contentHash:source.contentHash,scope:source.scope},null,2)),(c.citations||[]).filter(function(x){return x.sourceId===id;}).map(function(x,i){return h('blockquote',{key:i},x.quote);}));})
                );}),h('p',null,(packet.openQuestions||[]).join('; ')));
        }
        const nativeField=function(label,node){return h('label',{className:'magi-setting-field'},label,node);};
        function DeliberatorSettings(props){
            const [data,setData]=useState(null),[catalog,setCatalog]=useState({providers:[]}),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
            const refresh=useCallback(async function(){const a=await Promise.all([settingsFetch('settings'),settingsFetch('models')]);setData(a[0]);setCatalog(a[1]);},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});},[refresh]);
            if(!data)return h('p',null,error||t('settings.loading'));
            const cfg=data.settings.deliberator,providers=catalog.providers||[],provider=providers.find(function(p){return p.id===cfg.route.provider;}),models=provider?.models||[],model=models.find(function(m){return m.id===cfg.route.model;});
            const patch=function(value){setData(function(d){return Object.assign({},d,{settings:Object.assign({},d.settings,{deliberator:Object.assign({},d.settings.deliberator,value)})});});setStatus(t('settings.unsaved'));};
            const save=async function(){setBusy(true);setError('');try{await settingsFetch('settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision:data.revision,settings:data.settings})});await refresh();await props.onSaved?.();setStatus(t('settings.saved'));}catch(e){setError(e.message);}finally{setBusy(false);}};
            const test=async function(){setBusy(true);setError('');setStatus(t('models.testing'));try{const start=await settingsFetch('syntheses',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'test',uiLanguage:currentDshLanguage()})});let result;for(let n=0;n<650;n++){result=await settingsFetch('syntheses?id='+encodeURIComponent(start.reportId));if(!['running','queued'].includes(result.status))break;await new Promise(function(r){setTimeout(r,1000);});}setStatus(result.status==='completed'?(result.mode==='mock'?t('models.stubResult'):t('models.liveResult')):t(result.errorKey||'synthesis.failed'));if(result.status!=='completed')setError(t(result.errorKey||'synthesis.failed'));}catch(e){setError(e.message);}finally{setBusy(false);}};
            return h('section',{className:'magi-deliberator-settings'},h('h3',null,t('synthesis.configuration')),h('p',null,t('synthesis.boundary')),h('fieldset',{disabled:busy||!data.writable},
                nativeField(t('synthesis.enabled'),h('input',{type:'checkbox',checked:cfg.enabled,onChange:function(e){patch({enabled:e.target.checked});}})),
                nativeField(t('synthesis.mode'),h('select',{value:cfg.mode,onChange:function(e){patch({mode:e.target.value});}},['off','on_demand','automatic'].map(function(k){return h('option',{key:k,value:k},t('synthesis.'+k));}))),
                nativeField(t('legacy.90fa450597'),h('select',{value:cfg.route.mode,onChange:function(e){patch({route:{mode:e.target.value,...(e.target.value==='fixed'?{provider:'',model:''}:{})}});}},h('option',{value:'default'},t('legacy.2e020fc172')),h('option',{value:'fixed'},t('legacy.9c51f0077c')))),
                cfg.route.mode==='fixed'?h('div',null,nativeField('Provider',h('input',{'aria-label':'Deliberator Provider',list:'magi-deliberator-providers',value:cfg.route.provider||'',onChange:function(e){patch({route:{mode:'fixed',provider:e.target.value,model:''}});}})),h('datalist',{id:'magi-deliberator-providers'},providers.map(function(p){return h('option',{key:p.id,value:p.id},sceneLabel(p));})),nativeField('Model',h('input',{'aria-label':'Deliberator Model',list:'magi-deliberator-models',value:cfg.route.model||'',onChange:function(e){patch({route:Object.assign({},cfg.route,{model:e.target.value})});}})),h('datalist',{id:'magi-deliberator-models'},models.map(function(m){return h('option',{key:m.id,value:m.id},m.name);}))):null,
                nativeField(t('legacy.226470da10'),h('select',{value:cfg.route.reasoningEffort||'',disabled:!model?.efforts?.length,onChange:function(e){const route=Object.assign({},cfg.route);if(e.target.value)route.reasoningEffort=e.target.value;else delete route.reasoningEffort;patch({route:route});}},h('option',{value:''},t('legacy.b4cdd44ef8')),(model?.efforts||[]).map(function(e){return h('option',{key:e.id,value:e.id},e.name);}))),
                nativeField(t('synthesis.prompt'),h('textarea',{rows:12,maxLength:32000,value:cfg.prompt,onChange:function(e){patch({prompt:e.target.value});}})),
                h('button',{type:'button',onClick:function(){patch({prompt:data.defaults.deliberatorPrompt});}},t('synthesis.restore')),
                nativeField(t('synthesis.passTemperature'),h('input',{type:'checkbox',checked:cfg.passTemperature,onChange:function(e){patch({passTemperature:e.target.checked});}})),
                ['temperature','timeoutMs','maxTokens','maxInputTokens','maxCost'].map(function(key){return nativeField(t('synthesis.'+key),h('input',{type:'number',min:0,step:key==='temperature'?0.1:1,value:cfg[key]??'',onChange:function(e){patch({[key]:key==='maxCost'&&e.target.value===''?null:Number(e.target.value)});}}));}),
                h('button',{type:'button',onClick:save},t('settings.save')),h('button',{type:'button',onClick:test,title:t('models.savedRoute')},t('models.testConnection'))),
                h('p',{role:'status'},status),error?h('p',{role:'alert'},error):null,h('pre',null,JSON.stringify(data.diagnostics?.deliberatorRoute??{},null,2)));
        }
        function LanguageSettings(props){const value=props.value;return h('div',{className:'magi-language-settings'},
            nativeField(t('language.ui'),h('select',{'aria-label':t('language.ui'),value:value.ui,onChange:function(e){props.patch({ui:e.target.value});}},['inherit','zh-CN','en','ja'].map(function(k){return h('option',{key:k,value:k},t('language.'+k));}))),
            nativeField(t('language.output'),h('select',{'aria-label':t('language.output'),value:value.output,onChange:function(e){props.patch({output:e.target.value});}},['input','dsh','zh-CN','en','ja'].map(function(k){return h('option',{key:k,value:k},t('language.'+k));}))),h('p',null,t('language.separation')),h('p',null,t('language.persona')));}
        function DeliberatorReport(props){
            useMagiLocale();const [settings,setSettings]=useState(null),[reports,setReports]=useState([]),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
            const refresh=useCallback(async function(){if(!props.voteId)return;const a=await Promise.all([settingsFetch('settings?view=presentation'),settingsFetch('syntheses?voteId='+encodeURIComponent(props.voteId))]);setSettings(Object.assign({},a[0].settings.deliberator,{writable:a[0].writable}));setReports(a[1].items||[]);},[props.voteId]);
            useEffect(function(){setReports([]);if(!props.voteId)return;let active=true;const reload=function(){if(active)refresh().catch(function(e){if(active)setError(e.message);});};reload();const timer=setInterval(reload,2000);return function(){active=false;clearInterval(timer);};},[refresh,props.voteId]);
            if(!props.voteId||!settings?.enabled&&!reports.length)return null;
            const report=reports[0],result=report?.result??report?.fallback;
            const generate=async function(){setBusy(true);setError('');try{await settingsFetch('syntheses',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'generate',voteId:props.voteId,uiLanguage:currentDshLanguage()})});await refresh();}catch(e){setError(e.message);}finally{setBusy(false);}};
            const exportReport=async function(format,copy){try{const response=await fetch('/magi/api/syntheses?id='+encodeURIComponent(report.reportId)+'&format='+format+'&language='+currentUiLanguage(),{credentials:'same-origin'});if(!response.ok)throw new Error(t('error.request'));const value=await response.text();if(copy){await navigator.clipboard.writeText(value);setStatus(t('synthesis.copied'));}else downloadMagi(report.reportId+'.'+(format==='markdown'?'md':'json'),value,'text/plain;charset=utf-8');}catch(e){setError(e.message);}};
            return h('details',{className:'magi-evidence magi-synthesis'},h('summary',null,t('synthesis.title')+(report?' · '+t('status.'+report.status):'')),h('p',null,t('synthesis.disclaimer')),
                settings?.enabled&&settings.mode!=='off'?h('button',{type:'button',disabled:busy||!settings?.writable||['queued','running'].includes(report?.status),onClick:generate},t('synthesis.generate')):null,
                report&&!report.canonical.complete?h('p',{role:'alert'},t('synthesis.incomplete')):null,
                report&&report.status!=='completed'?h('p',{role:'status'},['running','queued'].includes(report.status)?t('status.'+report.status):t(report.errorKey||'synthesis.fallback')):null,
                report&&['running','queued'].includes(report.status)?h('button',{type:'button',onClick:async function(){try{await settingsFetch('syntheses',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cancel',id:report.reportId})});await refresh();}catch(e){setError(e.message);}}},t('eval.cancel')):null,
                result?h('div',null,h('h4',null,t('synthesis.summary')),h('p',null,result.summary),['unitSummaries','agreements','disagreements','factualDisputes','methodDisputes','valueDisputes','dissentSummary','evidenceGaps','recommendedNextSteps','questionsForUser','limitations','evidenceReferences'].filter(function(k){return result[k]?.length;}).map(function(k){return h('section',{key:k},h('h4',null,t('synthesis.'+k)),h('ul',null,result[k].map(function(v,i){return h('li',{key:i},typeof v==='string'?v:v.unit?v.unit+' · '+(v.stance?t('stance.'+v.stance)+' · ':'')+v.summary:JSON.stringify(v));})));}),h('p',null,report.route.provider+'/'+report.route.model+' · '+report.outputLanguage+' · '+report.createdAt),h('details',null,h('summary',null,t('synthesis.originalDissent')),h('ul',null,report.canonical.positions.filter(function(v){return v.stance==='reject';}).map(function(v){return h('li',{key:v.unit},v.unit+': '+v.reason);}))),h('details',null,h('summary',null,t('cd.usage')),h('pre',null,JSON.stringify({promptHash:report.promptHash,inputHash:report.inputHash,evidenceHash:report.evidenceHash,mode:report.mode,usage:report.usage},null,2))),h('button',{type:'button',onClick:function(){exportReport('markdown',true);}},t('synthesis.copy')),['json','markdown'].map(function(format){return h('button',{key:format,type:'button',onClick:function(){exportReport(format,false);}},t('synthesis.export')+' '+format);})):null,
                h('p',{role:'status'},status),error?h('p',{role:'alert'},error):null);
        }
        function NativeBusinessBudgets(props){
            const value=props.value||{};
            return h('div',null,h('h3',null,t('billing.title')),h('p',null,t('billing.explain')),
                ['dailyMaxCalls','monthlyMaxCalls','dailyMaxTokens','monthlyMaxTokens','dailyMaxCost','monthlyMaxCost'].map(function(key){return nativeField(t('billing.'+key),h('input',{type:'number',min:0,step:key.endsWith('Cost')?0.01:1,value:value[key]??'',onChange:function(e){const next=Object.assign({dailyMaxCalls:null,monthlyMaxCalls:null,dailyMaxTokens:null,monthlyMaxTokens:null,dailyMaxCost:null,monthlyMaxCost:null},value,{[key]:e.target.value===''?null:Number(e.target.value)});props.patch(next);}}));}));
        }
        function NativeEvidenceSettings(props){
            const value=props.value||{},patch=props.patch;
            return h('div',null,nativeField(t('evidence.enabled'),h('input',{type:'checkbox',checked:!!value.enabled,onChange:function(e){patch({enabled:e.target.checked});}})),
                h('p',null,t('evidence.permission')),
                h('fieldset',null,h('legend',null,t('evidence.allowed')),['user_text','document','workspace','web','paper','repository','test_report','program_output','history'].map(function(type){return nativeField(t('source.'+type),h('input',{type:'checkbox',checked:(value.allowedSourceTypes||[]).includes(type),onChange:function(e){patch({allowedSourceTypes:e.target.checked?(value.allowedSourceTypes||[]).concat(type):(value.allowedSourceTypes||[]).filter(function(x){return x!==type;})});}}));})),
                nativeField(t('evidence.scope'),h('input',{value:value.scope||'explicit-submissions',readOnly:true})),
                nativeField(t('evidence.ttl'),h('input',{type:'number',min:0,value:value.ttlMs||0,onChange:function(e){patch({ttlMs:Number(e.target.value)});}})),
                nativeField(t('evidence.cache'),h('input',{type:'checkbox',checked:!!value.cacheEnabled,onChange:function(e){patch({cacheEnabled:e.target.checked});}})),
                nativeField(t('evidence.citation'),h('select',{value:value.citationPolicy||'strict',onChange:function(e){patch({citationPolicy:e.target.value});}},h('option',{value:'strict'},t('evidence.strict')))),
                nativeField(t('evidence.sensitive'),h('select',{value:value.sensitivePolicy||'reject',onChange:function(e){patch({sensitivePolicy:e.target.value});}},h('option',{value:'reject'},t('evidence.reject')))),
                h(EvidenceExport));
        }
        function EvidenceExport(){const [id,setId]=useState(''),[error,setError]=useState('');return h('div',null,nativeField(t('evidence.packetId'),h('input',{value:id,maxLength:128,onChange:function(e){setId(e.target.value);}})),h('button',{type:'button',disabled:!id,onClick:async function(){try{const packet=await settingsFetch('evidence?id='+encodeURIComponent(id));downloadMagi(id+'.json',JSON.stringify(packet,null,2),'application/json');}catch(e){setError(e.message);}}},t('evidence.export')),error?h('p',{role:'alert'},error):null);}
        function downloadMagi(name,text,type){const url=URL.createObjectURL(new Blob([text],{type:type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
        function NativeEvaluations(props){
            const [dataset,setDataset]=useState('magi31-cases-1.0.0');
            const [mode,setMode]=useState('mock'),[confirm,setConfirm]=useState(false),[repeats,setRepeats]=useState(props.value?.repeats||1),[protocols,setProtocols]=useState(['triad']),[budget,setBudget]=useState(props.value?.budget||{maxCases:5,maxCalls:60,maxTokens:120000,maxCost:0,concurrency:1,timeoutMs:60000,callTokenLimit:8192}),[items,setItems]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
            const refresh=useCallback(async function(){const r=await settingsFetch('evaluations');setItems(Array.isArray(r)?r:r.items||[]);},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});const timer=setInterval(function(){refresh().catch(function(e){setError(e.message);});},2000);return function(){clearInterval(timer);};},[refresh]);
            const action=async function(body){setBusy(true);setError('');try{await settingsFetch('evaluations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});await refresh();}catch(e){setError(e.message);}finally{setBusy(false);}};
            return h('div',null,h('p',null,t('eval.limitations')),nativeField(t('eval.dataset'),h('select',{value:dataset,onChange:function(e){setDataset(e.target.value);setProtocols(e.target.value==='cross-examination-v2'?['triad','selective_critique','full_critique']:['triad']);setConfirm(false);}},h('option',{value:'magi31-cases-1.0.0'},'magi31-cases-1.0.0 · general / life / research / code / operations'),h('option',{value:'cross-examination-v2'},t('eval.crossDataset')))),
                nativeField(t('eval.mode'),h('select',{value:mode,onChange:function(e){setMode(e.target.value);setConfirm(false);}},h('option',{value:'mock'},t('eval.mock')),h('option',{value:'live'},t('eval.live')))),
                mode==='live'?nativeField(t('eval.confirm'),h('input',{type:'checkbox',checked:confirm,onChange:function(e){setConfirm(e.target.checked);}})):null,
                h('fieldset',null,h('legend',null,t('eval.protocols')),(dataset==='cross-examination-v2'?['single-melchior','triad','selective_critique','full_critique','triad-synthesizer']:['single-melchior','single-balthasar','single-casper','triad','triad-evidence']).map(function(p){return nativeField(p,h('input',{type:'checkbox',checked:protocols.includes(p),onChange:function(e){setProtocols(e.target.checked?protocols.concat(p):protocols.filter(function(x){return x!==p;}));}}));})),
                nativeField(t('eval.repeats'),h('input',{type:'number',min:1,max:20,value:repeats,onChange:function(e){setRepeats(Number(e.target.value));props.patch({repeats:Number(e.target.value)});}})),
                Object.keys(budget).map(function(k){return nativeField(t('budget.'+k),h('input',{type:'number',min:0,value:budget[k]??'',onChange:function(e){const next=Object.assign({},budget,{[k]:k==='maxCost'&&e.target.value===''?null:Number(e.target.value)});setBudget(next);props.patch({budget:next});}}));}),
                h('button',{type:'button',disabled:busy||!props.writable||!protocols.length||(mode==='live'&&!confirm),onClick:function(){action({action:'start',options:{...(dataset==='cross-examination-v2'?{dataset:dataset}:{}),mode:mode,confirmLive:confirm,protocols:protocols,repeats:repeats,budget:budget}});}},t('eval.start')),
                error?h('p',{role:'alert'},error):null,
                items.map(function(run){const summary=run.summary||{};return h('article',{key:run.runId},h('h3',null,run.runId),h('p',null,run.mode+' · '+run.status+' · '+run.caseVersion),h('div',{className:'magi-eval-chart'},h('span',null,t('eval.failure')),typeof summary.failureRate==='number'?h('meter',{min:0,max:1,value:summary.failureRate,'aria-label':t('eval.failure')}):h('span',null,t('unknown')),h('span',null,t('eval.completed')),h('span',null,String(summary.completedRows??t('unknown')))),h('pre',null,JSON.stringify(summary,null,2)),h('button',{type:'button',disabled:!props.writable||!['running','queued'].includes(run.status),onClick:function(){action({action:'cancel',id:run.runId});}},t('eval.cancel')),['json','csv','markdown'].map(function(format){return h('button',{key:format,type:'button',onClick:async function(){try{const response=await fetch('/magi/api/evaluations?id='+encodeURIComponent(run.runId)+'&format='+format+'&language='+currentUiLanguage(),{credentials:'same-origin'});if(!response.ok)throw new Error('HTTP '+response.status);downloadMagi(run.runId+'.'+(format==='markdown'?'md':format),await response.text(),'text/plain;charset=utf-8');}catch(e){setError(e.message);}}},t('eval.export')+' '+format);}));}));
        }
        function NativeCDSettings(props){
            const [data,setData]=useState(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[jsonDraft,setJsonDraft]=useState({});
            const refresh=useCallback(function(){return settingsFetch('settings32').then(function(value){setData(value);});},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});},[refresh]);
            const section=props.group==='deliberation'?'deliberation':'codeReview';
            const patch=function(key,value){setData(function(p){return Object.assign({},p,{settings:Object.assign({},p.settings,{[section]:Object.assign({},p.settings[section],{[key]:value})})});});setStatus(t('settings.unsaved'));};
            if(!data)return h('div',null,error||t('settings.loading'));
            const value=data.settings[section];
            const field=function(key){const v=value[key];if(key==='sceneProtocols')return h('fieldset',null,h('legend',null,t('cd.sceneProtocols')),Array.from(new Set(['general','life','research','code','operations'].concat(Object.keys(v)))).map(function(scene){return nativeField(scene,h('select',{'aria-label':t('cd.sceneProtocols')+' '+scene,value:v[scene]||'inherit',onChange:function(e){patch(key,Object.assign({},v,{[scene]:e.target.value}));}},['inherit','on','off','independent','selective_critique','full_critique'].map(function(rule){return h('option',{key:rule,value:rule},t(['inherit','on','off'].includes(rule)?'cd.scene.'+rule:'protocol.'+rule));})));}));if(key==='checks')return nativeField(t('cd.'+key),h('textarea',{rows:6,value:jsonDraft[key]??(typeof v==='string'?v:JSON.stringify(v,null,2)),onChange:function(e){setJsonDraft(function(p){return Object.assign({},p,{[key]:e.target.value});});try{patch(key,JSON.parse(e.target.value));setError('');}catch(_){setError(t('cd.invalidJson'));}}}));
                if(Array.isArray(v))return nativeField(t('cd.'+key),h('input',{value:v.join(','),onChange:function(e){patch(key,e.target.value.split(',').map(function(s){return s.trim();}).filter(Boolean));}}));
                if(typeof v==='boolean')return nativeField(t('cd.'+(section==='deliberation'&&key==='enabled'?'crossEnabled':key)),h('input',{type:'checkbox',checked:v,onChange:function(e){patch(key,e.target.checked);}}));
                if(key==='scope')return nativeField(t('cd.'+key),h('select',{value:v,onChange:function(e){patch(key,e.target.value);}},['files','diff','commit_range','patch'].map(function(k){return h('option',{key:k,value:k},k);})));
                if(key==='defaultProtocol'||key==='protocol')return nativeField(t('cd.'+key),h('select',{value:v,onChange:function(e){patch(key,e.target.value);}},['independent','selective_critique','full_critique'].map(function(p){return h('option',{key:p,value:p},t('protocol.'+p));})));
                if(typeof v==='number'||key==='maxCost')return nativeField(t('cd.'+key),h('input',{type:'number',min:0,value:v??'',onChange:function(e){patch(key,e.target.value===''&&key==='maxCost'?null:Number(e.target.value));}}));
                return nativeField(t('cd.'+key),h('input',{value:v,readOnly:true}));};
            const save=async function(){setBusy(true);setError('');try{await settingsFetch('settings32',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision:data.revision,settings:data.settings})});await refresh();setStatus(t('settings.saved'));}catch(e){setError(e.message);}finally{setBusy(false);}};
            return h('section',{className:'magi-cd-settings'},h('p',null,t('cd.permission')),h('fieldset',{disabled:busy||!data.writable},Object.keys(value).map(function(key){return h('div',{key:key},field(key));}),h('button',{type:'button',disabled:error===t('cd.invalidJson'),onClick:save},t('settings.save'))),h('p',{role:'status'},status),error?h('p',{role:'alert'},error):null,h('button',{type:'button',onClick:refresh},t('settings.reload')));
        }
        function DeliberationDetails(props){
            const trace=props.trace;if(!trace||trace.protocol==='independent'&&trace.complete)return null;
            if(trace.complete&&!(trace.critiques||[]).length)return h('p',{className:'magi-evidence magi-no-critique',role:'status'},t(trace.triggerDecision?.reason==='insufficient_verifiable_evidence'?'cd.noVerifiableEvidence':trace.triggerDecision?.reason==='trigger_type_disabled'?'cd.triggerDisabled':'cd.noMaterial'));
            return h('details',{className:'magi-evidence magi-deliberation'},h('summary',null,t('cd.trace')+' · '+t('protocol.'+trace.protocol)+' · '+t('status.'+trace.status)),h('p',null,trace.deliberationId+' · '+trace.stopReason),h('p',null,trace.triggerDecision?trace.triggerDecision.reason+' · '+trace.triggerDecision.detectorVersion+' · '+trace.triggerDecision.budgetDecision:''),trace.verificationResults?h('pre',null,JSON.stringify(trace.verificationResults,null,2)):null,h('p',null,t('cd.evidenceHash')+' '+trace.evidenceHash),h('table',null,h('thead',null,h('tr',null,['cd.unit','cd.initial','cd.final','cd.change'].map(function(k){return h('th',{key:k},t(k));}))),h('tbody',null,(trace.initialVotes||[]).map(function(v){const f=(trace.finalVotes||[]).find(function(x){return x.unit===v.unit;})||{},c=(trace.changedVotes||[]).find(function(x){return x.unit===v.unit;});return h('tr',{key:v.unit},h('td',null,v.unit),h('td',null,v.status==='completed'?(v.stance?t('stance.'+v.stance):t('cd.nonVoting')):v.status),h('td',null,f.status==='completed'?(f.stance?t('stance.'+f.stance):t('cd.nonVoting')):f.status),h('td',null,c?c.reason:t('cd.unchanged')));}))),h('details',null,h('summary',null,t('cd.critiques')),h('pre',null,JSON.stringify(trace.critiques,null,2))),h('details',null,h('summary',null,t('cd.unresolved')),h('pre',null,JSON.stringify(trace.unresolvedDisagreements,null,2))),h('details',null,h('summary',null,t('cd.usage')),h('pre',null,JSON.stringify(trace.usage,null,2))),!trace.complete?h('p',{role:'alert'},t('cd.incomplete')):null);
        }
        function FindingItem(props){
            const f=props.finding,[reason,setReason]=useState(''),[status,setStatus]=useState('acknowledged'),[error,setError]=useState('');
            const transition=async function(){try{await settingsFetch('findings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:f.findingId,status:status,reason:reason,revision:props.revision})});await props.refresh();setReason('');setError('');}catch(e){setError(e.message);}};
            return h('details',{className:'magi-finding','data-finding-id':f.findingId,'data-finding-status':f.status},h('summary',null,f.findingId+' · '+t('severity.'+f.severity)+' · '+t('status.'+f.status)+' · '+f.title),h('p',null,f.file+':'+f.startLine+'-'+f.endLine+' @ '+f.commit),h('p',null,f.description),h('blockquote',null,f.anchor),h('p',null,t('cd.suggestedFix')+': '+f.suggestedFix),h('p',null,t('cd.verification')+': '+f.verification.status),h('details',null,h('summary',null,t('cd.history')),h('pre',null,JSON.stringify({verification:f.verification,history:f.history,evidence:f.evidence,occurrences:f.occurrences,possibleDuplicates:f.possibleDuplicates},null,2))),h('select',{'aria-label':t('cd.status'),value:status,onChange:function(e){setStatus(e.target.value);}},['acknowledged','fix_pending_verification','false_positive','wontfix','needs_information'].map(function(s){return h('option',{key:s,value:s},t('status.'+s));})),h('input',{'aria-label':t('cd.reason'),value:reason,onChange:function(e){setReason(e.target.value);}}),h('button',{type:'button',disabled:!reason.trim(),onClick:transition},t('cd.updateStatus')),error?h('p',{role:'alert'},error):null);
        }
        function CodeFindingPanel(){
            const [data,setData]=useState(null),[error,setError]=useState(''),[enabled,setEnabled]=useState(false),[reviews,setReviews]=useState([]);
            const refresh=useCallback(async function(){const settings=await settingsFetch('settings32');setEnabled(settings.settings.codeReview.enabled);if(settings.settings.codeReview.enabled){const result=await Promise.all([settingsFetch('findings'),settingsFetch('code-reviews')]);setData(result[0]);setReviews(result[1].items);}},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});const timer=setInterval(function(){refresh().catch(function(e){setError(e.message);});},4000);return function(){clearInterval(timer);};},[refresh]);
            if(!enabled)return null;
            const exportReport=async function(format){try{const response=await fetch('/magi/api/findings?format='+format+'&language='+currentUiLanguage(),{credentials:'same-origin'});if(!response.ok)throw new Error('HTTP '+response.status);downloadMagi('magi-findings.'+(format==='markdown'?'md':format),await response.text(),'text/plain;charset=utf-8');}catch(e){setError(e.message);}};
            return h('details',{className:'magi-evidence magi-findings'},h('summary',null,t('cd.findings')+' · '+(data?.items.length??0)),h('p',null,t('cd.findingWarning')),['json','markdown','sarif'].map(function(format){return h('button',{key:format,type:'button',onClick:function(){exportReport(format);}},t('eval.export')+' '+format);}),error?h('p',{role:'alert'},error):null,(data?.items||[]).map(function(f){return h(FindingItem,{key:f.findingId,finding:f,revision:data.revision,refresh:refresh});}),reviews.map(function(r){return h('details',{key:r.reviewId},h('summary',null,r.reviewId+' · '+r.status+' @ '+r.commit),h('button',{type:'button',disabled:r.status!=='running',onClick:async function(){try{await settingsFetch('code-reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cancel',id:r.reviewId})});refresh();}catch(e){setError(e.message);}}},t('eval.cancel')),h('button',{type:'button',disabled:r.status==='running',onClick:async function(){try{await settingsFetch('code-reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cleanup',ids:[r.reviewId]})});refresh();}catch(e){setError(e.message);}}},t('cd.cleanup')));}));
        }

        function MagiNativeSettings(){
            useMagiLocale();
            const [group,setGroup]=useState('basic'),[data,setData]=useState(null),[draft,setDraft]=useState(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
            const refresh=useCallback(async function(){const a=await Promise.all([settingsFetch('settings'),v3Request('profiles'),v3Request('policy'),settingsFetch('models')]);acceptUiLanguage(a[0].settings.language?.ui||'inherit');setData({settings:a[0],profiles:a[1],policy:a[2],catalog:a[3]});setDraft(structuredClone(a[0].settings));},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});},[refresh]);
            const perform=async function(fn){setBusy(true);setError('');try{await fn();await refresh();setStatus(t('settings.saved'));}catch(e){setError(e.message);}finally{setBusy(false);}};
            const patch=function(section,value){setDraft(function(p){return Object.assign({},p,{[section]:Object.assign({},p[section],value)});});setStatus(t('settings.unsaved'));};
            if(!data||!draft)return h('div',{className:'magi-native-settings'},h('h2',null,t('settings.title')),error?h('p',{role:'alert'},error):h('p',null,t('settings.loading')));
            const basic=draft.basic||{};
            return h('section',{className:'magi-native-settings','data-magi-client-version':MAGI_CLIENT_VERSION,'aria-label':t('settings.title')},h('h2',null,t('settings.title')),
                h('nav',{'aria-label':t('settings.groups')},['basic','models','personas','agent','evidence','evaluation','diagnostics','deliberation','codeReview','synthesisLanguage'].map(function(k){return h('button',{key:k,type:'button','aria-pressed':group===k,onClick:function(){setGroup(k);}},t('group.'+k));})),
                h('div',{role:'status','aria-live':'polite'},status),error?h('div',{role:'alert'},error):null,
                !data.settings.writable?h('p',{role:'alert'},t('settings.readonly')):null,
                h('fieldset',{disabled:busy||!data.settings.writable},
                    group==='basic'?h('div',null,
                        h(LanguageSettings,{value:draft.language,patch:function(v){patch('language',v);}}),
                        nativeField(t('basic.enabled'),h('input',{type:'checkbox',checked:basic.enabled!==false,onChange:function(e){patch('basic',{enabled:e.target.checked});}})),
                        nativeField(t('basic.defaultScene'),h('select',{value:data.profiles.defaultProfile,onChange:function(e){perform(function(){return v3Request('profiles',{action:'select',revision:data.profiles.revision,id:e.target.value});});}},Object.keys(data.profiles.profiles).map(function(id){return h('option',{key:id,value:id},sceneLabel(data.profiles.profiles[id].published));}))),
                        h('p',null,t('basic.inheritance')),
                        nativeField(t('basic.compatibility'),h('input',{type:'checkbox',checked:data.profiles.compatibilityMode,onChange:function(e){perform(function(){return v3Request('profiles',{action:'matching',revision:data.profiles.revision,autoMatch:data.profiles.autoMatch,compatibilityMode:e.target.checked});});}})),
                        nativeField(t('basic.criticality'),h('select',{value:basic.defaultCriticality||'normal',onChange:function(e){patch('basic',{defaultCriticality:e.target.value});}},h('option',{value:'normal'},'normal'),h('option',{value:'critical'},'critical'))),
                        nativeField(t('basic.weighted'),h('input',{type:'checkbox',checked:!!basic.useWeights,onChange:function(e){patch('basic',{useWeights:e.target.checked});}})),
                        ['melchior','balthasar','casper'].map(function(k){return nativeField(k,h('input',{type:'number',min:0,step:0.1,value:basic.weights?.[k]??1,onChange:function(e){patch('basic',{weights:Object.assign({},basic.weights,{[k]:Number(e.target.value)})});}}));}),
                        nativeField(t('basic.history'),h('input',{type:'number',min:1,value:basic.historyLimit||100,onChange:function(e){patch('basic',{historyLimit:Number(e.target.value)});}}))
                    ):null,
                    group==='models'?h(React.Fragment,null,h(MagiSettings),h(DeliberatorSettings,{onSaved:refresh})):null,
                    ['deliberation','codeReview'].includes(group)?h(NativeCDSettings,{key:group,group:group}):null,
                    group==='synthesisLanguage'?h(LanguageSettings,{value:draft.language,patch:function(v){patch('language',v);}}):null,
                    group==='personas'?h(V3Library,{data:data.profiles,catalog:data.catalog,perform:perform,refresh:refresh,error:setError}):null,
                    group==='agent'?h(V3Integration,{value:data.policy,perform:perform}):null,
                    group==='evidence'?h(NativeEvidenceSettings,{value:draft.evidence,patch:function(value){patch('evidence',value);}}):null,
                    group==='diagnostics'?h(NativeBusinessBudgets,{value:draft.budgets,patch:function(value){setDraft(function(p){return Object.assign({},p,{budgets:value});});setStatus(t('settings.unsaved'));}}):null,
                    ['basic','evidence','diagnostics','synthesisLanguage'].includes(group)?h('button',{type:'button',onClick:function(){perform(function(){return settingsFetch('settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision:data.settings.revision,settings:draft})});});}},t('settings.save')):null
                ),
                group==='evaluation'?h(React.Fragment,null,h(NativeEvaluations,{value:draft.evaluation,writable:data.settings.writable,patch:function(value){patch('evaluation',value);}}),h('button',{type:'button',disabled:busy||!data.settings.writable,onClick:function(){perform(function(){return settingsFetch('settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision:data.settings.revision,settings:draft})});});}},t('settings.save'))):null,
                group==='diagnostics'?h('div',null,h('p',null,t('diagnostics.cost')),h('pre',null,JSON.stringify(data.settings.diagnostics||{},null,2))):null,
                h('button',{type:'button',disabled:busy,onClick:function(){refresh().then(function(){setStatus(t('settings.refreshed'));}).catch(function(e){setError(e.message);});}},t('settings.reload'))
            );
        }

        function v3Request(resource, body) {
            return settingsFetch('v3?resource=' + resource, body === undefined ? undefined : { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(body) });
        }
        const V3_TABS = ['review','pending'];
        function V3Route(props) {
            const route = props.route || {mode:'inherit'}, providers = props.catalog.providers || [];
            const selected = providers.find(function(p){return p.id===route.provider;});
            const models = selected ? selected.models : [], model = models.find(function(m){return m.id===route.model;});
            const update = function(patch){props.onChange(Object.assign({},route,patch));};
            return h('div',{className:'magi-v3-route'},
                h('label',null,t('legacy.8f2cd1c119'),h('select',{value:route.mode,onChange:function(e){props.onChange({mode:e.target.value});}},['inherit','fixed','default','legacy'].map(function(m){return h('option',{key:m,value:m},{inherit:t('legacy.e85e589735'),fixed:t('legacy.76f3d60bb7'),default:t('legacy.7b7bf8ab6d'),legacy:t('legacy.6542c10ddb')}[m]);}))),
                route.mode!=='fixed'?null:h(React.Fragment,null,
                    h('label',null,'Provider',h('input',{list:'magi-v3-providers-'+props.unit,value:route.provider||'',maxLength:256,onChange:function(e){update({provider:e.target.value,model:'',reasoningEffort:undefined});}})),
                    h('datalist',{id:'magi-v3-providers-'+props.unit},providers.map(function(p){return h('option',{key:p.id,value:p.id},sceneLabel(p));})),
                    h('label',null,'Model',h('input',{list:'magi-v3-models-'+props.unit,value:route.model||'',maxLength:256,onChange:function(e){update({model:e.target.value,reasoningEffort:undefined});}})),
                    h('datalist',{id:'magi-v3-models-'+props.unit},models.map(function(m){return h('option',{key:m.id,value:m.id},m.name);})),
                    h('label',null,t('legacy.226470da10'),h('select',{value:route.reasoningEffort||'',disabled:!model||!model.efforts.length,onChange:function(e){update({reasoningEffort:e.target.value||undefined});}},h('option',{value:''},t('legacy.9a36b187ce')),(model?model.efforts:[]).map(function(e){return h('option',{key:e.id,value:e.id},e.name);})))
                ));
        }
        function V3Library(props) {
            const [id,setId]=useState(props.data.defaultProfile), [edit,setEdit]=useState(null), [preview,setPreview]=useState(null), [newId,setNewId]=useState(''), [importText,setImportText]=useState(''), [oldVersion,setOldVersion]=useState(''), [selectedUnit,setSelectedUnit]=useState('melchior');
            useEffect(function(){const record=props.data.profiles[id];if(record){setEdit(record.draft||record.published);}},[id,props.data]);
            useEffect(function(){setPreview(null);setOldVersion('');},[id]);
            if(!edit)return h('div',null,t('legacy.a3f7a70d76'));
            const patch=function(change){setEdit(Object.assign({},edit,change));};
            const save=async function(action,extra){await props.perform(function(){return v3Request('profiles',Object.assign({action:action,id:id,revision:props.data.revision},extra||{}));});};
            const versions=props.data.profiles[id].history;
            const old=versions.find(function(p){return String(p.revision)===oldVersion;});
            const diff = function(a,b){const left=(a||'').split('\n'),right=(b||'').split('\n');return left.filter(function(l){return right.indexOf(l)<0;}).map(function(l){return '- '+l;}).concat(right.filter(function(l){return left.indexOf(l)<0;}).map(function(l){return '+ '+l;})).join('\n')||t('legacy.ffbfd010e2');};
            const field=function(name,node){return h('label',{className:'magi-setting-field'},name,node);};
            return h('div',{className:'magi-v3-section'},
                h('div',{className:'magi-v3-toolbar'},field(t('legacy.7f72f06a88'),h('select',{value:id,onChange:function(e){setId(e.target.value);}},Object.keys(props.data.profiles).map(function(k){return h('option',{key:k,value:k},props.data.profiles[k].published.name+' · '+k);}))),
                    h('button',{onClick:function(){save('select');}},t('legacy.21a35402c2')),
                    h('input',{value:newId,maxLength:48,placeholder:t('legacy.58fe957c2b'),onChange:function(e){setNewId(e.target.value);}}),
                    h('button',{onClick:async function(){await props.perform(function(){return v3Request('profiles',{action:'copy',sourceId:id,id:newId,revision:props.data.revision});});setId(newId);}},t('legacy.e41da2047f'))),
                h('div',{className:'magi-facts'},t('legacy.c9431a0d83')+props.data.profiles[id].published.revision+' · SHA256 '+props.data.profiles[id].published.sha256+' · '+props.data.profiles[id].published.source),
                field(t('legacy.d44e9b3d3b'),h('input',{value:edit.name,maxLength:100,onChange:function(e){patch({name:e.target.value});}})),
                field(t('legacy.4262c45dc7'),h('textarea',{value:edit.description,maxLength:2000,rows:2,onChange:function(e){patch({description:e.target.value});}})),
                field(t('legacy.a0e055a4b2'),h('input',{type:'checkbox',checked:edit.autoEnabled,onChange:function(e){patch({autoEnabled:e.target.checked});}})),
                field(t('legacy.6f4febb1fc'),h('select',{value:edit.defaultCriticality,onChange:function(e){patch({defaultCriticality:e.target.value});}},h('option',{value:'normal'},'normal'),h('option',{value:'critical'},t('legacy.729a62eb6a')))),
                h('nav',{'aria-label':t('models.units')},['melchior','balthasar','casper'].map(function(k){return h('button',{key:k,type:'button','aria-pressed':selectedUnit===k,onClick:function(){setSelectedUnit(k);}},k.toUpperCase());})),
                h('div',{className:'magi-units magi-settings'},[selectedUnit].map(function(key){return h('section',{className:'magi-unit magi-setting-card',key:key},h('h3',null,key.toUpperCase()),h('div',{className:'magi-facts'},t('legacy.c508ee8267')),
                    h('textarea',{'aria-label':key+t('legacy.05d33acf4d'),value:edit.overlays[key],rows:15,maxLength:32000,onChange:function(e){patch({overlays:Object.assign({},edit.overlays,{[key]:e.target.value})});}}),
                    h(V3Route,{unit:key,route:edit.unitRoutes[key],catalog:props.catalog,onChange:function(route){const routes=Object.assign({},edit.unitRoutes);if(route.mode==='inherit')delete routes[key];else routes[key]=route;patch({unitRoutes:routes});}}),
                    old?h('pre',{className:'magi-v3-diff'},diff(old.overlays[key],edit.overlays[key])):null); })),
                h('div',{className:'magi-v3-toolbar'},h('button',{onClick:function(){save('draft',{profile:edit});}},t('legacy.5329e3f0ee')),h('button',{onClick:function(){save('publish',{profile:edit});}},t('legacy.5e47b461ff')),h('button',{onClick:function(){save('restore');}},t('legacy.32aeb206c6')),
                    h('button',{onClick:async function(){try{await v3Request('profiles',{action:'draft',id:id,revision:props.data.revision,profile:edit});setPreview(await v3Request('preview&id='+encodeURIComponent(id)+'&draft=true'));await props.refresh(false);}catch(e){props.error(e.message);}}},t('legacy.5d890b2d78')),
                    h('select',{value:oldVersion,onChange:function(e){setOldVersion(e.target.value);}},h('option',{value:''},t('legacy.fc9db77d92')),versions.map(function(p){return h('option',{key:p.revision,value:String(p.revision)},'v'+p.revision+' · '+p.updatedAt);})),h('button',{disabled:!oldVersion,onClick:function(){save('rollback',{version:Number(oldVersion)});}},t('legacy.d0e1a5a648'))),
                preview?h('div',null,preview.units.map(function(u){return h('details',{key:u.unit},h('summary',null,u.unit+' · '+u.chars+t('legacy.4f3ce0a503')+u.estimatedTokens+t('legacy.c5f8b850a8')+u.sha256),h('pre',null,u.system));})):null,
                h('details',null,h('summary',null,t('legacy.03181be82a')),h('p',null,t('legacy.17fa3612cf')),
                    h('button',{onClick:function(){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(props.data.profiles[id].published,null,2)],{type:'application/json'}));a.href=url;a.download=id+'.json';a.click();URL.revokeObjectURL(url);}},t('legacy.a0aa6149d1')),
                    h('textarea',{value:importText,rows:5,placeholder:t('legacy.6217492182'),onChange:function(e){setImportText(e.target.value);}}),h('button',{onClick:function(){props.perform(function(){return v3Request('profiles',{action:'import',id:newId,profile:JSON.parse(importText),revision:props.data.revision});});}},t('legacy.05a3620cf6')),
                    field(t('legacy.180580e6b9'),h('input',{type:'checkbox',checked:props.data.autoMatch,onChange:function(e){save('matching',{autoMatch:e.target.checked,compatibilityMode:props.data.compatibilityMode});}})),
                    field(t('legacy.1aff5c262a'),h('input',{type:'checkbox',checked:props.data.compatibilityMode,onChange:function(e){save('matching',{autoMatch:props.data.autoMatch,compatibilityMode:e.target.checked});}})),
                    h('div',{className:'magi-facts'},t('legacy.1e9e6e2ecb')),
                    h('input',{placeholder:t('legacy.3ff48f7f19'),id:'magi-pin-session'}),h('button',{onClick:function(){save('pin',{sessionId:document.getElementById('magi-pin-session').value});}},t('legacy.c5b29318ac')))
            );
        }
        function V3Integration(props) {
            const clean=function(p){const x=Object.assign({},p);delete x.revision;delete x.sha256;return x;};
            const [edit,setEdit]=useState(function(){return clean(props.value.policy);}),[rules,setRules]=useState(JSON.stringify(props.value.policy.preauthorizations,null,2));
            useEffect(function(){setEdit(clean(props.value.policy));setRules(JSON.stringify(props.value.policy.preauthorizations,null,2));},[props.value]);
            const labels={integrationEnabled:t('legacy.f69d77af48'),reviewPlans:t('legacy.4efa98ffee'),toolGate:t('legacy.c1f335e98e'),autoExecutePreapproved:t('legacy.8bd8acf2a0'),redactSensitive:t('legacy.43488cb292')};
            const patch=function(k,v){setEdit(function(p){return Object.assign({},p,{[k]:v});});};
            return h('div',{className:'magi-v3-section'},h('p',null,t('legacy.fc88506993')),
                h('div',{className:'magi-facts'},t('legacy.a74ac5be9c')+props.value.capability.mode+' · '+(props.value.capability.coverage||props.value.capability.reason||'')),
                Object.keys(labels).map(function(k){return h('label',{key:k,className:'magi-v3-toggle'},h('input',{type:'checkbox',checked:edit[k],disabled:k==='redactSensitive'||(k!=='integrationEnabled'&&!edit.integrationEnabled),onChange:function(e){patch(k,e.target.checked);}}),labels[k]);}),
                h('label',null,t('legacy.28948d435e'),h('select',{value:edit.gateMode,onChange:function(e){patch('gateMode',e.target.value);}},h('option',{value:'audit'},t('legacy.da017817d5')),h('option',{value:'enforce'},t('legacy.96fc9bdebf')))),
                h('div',{className:'magi-v3-toolbar'},['maxAutoReviewsPerTask','maxVotesPerTask','maxTokensPerTask','timeoutMs','approvalTtlMs'].map(function(k){return h('label',{key:k},k,h('input',{type:'number',value:edit[k],onChange:function(e){patch(k,Number(e.target.value));}}));})),
                h('p',null,t('legacy.b6cfb518a1')),
                h('label',null,t('legacy.cc5631c245'),h('textarea',{value:rules,rows:12,onChange:function(e){setRules(e.target.value);}})),
                h('p',null,t('legacy.9c2b6efb45')),
                h('button',{onClick:function(){props.perform(function(){return v3Request('policy',{revision:props.value.policy.revision,policy:Object.assign({},edit,{preauthorizations:JSON.parse(rules)})});});}},t('legacy.c49a7c1279')),
                h('pre',null,t('legacy.d1338bf046'))
            );
        }
        function V3Console(props) {
            const [data,setData]=useState(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
            const refresh=useCallback(async function(){const items=await Promise.all([v3Request('profiles'),v3Request('policy'),v3Request('pending'),v3Request('reviews'),v3Request('audit'),settingsFetch('history?limit=20'),settingsFetch('models')]);setData({profiles:items[0],policy:items[1],pending:items[2],reviews:items[3],audit:items[4],history:items[5],catalog:items[6]});},[]);
            useEffect(function(){refresh().catch(function(e){setError(e.message);});},[refresh]);
            useEffect(function(){if(props.tab!=='pending')return;const timer=setInterval(function(){Promise.all([v3Request('pending'),v3Request('reviews'),v3Request('audit')]).then(function(items){setData(function(p){return p?Object.assign({},p,{pending:items[0],reviews:items[1],audit:items[2]}):p;});}).catch(function(e){setError(e.message);});},2000);return function(){clearInterval(timer);};},[props.tab]);
            const perform=async function(fn){setBusy(true);setError('');try{await fn();await refresh();setStatus(t('legacy.62d142360c'));}catch(e){setError(e.message);}finally{setBusy(false);}};
            return h('div',{className:'magi-panel magi-v3','data-crt':'off'},h('header',{className:'magi-header'},h('span',{className:'magi-system'},'MAGI 3.0'),h('button',{onClick:props.onClose},t('legacy.7016fd9964'))),
                h('nav',{className:'magi-v3-toolbar'},V3_TABS.map(function(tab){return h('button',{key:tab,'aria-pressed':tab===props.tab,onClick:function(){props.onTab(tab);}},tab==='review'?t('main.review'):t('main.pending'));})),
                h('div',{role:'status',className:'magi-facts'},status),error?h('div',{role:'alert',className:'magi-error'},error):null,
                !data?h('div',{className:'magi-empty'},t('legacy.f30be77175')):h('fieldset',{disabled:busy},
                    props.tab==='review'?h('div',{className:'magi-v3-section'},h('p',null,t('legacy.b0e0cc656b')),h('button',{onClick:props.onClose},t('legacy.68634277ce')),
                        h('h3',null,t('legacy.e7a4d34204')),h('p',null,t('legacy.81fbca77b6')),
                        data.reviews.items.map(function(review){return h('article',{key:review.id,className:'magi-unit'},h('h4',null,review.title),h('div',null,review.response.nextAction+' · '+review.response.profileId+' · '+(review.userDecision||t('legacy.40795b78a8'))),h('pre',null,JSON.stringify(review.response,null,2)),['accept','reject','rework'].map(function(d){return h('button',{key:d,onClick:function(){perform(function(){return v3Request('feedback',{revision:data.reviews.revision,taskId:review.id,decision:d});});}},{accept:t('legacy.b542e92e83'),reject:t('legacy.e0a3b21c21'),rework:t('legacy.881abdcf90')}[d]);}));})):
                    props.tab==='personas'?h(V3Library,{data:data.profiles,catalog:data.catalog,perform:perform,refresh:refresh,error:setError}):
                    props.tab==='agent'?h(V3Integration,{value:data.policy,perform:perform}):
                    h('div',{className:'magi-v3-section'},h('h3',null,t('legacy.038cd527df')),data.pending.items.length?data.pending.items.map(function(p){return h('article',{key:p.id,className:'magi-unit'},h('h4',null,p.risk+' · '+p.toolName+' · '+p.status),h('div',null,t('legacy.64d26a4dd0')+p.sessionId+t('legacy.32ef9f20da')+new Date(p.expiresAt).toLocaleString()),h('div',null,'Action SHA256 '+p.actionHash),h('pre',null,JSON.stringify({arguments:p.canonicalArgs,workspace:p.workspace,environmentHash:p.environmentHash,profile:p.profile,policyHash:p.policyHash,backup:p.backup,votes:p.votes},null,2)),['approve','reject','rework'].map(function(d){return h('button',{key:d,disabled:p.status!=='pending'||Date.now()>p.expiresAt,onClick:function(){perform(function(){return v3Request('decision',{id:p.id,actionHash:p.actionHash,nonce:p.nonce,sessionId:p.sessionId,policyVersion:p.policyVersion,decision:d});});}},{approve:t('legacy.6b49340edd'),reject:t('legacy.136de7a8c4'),rework:t('legacy.881abdcf90')}[d]);}));}):h('p',null,t('legacy.79ab08ec06')),
                        h('h3',null,t('legacy.863c1e10ad')),h('pre',null,JSON.stringify(data.audit.items,null,2)),h('h3',null,t('legacy.7c68e92610')),data.history.items.map(function(r){return h('details',{key:r.key},h('summary',null,r.id+' · '+r.verdict+' · '+(r.profile?r.profile.id:'legacy')),h('pre',null,JSON.stringify(r,null,2)),h(DeliberatorReport,{voteId:r.key}));}))
                ));
        }

		function MagiPanel(props) {
            useMagiLocale();
			const options = props !== null && typeof props === "object" ? props : {};
			const ui = options.ui !== null && typeof options.ui === "object" ? options.ui : {};
			const crt = ui.crtEffects !== false;
			const reduced = useMemo(prefersReducedMotion, []);
			const [evidenceId,setEvidenceId] = useState('');
            const [taskProtocol,setTaskProtocol]=useState('');
            const [crossSettings,setCrossSettings]=useState(null);
            useEffect(function(){let active=true;const reload=function(){Promise.all([settingsFetch('settings32'),settingsFetch('settings?view=presentation')]).then(function(a){if(active){setCrossSettings(a[0].settings.deliberation);acceptUiLanguage(a[1].settings.language.ui);}}).catch(function(){});};reload();const timer=setInterval(reload,2000);window.addEventListener('focus',reload);return function(){active=false;clearInterval(timer);window.removeEventListener('focus',reload);};},[]);
            const [deliberationProgress,setDeliberationProgress]=useState(null);
            const [v3Tab,setV3Tab]=useState(null),[scene,setScene]=useState(''),[scenes,setScenes]=useState([]);
            useEffect(function(){v3Request('profiles').then(function(p){setScenes(Object.values(p.profiles).map(function(r){return r.published;}));if(!p.compatibilityMode)setScene(p.defaultProfile);}).catch(function(){});},[]);
			const [live, setLive] = useState(null);
			const [latest, setLatest] = useState(function () {
				// Optional seed (used by preview/host embedding); the ledger backfill below
				// is authoritative whenever it succeeds.
				return options.initialResult !== undefined ? normalizeResult(options.initialResult) : null;
			});
			const [error, setError] = useState("");
			const [flash, setFlash] = useState(0);
			const [mode, setMode] = usePanelMode();
			const sourceRef = useRef(null);
            const liveIdRef = useRef("");
			const [now, setNow] = useState(Date.now());

			const applyEvent = useCallback(function (event) {
				if (event === null || typeof event !== "object") return;
				const type = event.type;
                if(type === "vote") liveIdRef.current = String(event.id);
                else if(event.id && liveIdRef.current && String(event.id)!==liveIdRef.current) return;
                if(type==='deliberation'){setDeliberationProgress(event.phase==='finished'?null:event);return;}
				if (type === "vote") {
					const states = {};
					const texts = {};
					for (const name of UNIT_NAMES) {
						states[name] = "standby";
						texts[name] = "";
					}
					setLive({
						profile: event.profile,
                        id: typeof event.id === "string" || typeof event.id === "number" ? String(event.id) : "",
						question: typeof event.question === "string" ? event.question : "",
						criticality: event.criticality === "critical" ? "critical" : "normal",
						criticalitySource: typeof event.criticalitySource === "string" ? event.criticalitySource : "default",
						matchedKeywords: asStringArray(event.matchedKeywords),
						startedAt: typeof event.startedAt === "string" ? event.startedAt : new Date().toISOString(),
						states: states,
						texts: texts,
						opinions: {},
						result: null,
						error: "",
						elapsedMs: 0,
					});
					setError("");
					return;
				}
				if (type === "unit") {
					setLive(function (prev) {
						if (prev === null) return prev;
						const states = Object.assign({}, prev.states);
						if (UNIT_STATES.indexOf(event.state) !== -1) states[event.unit] = event.state;
						return Object.assign({}, prev, { states: states });
					});
					return;
				}
				if (type === "unit-delta") {
					setLive(function (prev) {
						if (prev === null) return prev;
						const texts = Object.assign({}, prev.texts);
						const delta = typeof event.text === "string" ? event.text : "";
						texts[event.unit] = (texts[event.unit] !== undefined ? texts[event.unit] : "") + delta;
						const states = Object.assign({}, prev.states);
						if (states[event.unit] !== "error") states[event.unit] = "output";
						return Object.assign({}, prev, { texts: texts, states: states });
					});
					return;
				}
				if (type === "unit-done") {
					setLive(function (prev) {
						if (prev === null) return prev;
						const opinions = Object.assign({}, prev.opinions);
						opinions[event.unit] = event.opinion;
						return Object.assign({}, prev, { opinions: opinions });
					});
					return;
				}
				if (type === "verdict") {
					const result = normalizeResult(event.result);
					setLive(function (prev) {
						if (prev === null) return prev;
						return Object.assign({}, prev, { result: event.result, verdictSeen: true });
					});
					if (result !== null) setLatest(result);
					setFlash(function (value) { return value + 1; });
					return;
				}
				if (type === "error") {
					const message = typeof event.message === "string" ? event.message : "unknown error";
					setError(message);
					setLive(function (prev) {
						if (prev === null) return prev;
						return Object.assign({}, prev, { error: message });
					});
				}
			}, []);

			// Initial backfill: the newest ledger entry, if any.
			useEffect(function () {
				let cancelled = false;
				const run = async function () {
					try {
						const response = await fetch("/magi/api/history?limit=1");
						if (!response.ok) throw new Error("HTTP " + response.status);
						const payload = await response.json();
						const items = payload !== null && typeof payload === "object" && Array.isArray(payload.items) ? payload.items : [];
						if (!cancelled && items.length > 0) setLatest(normalizeResult(items[0]));
					} catch (cause) {
						if (!cancelled) setError(t('main.ledgerError') + String(cause !== null && cause !== undefined && cause.message !== undefined ? cause.message : cause));
					}
				};
				void run();
				return function () { cancelled = true; };
			}, []);

			// Hidden pages must release HTTP/1.1 connections; reconnect replays the bus.
			useEffect(function () {
				if (typeof window === "undefined" || typeof window.EventSource !== "function") {
					setError(t('main.noSse'));
					return undefined;
				}
				let source = null;
				const onMessage = function (message) {
					const parsed = parseBlockText(message.data);
					if (parsed.ok && parsed.value !== null && typeof parsed.value === "object") applyEvent(parsed.value);
				};
				const onOpen = function () { setError(""); };
				const onError = function () { setError(t('main.reconnecting')); };
				const disconnect = function () {
					if (source === null) return;
					source.removeEventListener("message", onMessage);
					source.removeEventListener("open", onOpen);
					source.removeEventListener("error", onError);
					source.close();
					source = null;
					sourceRef.current = null;
				};
				const connect = function () {
					if (source !== null || document.visibilityState === "hidden") return;
					try { source = new window.EventSource("/magi/api/events"); }
					catch (cause) { setError(t('main.sseError') + String(cause)); return; }
					sourceRef.current = source;
					source.addEventListener("message", onMessage);
					source.addEventListener("open", onOpen);
					source.addEventListener("error", onError);
				};
				const onVisibility = function () { document.visibilityState === "hidden" ? disconnect() : connect(); };
				document.addEventListener("visibilitychange", onVisibility);
				window.addEventListener("pagehide", disconnect);
				window.addEventListener("pageshow", onVisibility);
				connect();
				return function () {
					document.removeEventListener("visibilitychange", onVisibility);
					window.removeEventListener("pagehide", disconnect);
					window.removeEventListener("pageshow", onVisibility);
					disconnect();
				};
			}, [applyEvent]);

			// Elapsed ticker while a vote is in flight.
			const running = live !== null && live.result === null && live.error === "";
			useEffect(function () {
				if (!running) return undefined;
				const handle = window.setInterval(function () { setNow(Date.now()); }, 500);
				return function () { window.clearInterval(handle); };
			}, [running]);

			const [busy, setBusy] = useState(false);
			const submit = useCallback(async function (request) {
				setBusy(true);
				setError("");
				try {
					const response = await fetch("/magi/api/vote", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({
							profileId: scene || undefined,
                            evidencePacketId: evidenceId || undefined,
                            protocol:taskProtocol||undefined,
                            uiLanguage:currentDshLanguage(),
                            question: request.question,
							context: request.context,
							criticality: request.criticality,
						}),
					});
					if (!response.ok) throw new Error("HTTP " + response.status);
					const payload = await response.json();
					if (payload !== null && typeof payload === "object" && (typeof payload.id === "string" || typeof payload.id === "number")) {
						const startedAt = typeof payload.startedAt === "string" ? payload.startedAt : new Date().toISOString();
						setLive(function (prev) {
							if (prev !== null && String(payload.id) === prev.id) return prev;
							const states = {};
							const texts = {};
							for (const name of UNIT_NAMES) {
								states[name] = "standby";
								texts[name] = "";
							}
							return {
								id: String(payload.id),
								question: request.question,
								criticality: payload.criticality === "critical" ? "critical" : request.criticality === "critical" ? "critical" : "normal",
								criticalitySource: typeof payload.criticalitySource === "string" ? payload.criticalitySource : "explicit",
								matchedKeywords: [],
								startedAt: startedAt,
								states: states,
								texts: texts,
								opinions: {},
								result: null,
								error: "",
								elapsedMs: 0,
							};
						});
					}
				} catch (cause) {
					setError(t('main.voteError') + String(cause !== null && cause !== undefined && cause.message !== undefined ? cause.message : cause));
				} finally {
					setBusy(false);
				}
			}, [scene, evidenceId, taskProtocol]);

			const LAYOUT_NOW = layoutFace();
			// 已经在 MAGI 面板里，所以这个按钮的作用是「回到会话」：selectPanel(null)
			const exitPanel = LAYOUT_NOW !== null
				? function () {
					try {
						LAYOUT_NOW.selectPanel(null);
					} catch (cause) {
						setError(t('main.returnError') + String(cause));
					}
				}
				: undefined;

			const record = useMemo(function () {
				const built = liveRecord(live, latest);
				if (built !== null) {
					if (built.elapsedMs === 0 && running) {
						const started = Date.parse(built.createdAt);
						built.elapsedMs = Number.isNaN(started) ? 0 : Math.max(0, now - started);
					}
					return built;
				}
				if (latest !== null) return historyRecord(latest, true);
				return EMPTY_RECORD;
			}, [live, latest, now, running]);

			const empty = record.id === "" && record.verdict === null && record.question === "";
			const terminal = mode === "terminal";
			// 思考闪烁的节拍：每次表决换一组随机周期与相位，三台因此各闪各的
			// 一个周期内有 4 次颜色切换；220–440ms 一个周期 ≈ 每秒 9–18 次切换。
			// 再快（<150ms）会糊成一片，看不出在闪，所以下限留在 220ms。
			const beat = useMemo(function () {
				const out = {};
				for (const name of UNIT_NAMES) {
					out[name] = {
						duration: 220 + Math.round(Math.random() * 220),
						delay: -Math.round(Math.random() * 440),
					};
				}
				return out;
			}, [record.id, record.createdAt]);
			const thinking = running === true || busy === true;

			if(v3Tab)return h(V3Console,{tab:v3Tab,onTab:setV3Tab,onClose:function(){setV3Tab(null);v3Request('profiles').then(function(p){setScenes(Object.values(p.profiles).map(function(r){return r.published;}));if(!scene&&!p.compatibilityMode)setScene(p.defaultProfile);}).catch(function(e){setError(e.message);});}});
            const v3Nav=h('div',{key:'v3-nav',className:'magi-v3-toolbar'},h('button',{type:'button',onClick:function(){setV3Tab('review');}},t('main.review')),h('button',{type:'button',onClick:function(){setV3Tab('pending');}},t('main.pending')),h('label',null,t('main.scene'),h('select',{value:scene,onChange:function(e){setScene(e.target.value);}},h('option',{value:''},t('main.inherit')),scenes.map(function(p){return h('option',{key:p.id,value:p.id},sceneLabel(p));}))),h('span',{role:'status',className:'magi-cross-status'},t(!crossSettings?.enabled?'cd.crossOff':crossSettings.sceneProtocols[scene]==='off'?'cd.crossSceneOff':'cd.crossOn')),h('label',null,t('cd.protocol'),h('select',{'aria-label':t('cd.protocol'),value:taskProtocol,onChange:function(e){setTaskProtocol(e.target.value);}},h('option',{value:''},t('main.inherit')),['independent','selective_critique','full_critique'].map(function(p){return h('option',{key:p,value:p,disabled:p!=='independent'&&!crossSettings?.enabled},t('protocol.'+p));}))),h('label',null,t('evidence.packetId'),h('input',{value:evidenceId,maxLength:128,placeholder:t('evidence.optional'),onChange:function(e){setEvidenceId(e.target.value);}})),h('span',{className:'magi-facts'},t('main.authority')));

			if (terminal) {
				// 端末模式：只有提訴／決議两块 + 三角盘面 + 单行输入，不输出理由
				const termChildren = [v3Nav,deliberationProgress?h('details',{key:'progress',className:'magi-evidence'},h('summary',null,t('cd.progress')+' · '+t('phase.'+deliberationProgress.phase)),h('button',{type:'button',onClick:function(){settingsFetch('deliberations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cancel',id:deliberationProgress.deliberationId})}).catch(function(e){setError(e.message);});}},t('eval.cancel'))):null, h(EvidenceDetails,{key:'evidence',packet:record.evidencePacket}),h(DeliberationDetails,{key:'deliberation',trace:record.deliberationTrace}),h(CodeFindingPanel,{key:'code-findings'}),h(DeliberatorReport,{key:'synthesis',voteId:record.voteId}),
					h(MagiTerminal, {
						key: "term",
						record: record,
						crt: crt,
						mode: mode,
						onMode: setMode,
						thinking: thinking,
						beat: beat,
					}),
				];
				if (error !== "") termChildren.push(h("div", { key: "err", className: "magi-error", role: "alert" }, error));
				termChildren.push(h(MagiComposer, {
					key: "composer",
					compact: true,
					busy: busy || running,
					onSubmit: submit,
					onExitPanel: exitPanel,
				}));
				return h("div", {
					className: "magi-panel",'data-magi-client-version':MAGI_CLIENT_VERSION,
					role: "region",
					"aria-label": "MAGI",
					"data-mode": "terminal",
					"data-crt": crt === true ? "on" : "off",
					"data-reduced": reduced === true ? "true" : "false",
				}, termChildren);
			}

			const panelChildren = [v3Nav,deliberationProgress?h('p',{key:'progress',className:'magi-evidence'},t('cd.progress')+' · '+t('phase.'+deliberationProgress.phase)):null, h(EvidenceDetails,{key:'evidence',packet:record.evidencePacket}),h(DeliberationDetails,{key:'deliberation',trace:record.deliberationTrace}),h(CodeFindingPanel,{key:'code-findings'}),h(DeliberatorReport,{key:'synthesis',voteId:record.voteId}),
				h(MagiHeader, {
					key: "header",
					id: record.id,
					timestamp: formatTimestamp(record.createdAt),
					criticality: record.criticality,
					mode: mode,
					onMode: setMode,
				}),
				h(CriticalBar, {
					key: "critical",
					criticality: record.criticality,
					criticalitySource: record.criticalitySource,
					matchedKeywords: record.matchedKeywords,
				}),
			];
			if (record.question !== "") {
				panelChildren.push(h("div", { key: "q", className: "magi-notes", style: { borderBottom: "1px solid var(--magi-line)" } }, h("li", { style: { listStyle: "none" } }, record.question)));
			}
			if (empty) {
				panelChildren.push(h("div", { key: "empty", className: "magi-empty" }, t('main.empty')));
			} else {
				panelChildren.push(h(MagiBoard, { key: "board", record: record, reduced: reduced, flash: flash }));
			}
			if (error !== "") panelChildren.push(h("div", { key: "err", className: "magi-error", role: "alert" }, error));
			panelChildren.push(h(MagiComposer, {
				key: "composer",
				busy: busy || running,
				onSubmit: submit,
				onExitPanel: exitPanel,
				hint: t('main.hint'),
			}));

			return h("div", {
				className: "magi-panel",'data-magi-client-version':MAGI_CLIENT_VERSION,
				role: "region",
				"aria-label": "MAGI",
				"data-crt": crt === true ? "on" : "off",
				"data-reduced": reduced === true ? "true" : "false",
			}, panelChildren);
		}

		/* ------------------------------------------------------------------ *
		 * The tool-call card: compact board, or the raw text as a fallback     *
		 * ------------------------------------------------------------------ */
		function MagiVoteCard(props) {
            useMagiLocale();
			const options = props !== null && typeof props === "object" ? props : {};
			const block = options.block !== null && typeof options.block === "object" ? options.block : null;
			const raw = block !== null && typeof block.text === "string" ? block.text : "";
			const reduced = useMemo(prefersReducedMotion, []);
			const parsed = useMemo(function () { return parseBlockText(raw); }, [raw]);

			if (parsed.ok !== true) {
				return h("div", { className: "magi-card", "data-magi-card": "raw" },
					h("div", { className: "magi-card-title" }, h("span", null, "MAGI SYSTEM"), h("span", { className: "magi-spacer" }), h("span", { className: "magi-chip", "data-kind": "meta" }, "magi_vote")),
					raw === "" ? h("div", { className: "magi-muted" }, t('main.noOutput')) : h("pre", { className: "magi-pre" }, raw)
				);
			}

			const result = pickResult(parsed.value);
			if (result === null) {
				return h("div", { className: "magi-card", "data-magi-card": "raw" },
					h("div", { className: "magi-card-title" }, h("span", null, "MAGI SYSTEM"), h("span", { className: "magi-spacer" }), h("span", { className: "magi-chip", "data-kind": "meta" }, "magi_vote")),
					h("pre", { className: "magi-pre" }, JSON.stringify(parsed.value, null, 2))
				);
			}

			const record = historyRecord(result, false);
			const views = buildViews(record);
			const verdict = verdictLabel(result.verdict);
			return h("div", { className: "magi-card", "data-magi-card": "result", role: "group", "aria-label": t('main.result') },
				h("div", { className: "magi-card-title" },
					h("span", null, "MAGI SYSTEM"),
					h("span", { className: "magi-decision" }, decisionLabel(result.id)),
					h("span", { className: "magi-spacer" }),
					result.criticality === "critical" ? h("span", { className: "magi-chip", "data-kind": "critical" }, "CRITICAL") : null,
					h("span", { className: "magi-verdict", "data-verdict": result.verdict }, verdict.zh, h("small", null, "/ " + verdict.en))
				),
				result.question !== "" ? h("div", { className: "magi-card-q" }, result.question) : null,
				h("div", { className: "magi-card-units" }, views.map(function (view) {
					return h("div", { key: view.unit, className: "magi-card-unit", "data-state": view.state },
						h("b", null, view.unit),
						h("div", { className: "magi-lamp", "data-state": view.state }, h("i", null), h("span", null, view.state.toUpperCase())),
						h("div", { className: "magi-stance", "data-stance": view.stance === null ? "none" : view.stance }, view.stance === null ? t('main.pendingVote') : stanceLabel(view.stance)),
						view.confidence !== null ? h("div", { className: "magi-conf" }, h("span", null, "CONF"), h("span", { className: "magi-conf-bar" }, h("i", { style: { width: confidencePercent(view.confidence) + "%" } })), h("span", null, formatConfidence(view.confidence))) : null,
						h("div", { className: "magi-card-reason" }, view.text)
					);
				})),
				h(TallyBar, {
					tally: result.tally,
					stances: views.map(function (view) { return view.stance; }),
					verdict: result.verdict,
					unanimity: result.unanimity,
					confidenceAvg: result.confidenceAvg,
					elapsedMs: result.elapsedMs,
				}),
				result.notes.length > 0 ? h("ul", { className: "magi-notes" }, result.notes.map(function (note, index) { return h("li", { key: index }, note); })) : null,
				h("div", { className: "magi-conf", style: { color: "var(--magi-green-dark)" } },
					h("span", null, "TS " + formatTimestamp(result.createdAt)),
					h("span", { className: "magi-spacer", style: { flex: 1 } }),
					h("span", null, "SOURCE " + result.criticalitySource)
				)
			);
		}

		/* ------------------------------------------------------------------ *
		 * Entry point: DSH has NO built-in main-panel switcher (verified in   *
		 * dsh-client-ui-layout: panels are only retained and switched through *
		 * ctx.layout.selectPanel), so a panel must offer its own way in.       *
		 * This button lives in the conversation composer dock; the panel itself*
		 * offers the way back via selectPanel(null).                          *
		 * ------------------------------------------------------------------ */
		function MagiDockButton() {
			const layout = layoutFace();
			if (layout === null) return null;
			const open = function () {
				try {
					layout.selectPanel("magi");
				} catch (error) {
					// 主面板未注册（例如客户端半未加载）时静默失败，不要把会话搞崩
				}
			};
			return h("button", {
				type: "button",
				className: "magi-dock",
				title: t('main.openTitle'),
				"aria-label": t('main.open'),
				onClick: open,
			}, h("i", { className: "magi-dock-dot" }), "MAGI");
		}

		/* ------------------------------------------------------------------ *
		 * Sidebar entry: the sidebar's panel list is NOT derived from the      *
		 * `main` slot — it is built from the `sidebar.panellist` slot          *
		 * (list/root), where options.id is passed straight to selectPanel()   *
		 * and options.label is the visible title; the component draws only the *
		 * glyph. Three bars = MELCHIOR / BALTHASAR / CASPER.                   *
		 * ------------------------------------------------------------------ */
		function MagiSidebarGlyph(props) {
			const size = typeof props?.size === "number" ? props.size : 18;
			const active = props?.active === true;
			const bars = [
				{ x: 1, height: 9 },
				{ x: 6.75, height: 15 },
				{ x: 12.5, height: 6 },
			];
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 18 18",
				"aria-hidden": "true",
				focusable: "false",
				style: { display: "block", color: active ? "#39ff14" : "currentColor" },
			}, bars.map((bar, index) => h("rect", {
				key: index,
				x: bar.x,
				y: 15 - bar.height,
				width: 3.5,
				height: bar.height,
				fill: "currentColor",
			})).concat([
				h("rect", { key: "base", x: 1, y: 15.8, width: 15, height: 1.2, fill: "currentColor" }),
			]));
		}

		/* ------------------------------------------------------------------ *
		 * Registration                                                         *
		 * ------------------------------------------------------------------ */
		const inject = ["slots", "locale"];

		/** 逐个注册并互相隔离：任何一处注册失败都不该把其他注册一起回滚（cordis 会回滚 apply 的副作用）。 */
		function safeRegister(label, fn) {
			try {
				fn();
			} catch (error) {
				try {
					console.warn("[magi] 槽位注册失败（" + label + "）：", error);
				} catch (ignored) {
					// console 不可用时忽略
				}
			}
		}

		function apply(ctx) {
			HOST_CTX = ctx;
            if(typeof ctx.locale?.register==='function')for(const language of ['zh-CN','en','ja'])ctx.effect(function(){const dict=Object.fromEntries(Object.entries(MAGI_LOCALES[language]).filter(function(entry){return typeof entry[1]==='string';}));return ctx.locale.register('dsh-plugin-magi',language==='zh-CN'?'zh':language,dict);},'magi33: locale '+language);
            if(typeof ctx.locale?.addLanguage==='function'&&!ctx.locale.getSnapshot().locales.some(function(l){return l.id==='ja';}))ctx.effect(function(){return ctx.locale.addLanguage({id:'ja',label:MAGI_LOCALES.ja['language.ja'],fallback:'en'});},'magi33: Japanese language');
            ctx.effect(function(){return ctx.slots.inject('settings.section', function(){
                let dispose;
                const register=function(){dispose?.();dispose=ctx.slots.register({name:'settings.section',id:'magi-settings',order:100,label:function(){return t('settings.title');}},MagiNativeSettings);};
                register();MAGI_UI_LANGUAGE_LISTENERS.add(register);
                return function(){MAGI_UI_LANGUAGE_LISTENERS.delete(register);dispose?.();};
            });},'magi: native settings lifetime');

            layoutFace();

			// 1) 主视图面板
			safeRegister("main", () => ctx.slots.inject("main", () =>
				ctx.slots.register({ name: "main", key: "magi" }, MagiPanel)));

			// 2) 对话内的工具卡片
			safeRegister("tool.call.toolview", () => ctx.slots.inject("tool.call.toolview", function* () {
				yield ctx.slots.register({ name: "tool.call.toolview", key: "magi_vote" }, MagiVoteCard);
			}));

			// 3) 左侧栏的面板入口（这才是「打开面板」的正规入口）
			safeRegister("sidebar.panellist", () => ctx.slots.inject("sidebar.panellist", () =>
				ctx.slots.register({
					name: "sidebar.panellist",
					id: "magi",
					order: 100,
					label: function(){return t('main.sidebar');},
				}, MagiSidebarGlyph)));

			// 4) 会话输入区的快捷入口
			safeRegister("conversation.input.dock", () => ctx.slots.inject("conversation.input.dock", function* () {
				yield ctx.slots.register({ name: "conversation.input.dock", id: "magi", order: 20 }, MagiDockButton);
			}));
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.MagiPanel = MagiPanel;
        exports.version=MAGI_CLIENT_VERSION;exports.DeliberatorSettings=DeliberatorSettings;exports.DeliberatorReport=DeliberatorReport;exports.LanguageSettings=LanguageSettings;
        exports.MagiNativeSettings = MagiNativeSettings;
        exports.UnitSettings = UnitSettings;
        exports.EvidenceDetails = EvidenceDetails;
		exports.MagiVoteCard = MagiVoteCard;
		exports.MagiDockButton = MagiDockButton;
		exports.MagiSidebarGlyph = MagiSidebarGlyph;
		return module.exports;
	}
});
