# MAGI 1.0 架构

Suite 组合 Core、UI、Bridge、Synthesis、Code Review，保留原生 Cordis 组件生命周期，没有合并回单体。技术包名保持不变；Core API 1，稳定版组件线为 1.x。

```mermaid
flowchart LR
 Agent -->|magi_vote / magi_review_proposal| Core
 UI --> Core
 Bridge -->|原生提示词提醒| Agent
 Core --> M[MELCHIOR]
 Core --> B[BALTHASAR]
 Core --> C[CASPER]
 Core --> Ledger[账本和恢复]
 Core --> Critique[有界质询及复判]
 Core --> Synth[可选第四综合器]
 Core --> Gateway[独立 Gateway 与原生审批]
```

工具注册、身份、voteId、幂等、三模型独立请求、输出结束原因、计票和有效票验证由 Core 负责。独立 Provider 失败不触发整组三票重投。已经完成的单元在失败恢复中保持不变。

Bridge 只注册一个 DSH systemPrompt.section，随 Agent 原生上下文组装，不在 Token 流、工具前置或回合末追加提示。没有候选识别、重要性分类、自动复议、预算切分或 Bridge 执行授权链。

CallGuard 只管理有限阶段调用、重试次数和超时；不估算输入 Token、不预留 Token、不检查费用、不请求可信价格。UsageStatistics 只记录 Provider 已报告用量，历史 reservedTokens 字段仅兼容旧统计文件，新增调用不增加预留值，诊断失败不阻断表决。

所有模型请求省略 MAGI 的 maxTokens；DSH adapter 负责正常默认和 API 必需输出参数。输出结束原因由 model-output 识别，content_filter、max-tokens、流断开、取消和结构错误保持区别。仅允许一次截断重试，格式修复须保留原立场；不强迫压缩必要推理。

原生 Gateway 的工具分类、确切参数/环境绑定、备份、过期校验、原生审批、Auto review 协作和强制后备 guard 保留。移除 Gateway 内的 Token/金额预算并不授予执行权限。

可选组件不可用时 Core 独立表决仍有效。显式请求了不存在的证据包则如实失败，避免悄悄替换用户指定证据。审计/历史写入故障单独报告，已完成意见不会被抹掉。
