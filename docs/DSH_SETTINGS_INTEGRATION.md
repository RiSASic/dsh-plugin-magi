> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 当前界面：3.3 UI/UX 收尾

当前通过正式 `settings.section` 只注册一个同级分区：**MAGI 设置**。进入该分区后，页面顶部提供“常用 / 模型 / 人格 / 自动化 / 外观”五个内部标签；标签只切换右侧内容，不改左侧 DSH 导航。原横向十标签及五个独立分区注册均已移除。全程复用 DSH 设置外壳、导航、主题和字体。

开关/选择自动保存，文本防抖并在失焦/关闭提交；各权威存储保留自己的 revision CAS 与原子保存。分区加载等待上一分区的保存完成，其他浏览器冲突提示重载。大提示词在关闭设置时避开 keepalive 配额；未提交时关闭浏览器请求原生确认。真实 DSH 隔离及本机 Web 均已通过浏览器验证，详见 `MAGI_33_TEST_REPORT.md`。评测/诊断仅保留底层 API/CLI 与显式开发入口。

本轮没有修改 DSH 宿主或其他插件；原生审批和安全设置接口继续有效。下文保留各阶段的历史集成记录，早期 UI 分组/本地化边界不代表当前界面。

---

# MAGI 3.1 原生设置集成

本次在插件 Client 半部注册 `settings.section`，由 DSH 的 `sidebar.settings` 外壳显示同级导航“MAGI 设置”。MAGI 不创建第二个设置弹窗，不嵌入 iframe，不修改宿主文件，也不通过 DOM 观察器插入导航。

## 已核实的正式契约

本机测试依赖为 DSH `0.2.1-rc.3`。核查包内 `dsh-client-ui-settings/lib/types/client/contract/slots.d.ts` 和 `dsh-client-ui-settings-general/lib/client.js`：

```js
ctx.slots.inject('settings.section', () =>
  ctx.slots.register({
    name: 'settings.section',
    id: 'magi-settings',
    order: 100,
    label: () => t('settings.title'),
  }, MagiSettingsShell)
)
```

`settings.section` 是 root scope 的 list slot；`id` 驱动导航筛选，`label` 是字符串或返回字符串的函数。页面从宿主只收到 `close()`；数据由 MAGI 的宿主认证 API 提供。`slots.inject` 的注册和释放纳入 `ctx.effect`，停用 Client 上下文会释放该分区。缺少 slot 时等待声明，不绕过宿主扩展机制。

公开任意跳转到 settings section 的服务未在该版本发现；`openSection` 仅属于 onboarding owner props。主面板因此省略可选的“配置”图标，用户从 DSH 自带设置入口进入。

官方资料：[ui-settings](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-settings/README.md)、[ui-settings-general](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-settings-general/README.md)、[ui-sidebar](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-sidebar/README.md)。远程 master 仅供设计参考，实施以本机对应版本的类型和实现为准。

## 页面与视觉

页面内部五标签为常用、模型、人格、自动化、外观。模型和场景编辑采用单元切换与全宽文本框；评测、Mock、原始诊断、Schema/Hash 不进入普通设置。五个业务页面复用原有自动保存、revision、冲突、权限校验、Prompt 编辑和数据接口。

模型页提供显式“测试连接（调用模型）”按钮，测试当前已保存的单元路由；不会在打开页面时自动调用。真实连接可能产生模型费用，Stub 返回明确标注离线，不冒充真实模型测试。宿主拒绝、超时和调用错误原样显示。

原生设置根节点为 `.magi-native-settings`，不使用终端 `.magi-panel` 根节点；字号、字体、背景、文本、边框、焦点均跟随 `--dsw-*` 主题 token。普通表单控件保留键盘语义，状态使用 `role=status`，错误使用 `role=alert`，分组按钮使用 `aria-pressed`；窄屏由宿主设置内容区滚动并允许按钮换行。

MAGI 主页面保留 EVA/NERV 审议界面、审议记录、待决/审计、本次场景与可选证据包 ID。主页面不再显示人格库、Agent 联动或单元配置导航。审议结果新增 `<details>`“证据与来源”，逐条展示 Claim ID、核验状态、来源定位、引用片段和局限；来源文本通过 React 文本节点渲染，链接只允许 HTTP/HTTPS。

## 配置路径与一致性

- `/magi/api/settings`：3.1 基础、证据、评测默认值及语言预留策略；PUT 提交完整 settings 和读取时的 revision。
- `/magi/api/config`、`/personas`：现有 SettingsStore 的三单元路由与核心人格。
- `/magi/api/v3?resource=profiles`：场景发布版本、草稿、默认和继承规则。
- `/magi/api/v3?resource=policy`：Agent 审议和网关权限策略。
- `/magi/api/evaluations`：运行列表、显式启动、取消和报告导出。
- `/magi/api/evidence?id=...`：已冻结证据包只读查看及导出。

