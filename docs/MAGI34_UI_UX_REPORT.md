> 历史记录：本文件描述 alpha.2；单入口方案已由 [MAGI34_SINGLE_ENTRY_REPORT.md](MAGI34_SINGLE_ENTRY_REPORT.md) 替代。

# MAGI 3.4.0-alpha.2 插件管理 UI/UX 修复报告

本轮仅修改插件展示元数据、UI、构建资源和验收工具。独立工作树为 `magi34-ui-workspace`，分支 `magi34-ui-metadata`；发行源码提交及归档哈希见交付目录 BUILD.json。生产仍为 3.4.0-alpha.1，本轮没有停止、重启、替换生产插件或改变用户配置。

## 十个问题的核查结论

1. **为什么显示 dsh-plugin-magi-suite？** DSH 0.2.1-rc.3 的 `dsh-app-boot/readPluginMeta()` 优先读取导出的 `./locale/en.json` 及同目录其他语言文件中的 `meta.title/description`。缺失时标题回退到 manifest.name。Suite 原本既没有这类资源，也没有 locale 导出，因此显示 npm 包名。单写 package.json 的 `meta.title` 不会替代这套接口。
2. **为什么是英文占位说明？** 六个组件 manifest.description 写的是 `MAGI … Cordis component`，大部分组件没有 locale 元数据。UI 包虽复制了旧语言文件，却也继承了旧品牌名称；不是宿主自动生成了正确说明。
3. **为什么外层多个 MAGI？** 生产 Profile 把六个 3.4 包和旧 3.3 包都列为直接 dependencies，各自都有 `dsh.bundle.patch`。PluginManager.listBundles() 按这些依赖列出卡片；仅 Suite 被 profile.bundles 选中，不会自动把其他卡片当依赖折叠。
4. **两个同名条目是什么？** 是旧单包和新 UI 包，详见下表；不是两份运行中的 Core，也不是设置重复注册。
5. **为什么内层运行、外层关闭？** 外层 enabled 来自 profile.bundles 选择，表示是否独立装载该包的 patch。Suite 自己的 patch 已声明 magi-core 等行；其运行状态来自 Loader 的 enabled 与 fiberPhase。独立入口关闭不等于 Suite 中的那一行停止。
6. **能否原生单入口？** 当前宿主没有把多个直接依赖 Bundle 隐藏/分组到某个第三方主插件的展示 API。保留现有依赖而不改宿主、删包或用全局 CSS 隐藏时，不能让原生列表只剩一张 MAGI 卡片。本版把主条目明确为 MAGI、各组件改为功能名称，并在卡片说明开头标明独立入口语义，详情显示实时状态。
7. **哪些可以独立管理？** Core 必需；UI、Bridge、Synthesis、Code Review 可在 Suite 的原生组件开关中单独启停。独立使用 Core + UI 也通过验证。增强包可分别更新/回滚；Code Review 的真实离线包更新及回滚未重装 Core。Suite 是组合入口，本身的“组合管理”标记不是 Core 的替代品。
8. **状态是否真实？** 新说明通过官方 `remote.pluginManager.listBundles/listPlugins` 的 `{ok,value}` 结果读取状态，以声明的 entryId 关联实际 enabled/fiberPhase，区分运行、独立启用、等待、失败、停止及重复实例。读取失败清空旧事实并显示不可确认，不把缓存当成成功。页面挂载时读取、每两秒更新，也可手动刷新；只有 enabled 且 active 才认定运行。
9. **架构和数据是否兼容？** 保持原六包、Core API v1、服务注入、单一设置权威与共享数据目录；没有数据迁移或删除。Core、模型适配、Agent Bridge、计票、质询和费用实现没有改变。版本注册字符串随发行版本更新。归档级实现对比见 scope-audit.json。
10. **真实浏览器效果？** 中文主条目 MAGI、副标题“三贤人多模型审议与 Agent 决策辅助系统”；三语功能说明和绿色品牌图标；Suite 原生详情列出实际运行状态与独立入口状态，下面保留宿主原生组件开关；MAGI 设置仍一个入口、五个页签。完整截图及机器证据随验证附件交付，不使用 DOM/CSS 隐藏原生条目。

