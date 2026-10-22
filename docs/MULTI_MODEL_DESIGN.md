# MAGI 独立模型改造设计与原插件分析

## 检查依据

历史设计基线：由原作者上游 ec7e2eeb4087d88130f14aa3cf10574ab87624a5 演进而来。以下记录三模型与持久化改造；当前发行版本与验收以 PRIVATE_RELEASE.md 为准。

原结构保留：`index.js` 注册工具/HTTP，`vote.js` 并发编排，`llm-bridge.js` 单元调用/JSON 校验/重试，`personas.js` 内置人格和契约，`persona-files.js` 外部 Markdown 人格，`ledger.js` JSONL 账本，`bus.js` SSE 事件，`client.js` 原 EVA/NERV 样式与两种模式。未修改 DSH 核心或其他插件。

## 公开宿主接口依据

直接检查本机安装包的源码、声明与实现，而非猜测服务：

- `@deepseek-ai/dsh-llm/lib/index.js`：`listProviders()`、`listModels(provider)`、`resolveModelInfo(provider, model)`、`stream(options)`。目录条目使用 `id`；推理元数据为 `reasoning.efforts[{id,name}]`；请求字段为 `reasoningEffort`。
- `@deepseek-ai/dsh-agent-default-model/lib/index.js`：`currentSelection()` 返回脱离服务内部对象的选择。只读此方法，不调用任何默认模型 setter。
- `@deepseek-ai/dsh-client-connection/lib/index.js`：`requestRejection(req)` 先检查 Host/Origin 信任围栏，再检查浏览器认证。该服务明确将通过的请求视为 operator 操作。
- `@deepseek-ai/dsh-host-webserver`：route handler 自行负责认证，注册并不隐含认证。
- `@deepseek-ai/dsh-settings`：原生表单来自插件 Config schema。原 MAGI 没有 Config/schema，亦需同时提交文件人格，故选择独立持久化层，避免通过 Loader 配置重载插件、干扰运行中投票。
- `@deepseek-ai/dsh/lib/plugin-*.js`：plugin 子命令转交 profile 内 pnpm 并协调 bundle。没有读取第三方模型选择插件私有状态。

## 路由与快照

新增 `lib/routes.js`：模式为 `fixed/default/legacy`。未配置单元时默认 legacy，完全配置的旧全局路由继续生效；两者都空时跟随 DSH 默认。不完整路由报错，绝不偷偷换成默认模型。模式细节见 CONFIGURATION。

每次 createJob 首先复制运行配置、持久化 revision 和 DSH 默认选择，读取三份人格及公共契约，随后分配账本编号，再开始三路并发。快照保存在私有 WeakMap 中，不通过 SSE 暴露人格正文。API 后续保存不会改变本次请求或重试。每个单元每次重试均创建自己的 messages，只含议题/背景/自己上次格式错误说明，禁止拼入其他单元输出。

调用前检查 provider 注册状态、非空目录中的 model 成员关系，以及宿主确认的 reasoningEffort。目录不存在/为空/加载失败时提供手动 ID 路径，最终仍由宿主 adapter 判断是否可调用。目录显示可选不代表凭据有效或上游保证服务。

`job.routes`/vote 事件记录冻结目标；`opinions[].route/provider/model`、`attempts`、unit-done 与账本记录调用身份。`attempts: []` 明确表示请求尚未发起，例如路由校验失败；stub 显示 `stub/stub`。此身份是 DSH adapter 接收的实际 provider/model，无法独立证明第三方上游服务内部使用的权重版本。

## 人格持久化

新增 `lib/settings-store.js`，复用既有 Markdown 解析与内置人格，不修改 legacy 人格文件。保存后的正文为 `<sha256>-melchior.md` 等只读版本式文件，`settings.json` 原子清单指向已提交版本。文件名由服务器生成，只接受三个单元白名单，不接受前端文件路径。

先写人格内容、fsync、rename，再原子替换清单，最后发布内存状态。清单写入失败时旧 revision、旧路由、旧人格保持生效；可能留下未引用版本文件，保留它们以免误删用户数据。并行保存串行处理并用 revision 防止覆盖。恢复默认用 manifest 标记覆盖旧 persona，不删除原文件。哈希验证、拒绝符号链接、损坏清单启动失败，防止悄悄丢失设置。

人格编辑器仅编辑人格正文；公共契约只读展示，并继续支持原来的外部 `contract.md`。最终 system 顺序为本单元正文、议题档位、公共契约、不可变 JSON/stance 解析要求。模型仍可能违约，继续由原解析器、两次尝试和失败降级处理。

## 安全与行为

生产所有 MAGI HTTP 路由接入宿主认证。写接口还要求同源有效 Origin、非跨站 Fetch Metadata、JSON Content-Type、有限请求体及字段白名单。无宿主认证适配器时写入关闭；独立离线开发服务器只读设置。模型目录只投影 ID/name/efforts，不序列化 provider 配置、密钥或 credentials。

保留 normal 多数决、critical 三票一致、无弃权、单元失败显式保守拒否、全失败报错且不写决策账本。增加 Abort race，使 adapter 不响应取消时编排也能到期结束；adapter 仍负责实际中断网络。移除原错误报告内的隐藏 reasoning 片段与正文预览。输出 token 使用宿主 usage，重试累计；未知费用为 null/界面“未知”。

## 修改文件

- `index.js`：接入 profile 数据目录、store、宿主认证，保留三个工具。
- `lib/config.js`：兼容旧字段，新增 unitRoutes/dataDir，严格路由校验。
- 新增 `lib/routes.js`、`lib/settings-store.js`。
- `lib/llm-bridge.js`、`lib/vote.js`：独立路由、快照、推理参数、调用证据、超时、usage。
- `lib/api.js`：保留旧路径/GET 形态，新增 `/models`，扩展 config/personas PUT。
- `lib/personas.js`：补充不可变解析要求；`lib/persona-files.js` 原文件机制保留。
- `lib/client.js`：新增配置入口/三卡、路由与 token/hash 显示；保留原动画/CSS/工具卡/模式。
- `test/multi-model.test.mjs`、原测试断言：新增验收，适应完整 SHA256、严格错误路由及不可变契约。
- `package.json`：版本 0.2.0，修正 Node 24 测试 glob，打包文档；`.gitignore` 忽略本机宿主 peer 符号链接。
- `tools/browser-smoke.mjs`、`tools/host-smoke.mjs`、`tools/deploy-local.mjs`、`tools/rollback-local.mjs`：可复核验证和保守部署回滚。

## 明确限制

数据目录仅支持单个 MAGI 宿主实例写入，不提供跨进程锁；不要让两台 DSH 进程共享同一 dataDir。外部 legacy Markdown 用原缓存机制读取，用户直接编辑 manifest 需重启；通过 API 保存则下一票生效。新增数据目录设置本身仍需重启。目录查询依赖 adapter 响应，暂未提供手动刷新按钮，可关闭重开设置页。HTTP 发起表决仍沿用原无 sessionId 路径，真实宿主已验收。全失败不写伪造账本，失败证据保留在 SSE 回放和测试证据文件，未新增永久失败审计库。
