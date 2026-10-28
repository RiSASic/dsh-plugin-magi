# MAGI 3.4.0-alpha.3：单一插件入口

用户要求插件列表仅保留 MAGI，详情只保留功能组件。此前将五个组件都声明为 dsh.bundle，并把旧单包继续登记在当前 Profile，是列表重复的实际原因。此前“宿主不能折叠”的判断只解释现象，未解决包声明设计问题。

本版只有 Suite 声明 dsh.bundle；Core、UI、Agent Bridge、Synthesis、Code Review 是普通 Cordis 组件包，仍可独立打包、更新、回滚和通过 Loader 装载。DSH 官方列表跳过未选作 Bundle 的普通依赖，因此即使五个包仍直接安装，也不会生成额外插件卡片。没有修改宿主或通过 CSS/DOM 隐藏条目。

旧 dsh-plugin-magi 从当前依赖和 Bundle 清单撤出，旧归档、完整安装快照和用户数据保留供回滚。Suite 作为纯组合包，不再把自己额外登记为功能组件。详情只有五个实际功能组件，原生开关和运行状态只有一份；删除前版的浏览器扩展、轮询、重复状态表、装载说明、外层入口说明。组件描述仅解释功能。

核心投票、模型适配、Agent Bridge 和权限/费用实现不变，仅版本注册与包声明更新。人格、模型、历史、账本、Policy、审批消费记录不迁移、不清空。MAGI 设置仍一个入口、五页签。

验证入口：node --test test/*.test.mjs；node tools/build-components.mjs --output dist/magi34-single；node tools/check-components.mjs dist/magi34-single；node tools/test-single-entry-runtime.mjs dist/magi34-single。真实隔离 DSH 0.2.1-rc.3 和 Chromium 验证唯一卡片、五个组件、无额外说明、原生启停、Core+UI 独立装载、增强包更新/回滚、三语及历史/设置保留。模型使用 stub，未进行付费调用。截图与 JSON 在 release-artifacts/magi34-single。

新组件独立安装后需通过原生 Cordis 条目/其 cordis.patch.yml 装载，不再额外创建顶层 Bundle；日常启停全部在 MAGI 详情完成。磁盘更新仍按宿主要求重启。正式安装已获用户本轮授权，部署前备份当前 alpha.2，先在副本演练。回滚恢复旧清单、override、锁文件、模块和 Cordis patch，保留新增业务数据与最新审批消费审计，不覆盖旧数据快照。

本轮单元回归 332 项通过（329 项原核心/可靠性测试保留；已删除的状态表投影测试改为3项清单归一化测试），隔离真实浏览器9项场景通过。实际安装后的唯一入口、原生五组件、数据保护及备份结果另记部署报告。
