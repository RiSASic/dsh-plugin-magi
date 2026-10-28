> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 提交 HTTP 500 排查与修复报告

日期：2026-10-27（Asia/Shanghai）。交付版本：`3.3.0-beta.2.http500.1`。

## 结论

触发接口是 `POST /magi/api/vote`。本机已保存的设置同时满足：交叉质询开启、默认协议为 `selective_critique`、EvidenceBroker 关闭。旧代码在创建投票任务时无条件为质询建立证据包，因此抛出 `EvidenceBroker 未启用；仍可使用传统审议`，经 API 的通用异常处理变成 HTTP 500。异常发生在分配投票编号、调用模型和写入账本之前。

页面的 3:0 来自上一次结果的账本回填或 SSE 回放。前端提交失败时既不读取后端响应体，也不撤下旧结果，因而同时显示旧的“承認”和新请求失败。现场账本最后一条为 2026-10-26 19:55:16 发起的 3:0 记录；本轮开始时共有 10 条记录，无重复 key。这与用户补充的“提交后立即失败，没有开始表决”一致。

修复不会自动开启证据功能、关闭质询或改动路由。依赖配置冲突现在明确返回 409 `EVIDENCE_DISABLED`，并说明本次没有调用模型。用户可以为本次议题明确选择“独立投票”、移除证据包 ID；需要继续质询时，应由用户明确启用 EvidenceBroker。

## 现场与构建核对

| 项目 | 检查结果 |
| --- | --- |
| 正在使用的 Web | `http://127.0.0.1:3080`，PID 237929，本轮没有停止或重启 |
| Host 启动来源 | `~/.npm-global/lib/node_modules/@deepseek-ai/dsh/lib/bin.js`，DSH `0.2.1-rc.3` |
| Web/Client 布局依赖 | 当前 Web profile 解析到同一全局安装的 `0.2.1-rc.3` |
| MAGI 安装 | `~/.dsh/profiles/web/node_modules/dsh-plugin-magi`，`3.3.0-beta.2` |
| 源码目录 | 用户指定路径是指向 `projects/ai/dsh-plugin-magi-v3` 的符号链接 |
| MAGI 构建来源 | 包直接交付 `index.js`、`lib/*.js`；开始排查时源码和安装目录的 index/client/api/vote/http 五个文件 SHA256 一致 |
| 账本 | `~/.magi/ledger.jsonl`，不是 Web profile 下的设置目录 |
| 设置、人格、策略 | `~/.dsh/profiles/web/.magi/settings/` |
| 开发环境差异 | 仓库共享 node_modules 实际为 DSH `0.2.0-rc.2`，与声明的开发依赖不一致；最终测试在独立源码副本中复用逐项核实的精确 `0.2.1-rc.3` 依赖，没有修改共享链接 |

开始排查时五个文件的 SHA256 前 16 位：index `e5065a63594b1737`，client `25ee37a6143e497e`，api `aaac4d12fe64a625`，vote `7930e366012de5a6`，http `170848f2091f4282`。未发现安装包 Host/Client 版本混装证据。

证据边界：用户原浏览器没有开放调试连接；当前 Host 的 stdout/stderr 只指向启动终端，没有找到本次运行的落盘异常日志。未读取浏览器凭据、附加 Host 调试器或重启现用进程。以下 Network 响应和异常栈来自**原安装包、相同开关组合、DSH 0.2.1-rc.3 的隔离 Profile**，不是冒充从用户原浏览器导出的 HAR。原浏览器缓存的具体 Client 实例无法追溯；隔离浏览器实际加载的 Client 版本经过页面标记断言。

## 实际复现的响应与异常

Chromium Network：`POST /magi/api/vote` → `500`。

```json
{"error":"EvidenceBroker 未启用；仍可使用传统审议"}
```

原接口没有产生应用级 requestId，也没有返回 voteId；此时尚未分配任务编号。浏览器 CDP 的网络请求编号不是应用关联 ID，不能混为一谈。

复现栈省略临时目录和用于捕获栈的测试包装层，保留原包函数与行号：

```text
Error: EvidenceBroker 未启用；仍可使用传统审议
    at EvidenceBroker.assertEnabled (lib/evidence-broker.js:31:63)
    at EvidenceBroker.createEvidencePacket (lib/evidence-broker.js:91:10)
    at createJob (lib/vote.js:68:52)
    at async Object.startVote (lib/vote.js:340:19)
    at async lib/api.js:74:21
```

修复后的同一配置返回 409，响应包含 `code:EVIDENCE_DISABLED`、`requestId`、客户端 `voteId`、`stage:submission`；`x-request-id` 与日志对应。未知内部异常仅返回通用说明和关联编号，日志记录栈位置，不回显请求正文或提供方的原始敏感错误文本。

