# MAGI 1.0.1 测试报告

日期 2026-10-29 至 2026-10-30；DSH 0.2.1-rc.3；最终回归 Node v22.23.2；Chromium 129。所有宿主重启、故障注入、组件替换与三语言切换在隔离 DSH_HOME 完成。

## 计数与证据

| 类别 | 结果 | 计数含义 |
|---|---|---|
| 原有回归 | 324/324 PASS | 原有测试名及核心断言保留；公开 claims 夹具按新契约对齐，复判失败判决断言按 P1 要求修订 |
| 新增回归 | 20/20 PASS | 14 个 claims 场景及 6 个提取/配置/诊断/冲突/终端契约检查 |
| 单元/集成总计 | 344/344 PASS | 零跳过、零取消；不把下面运行脚本重复加入此数 |
| 隔离 Core 原脚本 | 18 检查 PASS | 合成 LlmAdapter，经实际 Host 工具、API、账本和浏览器 |
| 隔离组件原脚本 | 15 检查 PASS | 升级/回滚、不兼容拒绝、独立启停、五轮 Client 生命周期 |
| 隔离单入口脚本 | 10 检查 PASS | 唯一 Suite、五设置标签、配置/人格/历史/Policy 保留 |
| 原生 Agent | 7 组 PASS | 主 Agent、子 Agent、Team 工具可见，提醒唯一；普通文本不触发补审 |
| 旧单体冲突 | PASS | 官方安装器安装旧真实归档；预检拒绝，新 Core 不重复注册 |
| 三语言终端 | 42 状态 PASS | 三种 DSH 语言各 14 状态，真实 Chromium；合成模型，不是 Provider 效果样本 |
| 最终真实 Provider | 3 固定议题 PASS | MiMo/GLM/Qwen，核心全完成；真实增强 1 完成、2 跳过 |

普通/critical 计票、自定义人格/路由、Provider 错误分类、content_filter 优先、成功单元不重投、账本幂等/恢复、Gateway 与原生审批的既有回归继续通过。没有对同一场景换名重复累计测试数。

## 质询专项

`test/maintenance101.test.mjs` 场景包括三台都有 claims、一台/两台/三台缺失、格式损坏、与原文矛盾、无法补全、补全后有冲突/无冲突、质询失败、复判失败、EvidenceBroker 关闭、调用次数耗尽、单一 omission 的空对方目标。每例记录 coreStatus、enhancementStatus、stopReason、实际适配器调用次数；首轮三次不会重复。无可信补全时保留三票、核心判决、理由和提取错误，执行资格拒绝。

精确原文字段、数组 index、完整覆盖、原立场不变及冻结证据引用都经校验。不放宽 Evidence 引用或执行资格。字段索引避免模型抄错文本，模型仍负责论题分类，不能将其分类称为事实真值。

## 真实 Provider 对照

固定路由 MELCHIOR=xiaomi/mimo-v2.6-pro，BALTHASAR=zai/glm-5.3-flash high，CASPER=aliyun-bailian-payg/qwen3.8-flash。两版使用相同三条中性议题、相同路由与人格条件，首轮 claims 提示包含本修复的必要差异。

| 议题 | 1.0.0 核心/增强 | 1.0.0 调用 | 1.0.1 核心/增强 | stopReason | 1.0.1 调用 |
|---|---|---:|---|---|---:|
| 日期归档并保留原文件 | complete/跳过 | 3 | complete/实际质询复判完成 | bounded-review-complete | 8 |
| 比较备份整理的可验证性 | complete/跳过 | 3 | complete/跳过 | no-material-disagreement | 3 |
| 记录科研参数与日期 | complete/跳过 | 3 | complete/两单元补全后跳过 | no-material-disagreement | 5 |

第三题真实 GLM、Qwen 结构化字段错误，经两次真实补全后恢复；第一题执行 3 首轮 + 2 有实际目标的质询 + 3 复判，没有向目标主张所属单元发送空请求。部分立场按合法复判变化，原始三票仍可追溯。

