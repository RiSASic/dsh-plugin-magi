> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.0 权限边界与 Stage A

设计基于既有 MAGI 0.2.0 开发成果演进；完整保留原路由、用户配置与五场景的 23 个模板文件。以下为实现边界，当前发布状态见 PRIVATE_RELEASE.md。

本机 DSH 0.2.0-rc.2，Cordis 4.0.4，Node 24.21.0。真实源码依据（当前安装包，非推测接口）：

- `@deepseek-ai/dsh-tools/lib/types/index.d.ts:47`：`tools/pre-execute(exec,next)` 返回 allow/deny/cancel/ask。
- 同包 `ToolRuntime.prepareExecution`：先运行 waterfall；ask 进入 approval；仅允许后才运行 monotonic guard；最后检查原取消信号并 dispatch。
- `ctx.tools.guard(fn)`：同步单调拒绝，不能让其他 guard 的拒绝失效。正式网关使用 execution 对象 WeakMap 绑定最终通行记录，不接受模型提供的令牌。
- `@deepseek-ai/dsh-user-approval/lib/index.js`：request 需要真实 agent/session 与活跃 turn，写 approval/asked 和 decided；没有 answerer、取消、策略 never 均拒绝。仅 allowed-once 是 grant。公开 request 不带完整 arguments，所以 MAGI 的人工审批另以认证 UI 展示确切参数和 action hash，并通过专属 request 的 answerer 接回宿主审批；不为其他审批请求回答。
- ToolExecution 的 name、arguments、agent、token 为宿主构造的不可变身份；arguments 已 lossless JSON clone 并深冻结。around-dispatch 不能改调用身份，仅可替换 signal。

Stage A 使用本机实际 Cordis Context、ToolRuntime、defineTool 执行 sentinel 工具，验证 Hook 拒绝、最终 guard 拒绝，以及缺审批通道拒绝，工具体执行次数均为 0。命令及结果见 `docs/evidence/v3/stage-a-hooks.txt`。后续更完整网关试验继续使用此真实 pipeline，绝不以 stub waterfall 冒充宿主强制能力。

权限顺序：宿主 pre policy → MAGI 最小化审议/人工或显式预授权 → 宿主 approval（需要时）→ 各插件最终 guard → 原宿主 sandbox/工具内部权限 → 实际执行 → tools/result 审计。MAGI 的通过只消除自己的阻拦，不能消除原生拒绝、其他 guard 或工具内部 sandbox。

覆盖范围是同一 DSH ToolRuntime 的所有注册工具（包括 MCP 工具与 run_code 的嵌套调度）。未知工具/动态 shell 默认按 P3 处理，不会只按工具名关键词降级。不覆盖其他 OS 进程、插件直接 fs/HTTP 调用、绕过 ToolRuntime 的代码、或已经在远程开始执行的后台任务。不会宣称是操作系统全局安全边界。

所有自动联动开关初始 false。Stage E 部署/重启/开启自动化必须另获用户明确批准；开发测试只操作隔离数据与隔离宿主。待决 UI 是 operator 归属，不向 Agent 暴露安全策略写工具。原手动投票保持可用。

## 最终实现与补充验证

新增 ProfileRegistry/PolicyStore/ReviewService/Gateway/AuditStore 与原 SettingsStore、runner 并存。v1 设置只读继承，v3 使用独立侧车清单。原投票骨架、路由、解析、账本、工具和动画保留。主面板增量添加四个分区，原“单元配置”继续编辑全局路由/核心人格。

实机检查发现本 profile 的全局 tool-fs 被禁用，工具由 Agent 预设在作用域内加载。不能只在插件启动时捕获全局 write/read。现通过公开 `agent/created({agent})`（setup 完成后发布）及 `ctx.get('agents').list()` 对已存在/新建 Agent 捕获可见定义，守卫持续检查确切定义未被替换；FS 解析使用该 Agent 的实际 fs 服务。未借用 Loader 私有状态或修改 Agent loop。

额外采用公开 `fs/write-intent` / `fs/edit-intent` 和后端真实 FsVersion，在原生原子修改时保留更严格的旧观察版本。此接缝不会覆盖其他策略的版本条件，不一致则拒绝。已有目录或符号链接、不明远程 backend 不进入自动范围。

浏览器端到端测试通过真实 `ctx.agents.create({setup})` 创建隔离测试 Agent、装载官方 fs 工具，活跃 turn 中执行 native write。认证待决卡批准后由原 ApprovalService 写 asked/decided，再执行临时文件写入；重放批准 HTTP 400。测试专用静态/动作 route 仅注册在 `/tmp/magi3-validation` 验证插件，绝不进入正式包。证据 `browser-approval-result.json` 明示 syntheticTestSession/registryCreatedAgent、stub 模型与原生真实执行，不能误当作对真实生产动作的授权。

SSE 支持按 vote id/sessionId 过滤；正式总线保留多票回放，客户端只把当前 id 的单元帧合入当前盘面。Agent 方案审议的错误也发出终止 error，避免全部失败后 UI 一直显示思考。

模型异常、取消、native never、无活跃 turn、未知 MCP、修改参数/文件/分支、过期、重放、并发消费、最终其他 guard 拒绝均有自动化测试。Stage D 最终 11 组测试，另有并发投票/HTTP/浏览器验证；完整数量见 TEST_REPORT。

权限能力为真实 ToolRuntime 拦截，但并非 OS 沙箱。P1 未提供通用推断适配器；未知语义不自动降为 P1。大仓库动态 shell 和远程 MCP 环境无法完整证明时强制拒绝，是显式能力限制。重要方案触发是 Agent 合作式指导，不是对所有回复的强制 interception；修订文字由原 Agent 产生，本插件只控制复议状态、去重、预算和次数，不额外偷偷调用一个“自动改稿模型”。