## 实际执行顺序

1. API 校验宿主认证、请求方式、同源与 JSON 请求体。
2. 冻结展示/综合器设置、人格与模型路由、场景和审议策略；解析本次审议协议。
3. 质询模式且没有外部 packetId 时，创建包含本次提交文字的证据包；提供 packetId 时冻结并验证证据包。**本次旧版故障就在这一步，三模型没有启动。**
4. 依赖校验通过后判断审议级别，分配序号与 voteId，广播开场状态。
5. 独立模式并发调用三模型，各自解析 JSON；质询模式则经 DeliberationEngine 执行初始投票、分歧检测、必要的有限质询和独立复判。策略、预算及原审批边界保持原样。
6. 保存审议轨迹、计票并构造完整结果。
7. 旧独立模式先广播 verdict 再写账本，且吞掉账本错误；这是一条另行核实的持久化一致性缺陷，不能作为本次“立即 500”的解释。修复后两类模式统一为恢复检查点、正式账本、最终 verdict 的顺序。
8. 综合器在结果完成后独立运行，同步或异步失败均不会把已记录投票改成失败。

HTTP 202 是任务受理，后台模型/持久化失败通过 SSE 报告；不是三模型完成后才发送最初 HTTP 响应。

## 修改文件与行为

| 文件 | 修改 |
| --- | --- |
| `lib/vote.js` | 依赖冲突前置检查；voteId/请求摘要绑定；活动任务复用；结果恢复；落账后再广播；隔离综合器异常 |
| `lib/ledger.js` | append 前按实际 JSONL 检查 key；索引原子写入；新增私有恢复检查点；读取失败不再当作“记录不存在” |
| `lib/api.js` | 结构化错误、关联 ID、安全栈日志、恢复结果查询、幂等重试标志 |
| `lib/http.js` | 非法 JSON 返回 400；过大请求标记 413 |
| `lib/client.js` | 展示后端响应；新提交撤下历史结果；按 ID 过滤 SSE；仅通过 GET 恢复结果；已记录重试不等待不存在的新 SSE |
| `index.js` | 工具增加可选 voteId，便于显式重试 |
| `locale/{zh-CN,en,ja}.json` | 响应失败但结果已恢复的提示；Client 内嵌资源同步 |
| `package.json` | 独立热修复版本与浏览器验证命令；未改任何依赖版本 |
| `test/api.test.mjs` | 更新非法 JSON 的正确状态码断言 |
| `test/http500-regression.test.mjs` | 本次 12 项回归测试 |
| `tools/test-http500-runtime.mjs` | 隔离真实 DSH/Chromium Network 复现、前后对照与故障注入 |
| `docs/API_CONTRACT.md` | 明确幂等、恢复、依赖冲突和 SSE 失败契约 |
| 本报告 | 故障证据、验证与安全升级方案 |

恢复文件位于账本目录新增的 `vote-recovery/`，目录 0700、文件 0600。它们保存原结果用于补写；不修改人格、路由、审议规则、审批权限或旧账本格式。仅有 running 检查点且缺少完整结果时阻止重复调用，并报告状态不确定。没有沿用 voteId 的新提交无法可靠去重；不会凭私人议题相似度猜测并重放。

## 最小复现与验证

复现议题：`是否整理书桌 2？`，没有私人背景。隔离环境不继承任何提供方凭据，模型均为 Stub 或 Mock。

先在隔离账本生成一条 3:0 历史，再开启质询并保持 Broker 关闭，通过真实页面输入提交。旧包：500、隐藏具体原因、保留旧承認；修复包：409、明确依赖原因、三单元待决、不把历史承認作为新结果。

| 场景 | 结果 |
| --- | --- |
| 三模型正常完成 | 三个 Mock 调用、3:0、一条记录；浏览器显式独立投票成功 |
| 质询正常完成 | 隔离环境明确启用 Broker 后，原 `selective_critique` 协议完成，没有静默降级 |
| 完成后账本写入失败 | 不广播完成判决，SSE 显示 persistence 错误；结果可查询为 pending；新 runner 从检查点恢复补写，不再次调用模型 |
| append 成功但索引失败 | 按 JSONL 判断已落账；再次 append 不产生重复记录 |
| 响应 JSON 序列化失败 | HTTP 500 带关联编号和 voteId；GET 恢复已落账 3:0；重试仍只有三次 Mock 调用和一条记录 |
| Broker 关闭/缺失 | 分别为 409/503，在分配编号与模型调用前终止 |
| API 未预期异常 | 500 与关联编号；敏感错误文本不出现在响应或日志 |
| 浏览器收到 HTTP 500 | 故障注入后保留明确错误，不显示历史承認，不自动重投 |
| 服务端已落账但响应丢失 | Chromium 响应阶段注入 500；前端通过 GET 恢复，不增加记录或模型调用 |
| 并发/已完成/旧账本重试 | 检查同一 voteId 并复用结果；相同 ID 不同请求拒绝 |
| 重启后状态不确定 | running 检查点阻止再次调用模型 |
| 综合器同步异常 | 已落账结果保持成功 |

