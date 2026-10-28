> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI Deliberator

3.3.0-beta.1 将阶段F1实现为非投票的审议附件服务。前三台仍是唯一投票单元，normal/critical和权重算法不变。报告不含执行路径，不能改变Policy、Gateway或原生Approval。没有隐藏思维访问。

配置在同一权威 preferences31.json 的 deliberator 分组，通过已有认证、同源、settings.writable、schema/revision/原子保存接口修改。enabled默认false，mode默认on_demand；off彻底关闭，automatic仅由用户在可信设置中启用。没有Agent修改综合器设置的工具。

独立配置包括default/fixed路由、Provider/Model/推理强度、Prompt、可选温度、超时、输出Token、输入保守预留、费用上限。沿用宿主模型目录与当前默认模型服务，不硬编码模型。测试连接使用已保存路由，必须用户点击；离线结果明确标Mock。缺可信价格且设置费用上限时拒绝调用，未知成本不记为0。

输入从已记录议题构造，包含公开首轮/最终票、证据快照、公开质询摘要、改判依据、少数意见、未决分歧和原限制。人格仅传场景版本/职责身份，不传其他单元System Prompt或私有会话。SHA256校验冻结证据；每次调用冻结配置、路由、语言与输入。自动模式在原投票落账后启动；按需历史报告只增加附件，原账本不被写回。

独立存储v33/syntheses.json，schemaVersion=1。保存sourceRecordHash、inputHash、inputSnapshot、evidenceHash、profile、route、promptHash、settingsHash、outputLanguage、时间、状态与usage。canonical保留服务器提供的三台真实立场、原票数和完整状态，authorizesExecution恒false。

模型输出summary、unitSummaries、dissentSummary、agreements、disagreements、factualDisputes、methodDisputes、valueDisputes、evidenceGaps、recommendedNextSteps、questionsForUser、limitations、evidenceReferences。拒绝未知字段（包括tally/第四票）、改写立场、遗漏反对单元、伪造引用/错误Claim-Source对应、未出现于冻结输入或基本票数的断言数值。建议实验可提出新参数，但不能当成既定事实。确定性约束不能证明自然语言语义完全忠实；报告始终标为模型解释，原始反对理由可另行展开并原文导出。

超时、取消、预算不足、无效JSON、Provider失败均保存失败状态及确定性摘要，保留三票和质询。没有重试风暴，最多一次模型调用。持久化运行中报告在重启后标interrupted，不自动重放付费调用。

HTTP `/magi/api/syntheses`：GET list（voteId）/get（id）/export（id、format=json|markdown、language），POST action=generate（voteId）、test、cancel（id）。生成只接受已保存投票ID，拒绝注入配置字段；所有写操作要求宿主认证、同源及写能力。没有执行命令或文件读取代理。

EvalRunner增加triad-synthesizer。第四次调用单独记录，不增加row.units投票人数；整次评测调用/Token/费用限额同时覆盖综合器。立场/少数意见保真是结构校验，semanticQuality为null，不能以Mock成功宣称综合质量提高。
