> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 组件化报告

发布线 3.4.0-alpha.1；Core API v1；实测 DSH 0.2.1-rc.3 / Cordis 4.0.5。本轮未部署生产。源码阶段提交见 Git log：Model Adapter、Bridge、C1 接口、C2 打包与验证各自提交。

## 实际拆分

|包|必需依赖|独立职责|停用影响|
|---|---|---|---|
|dsh-plugin-magi-core|DSH tools/llm/settings/defaultModel|唯一表决引擎、人格与模型路由、计票、历史/恢复、配置权威、预算、安全后备 guard|所有 MAGI 审议服务停止|
|dsh-plugin-magi-ui|Core API v1、原生 Web 服务|EVA 端末、五个内部设置页签、HTTP/SSE、历史与组件状态|路由/UI 清理；Core 原生工具、数据保留|
|dsh-plugin-magi-agent-bridge|Core API v1、tools|回合/工具关口调度、候选摘要、去重、结果回注|自动召集停止；Core 对强制动作继续拒绝|
|dsh-plugin-magi-synthesis|Core API v1|非投票综合报告、报告历史|三票不变，报告服务503/未请求|
|dsh-plugin-magi-code-review|Core API v1、原生 tools/llm|代码采集、Finding、受限验证与导出|自身工具注销，既有审查和 Finding 文件保留|
|dsh-plugin-magi-suite|上述五包的已知版本组合|原生组合 patch、包版本组合标识|组合标识停止；已装载组件由各自 Loader 条目管理|

五个运行组件加一个组合包。证据、质询、评测、旧 Gateway 暂留 Core 的可选内部边界；不声称其可单独升级。Core 中的这些源码本次没有为数量继续拆包。Code Review 与 Finding/采集共享稳定边界，合为一包。

每包有独立版本、package.json、入口、Cordis inject/apply、patch、明确 peer 兼容范围和卸载资源管理。发布增强只导入 `dsh-plugin-magi-core/sdk`，不导入其他组件内部 lib。Core 的静态依赖图不包含 UI、Bridge、Synthesis 或 Code Review 实现。评测按所选协议使用组件注册的评测工厂，组件缺失时明确报错；不再在 Core 装载时导入增强。

Core API v1 和环境接口详见 MAGI34_ARCHITECTURE.md。可选服务通过有版本的 slot 注册，重复注册和不兼容 API/版本线拒绝；卸载使 slot 显式 unavailable。所有配置仍由原 store/preferences/profiles/policy 管理，所有投票仍在同一账本。没有新增模型引擎、通用工作流框架、计价系统或独立的投票账本。

## 安装与更新实证

`tools/build-components.mjs` 独立构建六个 tgz，BUILD.json 记录源提交和逐包 SHA-256。`tools/check-components.mjs` 检查实际归档、公开入口、兼容声明、私有 import 和凭据。Suite 使用本机官方 agent-team-profile 同样的 `dsh.bundle.patch` + 独立插件依赖方式。

离线归档未发布到 registry，附 install.mjs 把已校验的本地 tarball 映射到隔离 Profile 的 pnpm-workspace.yaml，再调用 DSH 原生 plugin add。没有替换 DSH、修改其他 Profile 或共享 node_modules。安装器拒绝默认生产 Web Profile；不用 package.json 的旧 pnpm.overrides（本机 pnpm 已不读取该字段）。

|验收项|结果/证据|
|---|---|
|只安装 Core，原生工具基本投票|独立 Profile 中确实未安装 UI 等增强包；C2-core-only/result.json|
|Core + UI 手动表决|只启用两者，经实际 HTTP 完成；C2-browser/result.json|
|停用 Synthesis / Bridge / Code Review|分别两轮实际 Loader 条目启停，Core 对象未变，原生票有效；lifecycle.json|
|UI 停用|HTTP 404，原生投票继续；重新启用恢复同一数据|
|Evidence 关闭、无证据质询|Core 保留普通投票与完整质询；独立增强失败不改变初轮票|
|强制 Bridge 停用|保护工具体0次；咨询仍完成；Core 后备 guard 保留|
|Code Review 单独更新|alpha.1 → 测试 alpha.2，Core package.json 的路径、inode、SHA 均未变化|
|Synthesis 单独回滚|alpha.1 → 测试 alpha.2 → alpha.1，原综合报告及业务历史继续可读|
|不兼容组件|测试包 Core API=99 拒绝装载，Code Review 工具不存在，Core 投票继续|
|多次启停|没有重复工具/Hook 注册；slot 注销、UI 路由清理|
|其他插件|独立邻居工具继续经原生 Runtime 正常执行；未修改其配置/文件|
|旧数据迁移|生产32个数据文件读稳定复制、逐字节验证；副本通过同样宿主演练|
|整体回滚3.3|原d9877d9归档实际装载，最新审计保留，原历史逐项相同，原生票完成；C2-legacy-rollback/legacy-rollback.json|

alpha.2/alpha.3 仅为包替换/不兼容故障注入用测试版本，不宣称新增业务功能，不混入正式发行组合。实际版本替换通过独立包管理完成，Core 文件保持不变；隔离宿主重启会重新装载服务，这与重装 Core 包不同。

## 热更新真实边界

实际调用 `Loader Entry.update({disabled})`，等待 fiber 加载，验证同一宿主中的组件启停。DSH 的 Hmr.reconcileProfile 和 PluginManager.reload 提供有条件代码重载；其类型契约明确有 host-module、unmanaged-plugin、module-comparison、package-moved、no-hmr 等重启原因。

本轮磁盘版本升级/回滚采用隔离宿主正常停止和重新启动；不宣称所有包都可无重启热升级，也没有把同包启停当作磁盘代码替换。正式更新应遵从宿主返回的 restart-required，不依赖 Node 模块缓存自动刷新。

## 数据与故障范围

原 settings.json、人格 Markdown、preferences31/32、五场景、v3 policy/reviews/audit、业务 usage、v32 轨迹/Findings、v33 报告、JSONL 和 vote-recovery 均沿用。生产副本迁移不清空或改写原历史；新测试票只追加到隔离副本。

共享单点仍包括 DSH 进程、Core、必要模型/配置与同一磁盘。Core 不能在三模型全部不可用、配置/人格损坏、用户硬预算不能可靠执行时伪造结果。独立可选组件失效已缩小范围，但不等于消除了所有单点。Evidence/质询/Gateway 的包级更新仍需升级 Core，这是明确保留的维护边界。
