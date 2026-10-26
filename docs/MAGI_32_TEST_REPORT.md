# MAGI 3.2 测试报告

日期：2026-10-26，Asia/Shanghai。候选版本3.2.0-alpha.1，开发分支magi32-deliberation-findings。3.1基线提交05c8e42。交付提交见Git日志与最终中文报告。

## 基线

两个用户路径确认是同一真实工作树；不存在互相复制覆盖。原3.1代码未提交，已先保存受限权限的源码归档、Git bundle、patch及实际Profile的MAGI数据，然后做基线提交。实际已安装插件为3.1.0-alpha.1，本轮未修改安装内容。

旧版完整隔离验证：137/137回归、语言资源、包内容、安装/重装/版本拒绝/合成回退/卸载，以及真实DSH 0.2.1-rc.3 + Chromium浏览器均通过。旧五场景50行/90次Mock单元调用报告保持原文件，不重跑覆盖。

## 新验证

最终完整回归173项：旧137项和新增36项。新增覆盖C无必要质询、事实冲突、价值差异、证据冲突、改票/不改票、伪造依据、失败非真实拒绝、初始票不可覆盖、注入边界、预算、critical、取消/超时、并发隔离及详细轨迹关闭；D定位、重复/移行/重命名候选、生命周期、SARIF正式Schema、代码版本、修复通过/回归失败/条件仍存在、缺检查器、凭据拒绝、取消、High冲突和stale；原生工具守卫、隐藏reasoning丢弃、无关函数不能代替原缺陷证明；迁移、HTTP权限及不完整质询预授权失败关闭。

实际最终结果以 release-artifacts/magi32-verification/regression.log 为准；不把仅有单测称为浏览器验收。

真实DSH隔离Web使用官方dsh-tool-fs与dsh-tool-bash（不是自制文件/命令代理）已执行：MAGI原生设置打开；C/D配置保存；三路人格保存/恢复；深浅主题和窄屏；完整质询轨迹；Finding详情；真实原生read/bash代码采集；登记Node测试通过后verified_fixed；原生单次审批及重放拒绝；停用时设置项卸载/重启配置恢复；浏览器异常0、真实模型调用0。测试Profile的临时策略仅用于合成审批回归，不涉及实际Profile。

截图位于 release-artifacts/magi32-verification/：settings-deliberation32.png、settings-code-review32.png、deliberation-trace32.png、finding-detail32.png、settings-dark.png、settings-light.png、settings-narrow.png、settings-disabled.png。日志保存实际DSH/插件版本。SARIF通过test/schemas中的完整OASIS Schema及Python jsonschema验证。

## 修复核验

合成仓库内sum.mjs的空数组reduce缺少初始值：先生成未验证Finding；原错误条件检查器、旧/新代码变化、当前版本定位、原生node --test空数组与回归断言通过后更新verified_fixed。失败回归保持待验证，原缺陷仍在则still_present，缺检查器或不同函数的修复不能代替原始证据。该结果只验证这条示例链路，不能宣称所有代码缺陷已自动核验。

## 评测、Token与延迟

新增24行C/D对照保存在evals/results32。全部Mock，初始错误和纠错响应是故意脚本化的机制测试；显示纠错不代表真实模型质量改善。真实模型调用0，Provider Token和实际成本未知。预留字节/Token为预算估算，不冒充实测usage。JSON/CSV/Markdown保存已知标签、TP/FP/FN、纠错/不必要改变、去重、修复检查、原始轨迹和局限。首轮3次；完整C最多9次；代码审查3次，加有限Finding复核最多9次总调用。真实Token与时延差值未测，无显著优势结论。

## 未验证和限制

- 没有付费模型实验，未配置可信价格适配器；费用限额无法确认时拒绝调用，不声称成本为0。
- 语义分歧依赖结构化模型报告；共享issueKey不证明事实矛盾。没有通用定理证明或语义正确率裁判。
- 修复内置错误检查只支持简单reduce-empty函数；未知规则/复杂重构保持待验证。测试数量充足与否仍需人工审核。
- native bash必须提供正式参数Schema及ToolRuntime规范value中的exitCode/stdout；不兼容时失败关闭。宿主read行数/大小限制可能低于MAGI设置。
- 任意历史commit审查需另建隔离工作树并检出终点；不自动切换用户工作树。未应用patch不会被冒充为当前代码。
- 文件移动/复杂语义变化保守给人工合并候选；不保证通用跨语言AST身份识别。Finding和证据不自动GC，清理只删除明确选定的审查快照。
- 部分新增文案使用中文资源回退；本轮不扩展E/F。未上传GitHub Code Scanning，也未改私人仓库权限。
- 仅单Host写同一数据目录；未做长时间多设备网络分区或所有旧DSH版本的浏览器矩阵。

## 复现

```sh
MAGI_CHROME="$CHROME_BINARY" npm run verify:isolated
npm run eval:32
npm run security:check
```

验证创建全新临时DSH_HOME、锁定依赖和合成仓库，不读取Provider密钥、不修改实际Profile。Python jsonschema与Chrome需预先可用，不自动安装未知脚本或依赖。迁移与回滚见MAGI_32_MIGRATION.md和MAGI_32_ROLLBACK.md。
