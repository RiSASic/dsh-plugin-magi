> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 配置权威来源与迁移

本轮采用明确分工的 MAGI 持久化权威，不把同一字段同时存入 DSH Config 和 MAGI 文件。DSH Settings 服务负责原生外壳的标准机制以及宿主是否可写；MAGI HTTP 写入还经过 Connection 认证、同源 Origin、JSON 类型与 revision 校验。DSH 普通 Config 中的旧 MAGI 参数是启动默认值，MAGI 自有设置存在后以已提交的专属服务为准。

| 数据 | 权威文件/服务 | 版本及失效 |
| --- | --- | --- |
| 单元 Provider/Model、核心人格 | settings.json / SettingsStore | 原有 revision；每次投票重新快照 |
| 场景人格、继承规则 | v3/profiles.json / ProfileRegistry | schema 3、发布历史、SHA256 |
| Agent 联动/网关策略 | v3/policy.json / PolicyStore | schema 3、revision；保存后清理待决与通知 system prompt |
| 基础/证据/评测默认参数 | preferences31.json / Settings31 | schema 1、revision；校验后原子 rename 发布 |
| 业务用量与日/月预留 | business-usage.json / UsageBudget | schema 1、revision、原子累计；UTC日/月边界 |
| 证据与实验结果 | evidence/、evaluations/ | 独立持久化快照，不回写历史 |

首次启动只新增偏好文件；基础权重和历史显示数量继承旧配置。不会复制、覆盖或重写用户自定义人格、场景、路由、策略、历史审计文件。证据默认关闭，评测默认 Mock，总开关默认不改变原有策略状态。

写入是 Host 单进程内串行队列和原子文件替换；旧 revision 返回 409，保存失败不发布状态。多浏览器通过重读及冲突拒绝保持一致；不声称每个未保存编辑器实时同步。断线或重启重新请求权威文件；同一数据目录不支持两个 DSH Host 并发写入。

关闭 MAGI 总开关不会删除已保存的 Agent 策略；策略运行时读取关闭状态，重新启用时恢复用户保存的策略。执行授权仍由原生 Approval 决定，三票一致不产生审批权限。旧版本回退前先关闭所有评测与隔离 Host；具体见 ROLLBACK.md。

业务预算默认全部为null，保留旧版调用行为。业务与连接测试经过独立UsageBudget，评测经过EvalRunner预算。原始日/月计数不能由普通设置写入归零，重新启用或重启不重置已用额度；回滚保留business-usage.json供未来版本恢复。