## 两个同名条目的实际身份

本轮使用已授权的本机浏览器进行只读核查：没有点击生产开关、安装、卸载或修改宿主。当前生产浏览器为英语时，两者同样显示 `MAGI (Three Magi)`；中文元数据均为“MAGI 三贤人”。

|条目|npm package / version|声明的 Bundle 行 ID|注册来源|实际状态|
|---|---|---|---|---|
|旧版回滚单包|dsh-plugin-magi / 3.3.0-beta.3.core.1|magi|旧包 cordis.patch.yml，源码 d9877d9|独立 Bundle 未选中；Suite overlay 禁用旧 magi，不运行旧 Core|
|新 UI|dsh-plugin-magi-ui / 3.4.0-alpha.1|magi-ui|Suite cordis.patch.yml insert；包源码 7fa7190|独立 Bundle 未选中，但 include:magi-ui 已随 Suite active|

六个实际生产行是 include:magi-core、include:magi-agent-bridge、include:magi-synthesis、include:magi-code-review、include:magi-ui、include:magi-suite。原生详情显示全部开启并运行；外层仅 Suite 开启。旧包、旧数据与稳定回滚归档均保留。

## 元数据、语言和图标

所有组件导出三语 locale JSON 的 meta，同时 manifest.description 提供中文可读回退。技术包名不变；宿主详情继续以 code 显示 npm 名称，组件行显示稳定技术 ID。主条目为 MAGI；功能名称是三贤人核心、Agent 联动、第四综合器、代码审查、MAGI 界面和组合管理。说明分别解释实际功能与权限边界。

Suite 自己也占用一个 Loader 行，宿主对同一 npm 模块的卡片和行共用同一套元数据，因此原生列表的 magi-suite 行仍显示 MAGI；新增的详情状态说明把它明确标为“组合管理”，并说明它负责装载、依赖、版本兼容和统一安装。没有为了换行标题新增第七个组件或绕过宿主模块身份。

使用原有 `icon.svg` 品牌资源，补上所有 manifest.icon；宿主据此返回隔离的 SVG data URL，不再使用默认蓝色节点。各组件复用同一品牌图标，靠功能名和 ID 区分。现有字体、OFL 与 THIRD_PARTY_NOTICES 未改变。

DSH 官方支持三语插件元数据；本版 MAGI 的说明、状态、详细 UI 与设置均支持 zh/en/ja。DSH 原生 Plugin Manager 自身只提供 en/zh；选择 ja 时，MAGI 文本为日文，宿主的 Plugins / Components / Running 等文字按其官方 fallback 为英文。本轮没有修改其他插件或注入宿主命名空间翻译。端末仍固定日语。

## 管理方式及限制

日常打开 DSH 插件 → MAGI，在其原生组件列表切换可选组件。其他组件卡片是独立装载入口；使用 Suite 时保持关闭即可。详情解释区只读，不建立第二套启停开关或配置权威。MAGI 设置中的组件信息改为去重后的功能名称，并说明它是打开设置时的注册服务快照；实际状态以原生管理页为准。

停用 Synthesis 或 Bridge 不影响基本三票，恢复后实际活动实例各一个。停用 Core 后依赖组件不再 active，等待核心服务；此时依赖 Core 的管理扩展也停止，由宿主原生状态继续展示。关闭 Suite 且没有独立 Bundle 时全部组件停止。若另有 Core/UI 独立入口，关闭 Suite 不会替用户取消这些独立选择。

移除 Code Review 的直接依赖入口后，Suite 的传递依赖仍可保留并运行该组件；这不是卸载失败。要停用功能，应关闭 Suite 内对应行。完全移除包必须先解除所有使用者，不用删包解决重复显示。本轮实际移除/恢复独立入口后未留下重复注册。

原生配置行/Bundle 的启停在隔离 rc.3 Profile 可实时生效；磁盘包更新及回滚本轮均先停止隔离宿主再启动，不保证 ESM 包代码无重启热替换。没有变更 Agent 联动、审批、Gateway、preset 或付费模型策略。
