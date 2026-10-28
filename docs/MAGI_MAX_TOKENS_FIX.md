> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI max-tokens 截断：诊断与修复报告

版本基线：`3.3.0-beta.2.json.5` · 运行 Profile：`/home/ritacuk/.dsh/profiles/web`

## 一、根因（先区分两种"预算"）

**这不是 MAGI 总预算耗尽。** `deliberation.maxTokens = 200000` 是任务 Token
预留总预算（TaskBudget），运行记录显示本次失败任务仅用 80,676，远未触顶；
总预算耗尽的报错是"任务预算耗尽"（code `BUDGET`）/ stopReason `budget-overrun`，
与本次错误不同。

**本次错误是单次模型调用的输出截断**（DSH 原生 finishReason：DeepSeek Messages
`stop_reason: "max_tokens"`、pi-ai `stopReason: "length"` → Harness `max-tokens`），
错误字符串来自 `lib/model-json.js`（原第 18 行 `模型未完整结束：max-tokens`）。

### 失败调用清单（来自运行记录）

| voteId / reviewId | 单元 | Provider / Model | 阶段 | finishReason |
|---|---|---|---|---|
| `magi-0012-6a7f50`（review 任务 `a3c0ba17…`） | CASPER-3 | aliyun-bailian-payg / qwen3.8-flash | 首轮（initial） | max-tokens |
| `magi-client-73813098…`（delib-8317c6e7） | MELCHIOR-1 | deepseek-account / deepseek-flash | 复判（revision） | max-tokens |
| `magi-client-d5428c73…`（delib-1a037e9c） | MELCHIOR-1 | deepseek-account / deepseek-flash | 首轮（initial） | max-tokens |
| `magi-client-d5428c73…`（delib-1a037e9c） | CASPER-3 | aliyun-bailian-payg / qwen3.8-flash | 首轮（initial） | max-tokens |
| `synthesis-c2dc5d67…`（连接测试） | 综合器 | （连接测试） | 综合器 | error（非截断，另行处理） |

BALTHASAR-2（zai / glm-5.3-flash，reasoningEffort=high）从未截断。
截断调用在旧代码里不记录 usage（异常直接丢弃），故 inputTokens/outputTokens
缺失——本次已修复为随错误保留。

### 参数链分析

- 请求配置的单次输出上限（maxOutputTokens）：`config.maxTokens = 2000`
  （`DEFAULT_CONFIG`，cordis.patch.yml 未覆盖）；综合器 `deliberator.maxTokens = 3000`。
- Provider 实际允许上限：pi-ai 自定义 Provider（zai / aliyun-bailian-payg /
  xiaomi）模型条目未声明 maxTokens → 目录默认 32768；deepseek-account 按模型
  清单（兜底 `DEFAULT_MAX_TOKENS = 256000`）。**2000 远低于 Provider 允许值。**
- 隐藏推理占满输出预算：两个适配器都把推理折叠进输出额度（pi-ai "reasoning
  folded into output"；DeepSeek Messages `max_tokens` 含 thinking，且 effort 缺省
  即 `high`）。deepseek-flash / qwen3.8-flash 的隐藏推理吃满 2000 后，JSON 结论
  被截断。usage 不单独报 reasoningTokens，因此诊断记录以 `reasoningChars`
  （reasoning-delta 字符数）近似呈现。
- 过低默认 + 截断无重试 + 失败即抛（丢 usage）+ 原始错误直达 UI，是本次现象的
  完整成因。

## 二、最小修复（不抬全局预算、不动路由/人格/账本/综合器/审批策略）

1. `lib/model-json.js`
   - 截断（max-tokens）**绝不解析为有效结果**（即使文本里有完整 JSON）；
   - 结构化失败：code（MAX_TOKENS/CANCELLED/STREAM_ERROR/INVALID_JSON）+
     诊断（provider、model、finishReason、maxOutputTokens、attempt、tokens、
     reasoningChars），失败也保留 usage；
   - **仅对截断调用做一次有界重试**：输出上限 ×2（硬顶 32000）+"压缩推理与篇幅"
     提示；重试须先通过 `onRetry` 预算钩子（`TaskBudget.retry`：Token/费用/超时
     完整前置检查，usage 快照可见 `retryCalls`），钩子拒绝则不再发起第二次调用；
   - 仅传各 Provider 支持的参数（provider/model/reasoningEffort/temperature）。
2. `lib/deliberation.js`（首轮/质询/复判）：按模型取 `route.maxTokens ?? config.maxTokens`；
   失败票记 `stage`/`callNo`/`errorKey`/`errorDetail`/`tokens`；复判失败保留首轮票
   （`retainedAfterRevisionFailure`）并以 INCOMPLETE 收尾；输出契约收紧（claims ≤ 8 条、
   statement ≤ 200 字）。
3. `lib/deliberator.js`（第四综合器）：同一有界重试；截断失败单独映射
   `error.outputLimit`，确定性回退报告照旧，不改三票。
4. `lib/llm-bridge.js`（旧独立投票路径）：截断错误带 code；重试时输出上限 ×2；
   失败附 usage 诊断。MAGI_BUDGET 拦截仍立即抛出、不重试。
5. `lib/vote.js` / `lib/code-review.js` / `lib/review.js`：失败单元改用可读消息 +
   errorKey + errorDetail；review 的 question/context 去掉重复的标题/目标。
6. `lib/routes.js`：unitRoutes 支持按模型的 `maxTokens`（64–32000），供深推理模型
   定点调高；`lib/config.js` 注释明确 2000（单次输出）与 200000（任务总预算）的
   区别，不改默认值。
7. UI/诊断：`lib/errors.js` 提供 `friendlyError`/`errorKey`；新增 `error.outputLimit`
   （zh/en/ja）：“模型回答超过输出上限，未能完成。请调整该模型的输出设置后重试。”
   审议详情保留 `provider/model · stage #callNo` 一行定位；不长期展示技术日志。

## 三、测试（Mock，无真实模型调用）

新增 `test/max-tokens33.test.mjs` 11 例：小上限截断、合理上限完成、隐藏推理耗尽、
重试成功/失败、重试受预算限制、不重投已完成单元、首轮/质询/复判截断、综合器截断
（成功+回退）、取消与总预算区分。全套 `node --test test/*.test.mjs`：266 例，
265 通过；唯一失败 `compatibility.test.mjs`（共享 node_modules 的 @deepseek-ai/dsh
为 0.2.0-rc.2，声明 0.2.1-rc.3）在改动前的基线即失败，属环境依赖版本问题。

## 四、安全部署步骤（未在本轮执行）

1. `node --test test/*.test.mjs` 与 `node tools/sync-client-locales.mjs --check` 通过；
2. `node tools/verify-isolated.mjs`（临时目录安装+测试+打包+隔离 DSH Web 启动）通过；
3. 生成私有发布包（`npm run release:private`）并核对 SHA256；
4. 在用户确认的维护窗口内，将新包装入 `/home/ritacuk/.dsh/profiles/web` 的
   插件目录（由 plugin-manager/重装流程完成，**不手改 node_modules**），
   之后按需重启 DSH；
5. 可选（定点调高输出上限，属用户设置，需确认）：为 deepseek-flash /
   qwen3.8-flash 在 settings.json 的 unitRoutes 增加 `"maxTokens": 6144`；
6. 验证一条小额真实调用（明确费用预算）确认截断消失；历史账本/人格/路由/
   综合器/审批策略/现有设置保持不变。
