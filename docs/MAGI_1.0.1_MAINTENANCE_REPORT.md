# MAGI 1.0.1 维护验收

2026-10-29 至 2026-10-30。从稳定提交 `bd9e51e65f5694999516f0ceb14e972087d430c0` 创建 `maintenance/magi-1.0.1`，没有重置既有历史。初始工作树仅有用户提供的未跟踪独立审计报告。生产核查为六包 1.0.0、相同 gitHead，运行宿主 DSH 0.2.1-rc.3；开发及隔离验证期间未替换生产包。

用户最后明确要求完成后更新 DSH 并上传 GitHub，因此生产安装与 Private 发布已获授权。初稿为源码/候选包冻结验收，下表已在生产安装与远程发布后更新。发行运行源码、标签及六包统一指向 `9341e03f70b77cfde6c770617a572e1aaf0a1d9e`；本次后续文档提交只补录验收收据，不改标签或组件归档。

## 修复与失败复现

### P1-1 核心投票与质询增强分开

1.0.0 对缺失 claims 返回 insufficient-structured-claims，增强流程将判决改为 INCOMPLETE；提案包装层还把增强失败映射成整体 INCOMPLETE。现保留 coreStatus、coreVerdict、三份真实意见和 tally，并单独报告 enhancementStatus、deliberationComplete、stopReason、authorizationEligible。普通咨询仍能看到有效核心判决，受保护执行继续要求三票、完整质询、持久化和安全策略可用。`lib/gateway.js` 的 fail-closed 检查未放宽。

首轮提示明确类型与引用契约，并允许 field/index 引用公开 reason/key_factors/risks/caveats，由程序逐字填充主张内容与稳定 ID。基础 stance/reason 成功后，claims 处理异常不会触发该单元重投。对缺失、无效、无法对齐原文的主张，每个受影响单元最多一次有界结构化提取；原字段必须完整覆盖，立场不变，证据 ID 必须来自冻结包。无法可靠补全、格式错误、Provider 故障、质询失败和复判失败均诚实保留原因，不伪造 claims 或“已完成”。

新默认调用次数上限 12，覆盖 3 首轮 + 最多 3 提取 + 最多 3 质询 + 最多 3 复判；原有用户配置（如 9）保持原值，耗尽时如实停止。技术截断仍最多一次传输重试；没有任何 Token/费用准入或输出配额。质询只向实际有对方目标主张的参与者发请求，修复单一 omission 主张导致所属单元收到空目标的问题。

涉及 `lib/structured-claims.js`、`lib/llm-bridge.js`、`lib/deliberation.js`、`lib/vote.js`、`lib/review.js`、`lib/settings32.js`。旧测试的合成 claims 改为引用原公开理由；T8 明确改为“复判失败保留核心判决并拒绝执行”，没有删除其截断、阶段和不重投断言。

真实 MiMo/GLM/Qwen 三议题最终核心 3/3 完成；增强为一次真实质询复判、两次无实质分歧跳过，调用 8/3/5 次。第三例中 GLM 与 Qwen 的结构化字段无效，经两次真实提取恢复。对照版三个议题也全部完成，但均只作 3 次首轮后跳过；因此没有证据宣称总体成功率统计显著提高。验证证明恢复路径和状态可靠性改善，不证明任意模型永远遵守契约。开发失败记录未删，也未算入最终通过样本。

### P2 配置、工程与发布

| ID | 修复与复现验证 | 代码 |
|---|---|---|
| P2-1 | 删除源码/组件模板 maxTokens；兼容读取旧字段但有效设置不返回预算；正式部署备份后只清理指定 MAGI 配置，不重写历史 | cordis.patch.yml、components/*/cordis.patch.yml、lib/settings31.js、lib/settings32.js、tools/clean-legacy-config.mjs |
| P2-2 | EVA 固定日语，独立字典；详细模式跟随语言，错误数据完整保留 | lib/client.js；日语专项报告 |
| P2-3 | v1.0.1 发布工具明确 --target 最终 SHA，标签核对最终提交；旧 v1.0.0 target_commitish=magi3-local 原样保留，旧附件及标签不覆盖 | tools/release-private.mjs |
| P2-4 | 确认远程默认 magi3-local，远程 main 不存在，本地 origin/main 是陈旧引用；实际默认 magi3-local 是正式历史祖先，无不同历史需合并；拟将 创建 main 指向本维护线并设为默认，最终远程结果见收据 | README.md、Git 提交图、REMOTE_VERIFICATION.json |
| P2-5 | 六包 repository 正确且 private=true；真实 npm pack 与 pnpm 离线安装通过 | components/*/package.json、tools/check-components.mjs |
| P2-6 | 只有 UI 分发 OFL 字体与许可；其他包使用无字体专属 notice，没有悬空路径；无 FC 字体 | THIRD_PARTY_NOTICES.md、tools/build-components.mjs |
| P2-7 | safeRegister 用 ctx.effect 持有 inject 返回的幂等 disposer；设置生命周期仍独立持有；五轮实际 Client 卸载重挂，DOM 与 Window 监听器回到基线 | lib/client.js、tools/test-components-runtime.mjs |
| P2-8 | 安装预检拒绝旧单体；Core 在任何 store/tool 创建前检查装载项、工具及账本所有者；不删除用户数据；迁移报告识别旧单体 | lib/core-conflict.js、index.js、tools/install-components.mjs、tools/magi34-migration.mjs |
| P2-9 | Core 故障脚本使用当前六组件，UsageStatistics.observe 替代已删除 settle；模型、Provider、账本与安全故障实际在隔离宿主注入 | tools/test-core-runtime.mjs、tools/core-fault-fixture.mjs、tools/test-core-provider.mjs |
| P2-10 | 历史 reservedTokens 只置于 legacy/status=inactive；新 bucket 无该字段，诊断故障继续不阻断调用 | lib/usage-statistics.js |
| P2-11 | 去掉强制 Bridge 旧断言；合法版本 1.0.1-component-test.1；验证 Synthesis 升级回滚、Code Review 升级、不兼容拒绝及关闭恢复 | tools/test-components-runtime.mjs |

