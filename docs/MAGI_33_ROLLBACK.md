# 3.3回滚到本机3.1

必须先验证升级前归档可读、版本正确、所有备份条目SHA256与隔离还原一致。无法验证时不升级。

1. 停止本次部署的目标Web Host，保留当前完整MAGI数据到新的受限目录，避免丢失试用后成果。
2. 使用正式安装器重新安装备份中的3.1.0-alpha.1归档：

```sh
node "$DSH_CLI" plugin --profile web add "$MAGI_31_BACKUP_ARCHIVE" --ignore-scripts --offline --save-exact
```

3. 恢复升级前加载配置和MAGI配置/人格/Policy；偏好文档特别按MAGI_33_MIGRATION.md处理。原来不存在的preferences31应移入“升级后”备份，避免旧版严格schema读取新deliberator字段。不要只回退revision或覆盖一个Prompt而破坏哈希。
4. v32/v33的新审计附件可保留归档，旧版不读取；恢复原账本时先保存试用后账本。不得rm整个数据目录或用Git reset替代数据恢复。
5. 按原Node、环境、目录、Web地址重启，确认实际加载3.1、只有一个MAGI，原模型/人格/历史和审批策略恢复，Web可访问。

备份目录包括机器可读清单、文件SHA、旧归档、加载配置、数据和恢复检查记录。含凭据或私人数据的备份权限为目录700/文件600，不放入Git或发布包。最终报告给出本机对应的确切目录和回滚命令。
