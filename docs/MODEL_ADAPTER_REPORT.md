> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 Model Adapter（阶段 A）

基线 d9877d9378bef00ecfa86f82e0471ee957c4f564，DSH 0.2.1-rc.3 / Cordis 4.0.5。生产与源码 51 个文件核对：仅 package.json 的 gitHead、client.js 的构建提交标记不同；磁盘配置 integrationEnabled/reviewPlans=true，toolGate=false。生产认证 API 为 401，因此没有将磁盘核查称为运行中会话快照。原工作树依赖链接实际为 DSH 0.2.0-rc.2；开发在独立工作树使用核对过的 rc.3 依赖，不修改共享依赖。

## 实际契约与实现

`lib/model-output.js` 是两种模型调用的唯一流消费边界；`llm-bridge.js` 保留人格投票校验，`model-json.js` 保留增强 JSON 协议与 TaskBudget。状态：completed / max_tokens / content_filtered / invalid_structure / provider_error / timeout / cancelled / unsupported_capability。仅正常完成后解析 JSON；无 finish、未知 finish、工具调用和流错误均不能产生有效票。失败不会冒充反对，成功单元按原计票规则保留，沿用原单元恢复接口。

已核查本机 `dsh-llm/lib/types/types.d.ts`、运行时 adapterStream、`dsh-llm-pi-ai/lib/index.js`、`@earendil-works/pi-ai/dist/api/openai-completions.js`。rc.3 公共接口没有 response_format 或 JSON schema 能力。故全部走严格文本 JSON，不越过 Adapter 发 Provider 私有参数。reasoningEffort 由 exact-route 目录校验后交 Adapter 映射；maxTokens 受用户硬顶和目录上限收紧；推理与可见输出共享方式由 Provider 决定，不推断为独立额度。

DSH usage 为不相交的 uncached input、cacheRead、cacheWrite、output。重复 usage 是快照，不累加同一调用的事件；多次真实尝试才求和；未知保持 null。统计落盘仍采用原非阻断边界；硬预算不放宽。

## MiMo 根因

旧 terminalFailure 只处理 error、aborted、max-tokens、tool-calls，直接 content_filter 未被识别，随后 normalizeOpinion(null) 报“返回值不是 JSON 对象”。已安装 pi-ai 另有映射：原 content_filter → errorMessage=`Provider finish_reason: content_filter` → DSH error finish。新层同时支持直接 finish 原因、标准过滤错误码和该确切标记。只识别标记，不保留错误正文。

一次 stream 内多个 finish 均归属于同一 MAGI requestId / attemptId；记录事件种类和数量、底层披露的 requestId。后续 stop 不能覆盖先前过滤或失败。不能仅凭 finish 数量推断请求次数。宿主/Provider 内部未披露的重试不伪称可完全观测。

过滤不修复、不自动换模型、不改写议题。截断最多一次原输出硬顶内压缩重试，受原 TaskBudget/UsageBudget 约束；增强调用只在 onRetry 预算钩子存在时重试。正常结束但格式错误，仅当原二元立场唯一可确定时，允许一次保留原立场的格式修复；无法确定立场即失败。旧“弃权转反对”已删除，相关旧测试按本次明确要求改为无有效票；有效二元票未改变。

## 兼容性检测

设置「模型」内显式单元按钮沿用 POST /magi/api/models，每次一个所选单元、最多一个请求、最多 1024 输出 Token、30 秒；沿用业务硬预算，不自动扫描模型。状态未测试 / 协议通过 / 部分受限 / 失败，另有 connected 区分基本连通。无验证不禁止使用。

`model-compatibility.json` 独立诊断文件记录 Provider/Model、路由摘要、可获取的宿主/Adapter 包版本、测试时间、用量与限制。DSH Provider 目录不暴露 Adapter 所有者，明确记 unknown，绝不猜版本归属。7 天、路由变化、版本变化、运行中 Adapter registry 变动会过期。相同版本下重启间的私有 Provider 配置变化不完全可见；需要重新检测。一次所选人格样本不能代表全部人格/全部议题。

## 隐私与日志

vote.createJob 在分配序号/模型调用前检查首轮 question/context，callUnit 同样防御性检查。与 review/modelJson 共用 privacyCheck，与 Gateway 开关无关。拒绝私钥、token 和字面凭据；允许 env 引用、明确占位符、普通科研数字/代码。带身份/联系方式标签的个人信息拒绝。此检查是有限的确定性识别器，不承诺发现所有秘密。

Provider 错误正文、隐藏推理不入诊断或日志，保留允许的 code、终止类型和计数。界面过滤提示使用中英日文独立键。

## 证据

见 `release-artifacts/magi34/A/`：regression.log、baseline.json、browser/result.json、浏览器截图、settings-browser/result.json、provider/result.json。真实模型结果与合成 Adapter 故障明确区分；没有为制造过滤而发送违规议题。后续阶段报告汇总最终运行结果。

本轮实际 Provider 结果：当前磁盘路由已经由旧审计中的 DeepSeek/GLM/Qwen 变为 MiMo/GLM/Qwen；不覆盖此用户变更。2026-10-28 隔离中性议题实调 xiaomi/mimo-v2.6-pro、zai/glm-5.3-flash、aliyun-bailian-payg/qwen3.8-flash，共 3 次调用均正常 stop，三票有效，未重试。故障过滤为合成注入，不声称真实触发 Provider 过滤。后续增加 deepseek-account/deepseek-flash 的一次显式协议检测：1024 输出上限、high 推理，正常 stop，协议通过。四个 Provider 总计4次、6388 totalTokens（包含 Adapter 披露的缓存统计），费用未知。见 release-artifacts/magi34/deepseek-provider/result.json。

组件化后复核修正：eval32 改为按所选协议使用组件注册的评测工厂，Core 不反向导入增强包，缺失时明确503，不再阻止 Core 装载；兼容性结果绑定配置 revision，UI 修改路由立即清除旧通过标记；新增 connected（基本连通但投票协议未通过）状态。MiMo 578/173/2 finish 的精确事件计数已加入单次调用回归。

最终用量审计增加回归：多次尝试中只要有一次usage缺失，总计保持null；只累计各次共同已知的字段，不把未知部分当0。每次尝试的诊断仍保留已知usage；业务硬预算继续保留未知用量预留。
