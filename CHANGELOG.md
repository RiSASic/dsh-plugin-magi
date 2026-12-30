# Changelog

## v1.2.0 — 2026-12-30

- 正式发布 DSH 0.4 适配版。保留 rc.2 的运行逻辑。旧版 DSH 用户请保留 MAGI Suite 1.1.0。

## v1.2.0-rc.2 — 2026-12-30

- 统一六组件版本，适配 DSH 0.4 原生子会话，开发和测试锁定 0.4.0-rc.2。归档测试接入宿主连接服务，校验未授权请求拒绝、投票和匿名互评。

## 1.1.0

- 新增标准 Cordis `magi` v1 服务（`ctx.get('magi')?.decide()`）与 TypeScript 裁决契约及运行时校验（`dsh-plugin-magi-core/decision`），保留旧 `magiCore` SDK 兼容。
- 支持快速表决（`fast`，3 个原生子会话）与匿名同行互评（`peer-review`，6 个原生子会话），并在 `DSH 设置 → MAGI → 自动化` 提供开关；评分仅影响论证排名，不改变多数决与关键事项否决规则。
- 新增原生 Child Sessions 子会话溯源与审计卡展示（论证排名、质疑、子会话 ID）；宿主缺少子会话能力时自动降级并标记 `degraded`。
- 支持按贤人配置模型、复用宿主 Provider 认证路由及通过 `projectConfig` 指定项目 JSON 覆盖配置。
- 统一六个组件的 DSH 目录分发元数据，完成 DSH `0.2.1-rc.3` / `0.3.0-rc.4` 与 Cordis `4.2.0 / 4.2.1` 兼容验证。
- 新增 GitHub Pages 官方主页（`docs/index.html`）并更新 README 与发行文档；六包统一升至 `1.1.0`。

## 1.0.9

- 修复 Cordis 4.2.0 嵌套服务追踪导致的 MAGI HTTP API 鉴权失败：`connection.admit()` 内部会读取 `connection.authentication`（DSH 0.3.0 的 `connection` 子服务），Cordis 按调用方 fiber 的 `inject` 校验。`magi-ui@1.0.8` 只声明了 `connection`，因此 `/magi/api/*` 请求报 `cannot get property "connection.authentication" without inject`。`connectionRejection()` 现在先取服务底层实例（Cordis 的 `Symbol.for('cordis.original')`，DSH 自身也使用该符号）再调用 `admit()`/`requestRejection()`，让鉴权在 connection 插件自身的 inject 作用域内执行；0.2.x 没有该子服务，保持兼容。
- 六包统一升至 `1.0.9`。`1.0.8` 仅修复了组件启用、API 鉴权仍失败，已发布版本由 `1.0.9` 替代并标记 deprecated。

## 1.0.8

- 修复 Cordis 4.2.0 严格 inject 访问导致的启用失败：`dsh-plugin-magi-core@1.0.7` 激活时 `assertHostCapabilities()` 无条件读取 `ctx.connection`，而 core 入口未注入该服务，抛出 `Error: cannot get property "connection" without inject`，并让依赖 `magiCore` 的其余四个组件全部停留在「等待依赖」。
- 新增 `hostService(ctx,name)` 安全读取助手：Cordis 4.2.0 没有可选的 `inject` 声明形式（`inject` 只接受必需服务的数组/映射），因此 `connection`、`webServer`、`agents`、`agentDefaultModel`、`approval` 等可选服务一律经 `ctx.get()` 读取，不再通过 `ctx.<service>` 触发 getter 异常。`lib/runtime-compat.js`、`lib/routes.js`、`lib/v3.js`、`lib/gateway.js`、`lib/evidence-host.js`、`lib/core-conflict.js`、`lib/model-output.js`、`lib/usage-statistics.js`、`lib/eval-runner.js`、`lib/eval32.js`、`components/ui/api.js`、`components/ui/index.js` 及 core 入口已同步改造。
- 入口 `inject` 对齐：`magi-core` 只声明必需服务 `tools`/`llm`/`settings`（`connection`、`webServer`、`agentDefaultModel` 改为可选读取）；`magi-ui` 显式声明必需的 `magiCore`/`webServer`/`connection`；根入口（旧单体模式）保留 `tools`/`llm`/`webServer`/`connection`/`settings`。
- 新增严格模式 Proxy 测试：按 Cordis 4.2.0 语义（未注入属性读取直接抛 `cannot get property ... without inject`）依次激活 `magi-core`、`magi-ui`、`magi-agent-bridge`、`magi-synthesis`、`magi-code-review`，确认 0 异常激活，并断言 `magi-ui` 声明了 `webServer`/`connection`、`magi-core` 将上述三个服务保持为可选。
- 六个组件统一升至 `1.0.8`，suite 依赖同步固定 `1.0.8`。

## 1.0.7

