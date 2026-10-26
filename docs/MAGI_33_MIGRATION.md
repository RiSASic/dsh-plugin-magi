# MAGI 3.3.0-beta.2 迁移

## 数据结构

- `settings.json`、`preferences32.json`、`v3/profiles.json`、`v3/policy.json`、人格文件、账本和 Evidence/Finding/综合报告结构不变。
- `preferences31.json` 追加 `appearance`（`mode`、`terminalFont`、`fontSize`、`crtEffects`）。旧文件缺失时在首次启动原子补默认值并递增一次 revision；再次启动幂等。
- 新表决记录追加只读元数据：`caseTitle`、`caseTitleSource`、`caseTitleVersion`、`caseTitle` 同时进入轻量索引。
- 旧历史没有 `caseTitle` 时界面回退 `CODE : 0009`，不补写、不改写旧记录，也不据此重新调用模型。
- 无 schemaVersion 升级；旧版读取新版 preferences 仍需按原回退文档处理。

## 界面/设置

- 原单分区 `MAGI 设置` 的十组横向标签先被错误迁移为五个 DSH 原生分区；修复后只注册一个 `MAGI 设置` 入口，右侧用五个内部标签切换：常用、模型、人格、自动化、外观。
- 评测、Mock、原始诊断、Schema/Hash 和调试导出从普通设置移除，但 API/CLI/底层服务保留。
- 自动保存按域使用各自 revision，不引入第二套 localStorage 配置。

## 字体

- 包新增 `assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2`、`assets/fonts/OFL.txt`、`THIRD_PARTY_NOTICES.md`。
- `FC明朝体-H.ttf` 不迁移、不打包。
- 字体端点 `/magi/api/font` 仍受宿主认证；仅端末根容器使用该字体。

## 回退

回退到 3.3.0-beta.1 或更旧版本时，先保留升级后的 `preferences31.json` 与账本副本；旧版严格 schema 可能不认识 `appearance`，不能直接用旧版覆盖读取新文件而不做隔离。旧版会忽略 `caseTitle` 元数据。

本机已有 beta.2 的收尾更新不新增数据迁移；保留所有配置值和账本。`local-fc` 保持兼容枚举，但不再仅凭字体检测启用无已知使用许可的字体；显示回退 OFL 默认。

## 本机历史目录兼容修正

原有账本 10 条位于 `$HOME/.magi`，本机进程从 Profile 目录启动时，相对 `.magi` 会读到空位置。部署时只追加 MAGI 的正式 Cordis `ledgerDir` override 指向原目录；不搬运、不重写账本，重启后 10 条历史恢复可见。保存了原 patch 及该单字段差异记录。此修正兼容旧版，可在回滚 UI 时保留。
