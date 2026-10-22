# MAGI 3.0 多场景人格

## 已实现与兼容

内置 general（通用）、life（人生）、research（科研）、code（代码/架构）、operations（执行/高风险）五套。23 个静态资料文件原样来自用户 ZIP：三份 `_base`、15 份场景增量、五份 profile.json。ZIP 的 AGENT_TASK.md 与外部任务书逐字节一致。

旧版 `settings.json` version=1 仍由 SettingsStore 读取，逐单元模型与已保存 .md 不被改写。v3 元数据独立存放在 `<dataDir>/v3/`。初始 `compatibilityMode=true`，旧 `magi_vote` 缺省不强行切换人格：保留用户当前三份人格与原路由。界面选择场景或显式传 profileId 才应用场景层；设置全局默认会关闭缺省兼容模式。

场景 system 组合：

1. 当前单元已有自定义文件人格作为核心；如果该单元没有自定义文件，则使用 ZIP 提供的对应核心人格。
2. 本场景对应单元的增量正文，三个单元互不共享私人正文或回答。
3. 中立 critical 规则和当前议题要求。
4. 原公共输出契约与不可变 JSON/stance 解析要求。

“单元配置”保留旧版全局模型/核心人格编辑入口；“人格库”编辑场景增量。公共 contract.md 仍兼容，场景编辑不会产生第二套公共协议。普通不确定性不再自动导致 reject；critical 仍须三票同意才能判定审议通过，绝不自动获得执行权限。

## 选择优先级

本次显式 profileId > 用户在 Web 固定的真实 sessionId > 开启自动匹配且场景自身 autoEnabled=true 后的建议 > 全局默认 general。legacy 兼容模式是旧调用的缺省分支。显式未知场景报错，不悄悄回落。

公开分类规则使用本地文字线索，仅决定咨询视角，不承担安全风险分类：科研/实验/假说/理论/数值/文献 → research；代码/架构/迁移/接口 → code；部署/运维/权限/生产 → operations；人生/职业/家庭/关系 → life。多类别同时命中时使用全局默认并在 selectionReason 说明歧义。分类不修改全局。执行网关强制使用 operations，不接受 Agent 自报 normal 降级。

## 草稿、发布和版本

人格库支持五套选择、复制/新建自定义、分别编辑三份增量、保存草稿、发布、导入导出 JSON、恢复内置模板、历史差异及回退。内置静态文件不被改写；编辑预设发布为用户覆盖版本，恢复创建新版本，旧版本保留。自定义场景可回退历史，没有对应内置模板时不会伪造“默认”。导入仅接受场景数据，不接受文件路径/安全策略。

版本含 schemaVersion=3、revision、updatedAt、source、sha256，清单另有并发 revision。草稿不影响投票；发布后下一票生效。回退以旧内容生成单调递增的新版本。差异界面显示增量正文的增删行，不提供语义化代码合并。

每场景可覆盖单元 route：继承（删除覆盖键）、fixed、default、legacy。默认继承用户已保存的逐单元路由。fixed 使用公开宿主目录核验 Provider/Model；推理选项仅在宿主确认支持时发送。Provider 切换清空旧 Model/effort。手动 ID 仍受后端校验。

## 预览与冻结

预览显示真实完整 system、字数、SHA256，token 为字符启发式估算，明确不是 tokenizer 实测。实际调用 usage 仍来自宿主。每票启动时复制场景版本、三份正文、路由、契约和策略；保存中途不会导致同票混用。结果、SSE、历史增加 profile id/version/hash/selectionReason、policyHash、各单元核心/增量/最终 system 哈希。

自定义核心人格不会自动换成资料包核心；这是保护已有成果的迁移策略。用户可通过原单元配置主动恢复内置，然后新场景使用资料包核心。运行数据不写源码、node_modules。单数据目录只支持一个写入宿主，不提供跨进程并发编辑保证。
