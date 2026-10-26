# MAGI 3.3.0-beta.2 UI/UX 收尾验证

检查发现任务书之后已有 `eaa9ab8` 的 UI/UX 实现，两个源码路径指向同一 Git 工作树；未覆盖已有成果。在 `magi33-uiux-followup` 上补齐自动保存、目录回退、字体隔离与中文文案。

## 测试

- 原 `c8d6757` 基线单独检出复跑：212/212。
- 当前完整回归：**234/234 通过**（包含设置入口合并、六项 Auto review 共存测试，以及自动保存生命周期/失败/冲突/顺序测试）。
- 本地精确版本开发依赖 DSH 0.2.1-rc.3，未写共享宿主依赖。
- 字典同步、包内容审查、标准包生命周期与静态敏感信息检查。
- 实际 DSH 隔离 Profile 的浏览器脚本：**通过，浏览器异常 0**。单入口设置与内部五标签、常用与模型自动保存、目录缺失手填回退、保存失败反馈、跨分区快速修改、Prompt 关闭提交（含超过 64 KB 的有效中文正文）、外观持久化、三语、深浅主题、420/640 窄屏、详细/端末、重启、停用与恢复。结果和截图见 `release-artifacts/magi33-ui-final-followup/`。

## 设置入口合并修复（2026-10-27）

上一轮把五个业务页面分别注册成了五个 `settings.section`，因此 DSH 左侧出现五个入口。本轮改为：

- 只注册一个 `magi-settings` 分区，标签 `MAGI 设置`。
- 在页面内部渲染 `常用 / 模型 / 人格 / 自动化 / 外观` 五个 tab，只切换右侧内容。
- 复用原有五个页面组件和自动保存/revision/冲突处理，不重写后端。
- 卸载时只解除一个注册；没有 CSS 隐藏旧入口，也没有保留五个隐藏页面。

隔离真实 DSH Web 验收：左侧 MAGI 入口数 = 1，内部 tab 数 = 5；关闭重开、三语、停用/恢复均通过。证据：`release-artifacts/magi33-settings-merge/settings-common-zh.png`、`settings-models-zh.png` 与 `result.json`。

## 官方 Auto review 共存

正式接口核查与实现见 [Auto review 共存文档](MAGI_33_AUTO_REVIEW_COEXISTENCE.md)。新增 6 项 Gateway 测试，覆盖：仅 Auto、两者未选 Auto、两者选 Auto、Auto 允许但 MAGI 硬拒绝、Auto 拒绝/取消/异常、原生最终 guard。当前会话实际 preset 为 `auto` 时，MAGI 跳过重复的逐工具模型投票与 MAGI 人工审批，但保留 P4、opaque/未知工具、敏感路径、隐私、工作区、文件备份、环境/TOCTOU 等硬检查和最终 guard。MAGI 不修改权限模式。

## 字体

源文件为 `SourceHanSerif-Heavy.ttc`，版本 1.001、SC Heavy 为 face 2；内嵌 SIL OFL 1.1。包内改名后的 WOFF2 为 2,885,912 字节、8,376 个码点；中/英/日/数字/提訴等样本文字覆盖通过。版权与 OFL 随包保留。

`FC明朝体-H.ttf` 内部版本 001.20，未发现可确认的分发或本机使用许可。不打包、不转换分发、不启用；旧枚举兼容读取并回退默认字体。

## Mock 与 Live

本轮模型调用为 0。隔离环境使用合成 stub，目录由测试专用宿主 Adapter 提供；不证明真实模型质量。本机烟雾测试只读路由、人格、历史与策略，临时改变的语言/外观会恢复。未执行危险工具操作。

## 本机部署

历史：当前实际 Web 已在上一轮安装 `3.3.0-beta.2`（提交 `182ca36`，包 SHA256 `b28dfec6a38ee4444facfe04406033b19a23af433e2e3564e24f42b4137a4eaf`），但仍显示五个入口。本轮源码修复后，用户明确要求不得停止/重启当前 DSH Web，因此**没有安装或重启实际 Profile**；实际运行仍是上一轮的 beta.2 五入口实现。

本轮交付物为源码、最终 tgz 和隔离真实 DSH Web 截图；实际安装需在用户允许的维护窗口由用户执行。

- 实际浏览器：五分区、关闭重开自动保存、中英日切换、端末字体及作用域、420 窄屏、深浅主题模拟通过；异常 0。
- 第二次重启后只读复核：配置文件字节保持、三路路由/人格/五场景/交叉质询设置恢复，历史 10 条可读，证据与代码问题端点可用。
- 核实并修正了部署前已有的相对账本路径问题：原进程从 Profile 目录启动，`.magi` 未指向原有账本。仅在正式 Profile Cordis patch 中追加 `magi.config.ledgerDir=$HOME/.magi`，未改写任何历史。其余加载配置保持。
- 原 `settings.json`、三份人格、`preferences32.json`、review/audit 与账本逐字节未变。`preferences31.json` 仅因烟雾测试增加 revision，实际设置值已恢复。
- Policy SHA256 升级前后均为 `c0d211457a3212c6fc07df66e4d0283fe434160e57f24a50094aee9b4cfbd250`；Gateway/白名单/原生审批权限未变。
- 第四综合器保留关闭、按需模式；交叉质询保留关闭。Agent 原有开关保留。
- 其他 15,875 个依赖文件/链接指纹在安装后及第二次重启后完全一致，其他依赖声明不变。
- 官方离线安装出现一次宿主 peer 重建缺失缓存；已完整解包的 MAGI 先逐文件验证，再用同一官方安装器 `--lockfile-only` 完成登记，退出成功。没有手工覆盖安装源码。

备份：`$HOME/.dsh/backups/magi33-ui-20261026-2320`。120 个旧包文件与原安装逐文件匹配；22 个数据/配置文件通过临时目录恢复演练。结果为 `installation-result.json`、`actual-web-smoke/result.json`、`actual-web-restart/result.json`、`final-integrity.json`；实际截图受限保存在该目录中。未上传或发布。

## 限制

- 实际运行 Profile 尚未安装本轮修复；不能宣称左侧已在本机变为一个入口。隔离真实 DSH Web 已满足该验收条件。
- 官方 Auto review 的真实模型调用路径未在无付费凭据的单元测试中执行；验证的是 0.2.1-rc.3 Hook 顺序、preset 判断和 guard 单调性。

- 短标题使用确定性主题词，不覆盖所有语言/主题；无法生成时回退案件编号，不收费。
- 生僻字依赖系统字体回退；无法确认授权的 FC 字体不启用。
- 断网或强制退出浏览器无法保证自动保存；正常关闭设置窗口已测试。
- 本机截图含私人历史，存受限备份目录；隔离截图为合成内容，可直接分享。

## 旧包恢复演练补验

备份的旧 beta.2 tgz 已在全新临时 DSH_HOME 中由正式安装器安装，校验单一 Bundle、运行时依赖身份、Host 路由与三票 stub；重复安装、版本回滚/重装、卸载，以及旁侧合成插件与本地设置保留均通过。环境没有继承 Provider 密钥，模型网络调用为 0。日志：`release-artifacts/magi33-ui-final-followup/old-package-restore-drill.log`。
