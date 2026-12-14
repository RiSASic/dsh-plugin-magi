# WORKLOG — `dsh-plugin-magi` (`magi34_workspace`)

## 2026-12-15 — `v1.0.2` DeepSeek Harness `v0.3.0-rc.2` 双兼容适配（保留 `0.2.x` 兼容）

### 背景与目标
针对 DeepSeek Harness `v0.3.0-rc.2` 兼容性审计结果，完成 `dsh-plugin-magi` 及 6 个独立组件包的双兼容适配（同时保留 `0.2.x` 兼容），统一升版至 `1.0.2`。

### 核心改动
1. **清单与版本策略**（根 `package.json` + 6 个 `components/*/package.json`）：
   - 版本号统一升至 `1.0.2`（同步 `index.js`、`lib/client.js`、`components/{ui,bridge,code-review,synthesis}/index.js`、`tools/build-components.mjs`）。
   - 移除根包与 UI 子包 `dsh.client.immediately: true`，兼容 `0.3.0` 客户端隔离模式。
   - `engines.dsh` 与所有 `@deepseek-ai/dsh*` `peerDependencies` 放宽为 `>=0.2.1-rc.2 <0.4.0-0`；6 个子包 `@deepseek-ai/cordis` 放宽为 `>=4.0.5 <5`。
   - `engines.node` 维持 `>=22.12.0` 以保留 `0.2.x` 兼容（`CHANGELOG.md` 注明 `0.3.0-rc.2` 宿主需 Node `>=24.22.3`）。
2. **宿主路由鉴权双兼容**（`lib/runtime-compat.js`、`lib/component-sdk.js`、`index.js`、`lib/v3.js`、`components/ui/index.js`）：
   - 新增 `connectionRejection(connection, req)`，优先调用 `connection.admit(req)`，无 `admit` 时回退 `connection.requestRejection(req)`；`assertHostCapabilities` 兼容任一接口。
3. **工具执行双兼容**（`lib/runtime-compat.js`、`lib/evidence-host.js`、`components/code-review/code-snapshot.js`）：
   - 新增 `executeSingleTool(tools, ...)`，基于参数与返回值契约自动适配 `0.3.0` / `0.2.2+` 批量 `execute({ calls })` 与 `0.2.x` 单次 `execute({ name, arguments })`，并按 `tools` 实例缓存模式。
4. **样式隔离与 Cordis 4.x 事件容错**（`lib/client.js`、`index.js`、`lib/v3.js`、`components/bridge/agent-bridge.js`）：
   - `lib/client.js` 改为在各顶层槽位组件内联渲染 `<style>`，不再直接写入 `document.head`。
   - 新增 `safeEmit(ctx, event, ...args)` 包裹所有 `ctx.emit('system-prompt/change')`。
5. **测试与产物**：
   - 新增 `test/runtime-compat-030.test.mjs`（8 项全通过），更新 `test/compatibility.test.mjs`。
   - 全量 `npm test` 351/352 通过（1 项 `findings32.test.mjs` 因本机 Python 缺少 `jsonschema` 模块跳过/未通过），`npm run check` 8/8 通过，`security:check` / `locale:check` / `build-components` (`dist/magi102`) / `check-components` / `npm pack --dry-run` 全部通过。
   - 更新 `CHANGELOG.md`。

## 2026-12-15 04:55 — `v1.0.6` 完整双兼容发布：补齐组件 npm 与 GitHub 公开同步（@dsh）

### 检查发现
- 官方 npm 上 `dsh-plugin-magi-suite@1.0.5` 已发布，但五个组件仍停留在 1.0.2/1.0.3，且 suite@1.0.5 依赖仍固定 1.0.2；DSH 0.3.0-rc.2 用户会装到不含双兼容适配的旧组件。
- GitHub 公开仓库 main 已是 `ce3ab1b`（v1.0.5），但源码缺少此前只在公开暂存构建中应用的 1.0.3/1.0.4 Windows Desktop 写入修复。

### 完成
- 源码补齐 `dsh-app://app` 桌面写入放行（`components/ui/api.js`、`lib/v3.js`），与已发布的 1.0.3 core/ui 行为对齐。
- 六包统一升至 1.0.6；suite 依赖固定到 1.0.6；组件包移除 private，repository/homepage/bugs 指向公开仓库并补 author；同步版本锚点、构建/检查脚本与输出目录。
- 构建 `dist/magi-1.0.6`，发布六个 1.0.6 到官方 npm；`dsh-plugin-magi-suite@1.0.5` 已标记 deprecated。
- GitHub 公开仓库 main 推送 `a317d61`，标签 `v1.0.6`，Release `v1.0.6` 附六包 tgz 与 `SHA256SUMS`；私有 origin 的 `maintenance/magi-1.0.1` 同步推送。

### 验证结果
- `npm test`：351/352 通过；唯一失败为 `test/findings32.test.mjs` 的 SARIF 校验缺少 Python `jsonschema` 模块，属环境问题。`npm run check`、`security:check`、`locale:check` 通过。
- `node tools/check-components.mjs dist/magi-1.0.6`：`secretFindings=0`、`privateCoreImports=0`。
- 官方 npm 六包 latest 均为 1.0.6；tarball SHA256 与 `dist/magi-1.0.6/SHA256SUMS` 一致；干净 npm 安装 `dsh-plugin-magi-suite@1.0.6` 解析到全部 1.0.6。

### 遗留
- 文档/脚本更新提交位于 `v1.0.6` 标签之后；npm 1.0.6 tarball 内的 README 仍是发布前文本。
- 公开仓库 main 自 `ce3ab1b` 起已包含私有历史与本机路径（`INDEX.md`/部分 docs 等）；本次未改写历史，如介意需单独做公开仓库历史清洗。
- 六个 `0.0.0-stage` 占位版本仍在可清理窗口内，本次未执行。
