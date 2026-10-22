# DSH 0.2.1-rc.2 兼容性报告

## 版本声明与实际解析

beta.1 已发布 tgz：3.0.0-beta.1；engines 只有 Node >=22.12.0，没有 engines.dsh；三个 DSH peer 均为 0.2.0-rc.2；dependencies 和 bundledDependencies 不存在。64 个文件中无 runtime 或 node_modules。

系统实际 CLI 为 DSH 0.2.1-rc.2，其 tools、llm、approval、app-boot 均为 0.2.1-rc.2，Cordis 4.0.5。目标 web Profile 仍是源码 link 安装。源码 node_modules 链接到旧共享环境，里面为 DSH 0.2.0-rc.2/Cordis 4.0.4。因此“源码原环境103项通过”不能证明新版兼容性。

实际 app-boot 的 evaluatePluginCompatibility 优先检查 engines.dsh；未声明才检查所有 @deepseek-ai/dsh 和 @deepseek-ai/dsh-* peers，semver includePrerelease=true。beta.1 被三个精确旧 peer 拒绝，未获得豁免。新版 engines 与 peers 使用同一个有限集合，避免声明之间冲突。

## 实际 API 核对

| 边界 | 核对与验证 |
| --- | --- |
| 模型 | 实际 LlmRuntime.registerAdapter、stream、listProviders/listModels、resolveModelInfo 和 createUserMessage；通过真实 LlmRuntime 接入三个合成 Provider，验证 MAGI 独立路由、调用身份、usage 和 critical 判决。不是仅替换 ctx.llm 的对象 mock。 |
| tools/hooks | 实际 ToolRuntime.execute、get(name, agent)、pre-execute、monotonic guard、result；原拒绝与原生权限不能被 MAGI 覆盖。 |
| 文件 | 新版 tool-fs 增加 read/write/edit/readImage 开关并使用 workingDirectory.ensure；Loader 正常填默认配置，直接 apply 的测试夹具须显式配置。真实 write/edit、备份、FsVersion、TOCTOU 拒绝均通过。 |
| approval | 真实 ApprovalService.request 与 asked/decided 事件；认证浏览器批准后原生 write 执行，nonce 重放被拒绝。 |
| Gateway | 真实 Agent 作用域工具、P0 零模型调用、P2 精确授权、P3 人工审批、native deny/never、取消、过期、重放及并发消费测试均通过。 |
| Web UI | 完整 DSH Web 宿主与其自带前端实际加载 tgz 中的 client.js；main/sidebar/dock 注册、三卡、人格编辑保存、待决动作批准均验证，浏览器异常为零。 |
| HTTP/SSE | 宿主 Connection 认证，未登录401、跨站403、SSE三票及历史路径；未使用独立预览垫片替代真实宿主。 |

没有使用已移除的 runtime invariant 导出；没有重述新版 connection 的 config，保留宿主 WebStartup/WebRuntime 注入。上游版本说明参考 [官方 Releases](https://github.com/deepseek-ai/deepseek-harness/releases)。兼容结论以本机实际包源码与测试为依据，不由版本说明推断。

## 测试与发布边界

两个版本各108项通过；0.2.1通过完整Web与原生审批端到端。未来0.2.1-rc.3、正式0.2.1、0.2.2等仍被声明拒绝，必须另行验证。安装后MAGI的tools/llm模块解析与测试宿主为同一实例，防止测试通过在旧共享模块上。

真实Provider外部服务与另一台物理设备未验证；合成Provider不代表厂商服务可用。所有测试数据和临时授权仅在临时DSH_HOME，测试专用插件／route不打包。

运行代码与beta.1相同，不迁移数据，不重新生成用户人格／路由／审批策略。主程序与其他插件不升级或降级；正式Profile不执行安装或重启。读取帮助时DSH自动刷新了生成入口cordis.yml；任务期间用户overrides另有变化，未覆盖或回退该文件；人格、路由、历史及策略目录通过独立hash核对。

## 升级与回退

下载beta.2与SHA256SUMS，校验后停止目标Profile，按CROSS_DEVICE_INSTALL先私有备份，再用官方dsh plugin add安装本地tgz。不复制凭据、不重置Profile、不手工添加重复Loader。

beta.1在0.2.1上不兼容，不能把它作为该宿主的回滚包。需要停用beta.2时停止宿主并卸载MAGI，保留设备数据，等待已验证的兼容修复；不降级DSH、不使用allow-version。当前宿主仍为0.2.0时，可在确认数据兼容后回装beta.1。
