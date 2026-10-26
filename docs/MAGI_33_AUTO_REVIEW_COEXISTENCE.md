# MAGI Gateway 与官方 Auto review 共存

适用 DSH `0.2.1-rc.3`，不改 DSH 宿主，也不改 `@deepseek-ai/dsh-experimental-auto-review` 源码。MAGI 仍作为科研、代码、重大方案的多模型审议系统；官方 Auto review 只负责当前会话的逐工具审查。

## 正式接口

- 官方 Auto review 在 `tools/pre-execute` 上以 `{prepend:true}` 注册一次逐工具审查；只有 `ctx.permissionPresets.current(agent.session) === "auto"` 时才运行。
- Auto preset 由 `permissionPresets.registerAuto()` 发布，当前会话权限模式来自真实 Session，而不是“插件已安装”。
- MAGI Gateway 使用：
  - `tools/pre-execute`：策略、模型投票、人工批准；
  - `ctx.tools.guard()`：单调最终 guard，只有拒绝能力；
  - `approval/request`：接管 MAGI 自己发起的审批请求。
- guard 在全部 pre-execute 和 approval ask 之后执行，任何 guard 的拒绝都不能被前面的 allow 覆盖。

## 协调行为

### 当前会话未选择 Auto

MAGI 保持原行为：按 Policy 做风险分类、模型投票、人工审批/预授权、最终 guard。Auto 插件即使已安装也不参与。

### 当前会话选择 Auto

MAGI 不重复做逐工具模型投票，也不重复发 MAGI 人工审批；由官方 Auto review 做这一次调用审查。MAGI 只保留不可委托的硬检查：

- P4：工具在当前作用域不可用 → 拒绝；
- 未知/opaque 工具语义 → 拒绝；
- 敏感路径/凭据路径 → 拒绝；
- 隐私/凭据外发预检；
- 真实 Agent、Session、绝对工作区绑定；
- 文件系统映射、符号链接、文件版本与备份；
- 工作区/分支/环境 TOCTOU 绑定；
- Policy revision、动作身份、会话身份与执行对象定义一致性；
- 官方 Auto 在 guard 时仍必须处于当前会话的 `auto` 模式，否则拒绝。

通过后写入 `gate-auto-delegated` 审计事件和一次性 proof；不调用 `runner.runVote()`，不创建 MAGI pending approval。

### 冲突与失败

- Auto 允许 + MAGI 硬拒绝 → 拒绝；任何一侧的 allow 都不能覆盖 MAGI guard。
- Auto 拒绝/取消/异常 → 工具不执行；若在 `ask` 策略下 Auto 选择询问用户，是否询问由官方插件决定。
- 原生审批 `ask` 仍可发生；MAGI 不会把它降级为 allow。
- 工具体只执行一次；不存在递归审查或二次执行。
- MAGI 不调用 `permissionPresets.set()`，不改变用户选择的权限模式。

## 测试

`test/v3-gateway.test.mjs` 新增 6 项共存测试，覆盖：

1. 只有官方 Auto：审查一次、执行一次、MAGI 0 票。
2. 两者同时、会话未选 Auto：MAGI 仍投票。
3. 两者同时、会话选 Auto：MAGI 0 票，硬检查与 proof 保留。
4. Auto 允许 + MAGI opaque/sensitive 硬拒绝：拒绝。
5. Auto 拒绝/取消/异常：不执行、MAGI 不投票。
6. 原生最终 guard 在 Auto/MAGI allow 后仍拒绝。

正式 Auto review 的模型调用路径未在无付费凭据的单元测试中触发；本测试验证的是 0.2.1-rc.3 的 Hook 顺序、permission preset 判断和 guard 单调性。真实账号下的 Auto review 仍会消耗其模型调用费用。

## 限制

- 本协调依赖 `permissionPresets.current(session)` 与 Auto review 的 prepend Hook 在 0.2.1-rc.3 的语义；DSH 升级后需重新核查。
- MAGI 的 `gate-auto-delegated` 只证明硬检查和环境绑定通过，不替代官方 Auto review 的模型判断。
- 如果下游原生审批要求人工确认，仍会出现该确认；这不是 MAGI 重复审批。
