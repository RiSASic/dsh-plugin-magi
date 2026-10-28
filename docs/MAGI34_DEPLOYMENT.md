> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# MAGI 3.4 升级与回滚

状态：3.4.0-alpha.1 已完成隔离演练，**未部署生产**。稳定回滚基线为 3.3.0-beta.3.core.1 / d9877d9378bef00ecfa86f82e0471ee957c4f564。正式部署须单独授权；此文不构成部署操作。

## 发行物与先决条件

`dist/magi34/` 包含 Core、UI、Agent Bridge、Synthesis、Code Review、Suite 六个独立 tgz、BUILD.json、install.mjs、migrate.mjs。源提交及归档 SHA 在 BUILD.json。要求 Node >=22.12、DSH 0.2.1-rc.3、Cordis 4.0.5、Core API v1；本组合仅验证 3.4.x 兼容线。源目录的 node_modules 不可指向旧版宿主进行验证，不运行全局 install/update。

```bash
node tools/build-components.mjs --output dist/magi34
node tools/check-components.mjs dist/magi34 --require-clean
```

可单独构建：`node tools/build-components.mjs --component synthesis --output dist/synthesis`。保持源树已提交；脏树构建会在 BUILD.json 明示 sourceDirty。

## 隔离安装

使用一个已有、全新的隔离 DSH Profile，先由 DSH initProfile/现有测试脚本初始化 base + web-app。不要把生产 Profile 当作隔离目标。

```bash
node dist/magi34/install.mjs "$ISOLATED_PROFILE_DIR" "$ARCHIVE_DIR" "$DSH_CLI_JS"
```

安装器验证归档哈希，通过隔离 Profile 的 pnpm-workspace.yaml 精确映射本地包，然后运行 DSH 原生 plugin add Suite。默认生产 Web Profile 被拒绝。已有非本工具管理的 overrides 时，安装器拒绝悄悄覆盖，需显式合并。安装失败仅能恢复已备份的清单/工作区文件；完整回滚仍依赖整个隔离 Profile 的快照。

单独安装 Core 可使用 `dsh plugin --profile <隔离名称> add <core.tgz> --offline --ignore-scripts --save-exact`，只读工具/模型设置由宿主提供。Suite 安装后不要再重复添加相同组件的 bundle；独立更新只替换对应依赖及本地 override。

## 旧版本数据迁移与演练

1. 记录旧 Profile 的 package.json、锁文件、pnpm-workspace.yaml、cordis.yml/patch、启动命令、DSH/Node 版本及旧插件归档哈希。正式升级前必须有完整受限权限备份；凭据只进私有备份，不进仓库、报告或发行物。
2. 核对旧 magi 条目的全部原始 config，尤其 ledgerDir、dataDir、personasDir、输出上限、默认模型和 UI 初值。迁移到 magi-core 条目时逐项保留；不能用 Suite 的默认相对账本路径替换原绝对账本位置。
3. 把 settings 数据目录、账本和 vote-recovery 目录复制到新的私有演练目录。外部人格目录若配置也单独备份。工具拒绝已有目标、链接和生产写入位置；源在复制期间变化会报 SOURCE_CHANGED，不冒充事务快照。

```bash
node dist/magi34/migrate.mjs "$OLD_SETTINGS_DIR" "$OLD_LEDGER_DIR" "$NEW_PRIVATE_COPY"
```

4. 隔离 Profile 的 magi-core config 指向副本 dataDir/ledgerDir，首次先用 stub；用源码脚本设置 MAGI_SEED_DATA 指向上述副本，运行 test-components-runtime.mjs。迁移演练禁用截图，避免复制私人历史到公开测试附件。
5. 对比人格哈希、模型路由、旧票与审批策略。自动审议配置属于旧 policy 的增量字段；未写入该字段的旧文件不被强制重写，旧 reviewPlans=true 在 Bridge 装载时映射为 rules。
6. Suite patch 禁用旧 id=magi，启用新的组件条目。检查一次只存在一个 Core/配置权威；不得让旧单包和新 Core 同时运行并写同一账本。

本轮已对实际生产32个文件、1,211,952字节作读稳定复制；原文件未改写。副本经历真实隔离宿主的组件启停、包更新/回滚及历史读取。完整正式 Profile/启动参数备份仍须在获得部署授权后的窗口建立和核对。

## 配置与权限

* 统一 MAGI 设置 → 模型：选路由后主动运行单元检测。检测每次最多一个请求、1024输出 Token/30秒；高推理模型可能受此预算限制。通过是单个中性样本，不是所有任务的保证；未测试不禁止使用。
* 自动化：打开 Agent 联动，重要方案选择建议/按规则自动/强制；默认范围 research、architecture。需要强制的工具显式登记名称，0–2 次/任务上限，检查最近触发或跳过原因。强制模式只覆盖宿主可执行关口，不能撤回已流式显示的正文。
* Gateway 与 DSH Auto review 保持各自现有设置。审议从不授权执行，不自动修改 preset、审批、白名单或强制 Gateway。
* 暂时不用增强组件可在 DSH 原生插件/Loader 管理中禁用对应条目。强制 Bridge 停用会阻断相应动作，不应通过关闭策略来掩盖组件错误。

外部人格文件直接编辑后，应重新检测并重载 Bridge，确保已有审议缓存失效；宿主没有通用文件配置版本事件，本轮缓存主要绑定保存配置/场景 revision。显式无效的证据包仍会阻断该请求，不能静默丢掉用户指定证据。

## 独立更新与回滚

在隔离 Profile 中备份清单、锁文件、工作区 override 和数据；把目标组件 override 指向经哈希验证的新 tgz，只对该组件执行 `pnpm add <archive> --offline --ignore-scripts --save-exact`，不改变 Core 包条目。按宿主要求重启隔离实例，检查实际组件版本、native vote、历史及失败范围。不要认为 pnpm 已写入磁盘就等于运行中的 ESM 代码已替换。

已实测 Code Review 更新，以及 Synthesis 更新后单独回滚；Core 安装路径/inode/哈希不变。恢复 Synthesis 的旧归档及 override 后，既有报告与业务历史继续存在。更新失败或不兼容时停用该增强并保留数据；不要删报告/Findings 来解决版本问题。

整体回滚时禁用 Suite/组件条目，恢复旧插件归档、Profile 清单/锁/配置及原路径；按备份保留历史和策略。优先恢复完整升级前副本，不把新生成的数据无审核覆盖到旧格式目录。旧内存中的待批请求、单次执行令牌、冻结重试快照不跨重启继承，重新取得用户审批；已保存记录仍可查询。仅在单独授权窗口内重启生产宿主。

## 整体3.3回滚实测与审计保护

另有真实隔离试验安装原稳定归档（gitHead=d9877d9），禁用全部3.4组件，移除仅3.4支持的policy.automation字段，并保留最新审批/消费审计。原历史列表逐项一致，3.3原生投票再次完成；见C2-legacy-rollback/legacy-rollback.json。

回滚不能用升级前旧audit覆盖之后新增的审批/预授权消费记录，否则可能复活已消费授权。应保留最新审计并核对旧版可读性；无法核对时停止自动执行、重新取得用户授权。旧3.3的严格策略校验不接受automation字段，必须恢复兼容策略文档，不能直接交给旧校验器。回滚也会恢复3.3原有提示词联动能力，不再拥有3.4的Bridge保障。
