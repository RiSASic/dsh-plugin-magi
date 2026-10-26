# MAGI 3.3 UI/UX 本机部署

用户本轮已明确授权备份后升级、重启 Web。仅升级 MAGI，不升级 DSH、其他插件，不推送仓库或创建 Release。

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

```bash
MAGI_PNPM_BIN=/path/to/pnpm-10.32.1/bin \
node tools/magi33-ui-install.mjs "$ROOT" "$PWD/dist/dsh-plugin-magi-3.3.0-beta.2.tgz" WEB_PID
MAGI_CHROME=/path/to/chrome node tools/magi33-ui-live-smoke.mjs "$ROOT"
```

安装器只向核实的目标 Web PID 发送 SIGTERM，不强杀；运行环境仅保留在内存后用于原命令重启。安装走 `dsh plugin --profile web add … --ignore-scripts --offline --save-exact`，不复制源码到 node_modules。

特殊 Profile 的离线安装若在已完整解包 MAGI 后因其他依赖重建失败，先逐文件验证包，再通过同一官方安装器的 `--lockfile-only` 完成登记；仅恢复备份中原有 peer 链接，检查所有其他依赖指纹。未完成或有差异即视为失败，恢复旧包。

## 验收

Host/Client beta.2、五组设置、关闭重开自动保存、三语、端末字体及作用域、窄屏、历史、证据与代码问题可访问。三路模型、人格哈希、策略/白名单与原始账本保持。网页保持可访问：`http://127.0.0.1:3080`。安装结果与私人截图留在维护目录，最终状态见中文交付报告。
