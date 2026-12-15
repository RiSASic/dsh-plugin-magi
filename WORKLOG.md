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

## 2026-12-15 14:30 — `v1.0.7` 修复 DSH `0.3.0-rc.2` 下套件安装直接失败并发布（@dsh）

### 安装失败精确报错与根因
- 真实日志 `~/.dsh/profiles/web/.plugin-manager/logs/operation-SMkwKZ/pnpm.log`（2026-12-15 05:12:47）：
  `Error: ERR_PNPM_NO_MATCHING_VERSION / Failed to resolve dependency tree: No matching version found for dsh-plugin-magi-code-review@1.0.6 while fetching it from https://registry.npmmirror.com/`。
- **根因 1（主阻断，依赖黑洞）**：`dsh-plugin-magi-suite@1.0.6` 把五个组件依赖写死为精确版本 `1.0.6`，而 `dsh-plugin-magi-code-review@1.0.6` 只发到了 npm 官方源、从未同步到 npmmirror（该镜像仍停在 1.0.2）。本机 `~/.npmrc` 的 `registry=https://registry.npmmirror.com`，DSH profile 继承该源，因此在依赖解析阶段就失败，`dsh plugin add dsh-plugin-magi-suite` 未装到任何东西即中止。
- **根因 2（npm 消费者 ERESOLVE）**：所有 `@deepseek-ai/dsh*` peer 为 `>=0.2.1-rc.2 <0.4.0-0`，在默认 SemVer 规则下不匹配 `0.3.0-rc.2`（无同版本预发布标识）。DSH 自身校验带 `includePrerelease` 所以闸门放行，但 npm 10 干净安装 `suite + @deepseek-ai/dsh@0.3.0-rc.2` 会 `ERESOLVE`：`Found: @deepseek-ai/dsh@0.3.0-rc.2 … Could not resolve dependency: peer @deepseek-ai/dsh@">=0.2.1-rc.2 <0.4.0-0"`。
- 逐项排查排除了其他常见原因：`dist/magi-1.0.6` 六包 tgz 的 `engines.dsh` 均为 `>=0.2.1-rc.2 <0.4.0-0`、`engines.node` 齐备、无 `private`、无 `dsh.client.immediately`、`main`/`exports`/`dsh.bundle.patch` 指向的文件全部存在、suite 内联的是真实组件依赖而非未发布子包；1.0.2/1.0.4 时代的拒装日志（`requirements {"@deepseek-ai/dsh":">=0.2.0-rc.2 <0.2.3-0"}`）属陈旧版本，非本次现场。

### 修复
- 六包统一升至 `1.0.7`（根 `package.json` 保留 `"private": true`，`components/suite/package.json` 无 `private`），suite 依赖同步固定 `1.0.7`。
- 根包与六个组件包的 `@deepseek-ai/dsh*` `peerDependencies` 改为 `>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-rc.2 <0.4.0-0`；`engines.dsh` 保持 `>=0.2.1-rc.2 <0.4.0-0`，`@deepseek-ai/cordis` 保持 `>=4.0.5 <5`，0.2.x / 0.3.0-rc.2 双兼容不变。
- `repository`/`homepage`/`bugs` 改指公开仓库 `https://github.com/RiSASic/dsh-plugin-magi`（`tools/check-components.mjs` 断言同步）。
- 同步版本锚点：`index.js`、`lib/client.js`、`components/{ui,bridge,synthesis,code-review}/index.js`、`tools/build-components.mjs`、`test/{compatibility,runtime-compat-030}.test.mjs`、`README.md`、`INDEX.md`、`CHANGELOG.md`、根脚本输出目录。

