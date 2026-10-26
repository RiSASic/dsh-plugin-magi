# 本机升级部署（3.3.0-beta.2）

> 本机维护窗口执行。严禁在用户禁止重启时停止/重启 DSH。

## 前置

1. 确认当前运行版本与包/数据源。
2. 备份仅授权范围：MAGI `settings/`、人格、路由、五场景、账本、审批 policy、审计、旧 tgz；不复制凭据、完整进程环境或无关 `state/storages`。
3. 逐字节恢复校验；旧 tgz 与已安装插件逐文件一致。
4. 通过隔离 Profile 安装候选包并跑 `npm run test:web`。

## 正式安装

停止目标 Web Host 必须在用户明确允许的维护窗口进行，且失败不得 SIGKILL。然后用官方安装器：

```bash
dsh --version
dsh plugin --profile web add "$PWD/dist/dsh-plugin-magi-3.3.0-beta.2.tgz" \
  --ignore-scripts --offline --save-exact
dsh --profile web --dump-config
```

用原 Node、cwd、`web --no-open` 参数和环境重启；登录 URL 只写入受限日志。不要直接覆盖 `node_modules`，不要修改 DSH 核心或其他插件。

## 验证

- Host 诊断与 Client `data-magi-client-version` 均为 `3.3.0-beta.2`。
- 五个 MAGI 设置分区、主页面顶部清理、记录抽屉、自动保存。
- 三路模型路由、三份人格哈希、五场景、账本行数、Policy/白名单与审批策略保持不变。
- 端末字体加载且不污染 DSH/设置/详细模式；案件标题正确。
- 深/浅色、宽/窄屏、三语、关闭重开、重启、停用/恢复。
- 浏览器异常 0；外部模型调用 0。

## 本轮状态

实际 Profile 仍为 3.3.0-beta.1；用户已明确禁止停止/重启 DSH，因此本轮没有替换运行中的 Profile。备份与隔离验证已完成，待维护窗口执行安装和重启。
