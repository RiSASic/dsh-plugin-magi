# MAGI 3.3 — 私有测试版

MAGI（三贤人）决策插件，为 DeepSeek Harness 提供三台独立单元的模型路由、人格、投票和有限轮次审议。当前版本：**3.3.0-beta.2**。本仓库与 Release 必须保持 Private；不发布 npm。

基于 [MengYuanzhuo/dsh-plugin-magi](https://github.com/MengYuanzhuo/dsh-plugin-magi)，保留原 MIT 许可证与版权信息。

## MAGI 3.3 UI/UX 收尾

- 主页面移除顶部配置/技术声明；记录与待决改为抽屉，场景/协议/证据收进输入区折叠入口。
- DSH 设置左侧只保留一个 **MAGI 设置** 入口；进入后右侧以“常用 / 模型 / 人格 / 自动化 / 外观”五个标签切换，普通设置不显示评测、Mock、Schema、原始诊断。
- 开关、下拉、模型、Prompt 全部自动保存；按域 revision CAS、串行队列、防抖与关闭 flush，冲突保留草稿。
- 端末显示真实案件编号、短标题、协议、等级和三票；标题为本地确定性元数据，不调用额外模型。
- 端末字体使用 OFL 1.1 的 Source Han Serif SC Heavy 子集，仅作用于端末根容器；FC 明朝体因无再分发许可不随包。
- 官方 Auto review 只在当前会话实际选择 Auto 时接管逐工具审查；MAGI 不再重复模型投票，但保留 P4、未知工具、敏感路径、环境/TOCTOU 等硬拒绝。
- 详细设计、字体授权与验证见 [3.3 UI/UX 文档](docs/MAGI_33_UI_UX.md)。

## 已实现

- MELCHIOR-1、BALTHASAR-2、CASPER-3 分别选择 Provider、Model、推理档位；独立调用与快照隔离。
- 三核心人格编辑、持久化、恢复；general、research、code、life、operations 五套场景增量人格，草稿、发布、历史与版本回退。
- `magi_vote`、`magi_history`、`magi_personas` 保留；新增 `magi_review_proposal`、`magi_review_action`、`magi_profiles_list/get`、`magi_policy_status`。
- normal 多数决；critical 必须三票一致。调用失败明确标记，三台全失败不伪造判决。
- 工具 Gateway、Policy 权限边界、DSH 原生一次性人工审批、有限文件预授权、动作绑定和审计。
- Web 面板、详细／端末模式、单元设置、场景库、待决审批、历史与 SSE。

自动联动、方案审议、工具网关、自动放行默认关闭。模型意见本身不授予执行权限。开启 enforce 后仍受宿主权限、原生审批和沙箱约束。

## 私有安装

要求 Node.js >=22.12.0、DeepSeek Harness **0.2.0-rc.2 或 0.2.1 系列（rc.2 起）** 和 GitHub 私有仓库访问权限。已实测 0.2.0-rc.2、0.2.1-rc.2、0.2.1-rc.3；声明按 0.2.1 系列的有界兼容策略接纳后续候选版／正式版，0.2.2 起需另行验证；不要用版本豁免绕过兼容性检查。

本机构建/安装（不经 GitHub Release）：

```bash
dsh --version
pnpm pack --pack-destination dist --ignore-scripts
node tools/check-package.mjs dist/dsh-plugin-magi-3.3.0-beta.2.tgz
dsh plugin --profile web add "$PWD/dist/dsh-plugin-magi-3.3.0-beta.2.tgz" --ignore-scripts --offline --save-exact
dsh --profile web --dump-config
```

详细步骤与 Profile 数据保护见 [跨设备安装](docs/CROSS_DEVICE_INSTALL.md)、[更新与回滚](docs/UPDATE_AND_ROLLBACK.md)。使用目标设备已有 Provider 配置；包内不带模型密钥、用户核心人格、历史、审批或授权。

## 界面与规则

侧栏 MAGI 三贤人为主入口，对话卡片和输入区按钮也可打开。详细模式呈现三份理由；端末模式显示三盾与判决。两种模式和原动画保留。

![端末模式](assets/terminal-mode.png)
![详细模式](assets/detail-mode.png)

手动 `magi_vote(question, context?, criticality?, label?, profileId?)` 返回三份意见、计票、路由、usage 与人格 hash；敏感词可自动升级 critical。单元必须选择 approve/reject；部分失败保守拒绝，三台失败整次报错。

## 开发与验证

```bash
# 在独立 checkout/build 目录安装；不要对链接到共享 DSH 的 node_modules 执行 install。
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm security:check
pnpm pack --pack-destination dist
pnpm package:check
pnpm test:package
pnpm test:web  # 真实 DSH Web；需要 MAGI_CHROME，或让脚本自动查找 Chromium
# 本机共享 node_modules 版本不匹配时：
MAGI_DEV_MODULES=~/.dsh/profiles/web/node_modules pnpm test:web
```

开发包管理器固定 pnpm 10.32.1；锁文件固定依赖。运行时由宿主提供 DSH peers，安装包自身无生产 dependencies。`files` 使用运行文件、五场景模板和审定文档白名单。

## 发布与文档

- [其他 MAGI 项目功能调研](docs/MAGI_LANDSCAPE.md)
- [DSH 0.2.1 兼容性报告](docs/DSH_COMPATIBILITY.md)
- [私有发布与本次验收](docs/PRIVATE_RELEASE.md)
- [安全检查](docs/SECURITY_CHECK.md)
- [配置与持久化](docs/CONFIGURATION.md)
- [人格场景](docs/PROFILES.md)
- [Gateway 设计](docs/MAGI_GATEWAY_DESIGN.md)、[Policy](docs/POLICY_MATRIX.md)、[API](docs/API_CONTRACT.md)

## 已知限制

Agent 主动提交方案属于协作式指导，不强制审阅所有自然语言回复。强制保护依赖插件正常挂载，不覆盖 OS 其他进程或恶意同进程插件。不明远程 MCP 执行不能安全自动授权；未知 P1 语义不会自动降级。数据目录仅支持单写入实例；JSON 历史需自行维护。脱敏为启发式，费用缺少可信价格，不承诺货币预算。`ui.bootSequence` 暂无实现。

beta.3 在三个已测 DSH 版本各通过 110 项测试，并在 0.2.1-rc.3 完整 Web 宿主通过浏览器审批写入验证；模型端使用合成适配器，未验证付费 Provider 服务。跨物理设备验收仍需在目标设备执行。

## MAGI 3.1 私有实验开发

3.1 基线增量加入 EvidenceBroker、独立决策评测、DSH 原生 MAGI 设置分区，以及业务日/月预算。版本为 `3.1.0-alpha.1`，不代表已经完成真实模型性能或全量跨版本验收。保持原有三路路由、人格场景、复议、审计与原生审批边界。

详细状态和限制见 [测试报告](docs/TEST_REPORT.md)、[架构](docs/MAGI_31_ARCHITECTURE.md)、[原生设置](docs/DSH_SETTINGS_INTEGRATION.md)、[隔离部署](docs/DEPLOYMENT.md) 和 [回滚](docs/ROLLBACK.md)。共享宿主依赖链接不应原地安装，使用 `MAGI_CHROME="$CHROME_BINARY" npm run verify:isolated` 验证。阶段 F 仅提供 [设计](docs/STAGE_F_DESIGN.md)，不加入第四个执行单元。

## MAGI 3.2 C/D 私有预发布

`3.2.0-alpha.1` 在独立投票旁加入有限交叉质询、观点轨迹，以及带位置核对、稳定ID、生命周期和修复核验的 Finding 系统。默认仍为独立投票，Finding默认关闭；不增加执行权限。C/D配置继续位于DSH原生MAGI设置。

[3.2测试报告](docs/MAGI_32_TEST_REPORT.md)、[质询协议](docs/CRITIQUE_PROTOCOL.md)、[Finding系统](docs/STAGE_D_FINDINGS.md)、[评测](docs/MAGI_32_EVALUATION.md)、[迁移](docs/MAGI_32_MIGRATION.md)、[回滚](docs/MAGI_32_ROLLBACK.md)。旧3.1基线未覆盖。真实模型质量改善尚无实验证据，本轮只有隔离验证和明确标注的Mock对照。
