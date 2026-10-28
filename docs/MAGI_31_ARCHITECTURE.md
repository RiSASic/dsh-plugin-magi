> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.1 增量架构

版本为私有实验包 `3.1.0-alpha.1`，基于提交 `ab0d138` 的 MAGI 3.0，不替换上游或宿主。三单元路由、人格场景、有限复议、反对票、审计、原生单次审批和工具网关继续使用原实现。

## 服务边界

- SettingsStore：三单元路由与核心人格正文，既有原子 manifest 不变。
- ProfileRegistry：场景增量、默认/会话继承、草稿及发布历史，既有 schema 3 不变。
- PolicyStore：执行网关与人工授权策略，既有 schema 3 不变。
- Settings31：基础行为、证据与评测偏好，新增 preferences31.json，schema 1。
- EvidenceBroker：接收显式提交的数据，并通过当前Agent的原生read采集已授权工作区行窗口；不自行读取用户文件或访问网络。
- UsageBudget：业务与连接测试的日/月调用、Token预留和用量审计，UTC边界；货币上限缺可信价格则拒绝调用，默认无限额。
- EvalRunner：独立题库、冻结实验配置、独立预算和持久化报告，不写业务审议账本。
- Client：向正式 settings.section 注册 MAGI 设置，原生外壳控制导航、主题和生命周期；主面板仅承担审议与待决操作。

## 数据路径

用户或宿主授权工具 → 非可信来源数据 → EvidenceBroker 的定位/核验记录 → SHA256 冻结包 → 三个独立 user 消息 → 原有计票/审计。来源文字永不插入 system、权限或策略。引文存在与主张真实性分别记录；无法独立核验时保持 unverified。

Settings31 提交成功后才发布内存快照。业务 runner 从 SettingsStore.config() 读取基础设置；策略服务动态读取总开关，关闭后停止联动并失效待决动作。正在运行的投票使用启动时快照，设置更改不修改历史实验条件。

本轮不自动升级实际 Web Profile，不自动开启任何执行网关或预授权规则。先完成隔离 DSH Web 的安装、浏览器和回滚验证，真实模型评测需单独显式启动。
