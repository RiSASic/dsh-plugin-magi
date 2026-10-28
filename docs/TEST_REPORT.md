> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.1 测试报告

测试日期：2026-10-26（Asia/Shanghai）。实验版本 3.1.0-alpha.1，基于 ab0d138。未发布正式版本，未升级实际 Web Profile，未开启实际 Agent 网关或修改白名单。

## 基线与环境

改造前源码工作树干净；已保存 Git bundle、源码归档和实际 Web 的 MAGI 数据备份。开发分支 magi31-evidence-eval-settings。共享开发 node_modules 指向旧 DSH 0.2.0-rc.2，导致初始测试109/110；唯一失败为开发依赖版本检查。独立安装锁定依赖 DSH 0.2.1-rc.3 后该检查通过，未改动已安装 node_modules 或宿主源码。

## 已执行验证

- 完整单元/集成回归：137/137 通过（后续最终运行计数见本地 regression.log）。涵盖 MAGI 3.0 路由、人格、计票、复议、Gateway、Policy、审批、审计及新增证据/评测/设置。
- 证据：伪造引用、自报已验证状态、未知来源、缺宿主检索器、冻结一致性、哈希篡改、过期、路径/符号链接、隐私与来源恶意指令的数据隔离。
- 设置：schema、revision冲突、原子保存失败后旧状态保留、重启恢复、旧人格数据不覆盖、认证/同源/可写能力拒绝。
- 评测：固定题库与快照、Mock与live分离、独立调用/Token/费用/并发预算、取消、超时、重试预算、导出、输出哈希绑定人工复核；业务日/月预算在并发预留、缺价格、未知usage和重启场景下失败关闭。
- DSH 0.2.1-rc.3 真实隔离安装生命周期：安装、重复安装、版本拒绝、合成旧归档回退、重装、卸载、其他插件与本地设置保留，真实模型调用0。
- 真实 DSH Web + Chromium：原生设置左侧独立MAGI项、原有设置项保留；七组配置；Prompt保存与恢复；单元切换；Agent开关写入后运行时生效；证据Claim展示；Mock评测和JSON/CSV/Markdown导出；原生单次审批执行及重放拒绝；宿主授权read证据采集；明确标注的离线连接测试；实际停用后设置分区消失、重启后路由与设置恢复；浏览器异常0。
- 深色/浅色：DSH设置壳实际背景分别 rgb(44,44,46) 与 rgb(255,255,255)，截图已人工检查；640px窄屏可滚动，页面无水平溢出。
- 凭据启发式扫描：工作树及可达Git历史无发现；该扫描不等同完整隐私证明。

## 产物与复现

截图在本地 `release-artifacts/magi31-web/` 或最终验证目录 `release-artifacts/magi31-verification/`：main、settings-basic、settings-models、settings-dark、settings-light、settings-narrow、settings-evaluation、evidence-result、settings-budgets、settings-disabled。仅合成数据。完整复现无需改动共享依赖：

```sh
MAGI_CHROME="$CHROME_BINARY" node tools/verify-isolated.mjs
node tools/eval-baseline.mjs
node tools/eval-run.mjs --repeats 2
node tools/sync-client-locales.mjs --check
npm run security:check
```

CHROME_BINARY需指向已安装Chrome/Chromium。verify-isolated创建并删除独立依赖目录与全新DSH_HOME/Profile，保留日志、截图及验证包。若缺浏览器将明确失败，不把单测视作UI通过。

## 评测结果与解释

旧协议真实源码基线：`evals/baselines/pre31-legacy-mock.json`，五场景，无真实模型调用。新对照：`evals/baselines/magi31-mock-comparison.{json,csv,md}`，五题×五协议×两次=50行、90模拟单元。两个报告均明确标Mock，不能解释为模型表现。

Token及费用无可信实测值，保持null；没有真实模型性能或费用变化结论。Evidence使提示数据量增加，真实Token/延迟收益未测。评测逐单元独立执行、跨题并发，与正式三路并行业务的总时延不可直接等同。语义正确率、无来源断言、引用是否支持主张、风险语义识别与方案质量默认等待独立人工标注，不把关键字命中、置信度或多数票冒充准确率。五道合成题不足以得出协议显著优势。

## 尚未验证及已知限制

- 未运行任何真实付费模型；live需要显式启动及可信pricing适配器，目前实际宿主未配置该适配器。
- 已接原生read工作区采集器，未挂载搜索/论文检索采集器或通用语义核验器。显式资料支持引用定位，事实状态默认unverified；不能宣称自动完成外部事实核验。
- cacheEnabled为后续检索缓存接口；当前审计证据仍须持久化，没有独立检索缓存。
- 业务日/月次数与Token预留上限已实现，独立于评测；缺可信价格时若设置货币上限则拒绝业务模型调用。完整历史账单、Provider精确tokenizer及可信价格接入尚未完成，不能声称已测真实费用。
- 人格、Policy等旧设置文案已抽取key，部分英日内容仍使用中文回退。界面语言与Prompt/输入语言分离；不重写历史。
- 多浏览器冲突/刷新一致性有HTTP集成测试；未做两台远程设备同时长时间运行、网络分区、真实账号权限角色矩阵或所有旧DSH版本的浏览器验收。
- DocumentStore队列保证单Host的原子提交；同一数据目录不支持多个Host并发写。
- Prompt injection结构隔离通过测试，不能保证任意模型在任意恶意材料下完全不受语义诱导。MAGI意见始终不能提升宿主权限。

迁移权威分工与回退步骤分别见 PROFILE_MIGRATION.md、ROLLBACK.md。阶段F为设计与协议接缝，不存在第四执行单元。