基线也是 3/3，没有足够样本声称成功率显著提升或彻底解决模型不确定性。开发候选曾因类型枚举、正文改写和空目标失败，已据真实结果修复；失败材料保留在本地 release-artifacts 中，未包装成通过样本。额外真实缺失/损坏 claims 重放结果见 `maintenance101/provider-replay.json`；使用已记录真实三票，不重新请求首轮，逐项报告补全成功或诚实未完成。

真实中性议题与脱敏机器摘要在 `maintenance101/provider-baseline.json`、`provider-final.json`。原始生产历史、登录 Cookie、凭据和环境文件不入仓库或归档。

## 生命周期与升级

实际 Host 停用/启用 Bridge、Synthesis、Code Review，Core 仍可用；工具随 Code Review 开关正确出现/消失。Synthesis 独立升级至合法 prerelease 并回滚；Code Review 独立升级及回滚；coreApi=99 不兼容包被拒绝。每次记录 Core inode 与 SHA256 不变、综合报告和业务历史未丢失。单入口脚本另核对人格哈希、模型路由、配置与安全策略。

Client 实际卸载/重挂五轮，挂载时一个 MAGI 面板，卸载后零面板，窗口监听器类型/数量回到基线，零 Runtime 异常。DSH inject 返回契约已查实；保留对其他插件的 DOM/槽位，不调用全局清空。

## 未扩大验证

外部独立 Agent 工具上下文、任意 Provider、自定义字体的所有系统渲染、生产 enforce 破坏性工具执行均不在本次新增覆盖内。生产安装及 GitHub 远程验证须以发行收据为准，不能用隔离脚本冒充生产已更新。

真实意见重放五例：单缺失 completed，双缺失 incomplete，三缺失 completed，格式损坏 completed，矛盾主张 skipped。三票及原理由全部保留；双缺失中的 GLM 无可信补全时明确 insufficient-structured-claims。各例实际调用与分阶段结果见 JSON，不把 incomplete 计作质询完成。

生产完整 Profile 副本安装演练通过：官方安装器更新六包，非 MAGI 文件变化 0；仅移除 MAGI patch、路由清单、Policy 的惰性字段，原账本不重写。副本的配置、人格与账本与快照核验，生产目录保持只读。

生产首次默认协议实测：三票 complete、APPROVE，selective_critique 未更改；复判达到原有请求超时，stopReason=revision-incomplete，6 次实际调用，authorizationEligible=false。该结果以 PASS WITH LIMITATIONS 保留，不伪称增强已完成。

发布预检发现本地 origin/main 是陈旧引用，远端只有 magi3-local、release/magi-1.0.0 和新维护分支；首次上传在创建标签前中止。发布工具已改为以 ls-remote 判断 main 是否存在：不存在时验证真实默认分支为祖先，再正常创建 main，不强推。归档重新冻结并校准安装元数据，运行逻辑未变。

## 最终提交与生产结果

正式组件构建提交 9341e03，344/344 再次通过。最终真实生产三票 complete/APPROVE，协议仍 selective_critique；辅助 claims 无可信结构化补全时明确 insufficient-structured-claims，5 次调用，执行资格拒绝。此前默认协议的复判超时样本也保留。不能把此两次增强未完成算作增强成功。隔离三议题和真实五种缺失/损坏重放结果仍按前表分别统计。

最终归档生命周期脚本 15 检查通过。外部 CDP 观察器补采 console/Log 事件：10 条受控重启期间资源失败，4 条 DSH 连接重试警告，无意外应用消息；Runtime 异常 0。该观察器不修改产品代码。

生产浏览器、安装文件、旧数据、Private Release、六归档服务端 SHA256 与旧版保留均核验，收据见 maintenance101/deployment-verification.json 与 final-acceptance.json。真实第四综合器 Provider 调用没有在 1.0.1 扩大验证；本轮覆盖为原回归和实际宿主合成适配器，不冒称真实第四模型效果。
