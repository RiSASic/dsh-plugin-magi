# MAGI 3.3 UI/UX 本机部署

仅升级 MAGI，不升级 DSH、其他插件，不推送仓库或创建 Release。

> 2026-10-27 修复轮：用户明确禁止停止/重启当前 DSH Web。本轮只交付源码、最终 tgz 与隔离真实 DSH Web 截图；下面的安装器仅记录为未来维护窗口的安全流程，未在本轮执行。

## 验证候选

```bash
MAGI_DEV_MODULES=/path/to/pinned/node_modules \
MAGI_CHROME=/path/to/chrome \
MAGI_ARTIFACT_DIR=release-artifacts/magi33-ui-final-followup \
node tools/verify-isolated.mjs
```

缓存模式会逐一核对 package.json 中全部开发依赖的精确版本。默认模式在独立临时目录执行 frozen install，避免写入共享宿主依赖。

## 选择性备份

```bash
ROOT="$HOME/.dsh/backups/magi33-ui-20261026-2320"
node tools/magi33-ui-backup.mjs "$ROOT" "$HOME/.dsh/profiles/web" "$HOME/.magi"
```

只复制 MAGI 数据、人格、路由、历史与审批策略、Profile 加载配置/锁文件；从已安装包生成可恢复 tgz 并逐文件验证。执行临时目录恢复演练。记录其他插件文件与链接的指纹；不复制凭据或完整进程环境。目录 700、文件 600。

## 官方安装与重启
## 同版本安装注意

上一轮和本轮包版本同为 `3.3.0-beta.2`，只靠版本字符串无法区分。使用带文件内容哈希的归档文件名安装，避免 pnpm 以 “Already up to date” 跳过替换；至少要在安装后逐文件核对 `lib/client.js` 含唯一 `magi-settings` 注册且不再含五个旧 section id。不要把“版本号相同”当成安装成功。


```bash
MAGI_PNPM_BIN=/path/to/pnpm-10.32.1/bin \
node tools/magi33-ui-install.mjs "$ROOT" "$PWD/dist/dsh-plugin-magi-3.3.0-beta.2.tgz" WEB_PID
MAGI_CHROME=/path/to/chrome node tools/magi33-ui-live-smoke.mjs "$ROOT"
```

安装器只向核实的目标 Web PID 发送 SIGTERM，不强杀；运行环境仅保留在内存后用于原命令重启。安装走 `dsh plugin --profile web add … --ignore-scripts --offline --save-exact`，不复制源码到 node_modules。

特殊 Profile 的离线安装若在已完整解包 MAGI 后因其他依赖重建失败，先逐文件验证包，再通过同一官方安装器的 `--lockfile-only` 完成登记；仅恢复备份中原有 peer 链接，检查所有其他依赖指纹。未完成或有差异即视为失败，恢复旧包。

## 验收

Host/Client beta.2、左侧唯一 `MAGI 设置` 入口、右侧五标签、关闭重开自动保存、三语、端末字体及作用域、窄屏、历史、证据与代码问题可访问。三路模型、人格哈希、策略/白名单与原始账本保持。网页保持可访问：`http://127.0.0.1:3080`。安装结果与私人截图留在维护目录，最终状态见中文交付报告。

## 本机历史状态（上一轮）

上一轮实际安装前后版本字符串均为 beta.2：旧实现 `eaa9ab8`，运行时实现 `182ca36`，以归档 SHA256 区分。归档为 `b28dfec6a38ee4444facfe04406033b19a23af433e2e3564e24f42b4137a4eaf`。实际 Web 安装与两次正常重启、浏览器复核成功，历史 10 条可读。

本轮设置合并修复**未安装到实际 Profile**；实际 Web 仍为上一轮五入口实现。修复后的隔离截图见 `release-artifacts/magi33-settings-merge/`。

兼容修正：原进程以 Profile 为 cwd，而原账本在 `$HOME/.magi`。通过 DSH 支持的普通 Cordis 配置文件追加唯一 MAGI override，固定 `ledgerDir` 为原绝对路径。此项是唯一有意的加载配置差异；路由、人格、审议及权限策略未改变。`ledger-path-fix.json` 与原 patch 备份位于维护目录中。普通字段仍按宿主规范通过 Cordis 配置文件管理，不通过无权 Agent 设置接口。

实际安装器曾遇离线 peer 缓存缺失，采用上文完整归档校验与正式锁文件登记完成；最终所有非 MAGI 依赖指纹未变。若旧浏览器要求重新登录，启动链接保存在受限维护目录的 `web-runtime.log`，不要公开该链接。
