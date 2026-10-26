# MAGI 3.3.0-beta.2 测试报告

基线：`c8d6757` / 3.3.0-beta.1。锁定的开发运行时为 DSH 0.2.1-rc.3（共享 `node_modules` 若链到旧宿主，需用 `MAGI_DEV_MODULES` 或隔离安装）。

## 单元/集成回归

- `npm test`：**222/222 passed**。
  - 原 212 项基线全部保留。
  - 新增案件标题：英国留学短标题、label 优先、无标题回退、长度/字符约束、标题不进入 prompt、只落账一次。
  - 新增外观：默认值、旧 preferences31 原子迁移、非法值拒绝、重启保持。
  - 新增外观 HTTP：部分合并、revision 冲突、presentation 投影、字体资源 `wOF2` 内容类型。
  - 新增五组原生设置注册、评测/诊断不进入普通设置、i18n 键完整性、英文无中文回退、端末字体作用域与窄屏 CSS。
- `node tools/sync-client-locales.mjs --check`：通过。
- `node tools/security-check.mjs`：通过；仅保留既有 fixture 例外。
- `node tools/check-package.mjs`：通过；120 个包成员，0 个 secret finding。
- 真实 DSH Web 隔离测试（`npm run test:web`）：通过，正文见下。

## 真实 DSH Web 隔离验证

`tools/test-web-runtime33.mjs` 在临时 `DSH_HOME` 中用官方 `dsh plugin add` 安装打包产物，DSH 0.2.1-rc.3 + 合成 stub，不调用外部模型。

覆盖：

- 启动、登录 cookie、未认证 401、CSRF 拒绝。
- 主页面无顶部配置条、无永久技术声明；记录抽屉、案件标题、端末真实字段。
- 五个原生设置分区；常用/模型/Prompt/外观自动保存；快速修改最终值正确；关闭设置 flush Prompt。
- 三语切换；中英日设置导航与页面；英文无中文场景回退。
- 端末字体加载、字体作用域；设置/正文不继承端末字体。
- 深色、浅色、420/640 窄屏、详细/端末；无横向溢出。
- 重启后设置、路由、历史保持；停用后路由 404 与设置入口消失，恢复后重新出现。
- 浏览器异常 0。

截图与机器结果：`release-artifacts/magi33-ui-final/`（`result.json`、`main-*`、`terminal-*`、`settings-*`、`records-drawer.png` 等）。

## 字体核验

- `SourceHanSerif-Heavy.ttc` face 2：Source Han Serif SC Heavy，SIL OFL 1.1，源文件 SHA256 `80d20734b2ec02a7c804145ff7bd8dca3c2294db38e5b2b215c1dbe4c7e8a66f`。
- 子集为 `assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2`，内部 family 已改为 `MAGI Terminal Serif`；OFL 与来源/修改说明随包。
- `FC明朝体-H.ttf` 仅见 `Copyright Fujitsu 1998`，无授权字段；未打包、未转换分发，也未上传 Release。

## 最终包

最终 tgz 为 120 个包成员，字体/OFL/第三方声明在内，不含 FC 字体；确切 SHA256 见交付时的 `dist/SHA256SUMS`。

## 实际 Web Profile

实际运行环境仍为 3.3.0-beta.1；按用户最高指令，本轮禁止停止或重启 DSH，因此没有替换运行中的 Profile。备份根目录：`$HOME/projects/ai/magi-private-backups/magi33-beta2-20261026T211606`。已完成：

- 合规备份与逐字节恢复校验（仅 MAGI 配置/人格/路由/历史/审批策略/旧包，不含凭据、完整进程环境或无关 state/storages）。
- 最终候选 tgz 与隔离真实 DSH Web 验证。

待用户在允许的维护窗口自行安装/重启后，才能宣称实际 Profile 升级完成。

## 限制

- 自然语言标题采用确定性词表，不保证覆盖所有主题；无法生成时回退案件编号。
- 字体子集约 7,700 个常用 CJK 字形，极生僻字回退系统字体。
- 真实模型、真实审批和真实账号费用本轮未触发；隔离 stub 不证明外部 Provider 质量。
- dsh-codex-subscription 的 ChatGPT HTTP 403 来自账号前的网络防护层，不是 MAGI 3.3 改动；本轮未改该第三方插件。
