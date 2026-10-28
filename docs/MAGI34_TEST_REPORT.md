> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 验证报告

范围：稳定 d9877d9 基线上分阶段实现；最终包为 3.4.0-alpha.1。生产未部署、未重启；模型路由、人格、历史、权限 preset 未修改。隔离目录均单独 DSH_HOME、端口、账本和工作区，运行结束只停止本次创建的子进程。

## 分级证据

|层级|实测内容|证据目录|
|---|---|---|
|纯回归|最终329项；A结束313、B结束322、C1结束326，新增精确 MiMo、主动工具复用及混合未知用量验证|release-artifacts/magi34/C2-regression.log|
|A真实宿主/浏览器|18项核心故障、保留成功票、单元恢复、过滤优先级、单次兼容检测|A/browser、C1-browser|
|B真实 Agent Loop|11场景，含普通/只读0次、科研/架构/显式召集、保护工具、无候选阻断、子Agent、官方Team、Auto review及主动工具不重复|B-suite-browser/scenarios.json|
|Core独立安装|确实只安装 Core 包，无 UI 等增强包，原生投票完成|C2-core-only/result.json|
|组件生命周期|真实 Loader 两轮启停、Core+UI、无证据质询、强制卸载保护、邻居工具、独立更新/回滚、不兼容拒绝|C2-browser/lifecycle.json、package-updates.json、result.json|
|真实浏览器设置|Suite 的唯一 MAGI 入口、5内部页签、中英日文、模型与兼容状态、自动化、组件状态、历史、暗色/窄屏、启停和重启保持|C2-settings-browser/result.json、PNG|
|整体稳定版回滚|真实装载原d9877d9归档，历史逐项保持，3.3原生投票有效，最新审计不回退|C2-legacy-rollback/legacy-rollback.json|
|实际旧数据迁移|生产32文件读稳定复制；副本作同样宿主演练，私人历史不输出截图|migration.json、C2-migration-host|
|实际模型|总4次真实调用，MiMo/GLM/Qwen有效三票，DeepSeek单次协议通过|A/provider/result.json、deepseek-provider/result.json|
|归档/凭据|逐包哈希、入口、SDK边界、无私有Core import；源码和可达历史启发式凭据扫描|components-check.log、security.log|

“真实宿主”指实际 DSH/Cordis/ToolRuntime/Agent Loop，不等于真实模型。除下表4次外，模型为显式 stub 或合成 Adapter，外部模型调用0。alpha.2/API99包仅做版本替换与拒载测试，不宣称模型或代码质量改进。

## 真实 Provider

|Provider / Model|请求数|结束/契约|totalTokens|
|---|---:|---|---:|
|xiaomi / mimo-v2.6-pro|1|stop，独立有效票|1642|
|zai / glm-5.3-flash|1|stop，独立有效票|1232|
|aliyun-bailian-payg / qwen3.8-flash|1|stop，独立有效票|1443|
|deepseek-account / deepseek-flash，high，1024上限|1|stop，低成本协议通过|2071|

合计6388；费用未知，不记零。使用公开中性笔记整理议题。没有用违规内容诱发过滤，没有自动更换模型或改写内容绕过过滤。DeepSeek usage 的缓存与 uncached input 按 Adapter 口径保留，不用 input+output 简单冒充 total。

## 故障注入与行为

* 精确复现578 reasoning-delta、173 text-delta、60正文字符、2 finish：单次请求 content_filtered，既不解析成 JSON 错误也不重复请求，不泄漏隐藏推理。
* stop 后无效结构、截断、未知 finish、缺失终止、Provider断线/错误、超时、取消、不支持参数分开；过滤和断线不作格式重试；格式修复不允许翻转原立场。
* 原有核心隔离测试继续覆盖账本/checkpoint/usage盘故障、质询/证据/综合器故障、硬预算和重试上限；成功票保留，失败票 stance=null。
* tools.pre 被其他 middleware 强行 allow 时，最终 guard 仍拒绝不具备强制前提的工具；DSH 原生 deny 不能由 MAGI 放行。
* 主动 magi_review_proposal 后，以 Core 的真实记录核对任务/候选/策略/配置，避免重复买一次三票；旧候选、不同任务或策略不接受。保护动作只复用同一候选绑定的前提，仍经原生权限。
* 组件重复启停清理 Hook、工具和 HTTP；Bridge卸载后 Core 后备 guard 保留。Code Review 包升级、Synthesis包回滚时 Core 的安装文件路径/inode/SHA 不变，历史保持。
* 源码假流补齐 DSH 正常 finish。删除了旧“弃权转反对”的运行路径和对应辅助函数测试，改测无有效票；有效原赞成/反对计票断言保留。这是落实本次明确协议要求，不是放宽结果以通过测试。

## 已知限制

1. 没有计划形成/显示前提交否决 API；turn-stopping 可能在正文已经显示之后。纯文本不声称强制审议覆盖。
2. 规则只覆盖明确词法分类、显式要求和配置工具；未引入付费语义分类器，含糊的重要任务可能漏检。进程外 Agent 不承诺覆盖。
3. 自动缓存绑定宿主turn、候选、范围、保存配置/场景版本、TTL和Bridge生命周期；非语义等价比较。外部人格文件直接编辑需重载Bridge使缓存失效。
4. 当前公有 LLM 接口没有通用原生JSON能力，采用文本契约；未知Adapter所有者/版本归属明确记未知。一次检测不能保证所有人格和任务；过滤条件属于Provider。
5. 组件磁盘更新/回滚按隔离宿主重启验证。有条件HMR存在，但不承诺无重启代码升级。
6. Evidence、Critique、Gateway、评测仍为Core内部可选模块；不宣称八包全部独立。宿主、必要配置、Core和磁盘仍为共享故障点。
7. 迁移为读稳定文件复制，不是生产运行中事务快照；正式部署仍需完整Profile备份、兼容复核和单独授权。没有迁移任何旧内存执行令牌。
8. 本轮不是统计性模型质量评测；4次真实调用只证明这些样本的实际接口路径，无准确率或普遍兼容保证。

最终构建的源提交、各包哈希和实际运行结果以发行 BUILD.json 及对应 release-artifacts 文件为准；不以旧版审计报告替代本轮测试。

生产最终只读核查：安装的51文件与任务开始时一致，四个配置文件哈希一致；版本仍为3.3.0-beta.3.core.1 / d9877d9，3080未认证请求仍401。见production-integrity.json。