- 修复 DSH `0.3.0-rc.2` 无法安装套件的问题：`dsh-plugin-magi-suite@1.0.6` 固定依赖的 `dsh-plugin-magi-code-review@1.0.6` 只发布到了 npm 官方源，未同步到 npmmirror；本机 DSH 默认使用 npmmirror，安装时报 `ERR_PNPM_NO_MATCHING_VERSION`（`No matching version found for dsh-plugin-magi-code-review@1.0.6`），导致套件直接安装失败。六个组件统一升至 1.0.7，套件依赖同步固定为 1.0.7；发布时同时发布全部六个组件并为六包逐一触发国内镜像同步。
- 修复 npm 10 在同时安装 `@deepseek-ai/dsh@0.3.0-rc.2` 与套件时的 `ERESOLVE`：SemVer 默认规则不接受不带同版本预发布标识的 `>=0.2.1-rc.2 <0.4.0-0` 匹配 `0.3.0-rc.2`。所有 `@deepseek-ai/dsh*` 的 `peerDependencies` 增加 `>=0.3.0-rc.2 <0.4.0-0` 预发布段（`engines.dsh` 仍保持 `>=0.2.1-rc.2 <0.4.0-0`，`@deepseek-ai/cordis` 仍为 `>=4.0.5 <5`），保留 0.2.x 与 0.3.0-rc.2 双兼容。
- 将根包与六个组件包的 `repository`/`homepage`/`bugs` 更新为当前公开仓库 `https://github.com/RiSASic/dsh-plugin-magi`。

## 1.0.6

- 修复 1.0.5 的 npm 发布不完整：五个组件包未发布，且 suite@1.0.5 仍固定依赖 1.0.2 组件；在 DSH 0.3.0-rc.2 上会装到不含双兼容适配的旧组件。六个组件现统一为 1.0.6，suite 依赖同步固定为 1.0.6。
- 合入 1.0.3/1.0.4 的 Windows DSH Desktop（dsh-app://app）写入修复：ui 的配置/设置写入与 core v3 写入路径改用 isCrossSite 并精确放行桌面壳；原修复只存在于公开暂存构建，本次进入源码。
- 组件包元数据改为可公开发布：移除 private 标记，repository/homepage/bugs 指向公开仓库，补充 author。

## 1.0.5

- 统一六个组件版本号以对应 DSH 0.3.0-rc.2 双兼容代码（该次发布不完整，请使用 1.0.6）。

## 1.0.2

- 适配 DeepSeek Harness `v0.3.0-rc.2` 并保持 `0.2.x` 双兼容：`engines.dsh` 与所有 `@deepseek-ai/dsh*` `peerDependencies` 统一放宽为 `>=0.2.1-rc.2 <0.4.0-0`，6 个子包 `@deepseek-ai/cordis` 放宽为 `>=4.0.5 <5`。`engines.node` 维持 `>=22.12.0` 以保留 `0.2.x` 兼容（注：DSH `0.3.0-rc.2` 宿主本身要求 Node `>=24.22.3`）。
- 移除根包与 UI 子包中的 `dsh.client.immediately: true`，兼容 DSH `0.3.0` 客户端脚本/样式隔离模式。
- 宿主路由鉴权封装 `connectionRejection(connection, req)`，优先调用 `0.3.0` 的 `connection.admit(req)`，无 `admit` 时回退 `0.2.x` 的 `connection.requestRejection(req)`；`assertHostCapabilities` 同步兼容两者。
- 工具执行封装 `executeSingleTool(tools, ...)`，基于参数/返回值契约自动适配 `0.3.0` / `0.2.2+` 批量 `execute({ calls })` 与 `0.2.x` 单次 `execute({ name, arguments })` 并按实例缓存模式。
- `lib/client.js` 改为在各顶层槽位挂载组件内联渲染 `<style>`，不再直接写入宿主 `document.head`，避免 Shadow DOM 样式隔离下失样式。
- 封装 `safeEmit(ctx, event, ...args)` 包裹所有 `ctx.emit('system-prompt/change')`，防止 Cordis 4.x 同步 listener 异常中断设置保存或 `dispose()`。
- 补充 `test/runtime-compat-030.test.mjs` 单元测试，覆盖 `admit`/`requestRejection`、批量/单次 `tools.execute`、内联样式隔离、事件容错与 7 个 `package.json` 契约。

## 1.0.1

- 将有效核心判决、质询状态、跳过原因和执行资格分开；缺失或损坏 claims 仅进行一次有界、基于公开字段的补全，不重新投票或新增证据。
- 完善 claims 类型与字段引用契约，修复选择性质询向无可质询对象的单元发送空目标的问题。
- EVA 固定简短日语，设置与详细模式继续中英日；保留完整诊断与动态数据。
- 显式持有 Client 槽位释放器，验证五轮真实浏览器卸载与重挂。
- 清理发行模板和设置中的旧 Token/费用字段，旧诊断计数标为 inactive，不重写历史账本。
- 六组件统一 1.0.1，补充 private/repository，修正字体许可范围，保留唯一 Suite 入口。
- 安装前及运行时识别旧单体冲突，修复过期 Core/组件验证脚本及合法 semver 升级回滚测试。
- Private Release 使用最终提交 SHA 作为 target_commitish；维护主线按 fast-forward 更新，无强推，不修改 v1.0.0 内容。

## 1.0.0

- 移除 MAGI Token/金额硬预算、预留估算、未知价格阻断及自动审议额度切分；旧配置兼容读取，用量仅诊断。
- 模型输出参数交给 DSH/Provider 默认机制，保留真实模型技术限制与准确结束原因。
- Bridge 收敛为原生使用提醒；Core 工具保留，无方案关键词捕获、回合末补审、自动重复审议或隐藏 critical 升级。
- 保留三模型人格、五场景、证据、选择性质询、第四综合器、Finding、历史恢复、中英日和 EVA 端末。
- 六组件统一 1.0.0；保留独立 Cordis 生命周期、单一 Suite 入口、Gateway 与 DSH 原生审批边界。
- 正式发布以测试报告、生产部署记录与远程私有标签校验为准。
