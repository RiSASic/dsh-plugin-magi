# MAGI 3.2 C/D 评测

保留 evals/baselines 下旧五场景、50行/90次 Mock 单元调用，未重写。3.2 使用独立版本 magi32-cd-fixtures-1.0.0：一个有已知边界条件的 C 题、一个植入 reduce-empty 缺陷和一个干净代码对照。两次重复共24行。

C 比较 single-melchior、triad、selective_critique、full_critique。D 比较 code-single、code-triad、code-critique、finding-verification。已接入同一 EvalRunner 的 start/list/get/cancel/export，旧协议仍使用旧数据集；新旧题库不能混作同一性能实验。

指标包括按独立题目标签的决策准确性、纠错/不必要改变、TP/FP/FN及条件允许时的识别率/漏报率、候选去重和实际存储重复、修复验证准确性、输出契约、任务完成、调用次数、Provider usage、延迟和费用。引用 ID 存在与事实支持不同，无法独立核验的语义指标为 null。报告 JSON/CSV/Markdown 均保存 C/D 指标及来源。

当前对照全部为 Mock：故意植入错误的脚本化初始意见及纠错响应，用于证明轨迹和评分机制工作，不是证明模型变聪明。真实模型调用0，真实Token/费用未知，不给协议优势结论。真实模式需要 confirmLive、实际模型服务和可信价格适配器；本机未配置价格适配器，不自动发起付费实验。并发由信号感知的信号量限制，逐任务冻结配置；不存在同模型自评分。

修复验证 fixture 的 targeted/regression 断言仅对自编合成代码，标 testOnly，不应解释为用户仓库测试性能。真正的宿主烟雾另外经过原生 read/bash 和真实 Node 测试，详见测试报告。

复现：node tools/eval32-run.mjs。结果：evals/results32/cd-mock-comparison.{json,csv,md}。旧报告仍在原路径。
