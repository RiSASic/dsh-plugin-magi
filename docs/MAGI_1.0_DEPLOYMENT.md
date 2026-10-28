# MAGI 1.0 部署记录

本机实际 Web Profile 已用 DSH 官方插件安装器安装六组件 1.0.0，3080 服务恢复；Host/Client、六包 metadata 和归档字节均进行核验。发布标记为 v1.0.0，最终源码提交和各包 SHA256 见随发布附件提供的 BUILD.json、SHA256SUMS；不以手工改版本号或本地提交替代安装验收。

生产基线为 3.4.0-alpha.3 / 35a96ba。先核实开发工作区、生产包及私有 remote，再保留生产修复，完成修改、324 项回归、隔离原生浏览器、原生 Agent 可见性和真实 Provider 验证。生产 Profile 副本已通过官方安装器降版本迁移，其他插件文件变化为零。

安装前检查：重要 Agent 活动回合、待审批、MAGI 运行状态、子任务和宿主出站请求均为零。备份生产完整 Profile、原六包、全部人格/路由/Policy/设置及外部账本/恢复文件，做字节校验和完整恢复演练。正常 SIGTERM 停止已识别的 Web，未强制杀死任务。

安装通过六个经 SHA256 校验的本地归档和 MAGI 专属 file overrides，使用官方 dsh plugin add --ignore-scripts --offline --save-exact。安装器限定 MAGI 依赖集，再恢复完整 Profile 依赖清单并写入 lockfile；未重建整个 node_modules，未升级 DSH 或其他插件。安装后核对每个实际包文件与归档一致，宿主 Cordis/LLM/tools peer 实例身份一致。

生产验收通过：

- 主 Agent 原生 magi_vote、magi_review_proposal 均获得真实三票，normal 未升级。
- 普通重要文本结束时不发生强制补审。
- 显式 full_critique 完成 3+3+3 个阶段调用；第四综合器完成且无投票权。
- 实际浏览器显示 1.0.0、五标签、无 Token/金额预算入口，未出现 MAGI 浏览器异常。
- 原路由清单、人格、旧账本字节与 16 份检查点保留；6 份人格文件、原 policy.json 与宿主配置字节保留。
- 原有选择性质询设置恢复，综合器全局模式未被测试改变；Gateway、原生审批及 Auto review 未放宽。
- 其他插件文件/链接与非 MAGI 依赖版本未改变。

验收使用临时本机受认证测试驱动器，只发公开测试议题；验收后移除驱动器并恢复原 Cordis 配置。原始日志、Cookie、启动环境、生产历史和截图只在权限受限的本机备份目录，绝不上传。

最终文档冻结后重建同一运行代码的六包，通过官方安装器校准最终 gitHead，复查浏览器和真实三模型。精确提交、归档和远程 Private 标签以发布清单为准。