Slot API 已核实安装的 DSH 0.2.1-rc.3 `dsh-client-ui-renderer/lib/client.js`：inject 返回幂等 disposer，回调可以返回 disposer 或其 iterable，异常会清理已安装项。宿主本身也绑定调用 fiber；本修复显式持有返回值，没有清空全局槽位或影响其他插件。

## 最终验收表

以下同时区分本地修复与远程实际完成状态；生产和远程收据见 `maintenance101/`。

| ID | 问题 | 修复提交 | 单元测试 | 隔离 DSH | 浏览器/实际组件 | 状态 |
|---|---|---|---|---|---|---|
| P1-1 | claims 缺失导致质询未完成 | 8e59578 b026846 | claims 矩阵及原回归 | 18 项 Core 故障、真实三模型 | 状态分离可见 | PASS WITH LIMITATIONS |
| P2-1 | 旧预算字段 | e3ff0c4 4e39018 | 旧值无准入影响、清理测试 | 真实六包安装 | 无预算控件 | PASS |
| P2-2 | 端末非固定日语 | 7306395 | 固定字典校验 | 三语言宿主 | 42 状态截图 | PASS |
| P2-3 | Release target_commitish | 4e39018 9341e03 | SHA/标签校验发布门禁 | 不适用 | 远程 target/tag 已核验 9341e03 | PASS |
| P2-4 | 正式提交不在维护主线 | 4e39018 9341e03 | 提交图祖先检查 | 不适用 | 远程 main 已创建并设为默认 正式提交可追踪 | PASS |
| P2-5 | repository/private 元数据 | e3ff0c4 | 归档检查 | npm pack/pnpm 安装 | 六组件加载 | PASS |
| P2-6 | OFL 路径悬空 | e3ff0c4 | 六归档逐项检查 | UI 许可在包内 | 非 UI 无字体 | PASS |
| P2-7 | Client disposer | 7306395 cf0af18（维护脚本） | 真实返回契约夹具 | 生命周期卸载恢复 | 五轮 DOM/监听器一致 | PASS |
| P2-8 | 旧单体与 Suite 冲突 | 4e39018 cf0af18（维护脚本） | 重复所有者预检 | 真实旧归档并存拒绝新版 | 只有一次工具注册 | PASS |
| P2-9 | 开发脚本过期 | cf0af18（维护脚本） | 删除死注入、当前路径 | 原脚本 18 检查通过 | 真浏览器 | PASS |
| P2-10 | 陈旧诊断计数 | e3ff0c4 | legacy/inactive 与新 observed usage | 诊断故障不重投 | 原数据保留 | PASS |
| P2-11 | 组件升级脚本过期 | cf0af18（维护脚本） | 合法 semver | 原脚本 15 检查通过 | Core inode/hash 不变 | PASS |
| UI-JA | 无敬语 无多余标点 空格分隔 | 7306395 | 全部固定字典校验 | zh/en/ja | 42 状态截图及动态数据断言 | PASS |

## 限制

模型的论题分类、方向与语义仍是模型报告，不是外部事实证明。精确字段引用防止补造或改写正文，不能证明每个自然语言论题的语义分类都正确。真实 Provider 会过滤、超时、限流或不遵约；失败保持透明且不授予执行资格。基线和最终版均为三题小样本，不能声称覆盖所有模型。外部 Codex Agent、所有系统字体栅格化和生产 enforce 模式破坏性操作未扩大验证。

保持六包、原三贤人架构、Gateway/Policy/原生审批及简单 Bridge；没有新增产品功能、Token/费用预算、宿主源码改动或其他插件升级。

生产完整副本的官方升级演练通过，六包按归档安装，非 MAGI 包文件变化 0；惰性字段清理后 Provider/Model、安全策略、人格和账本保持。原生产与全量快照比对变化 0。最终生产与远程交付收据在安装/发布后生成并随 Release 提供，以免预先宣称远程已修复。

## 2026-10-30 发布后闭环

生产六包 1.0.1 已安装，Host/Client/BUILD/tag/Release 源码均为 9341e03，3080 正常。原 23 检查点、6 人格文件、账本前缀与模型路由保留；非 MAGI 文件变化 0。首次生产三票 APPROVE 后复判超时；最终提交实测同样三票 complete/APPROVE，增强 insufficient-structured-claims，5 次调用，execution eligibility=false。两次均如实保留有效核心，不声称质询完成。

Private Release 已发布 https://github.com/Ritacuk/dsh-plugin-magi-private/releases/tag/v1.0.1 。六个 GitHub 归档 digest 与本地/已安装归档逐一一致；旧 v1.0.0 标签、Release metadata、全部 11 附件 ID/digest 均保留。main 从已核验祖先安全创建并成为默认分支，未强推。发布后文档提交位于该正式提交之后，保持可追溯。

真实浏览器五轮生命周期补采控制台：14 条消息均为受控隔离 Host 重启引起的资源/连接失败及 DSH 重连警告；应用异常 0。未将预期网络故障包装为“没有任何控制台消息”。

P1 与 UI 原则修复完成，模型契约和超时的不确定性保留为 PASS WITH LIMITATIONS；P2-3/P2-4 的远程状态现为实际 PASS。详见 deployment-verification.json、remote-verification.json、final-acceptance.json。
