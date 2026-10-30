# MAGI 1.0.1 双渠道发布报告（GitHub Private + 百度网盘）

报告日期：2026-10-31。本轮为最终交付轮：复核 1.0.1 维护修复、重跑回归、确认冻结构建与 GitHub Release 一致性，并推进百度网盘渠道。**本轮未触碰生产 DSH。**

## 1. 状态总表

| 状态项 | 结果 | 说明 |
|---|---|---|
| 开发完成 | ✅ 完成 | P1 与 P2-1～P2-11 全部关闭，见第 5 节 |
| 测试完成 | ✅ 完成 | 本轮重跑 344/344 通过 + 历史收据完整，见第 4 节 |
| 版本冻结 | ✅ 完成 | 构建来源 `9341e03f`，`sourceDirty:false`，发布后未改动归档 |
| GitHub 推送完成 | ✅ 完成 | `main` 与 `maintenance/magi-1.0.1` 同步；本轮仅追加本报告文档提交 |
| GitHub Release 完成 | ✅ 完成 | `v1.0.1` 正式 Release（非 Draft/非 Prerelease），21 附件 |
| 百度网盘上传完成 | ❌ 未完成 | 本会话无桌面操作能力，阻塞详情见第 10 节 |
| 百度网盘文件验证完成 | ❌ 未执行 | 依赖上传完成；不得在无文件时声称验证通过 |
| 生产安装状态 | ✅ 本轮未触碰 | 生产未做任何变更（历史安装记录见第 14 节） |

## 2. 源码与版本

- 发布源码提交：`9341e03f70b77cfde6c770617a572e1aaf0a1d9e`
- 标签 `v1.0.1`（annotated tag `d255cccea5352f4a11dee3388f21ceb07a853465`）指向该提交，经 GitHub API 核验
- 维护分支：`maintenance/magi-1.0.1`；默认分支 `main` 与其同步在 `1b4dc1eefe0fc2982aa744bb059b60e86c5800fa`（发布后验收文档提交，仅补录收据，不改组件源码）
- 宿主基线：DSH 0.2.1-rc.3，Core SDK API 1，Node >= 22.12.0
- `BUILD.json`：`sourceCommit=9341e03f`、`sourceDirty=false`、六包均 1.0.1、`coreApi:1`
- 本轮验证：本地工作区（`/mnt/MintData1/AI/magi34-workspace`）与远端 `main` 逐字节一致（`diff -rq` 无差异）；v1.0.1 归档与工作区冻结包一致

工作区 git 修复说明：原 `.git` 指针指向已不存在的 `/home/ritacuk/projects/ai/dsh-plugin-magi-v3/.git/worktrees/magi34-workspace`。本轮已将工作区恢复为独立 git 仓库，跟踪 `origin=https://github.com/Ritacuk/dsh-plugin-magi-private.git`，检出 `maintenance/magi-1.0.1`，工作树干净，`v1.0.0`/`v1.0.1` 标签与完整历史齐备。修复过程中忽略目录（`dist/`、`release-artifacts/`）未受影响。

## 3. 六组件版本与哈希

| 组件包 | 版本 | SHA256 | 与 BUILD.json 一致 |
|---|---|---|---|
| dsh-plugin-magi-core | 1.0.1 | `ddf969698e8a9d8fe42b7ed7df233af319ffbe300db188ecaac9f5529400c06c` | ✅ |
| dsh-plugin-magi-ui | 1.0.1 | `acbe3f8a26b6cc9d7ad17288ab990e1e4bd53b54096636ba250b3a16a379d0dd` | ✅ |
| dsh-plugin-magi-agent-bridge | 1.0.1 | `c9c5826896eecdef61c666687b913798be1cddc3073b0a1a1622db7df39b677a` | ✅ |
| dsh-plugin-magi-synthesis | 1.0.1 | `5387b671cfee976164fdbbdcf99694075f4883d4b99ca03482a683ad02a9374c` | ✅ |
| dsh-plugin-magi-code-review | 1.0.1 | `d10c147fb045188e3737263225f46720debbb3ef1103f526225ebc1354a99d79` | ✅ |
| dsh-plugin-magi-suite | 1.0.1 | `4c31544693f1323a3daec23c72524ef6880f6b904305808811e3c829c352daeb` | ✅ |

