> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 模拟项目功能调研

日期：2026-10-25。范围为公开开源项目，不代表商业市场的完整清单。核对作者README及下述关键源码，没有安装运行第三方项目，也没有复现作者的模型效果／成本宣称。没有复制其实现。

## 当前插件已经具备什么

三单元独立路由、人格与五场景持久化、normal／critical投票、可选权重、有限方案复议、dissent反对意见、历史审计、工具Gateway、Policy与原生单次审批、Web UI都已有。上述能力不重复算作竞品新增功能。宿主可提供模型渠道及其他工具，但不等于MAGI每个单元已经具备自主检索或记忆。

## 相对当前实现的增量

| 项目与证据 | 可借鉴的增量 | 与当前插件的区别 |
| --- | --- | --- |
| [fshiori/magi](https://github.com/fshiori/magi)，[critique源码](https://github.com/fshiori/magi/blob/main/magi/protocols/critique.py) | 模型互读其他回答、质询并修订；按分歧选择协议；专用diff审查、题库评测与轨迹分析 | 当前复议主要由原Agent改候选后重投，不是三单元相互辩论。其共识估计使用词集重合启发式，不代表答案正确；作者性能宣称未复现。 |
| [calvpang/MAGI-01](https://github.com/calvpang/MAGI-01)，[Agent](https://github.com/calvpang/MAGI-01/blob/main/agents/magi_agent.py)、[RAG](https://github.com/calvpang/MAGI-01/blob/main/tools/rag_tool.py)、[裁决者](https://github.com/calvpang/MAGI-01/blob/main/agents/magi_deliberator.py) | 每单元DuckDuckGo检索、Chroma文档检索、SQL会话记忆；另一个模型评分并综合回答 | 当前主要依据本次context/evidence，历史保存不会自动检索注入下一票；没有独立第四裁决模型。评分仍是模型意见。 |
| [BolivarTech/magi-core](https://github.com/BolivarTech/magi-core)，[finding_id源码](https://github.com/BolivarTech/magi-core/blob/main/src/finding_id.rs) | 文件／行号／类别的结构化发现、稳定ID与去重；文档还描述复杂度门槛与提示注入净化 | 当前有意见、风险和任务去重，没有专门的代码发现生命周期。模型给出的代码位置仍需验证。其conditional票属于不同投票契约，不宜直接替换本插件二元票。 |
| [ws752499660/MAGI-decision](https://github.com/ws752499660/MAGI-decision)，[Worker](https://github.com/ws752499660/MAGI-decision/blob/main/worker/src/index.js) | 中英日界面、按需解释请求、Cloudflare边缘独立部署和日配额 | 属于产品形态差异；当前插件本就返回理由，额外生成解释不是获取隐藏思维过程。公开边缘服务不适合作为本私有插件的默认发布方式。 |
| [hirakujira/MAGI-System](https://github.com/hirakujira/MAGI-System)，[作者文档](https://github.com/hirakujira/MAGI-System/blob/master/README.ja.md) | 弃权／僵局结果；由单元意见触发重大事项全票模式 | 属于决策规则的另一种设计，仅据文档核对。当前明确禁止弃权且权限不由模型自报风险决定，不应自动照搬。 |

## 建议顺序（尚未实施）

1. **证据包与引用核验**：经宿主权限边界收集资料，保存来源与时间，把事实、推断及缺口分开；保留首轮盲投的独立性。
2. **可选交叉质询与观点变化轨迹**：仅对高分歧议题追加有限轮次，记录谁因哪条证据改票；有预算与停止条件，不强迫一致。
3. **专业代码审查结果**：按文件／行／类别聚合与去重，跟踪未解决发现；先确认模型引用的位置真实存在。
4. **回归评测与分析**：对单模型、三票、质询协议使用同一批固定题与种子，比较正确率、延迟、调用量与失败率。现有工程测试不等于模型判断质量评测。
5. **可控长期记忆**：用户选择、可查看／删除／隔离，不能把旧错误或私人上下文自动传播给全部单元。

第四裁决者可作为可选综合器，不替代用户审批或提高工具权限。弃权、更改critical规则、自动公有部署均不在本次兼容修复中引入。本次只交付兼容性修复及研究总结。
