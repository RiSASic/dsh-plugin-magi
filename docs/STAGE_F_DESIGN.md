> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 阶段 F：第四综合器与语言扩展设计

本轮只建立契约与接缝，不运行第四模型，不让它进入计票或权限链。

## 可选 Synthesizer

未来设置：`{ enabled:false, route:{mode,provider,model}, prompt, promptVersion, timeoutMs, budget:{maxCalls,maxTokens,maxCost} }`。独立路由、预算、超时，失败仅影响综合报告，不改变投票结果。模型能力由宿主目录查询，不硬编码 ID。

输入契约 `SynthesisInputV1`：`{schemaVersion:1, voteId, immutableVoteHash, rawOpinions, tally, dissent, evidenceSnapshot, question, constraints, outputLanguage}`。输入是公开意见及证据，不请求或声称取得隐藏思维过程。

输出契约 `SynthesisOutputV1`：`{schemaVersion:1, voteId, immutableVoteHash, consensus:[], factualDisputes:[], valueDisputes:[], dissent:[], userDecisions:[], nextSteps:[], limitations:[], route, usage, elapsedMs}`。每个结论可带 claimIds。宿主验证输出 voteId/hash；不接受任何覆盖 tally/opinions/approval/policy 的字段。综合结果存独立附件，原有结果保持不变。2:1 必须仍显示 2:1；原始反对理由可展开。

EvalRunner 预留 protocol 扩展项，后续增加 triad-synthesizer，与同题、同原始票、同证据的 triad 比较。独立测量事实保持、反对票保真、用户决策清晰度、时延、token 和成本；价值偏好需盲评/人工复核。交叉质询同样以新协议接入，不把首轮私有判断预先共享。

## 中英日语言

新增 Client 文案使用 key 和 zh-CN/en/ja 资源。UI 默认跟随 DSH locale，可在 MAGI preferences31.language.ui 覆盖；旧主页面已有的 EVA 术语逐步迁移，不在本轮伪称完成全部旧文案国际化。

语言三轴：`ui` 只控制界面；`prompt:'profile'` 表示人格版本自行决定提示词语言；`output:'input'` 表示输出优先用户输入语言。后两者为后续显式语言控制预留，不能通过切换界面语言偷偷翻译人格或历史记录。普通按钮使用静态资源，不调用模型实时翻译。

## 3.3实施状态

以上为3.1/3.2时期的预留设计，3.3.0-beta.1已实现F1/F2。实际契约和测试以STAGE_F_DELIBERATOR.md、STAGE_F_I18N.md、MAGI_33_TEST_REPORT.md为准。独立附件仍不进入计票或权限链，E不在本轮范围。