完整测试与安装包验证使用隔离源码副本和逐项核实的精确开发依赖：

```bash
MAGI_DEV_MODULES="$HOME/.dsh/profiles/web/node_modules" \
MAGI_ARTIFACT_DIR="$PWD/release-artifacts/http500-fix/isolated" \
node tools/verify-isolated.mjs
```

本次专用浏览器脚本必须从依赖匹配的隔离源码副本运行，并传入待测 tgz；脚本会检查实际 Host 版本。使用 `MAGI_EXPECT_STATUS=500` 可验证旧包，否则验证修复包和后续五个浏览器场景。

最终结果：完整测试 **246/246 通过**，包含新增的 **12 项**回归测试；安装、卸载、回滚、重复安装、原有 Web UI 和本次五个专用浏览器场景通过；包内容扫描与源码安全扫描未发现凭据；真实付费模型调用 **0 次**。日志见 `release-artifacts/http500-fix/`，机器可读汇总见同目录 `VALIDATION.json`。

## 数据保护与本轮边界

本轮没有对现用 3080 发送投票请求、没有调用真实付费模型、没有写现用账本或设置，也没有重启现用 DSH、覆盖现用 node_modules 或升级其他插件。读取时只输出版本、文件摘要和必要的历史元数据，没有输出凭据、Cookie、完整私人议题或背景。

开始时对现场账本、设置/人格/策略、MAGI 安装文件和 profile 清单共 143 个普通文件保存 SHA256；完成时 **142 个未变**。唯一变化为 `preferences31.json`，mtime 为上海时间 00:54:10，当前 revision 45、EvidenceBroker 仍关闭。本轮没有写该文件；没有找到与初始文件哈希相同的历史备份，因此不猜测具体修改者或全部字段差异，也不覆盖这项变化。账本、计数器、三模型路由、人格、质询/审批政策、插件安装及 profile 清单均保持原哈希。结果写入 `live-integrity-after.json` 与 `preference-change.json`。

部署尚未执行，现用进程仍是 PID 237929，安装仍是原版；源码修复不会自动改变现用 Web。

## 安全升级与回滚方案（本轮未执行）

1. 核对交付 tgz 的 SHA256。保留已备好的原安装包 `dsh-plugin-magi-3.3.0-beta.2.tgz`，不要直接覆盖 node_modules。
2. 在用户选择的维护窗口、确认没有进行中的投票后，备份 `~/.magi/`、整个 Web profile 的 `.magi/`、profile 的 package/lock/cordis 配置与当前插件包。备份目录应仅用户可读，不输出其内容。账本包含私人数据，不应上传。
3. 继续使用已核实的 DSH `0.2.1-rc.3`，通过其插件管理器定向安装本次本地 tgz，使用 `--ignore-scripts --offline --save-exact`；不要运行全局 update、依赖对账或其他插件升级。命令形式已在一次性 profile 中验证：

   ```bash
   dsh plugin --profile web add /absolute/path/dsh-plugin-magi-3.3.0-beta.2.http500.1.tgz --ignore-scripts --offline --save-exact
   ```

4. 对照备份检查其他插件的版本与入口，以及 MAGI 路由、人格哈希、审议/审批政策和账本摘要。若插件管理器改动其他插件或原设置，停止升级并回滚安装配置，不替换账本。仅在用户明确安排后重启/重载现用 Host；重新加载浏览器，确认 Host 和 Client 都是交付版。
5. 当前开关组合仍然矛盾。保持全局设置不动时，明确选择**本次独立投票**即可使用既有三模型路由；继续质询则需要用户明确启用证据服务。未获许可前不执行真实付费验证。
6. 需要回滚时，用相同插件管理器重新安装保留的原版 tgz，恢复安装配置；保留最新 JSONL、计数器和恢复文件，不用旧账本覆盖升级后新增数据。原版不读取新增恢复文件，原有设置 schema 没有变更。

安装和维护操作尚未获得本轮执行授权，故本轮交付安装包、证据和方案，不触碰在用服务。
