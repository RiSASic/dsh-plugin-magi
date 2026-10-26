# 隔离部署与复现

实验版本不得直接发布正式版本或替换正在使用的 Web Profile。真实模型评测也不随安装启动。依赖必须与 package.json 的开发版本一致，禁止在已安装宿主 node_modules 上打补丁。

```sh
# 当前工作树使用共享依赖链接时，推荐一次性隔离验证
MAGI_CHROME="$CHROME_BINARY" node tools/verify-isolated.mjs

# 或在独立检出目录安装锁定依赖
pnpm install --frozen-lockfile --ignore-scripts
npm test
npm run security:check
mkdir -p dist
npm pack --pack-destination dist --ignore-scripts
npm run package:check
npm run test:package
# MAGI_CHROME 指向本机 Chrome/Chromium 可执行文件
MAGI_CHROME="$CHROME_BINARY" npm run test:web
```

test:package 与 test:web 创建全新临时 DSH_HOME/Profile，使用真实 DSH 安装器和宿主。它们不复制账号密钥、真实会话、自动审批白名单或生产配置；模型适配器/llmMode 使用离线数据。浏览器截图和机器可读结果保存在环境变量 MAGI_ARTIFACT_DIR 指定的目录，测试结束删除临时 Profile。

升级实际 Profile 前需备份 `.magi`、cordis.patch.yml、Profile package/lock 和当前插件归档；先在隔离副本验证自定义人格/三路模型/默认场景完全保留。确认 TEST_REPORT 中未通过项满足使用要求后，再由用户决定实际升级。本次不操作实际 Profile。

模型评测的 start 需要 mode=live、confirmLive=true，并需要可审计的路由及预算；来源与费用无法确认时不得显示 0 成本或收益。普通离线命令见 EVALUATION_PROTOCOL.md。

## 3.2.0-alpha.2 隔离交付

本轮正式Web Profile仍保留3.1.0-alpha.1。候选只在临时Profile验证，不推送Release，不改审批/白名单。源码分支 magi32-cross-examination-alpha2，基于 b0c47be；保留 magi32-deliberation-findings 分支不动。

将 CHROME_BINARY 设为本机可用的 Chrome/Chromium 路径后执行（脚本自行创建临时DSH_HOME、安装并启动真实Web，结束删除测试Profile）：

```sh
MAGI_CHROME="$CHROME_BINARY" \
MAGI_ARTIFACT_DIR=release-artifacts/alpha2-final node tools/verify-isolated.mjs
node tools/eval-cross-run.mjs
node tools/security-check.mjs
```

隔离验证产物为 release-artifacts/alpha2-final/dist/dsh-plugin-magi-3.2.0-alpha.2.tgz；日志与截图在同目录。不要在源码根目录的共享node_modules链接上安装依赖。

若需手动保留测试环境，应使用独立DSH_HOME与测试Profile，在该环境执行官方安装器：

```sh
DSH_HOME="$MAGI_TEST_HOME" dsh plugin --profile web add \
  "$MAGI_CANDIDATE_ARCHIVE" --ignore-scripts --offline --save-exact
DSH_HOME="$MAGI_TEST_HOME" dsh --profile web --host 127.0.0.1 --port 0 --no-open
```

MAGI_TEST_HOME 必须为新建隔离目录，不能指向 ~/.dsh；归档路径使用本次产物绝对路径。首次迁移只补 preferences32 两个开关字段，总开关关闭；已有自定义协议仍保留，需用户明确启用后才执行。真实调用不是安装步骤，另按 MAGI_32_EVALUATION.md 审查并手动启动。
