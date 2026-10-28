> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 故障注入验证

测试日期：2026-10-28（Asia/Shanghai）。版本：3.3.0-beta.3.core.1。

## 分层证据

1. `test/core-isolation.test.mjs`：36 项，使用临时真实文件、实际 Cordis/LlmRuntime/LlmAdapter/ToolRuntime，以及真实 Broker、DeliberationEngine、UsageBudget、Ledger。模型文本为合成数据，不能当真实 Provider 结果。
2. `test/v3-review.test.mjs`：新增 2 项审议完成后存储/审计故障，验证保留三份意见并返回 INCOMPLETE、executionAuthorized=false。
3. `tools/test-core-runtime.mjs` + `tools/core-fault-fixture.mjs`：安装归档到临时 DSH_HOME，启动实际 DSH 0.2.1-rc.3 与 Chromium，以认证 HTTP、浏览器 SSE 和原生工具运行 16 项检查。模型为合成 LlmAdapter，外部模型调用 0。注入文件不进入安装包。
4. `tools/test-core-provider.mjs --allow-live`：临时真实 Host，沿原三路做单个简单议题；与上述合成结果分别记录。

## 必测故障矩阵

|故障|结果/验证层|
|---|---|
|dsh-cost-meter 不安装|依赖清单无此要求；真实最小 Host 核心成功|
|无可信价格、无金额限制|TaskBudget 正常，cost=null；真实 Provider 三票成功|
|Broker 抛异常|三票保留，evidence degraded；实际 Host + 浏览器|
|质询模块抛异常/不返回|首轮保留，质询 degraded/超时；36 项核心测试 + 实际 Host|
|第四综合器失败/超时|独立票保留；核心合成器故障 + 既有 synthesis timeout 测试 + 实际 Host|
|Finding 初始化失败|插件仍注册核心；实际 Host Findings 503，核心成功|
|账本、序号、恢复盘写失败|内存可读、unsaved、authorizationEligible=false；真实 ENOTDIR 文件故障及浏览器提示|
|一台 max-tokens|两台保留，失败立场为空；有界两尝试；浏览器可只恢复失败单元|
|一台 Provider 断线/超时|另两台有效；实际 LlmRuntime + 浏览器断线注入|
|HTTP 响应不读取/丢失|同 voteId 获取最终结果，不新增三模型调用|
|SSE 中断|恢复接口读取同 ID 最终结果；浏览器 pagehide/pageshow|
|费用结算异常|核心流成功；不因 finally 落盘错误重试、不把未知费用写零；实际 Host|
|审批不可用|普通咨询 complete；真实原生 write 返回错误，目标文件不存在|
|强制 Policy 失败|普通咨询 complete；实际原生 write 被拒，文件不存在|

额外覆盖：normal 2:1 与 critical 否决、不完整 critical、重复单元/两票伪全票拒绝、Broker 开关、质询开关及显式 full_critique 失败、综合器开关、并发隔离、开始前及增强阶段取消、重试用量/硬顶/任务预算、三路独立分发、旧 JSONL/恢复文件、落盘前查询无执行资格、较新 checkpoint 覆盖较旧 JSONL、整个可选初始化链故障后的原生咨询与执行拒绝。

## 最小能力验收

实际隔离 Host：Broker OFF、质询 OFF、综合器 OFF、Finding 初始化失败、评测初始化失败、无费用插件、Gateway 联动 OFF，注入 Ledger.append 失败。实际浏览器接到三票，coreStatus=complete，tally=3:0，persistenceStatus=unsaved，页面提示未保存。另一个模式 2:1 正常多数决。恢复各增强时不重新生成首轮；任何执行校验失败都不产生目标文件。

## 实际 Provider（独立证据）

|单元|Provider / Model|有效票|Token（首轮实测）|
|---|---|---|---:|
|MELCHIOR-1|deepseek-account / deepseek-flash（high）|approve|1323|
|BALTHASAR-2|zai / glm-5.3-flash（high）|approve|1239|
|CASPER-3|aliyun-bailian-payg / qwen3.8-flash|approve|1656|

首轮总计 3 次，无重试，11.605 秒，4218 Token，3:0 APPROVE。未执行任何工具。无可信价格，费用不能可靠估算，保留 null 而不是 0；没有发起评测或循环探测。原始脱敏 JSON 和最终安装包的再次最小调用结果保存在 release-artifacts/core-decoupling/provider/。

## 复现与限制

在匹配开发依赖的独立副本中运行 `npm test`，打包后 `npm run test:core:web`。真实验证必须显式 `node tools/test-core-provider.mjs --allow-live`，读取指定 Profile 的路由与必要凭据到权限 0600 的临时 Home，结束正常停止并删除临时数据；不把凭据写进报告。

证据覆盖的是上述故障点及有限真实调用；不声称验证所有 Provider 网络形态、所有历史版本回滚或掉电时磁盘硬件一致性。宿主重启后未完成的 running checkpoint 仍 fail closed；无冻结快照不自动重试单元。费用没有可信价目，不作金额保证。