原生设置页复用这些服务，不创建 localStorage 中的第二套配置。各服务 revision 独立，过期保存由服务端拒绝；客户端显示失败并保留当前编辑内容，用户可明确重新载入最新配置。刷新或重新进入设置会重新读取宿主状态。无权限、失去写入能力及跨站写入均以宿主判定为准，客户端禁用按钮仅改善反馈，不作为授权边界。

证据设置只显示当前实际支持的严格引用、拒绝敏感资料和显式提交范围，不提供尚未实现的抓取器或脱敏策略。

## 费用与业务预算

费用诊断页提供业务日/月次数、Token预留与货币上限，空白为不设限。业务与连接测试的每次stream（含重试）在调用前串行原子预留，三路并发不能越过调用次数额度；统计保存到business-usage.json，重启不重置。UTC日期/月边界明确显示，未知usage保留预留额，Provider实际usage高于预留时向上补计。Token预留按发送数据UTF-8字节的保守倍数估算，并非Provider精确tokenizer，不能保证未知Provider的隐藏封装开销绝不超出预留。没有可信价格时不显示0费用；设置任何日/月货币上限会拒绝业务模型调用。评测仍走独立EvalRunner预算。

## 评测界面

默认 Mock，不会自动发起真实模型调用。Live 需要显式选择并勾选确认；费用未知时服务端拒绝依赖费用预算的真实运行。支持五种当前协议、重复、调用/Token/费用/并发/超时预算、取消及 JSON/CSV/Markdown 导出。失败率未知时显示“未知”，不会绘制为 0。

## 语言准备与范围

新增 `locale/zh-CN.json`、`locale/en.json`、`locale/ja.json` 三组对齐的 key。3.1 新增设置和证据/评测文案提供中英日资源；原有 3.0 模型、场景与策略文案迁入 `legacy.*` key，其中部分英语/日语仍回退中文。完整旧主界面本地化属于阶段 F 后续任务，不能声称本轮已经完成全量多语言。

UI 默认从 DSH `ctx.locale.getSnapshot().active` 读取，语言切换订阅归属当前组件；基础组可保存独立的 `language.ui` 覆盖（inherit / zh-CN / en / ja），保存成功或重新读取后生效。Prompt、用户输入与历史证据均原样保留，`language.prompt=profile` 与 `language.output=input` 分开管理。

## 可重复验证

```bash
node --check lib/client.js
node --test test/settings-client31.test.mjs
npm run test:web
```

五个 Client 契约测试覆盖注册/上下文清理、证据文本与不安全定位链接、语言资源 key 对齐、显式连接测试的离线标识及宿主拒绝反馈。它们不能代替真实宿主浏览器验证；实际 Web 烟雾、截图、版本与尚未验证项目以 `docs/TEST_REPORT.md` 为准。

浏览器选择器：设置分区 `.magi-native-settings`；模型组 `.magi-setting-card` 每次一个，按钮 MELCHIOR/BALTHASAR/CASPER 切换；人格编辑框 `.magi-setting-card textarea`；证据区域 `.magi-evidence`；宿主设置窗口 `[data-shortcut-modal=settings]`。关闭设置使用宿主关闭按钮或 Escape。

## 3.2.0-alpha.2 审议协议设置

在原有 settings.section / magi-settings 分区中增补 enabled 总开关、默认协议、逐场景 inherit/on/off（兼容旧协议覆盖）、关键证据检查、触发类型、轮次、调用/Token/费用/超时预算及详细轨迹保存。使用原生主题、字体、导航和正常滚动，不注入宿主DOM或新增弹窗。

后端仍为 Settings32 + DocumentStore：preferences32.json，schemaVersion=1，revision CAS、校验、原子保存；HTTP保持认证、严格同源和 ctx.settings.writable 校验。没有 Agent 写设置工具。旧文件只补缺失字段且总开关关闭；首次迁移原子保存并递增revision，不改路由/人格/政策。保存后新任务立即生效；前端紧凑状态定期刷新，后端任务开始时读取权威配置，不依赖前端轮询是否完成。

主页面总开关关闭时禁用质询选项。服务端也强制独立模式，不能通过构造HTTP/工具协议参数绕过。场景覆盖只影响自动选择，开启总开关后仍可明确选单次协议。业务页保留状态、协议和实际执行轨迹；未触发质询仅一句说明。

隔离Web验证包含浏览器勾选/保存、场景code关闭、重启后控件恢复、深浅主题、640px窄屏、停用卸载、重新启用、原生审批与重放拒绝。截图见 release-artifacts/alpha2-final/cross-settings-{dark,light,narrow,restarted}.png 和 cross-skipped.png。每个Host独占自己的数据目录；本轮未验证多Host同时写同一目录。
