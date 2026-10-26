# MAGI 3.3 UI/UX 回滚

本次升级前已安装版本也是 `3.3.0-beta.2`；以归档 SHA256 区分旧实现与收尾实现，不能只看版本字符串。备份根目录：`$HOME/.dsh/backups/magi33-ui-20261026-2320`。旧包为 `old-package/dsh-plugin-magi-3.3.0-beta.2.tgz`。`backup.json` 记录每份快照、安装包校验值及恢复演练结果。

1. 先另外保存试用后的 `.magi` 与账本，不删除新历史。
2. 核实 Web PID，正常停止目标 Web（SIGTERM，不强杀）。
3. 使用官方安装器恢复备份包：

```bash
ROOT="$HOME/.dsh/backups/magi33-ui-20261026-2320"
dsh plugin --profile web add "$ROOT/old-package/dsh-plugin-magi-3.3.0-beta.2.tgz" \
  --ignore-scripts --offline --save-exact
```

4. 如遇已知离线 peer 重建问题，按部署文档完成锁文件登记及原链接恢复，不手工覆盖安装源码。
5. UI 回滚通常无需恢复数据；此版本仅新增可选外观与标题字段。只有需要撤销设置变化时，从 `profile-magi/` 恢复 MAGI 数据、从 `ledger/` 恢复账本，并保留试用后的副本。恢复前用 manifest 逐文件核对，切勿删除整个目录。
6. 用原 Node、原 cwd、`dsh web --no-open` 和原运行环境重启。确认三路模型、人格、五场景、历史、Gateway/Policy 与白名单恢复。

备份工具实际执行逐文件安装包比对及临时目录恢复，不仅检查目录存在。安装助手如在目标 Web 停止后发生安装失败，会尝试用已验证旧 tgz 自动恢复并重新启动；失败日志留在受限维护目录。

## 本机账本路径

本次另存 `cordis-before-ledger-pin.yml`，并在 `ledger-path-fix.json` 记录唯一追加的 `magi.config.ledgerDir`。回滚 UI 建议保留此路径固定，旧版也支持；恢复原 patch 会重新采用相对路径，在 Profile cwd 下可能再次看不到 `$HOME/.magi` 的原历史，但历史文件本身仍存在。

备份演练实际验证旧安装包 120 个文件、数据/配置 22 个文件。回滚方法未通过中断实际试用做整机降级演练；标准旧包安装与数据恢复已在隔离环境/临时目录验证。