### 发布与同步
- 官方 npm（`--registry=https://registry.npmjs.org/`，六包全部发布，非 npmmirror）：`dsh-plugin-magi-{core,ui,agent-bridge,synthesis,code-review,suite}@1.0.7`，六个 latest 均为 1.0.7。大包 PUT 偶发 `FETCH_ERROR`/`ECONNRESET`，提高 `fetch-timeout` 重试后成功（core 380s、suite 484s，均 HTTP 202）。
- 国内镜像：六包逐一 `PUT https://registry-direct.npmmirror.com/<pkg>/sync` 返回 `{"ok":true}`，npmmirror 六个 latest 均已为 1.0.7（含此前缺失的 `code-review@1.0.6/1.0.7`）。
- 源码提交 `48a5857`，标签 `v1.0.7`（附注标签 `8f2ae9d`）；公仓 `main` 与 `maintenance/magi-1.0.1` 均更新到 `48a5857`，标签已推送；私有 `origin` 同步。
- GitHub Release `v1.0.7`：https://github.com/RiSASic/dsh-plugin-magi/releases/tag/v1.0.7 ，附六包 tgz 与 `SHA256SUMS`。

### 验证结果
- `npm test`：**352/352 全通过**（此前 1 项 SARIF 失败是本机缺 Python `jsonschema`；本次以 `python3 -m pip install --target tmp/py jsonschema` + `PYTHONPATH=tmp/py` 补齐后全绿，属环境问题而非代码）。
- `node tools/build-components.mjs --output dist/magi-1.0.7` 通过；`node tools/check-components.mjs dist/magi-1.0.7`：`secretFindings=0`、`privateCoreImports=0`，六包 `private` 缺失、`engines.dsh` 正确、`repository` 指向新公仓。
- **复现原故障路径并通过**：隔离 `DSH_HOME` 内 `dsh plugin add dsh-plugin-magi-suite@1.0.7`，`.npmrc` 指向 npmmirror → 成功（原 1.0.6 在同一路径 `ERR_PNPM_NO_MATCHING_VERSION`）；换官方源同样成功。两种情形下 `dsh.profile.bundles` 自动升格 `dsh-plugin-magi-suite`，`--dump-config` 出现 `magi-core/magi-agent-bridge/magi-synthesis/magi-code-review/magi-ui` 五条目（旧单体 `entry "magi" not found` 为预期告警）。
- 干净 npm 消费者安装（`registry.npmjs.org`）：`npm install dsh-plugin-magi-suite@1.0.7 @deepseek-ai/dsh@0.3.0-rc.2 @deepseek-ai/cordis@4.2.0` → **零 ERESOLVE**，673 包，六包全部解析到 1.0.7 且 suite 依赖即 1.0.7。
- pnpm 12.29.0（用户现场实际版本）+ npmmirror 单包安装 `dsh-plugin-magi-suite@1.0.7` → 成功，六组件落盘。
- 六包 tgz 以 `dsh-app-boot` 的 `evaluatePluginCompatibility(manifest, {}, '0.3.0-rc.2')` 逐一校验 → 全部 `undefined`（无 requirement 不满足）；`semver.satisfies('0.3.0-rc.2', <peer range>)` 全部为 true。

### 改动文件
- `package.json`、`index.js`、`lib/client.js`
- `components/core/package.json`、`components/ui/{package.json,index.js}`、`components/bridge/{package.json,index.js}`、`components/synthesis/{package.json,index.js}`、`components/code-review/{package.json,index.js}`、`components/suite/package.json`
- `tools/build-components.mjs`、`tools/check-components.mjs`、`test/compatibility.test.mjs`、`test/runtime-compat-030.test.mjs`
- `README.md`、`CHANGELOG.md`、`INDEX.md`、`WORKLOG.md`

### 遗留问题与下一步
- 本次 WORKLOG 提交位于 `v1.0.7` 标签之后（标签指向 `48a5857`），npm 1.0.7 tarball 内的 README/CHANGELOG 为发布前文本。
- 旧版 `dsh-plugin-magi-suite@1.0.5` 已 deprecated、`1.0.6` 在 npmmirror 上依赖仍不完整；若希望老用户不踩坑，可考虑将 `1.0.6` 一并 `npm deprecate` 指向 1.0.7。
- 三个审计文档（`docs/MAGI_{NPM_INSTALLABILITY,PUBLICATION_READINESS,THIRD_PARTY_PROVENANCE}*.md`）仍为未跟踪文件，本次未纳入提交。
- 生产 `~/.dsh/profiles/web` 未做任何变更；用户如需使用新版，执行 `dsh plugin --profile web add dsh-plugin-magi-suite@1.0.7` 即可（npmmirror 已同步）。