离线整包：`magi-suite-1.0.1-offline.tar.gz`，SHA256 `eafc8c8d41186ed202200f478c293e6892fa082ca720891e8f27fa7b1c01b806`（20,571,220 字节），与其 `.sha256` 文件一致。冻结包完整性检查（`tools/check-components.mjs dist/magi101`）：六包版本/成员数正常，`secretFindings: 0`，`privateCoreImports: 0`。

## 4. 测试结果

本轮在隔离目录（`/tmp/magi-test-run`，检出发布提交 `9341e03f`，pnpm 10.32.1 `--frozen-lockfile` 安装依赖，`DSH` 未触碰生产）重跑：

| 项目 | 结果 |
|---|---|
| 单元回归（`npm test`） | **344/344 通过，0 失败**（首轮 343/344，失败项为 SARIF 用例缺少本机 Python `jsonschema` 模块的环境问题，补齐后全绿） |
| `npm run locale:check` | 通过 |
| 冻结包组件检查 | 通过（见第 3 节） |

历史验收收据（`docs/maintenance101/`，随 Release 附件分发）：

- 回归矩阵 324 原有 + 20 新增 = 344 全部通过
- 隔离浏览器运行时、真实 Provider（三模型三议题）、原生 Agent 工具验收通过（`browserPassed/providerPassed/agentToolsPassed = true`）
- EVA 日语终端 42 个状态截图（zh/en/ja 三语言）验证通过
- Client 生命周期卸载/重挂 5 轮，DOM 与 Window 监听器回到基线
- 备份恢复演练通过；生产升级演练非 MAGI 文件变化 0

## 5. P1 + P2 修复情况

| ID | 内容 | 状态 |
|---|---|---|
| P1-1 | claims 缺失时保留核心判决与三票、增强状态分离、fail-closed 不放宽 | ✅ PASS WITH LIMITATIONS（模型契约不确定性如实保留） |
| P2-1 | 删除 Token/maxTokens 预算字段，有效设置不返回预算 | ✅ PASS |
| P2-2 | EVA 端末固定日语、独立字典 | ✅ PASS |
| P2-3 | Release target_commitish 与标签核对最终提交 | ✅ PASS（远程已核验 9341e03） |
| P2-4 | 正式提交进入维护主线，main 设为默认分支 | ✅ PASS |
| P2-5 | 六包 repository/private 元数据与 npm pack/离线安装 | ✅ PASS |
| P2-6 | OFL 字体许可路径，非 UI 包无字体 | ✅ PASS |
| P2-7 | Client disposer 幂等清理，五轮卸载重挂验证 | ✅ PASS |
| P2-8 | 旧单体与 Suite 冲突预检，不删用户数据 | ✅ PASS |
| P2-9 | Core 故障脚本使用当前六组件 | ✅ PASS |
| P2-10 | legacy reservedTokens 隔离，不阻断调用 | ✅ PASS |
| P2-11 | 组件升级/回滚脚本修复，不兼容版本拒绝 | ✅ PASS |
| UI-JA | 无敬语、无多余标点、空格分隔 | ✅ PASS（42 截图） |

无 MAGI Token/费用硬预算；Bridge 保持简化（仅原生工具提醒）；六组件架构未合并。

## 6. EVA 主界面日语验收

三种 DSH 语言（zh/en/ja）下端末均固定简短日语；设置与详细解释跟随 DSH 语言。无敬语、无多余标点，短语以空格分隔。42 个状态的浏览器截图与固定字典校验收据随 Release 附件（`MAGI_1.0.1_JAPANESE_TERMINAL.md` 及 maintenance101 截图）分发。

## 7. 发行文件清单

见 `dist/magi101/RELEASE_MANIFEST.json`（本轮生成）。六组件 tgz、离线整包、`SHA256SUMS`、`BUILD.json`、安装脚本（install.mjs、install-stable.mjs、migrate.mjs、backup-stable.mjs、clean-legacy-config.mjs、magi33-restart.mjs、stable-preflight.mjs）、中文部署/回滚文档、维护报告、测试报告、日语终端报告、许可文件（MIT + SIL OFL 子集）。

