> 历史记录：本文件描述 alpha.2；单入口方案已由 [MAGI34_SINGLE_ENTRY_REPORT.md](MAGI34_SINGLE_ENTRY_REPORT.md) 替代。

# MAGI UI/UX 更新与回滚方案

更新版本：3.4.0-alpha.2；当前生产回滚基线：3.4.0-alpha.1 / 7fa7190。另保留原 3.3 稳定归档及数据。本版尚未安装到生产，必须取得后续单独部署授权。

## 发行内容和检查

六个独立 tgz（Core、UI、Agent Bridge、Synthesis、Code Review、Suite）、BUILD.json、现有隔离 install.mjs/migrate.mjs，以及本轮报告。只改变 UI、元数据和版本注册；数据格式、Core API v1 和 3.4.x 兼容线不变。

先检查 BUILD.json 中的 sourceDirty=false、host=0.2.1-rc.3、coreApi=1，以及每个包的 SHA256。使用本轮独立离线归档，不用生产 node_modules 运行包构建或全局更新 DSH。`install.mjs` 继续拒绝生产 Profile，只用于隔离演练，不绕开它的限制部署。

生产 Profile 使用固定 pnpm 10.32.1、混合依赖链接以及六项本地文件 override。不能直接执行不受约束的全量 install/update，以免重排其他插件。正式授权后按上一轮验证过的定向安装流程，在当前 Profile 完整副本中先演练，再在无运行中任务、待批请求或投票的窗口正常重启。

## 正式安装步骤（本轮未执行）

1. 以授权窗口当时的最新配置为准，备份完整 Profile、node_modules 原始符号链接、清单、锁文件、工作区 override、Cordis patch、启动参数、账本、vote-recovery、人格、路由及最新审批消费审计；凭据仅入私有备份。逐文件哈希和恢复演练一致后继续。
2. 将校验过的 alpha.2 归档复制到持久的 DSH 包缓存目录；单独保存 alpha.1 原归档及其哈希。保留旧 3.3 包、数据及归档，不删除任何包来减少卡片数量。
3. 在完整副本中定向更新 MAGI 六个依赖和六项 workspace override；保持原有其他 dependencies、bundle 顺序及包链接不变。只选择 Suite 作为组合 Bundle，各组件不再额外选为顶层 Bundle。保留用户已经显式设置的组件 disabled 值，不擅自重新开启。
4. magi-core config 继续指向原 dataDir/ledgerDir/personasDir；不重新导出 effective routes 覆盖原始配置，不迁移或清空数据。不改 Policy、模型、人格、Gateway、DSH Auto review 或 preset。
5. 副本通过验收后，正常停止实际 Web，以同样的定向过程安装；正常使用原启动器恢复 3080。包代码更新通过重启生效。本轮不宣称无重启热升级。
6. 验证后端和前端版本、六个包/服务身份、一个设置入口、三语元数据、实际组件状态和原数据/策略；对比其他插件文件/链接应为零变化。用户浏览器强制刷新。除非用户另行需要，不额外调用付费模型。

用户日常管理：DSH 插件 → **MAGI** → 原生组件列表。Core 基础功能必需；可独立关闭 Synthesis、Agent Bridge、Code Review、UI。需要完整停止组合时关闭主 MAGI；如果此前还启用了独立 Core/UI 等入口，应分别关闭这些独立选择。不要把外层组件卡片关闭当作关闭 Suite 内组件。

## 回滚

停止当前宿主前先确认没有活动任务。恢复 alpha.1 的 MAGI 归档、清单、工作区 override、锁文件和原 Cordis patch；可用完整模块快照恢复并核对其他插件哈希，然后用原启动器启动。保留升级后新增的账本、恢复记录、人格、模型设置和审批消费审计，不把升级前旧数据覆盖回去。

本轮没有数据格式变化，因此不需要逆向数据迁移。alpha.1 回滚会恢复其旧名称和状态解释缺口，但不丢失业务历史。若回滚到 3.3，仍应遵守既有 MAGI34_DEPLOYMENT.md 的新策略字段兼容与审计消费保护要求，不能直接覆盖最新审批审计。

独立 Code Review 更新及回滚已在隔离真实宿主演练，Core 路径/inode/哈希不变。完全卸载一个被 Suite 依赖的包与停用某个组件不是同一操作；优先使用原生行开关。移除独立依赖入口后由 Suite 保留传递依赖属于正常行为。
