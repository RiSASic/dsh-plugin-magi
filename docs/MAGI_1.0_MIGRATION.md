# MAGI 1.0 迁移

生产基线核实为六组件 3.4.0-alpha.3，源码提交 35a96baf98cc7f5f8b4d89a00c1f051a44ef67d9。开发工作区先快进到该提交，保留其单入口展示修复。

1.0.0 在 semver 排序中低于 3.4.0-alpha.3。采用归档明确安装与 MAGI 包专属 file overrides，六包使用固定 SHA256 校验，不依赖 update 的版本排序或旧缓存。不覆盖 node_modules，不更新宿主或其他插件。

迁移前必须备份整个 Web Profile、MAGI 人格、路由、外部账本、恢复检查点、组件包和策略。旧配置文件中的预算字段兼容读取；有效配置和新保存不再包含这些策略，备份保留原始字节以供回滚。历史记录不重写，旧诊断中的 budget 字段仅解释历史。

移除策略：maxTokensPerTask、日/月 Token 与金额限制、自动审议次数、reviewPlans 和 automation 分类/强制触发。旧单元 route.maxTokens 和全局 maxTokens 不再作为 MAGI 输出上限。人格、Provider、model、reasoningEffort 保留。

normal/critical 仍可显式选择，未指定时使用普通默认，不按关键词升级。Gateway 明确启用的 toolGate、gateMode、autoExecutePreapproved、preauthorizations、审批时效与宿主策略保持。

安装成功必须核实六个实际 package.json、归档 SHA256、Host/Client 版本及源码提交，随后验证真实 Provider 与原生 Agent 工具。仅改版本号或本地提交不能视为迁移完成。