## 8. GitHub Private 发布

- 仓库：`https://github.com/Ritacuk/dsh-plugin-magi-private`，visibility = **PRIVATE**（API 实时核验），未推送任何公开上游
- Release：`https://github.com/Ritacuk/dsh-plugin-magi-private/releases/tag/v1.0.1`，非 Draft、非 Prerelease
- 附件 21 个：六组件 tgz、离线整包 + sha256、SHA256SUMS、BUILD.json、安装/迁移/备份脚本、四份中文报告、三份验收 JSON、部署与日语终端文档
- 一致性验证：本轮将 21 个附件全部下载后与本地 `dist/magi101`（或工作区 docs/）逐一 `cmp`，**全部字节一致**；远端 tgz SHA256 与本地 `SHA256SUMS` 六条全部吻合
- `v1.0.0` 标签、Release 元数据与 11 个旧附件全部保留，未覆盖；未使用强制推送

## 9. 百度网盘渠道（未完成）

- 目标目录：`MAGI/Releases/v1.0.1`（网盘内尚未创建）
- 上传状态：**未上传**。无任何"已上传"声明；本渠道无成功证据
- 阻塞点（如实记录）：
  1. 本会话未获得 Computer Use 桌面操作能力——运行时返回 "Computer Use is unavailable for this node_repl session"（宿主未随会话提供 CUA broker，`requestMeta.runtime_scope=main` 排除子代理限制因素）
  2. 浏览器自动化仅有 IAB（应用内浏览器）后端，其明确不支持文件选择器/文件上传，无法通过网页版网盘上传
  3. 百度网盘 Linux 客户端无 CLI、无同步空间目录等文件系统触发机制
- 已就绪事项：暂存目录 `/home/ritacuk/magi-v1.0.1-release/`，14 个文件（六组件 tgz、离线整包 + sha256、SHA256SUMS、BUILD.json、RELEASE_NOTES_ZH.md、MAGI_1.0.1_DEPLOYMENT.md（含安装与回滚）、LICENSE、THIRD_PARTY_NOTICES.md），六包哈希经 `sha256sum -c SHA256SUMS` 全部通过
- 后续安排（用户已确认）：在启用桌面操作能力的新会话中由 Agent 实际操作客户端上传至 `MAGI/Releases/v1.0.1`，随后刷新远端目录核对文件名/数量/大小，并尽量回读校验 SHA256；`v1.0.0` 若存在则保留，不创建公开分享链接
- 两渠道一致性：GitHub 渠道与本地冻结包已证明一致；百度网盘渠道因无文件，一致性核对**不适用**，待上传后按同名二进制归档字节一致原则核对

## 10. 本轮仍无法验证的事项

1. 百度网盘远端目录、文件与哈希（上传未发生）
2. 隔离环境本轮未重跑真实浏览器/Provider 全套运行时（历史收据完整且源码与收据对应提交逐字节一致，判定无回归迹象；如需可在新会话重跑 `npm run test:components:web` 等）
3. 外部 Codex Agent、系统字体全量栅格化、生产 enforce 模式破坏性操作（与 1.0.1 维护报告所述限制一致，未扩大验证）

## 11. 生产环境保护声明

本轮未停止/重启 DSH，未修改生产插件开关、Provider 配置、模型路由、人格、账本、权限 preset；未删除旧版安装包，未升级其他 DSH 插件。真实模型调用未新增（仅使用既有已验证证据）。历史记录：2026-10-30 的发布后闭环记录显示生产六包 1.0.1 已在前一轮获用户授权的安装中完成，本轮生产无任何变更。

## 12. 结论

GitHub Private 渠道发布完整且经复核：源码可追溯（tag ↔ 提交 ↔ BUILD.json ↔ 归档哈希闭环）、Release 附件与本地冻结包字节一致、回归全绿。百度网盘渠道因桌面操作能力缺失保持未完成状态，文件已暂存待新会话上传；未声称任何未完成的验证。
