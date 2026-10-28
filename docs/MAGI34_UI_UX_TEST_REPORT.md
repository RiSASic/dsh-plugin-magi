> 历史记录：本文件描述 alpha.2；单入口方案已由 [MAGI34_SINGLE_ENTRY_REPORT.md](MAGI34_SINGLE_ENTRY_REPORT.md) 替代。

# MAGI 3.4 UI/UX 验收

版本 3.4.0-alpha.2；真实 DSH 0.2.1-rc.3 / Cordis 4.0.5；真实 Chromium，隔离 HOME、DSH_HOME、临时 Profile、随机端口。没有使用生产凭据，也没有外部 Provider 调用。模型输出是原有 stub，不能当成真实模型兼容性验收。

## 可复现入口

```bash
node --test test/*.test.mjs
node tools/sync-client-locales.mjs --check
node tools/build-components.mjs --output dist/magi34-ui
node tools/check-components.mjs dist/magi34-ui --require-clean
node tools/audit-ui-scope.mjs <alpha.1归档目录> dist/magi34-ui scope-audit.json
MAGI_UI_LEGACY_ARCHIVE=<稳定3.3归档> node tools/test-component-ui-runtime.mjs dist/magi34-ui
```

需要 Node >=22.12、与 rc.3 匹配的宿主模块、固定 pnpm 10.32.1、已有 Chromium。测试调用原生 PluginManager 和 Loader，保留原生组件开关，不模拟运行状态；临时验收 fixture 不进入发行包。

## 覆盖与证据

单元回归 333/333（原 329 + 4 个运行状态投影边界），无失败。另补跑原有组件回归入口的 14 项场景（包括可选功能故障、独立包回滚与不兼容组件拒绝），同样通过且无外部调用。该入口现在从发行清单读取版本；独立更新时显式声明 Core 的根级 peer，短临时归档路径避免 pnpm 编码文件名过长。组件 UI 实测输出在 `release-artifacts/magi34-ui/ui-result.json`；包更新证据在 package-updates.json。

|用户要求|实际检查|
|---|---|
|主插件 MAGI|原生主卡及详情标题，未回退到 npm 名|
|中文说明与技术身份|读取宿主三语 meta；详情 npm name 与原生技术行 ID 保留|
|重复名称可辨别|完整保留旧包；仅旧包显示“MAGI 三贤人”，新 UI 为“MAGI 界面”；旧详情有回滚说明|
|外层关闭但 Suite 运行|实际 Loader active + 独立入口 false；组件详情显示“已随 MAGI 运行”|
|Core + UI|关闭 Suite，独立启用 Core/UI，基本原生三票完成|
|Synthesis 停用/恢复|原生浏览器组件开关两轮，Core 可投票、恢复一实例|
|Agent Bridge 停用/恢复|同上；不修改联动策略或权限|
|Core 依赖边界|停用后 Core 服务不存在，其依赖无 active 实例；恢复后可运行|
|Suite 关闭|没有独立入口时全部 MAGI 组件真正停止|
|Code Review 更新/回滚|真实 pnpm 归档 3.4.0-alpha.2.ui-test.1 → alpha.2；Core 路径、inode、哈希不变|
|卸载/恢复|真实移除 Code Review 直接依赖入口，Suite 仍保留传递依赖；恢复后一个 active 实例|
|设置入口|原生设置左侧仅 1 个 MAGI；内部 5 页签|
|三语|zh/en/ja 原生列表、详情截图，浏览器异常 0；宿主日文 fallback 限制见主报告|
|持久数据|先生成 stub 表决，逐项核对原历史、路由、人格哈希与策略；启停及重启后保留|
|核心逻辑无回归|原回归全通过，多次停用增强后的 stub 三票成功；归档比较只允许版本注册字符串变化|

单元故障覆盖包括：选择状态不等于 active、缺失/停用实例、pending、failed、独立运行、重复 active；状态读失败不宣称运行。异步 UI 状态最多按两秒刷新，读取期间显示不可确认。未声称对用户做了可用性访谈；“普通用户可理解”依据是完整列表可区分名称、明确独立入口说明、详情实时事实和经过真实开关验证的操作路径。

## 截图

全部来自此隔离宿主的真实浏览器，没有隐藏列表元素或伪造状态。完整视口 1440×2000，无账户引导遮挡，无私人议题。

- zh-installed-list.png / en-installed-list.png / ja-installed-list.png：完整原生插件列表。
- zh-suite-detail.png / en-suite-detail.png / ja-suite-detail.png：完整 Suite 详情、状态解释及原生组件开关。
- zh-dsh-plugin-magi-synthesis-detail.png：独立入口关闭，实际随 Suite 运行。
- zh-dsh-plugin-magi-detail.png：旧版回滚条目说明。
- magi-synthesis-off.png / magi-agent-bridge-off.png / core-disabled-native.png：真实停用状态。
- zh-single-settings.png：唯一设置入口与五页签。

截图、JSON、回归日志与范围审计打成独立验证附件；旧版生产只读核查只交付脱敏条目身份，不交付私人页面截图或配置。
