# MAGI 1.0.1 部署、备份与回滚

目标 DSH 0.2.1-rc.3，六组件全部 1.0.1。此轮用户最后授权完成后部署和上传；开发与隔离测试本身不构成生产已更新的证明。实际安装提交、六包 SHA256、浏览器和 Provider 状态由发行附件 DEPLOYMENT_VERIFICATION.json 记录。

## 归档与来源

使用 Private GitHub v1.0.1 附件或本地 `dist/magi101`，必须同时取得六 tgz、BUILD.json、SHA256SUMS 及安装工具。BUILD.json.sourceCommit 必须等于标签最终提交，sourceDirty=false，六包版本均 1.0.1。不能拿候选目录或旧 tar 文件冒充正式版本。

```sh
sha256sum -c SHA256SUMS
node tools/check-components.mjs dist/magi101 --require-clean
```

标签与 Release 内容一致；target_commitish 使用提交 SHA，不使用陈旧分支。旧 v1.0.0 标签、Release 和归档原样保留。离线总包包含相同六 tgz，不产生第七个 npm 组件。

## 生产前检查与完整备份

核对生产 Profile、监听进程、DSH 版本及六包。`stable-preflight.mjs` 核查有效 DSH_HOME/Profile、3080 监听 PID、活动回合、待审批、MAGI 任务、子进程和出站连接。存在活动任务时不得重启。

`backup-stable.mjs` 备份整个 Profile（包括 node_modules、锁文件、配置与所有人格）、外部账本/检查点、原 1.0.0 安装包、原启动参数和环境。目录必须私有，禁止上传。逐文件哈希与符号链接目标核对后，再复制到临时恢复目录逐项复验。

本轮备份预演发现 Node cp 默认改写相对符号链接，首次备份被拒绝；修复为 verbatimSymlinks 后，Profile 17,391 项、账本 26 项、原归档 7 项恢复比对通过。失败备份未用于安装。生产当时仍运行 1.0.0。

参数示例：

```sh
node tools/backup-stable.mjs PROFILE LEDGER ORIGINAL_ARCHIVES NEW_PRIVATE_BACKUP HOST_PID
```

不要只备份 package.json，不要把运行环境、会话或凭据提交到仓库。

## 从 1.0.0 安装

先在原 Profile 的完整隔离副本演练，设置独立 DSH_HOME，保留原生产目录。发现旧单体 dsh-plugin-magi 时安装器明确中止；先备份，再由用户明确停用/迁移旧单体。安装器不会删除它或其数据。

生产再次核查空闲后，正常 SIGTERM 停止已识别的生产 Web。重启工具按 cwd 和有效目标进程筛选，不能停止别的隔离实例或其他 Node 程序。将经校验的正式归档复制到持久包目录，再运行：

```sh
node tools/install-stable.mjs PROFILE ARCHIVE_DIR DSH_LIB_BIN PRIVATE_LOG_DIR BACKUP --production
node tools/clean-legacy-config.mjs PROFILE DSH_LIB_BIN BACKUP
```

安装调用 DSH 官方 plugin add --ignore-scripts --offline --save-exact，限定 MAGI 依赖集合并恢复完整 Profile 清单/锁文件；验证非 MAGI 文件未变、Core 使用宿主同一 peer 实例。禁止手工覆盖 node_modules，禁止升级 DSH 或其他插件。

清理工具只移除指定 MAGI 配置中的惰性 Token/费用字段。Host patch 用最小行删除，并校验除预期清理外语义完全相同；不改写其他插件的文本。旧账本及 business-usage 历史不重写，reservedTokens 在诊断中仅以 legacy/inactive 呈现。路由 Provider/Model、人格正文、安全策略、质询默认协议保持。已有 maxCalls=9 不自动升为 12；新配置默认 12 仅用于容纳有界字段提取。

正常启动原 DSH，核对 3080、六包 gitHead/字节、唯一设置入口、Client source marker、三票及质询/综合器状态。对原生工具进行公开中性议题验证，不以能打开页面代替实际 Provider 验证。核对原账本前缀、检查点、人格和路由。测试驱动器只在独立隔离环境运行，不永久加装到生产。

## 回滚

先把故障版本期间的新账本、检查点和有效审议另外备份，防止丢失新记录。确认无活动任务后正常停止该 Web。用保留的 1.0.0 官方安装器和原六包恢复插件，或将完整经校验的生产快照逐字恢复到相同 Profile/账本位置；保留新版本记录副本。用原启动参数/环境正常启动并核对 3080、六包 1.0.0、原人格/路由/Policy 与历史。

恢复原 preferences32 快照，防止用户在新版本将 maxCalls 调整到 12 后被旧版的 9 次设置校验拒绝。旧版本不识别的新诊断桶可导致诊断降级，不能据此删除用户账本；完整快照回滚已包含旧诊断格式。不要恢复已经消费的执行授权来重复执行。

GitHub 上传失败不应自动回滚已验证的生产安装；保留本机归档和校验，单独完成远程操作。最终远程仓库必须仍为 PRIVATE，从已验证祖先的维护线安全创建 main 并设为默认；不强推、不改写 v1.0.0。

## 本机实际交付

2026-10-30 已按用户授权完成：生产 Profile 六组件 1.0.1，正式运行源码 9341e03，Web 3080 正常，其他插件文件变化 0。生产设置只移除 cordis.patch.yml 的 maxTokens、settings.json 的旧路由 maxTokens、Policy 的 maxTokensPerTask；其余路由/人格/策略语义及历史保持。

完整稳定版备份与恢复证明保留于本机私有目录 magi101-20261029-v2；校准最终发布元数据前又备份 magi101-20261030-metadata，以保留新增有效审议。正式六包持久目录为 ~/.dsh/packages/magi/1.0.1-9341e03；1.0.0-bd9e51e 未改动。安装、浏览器和 Provider 收据公开摘要见 maintenance101/，私有日志/截图/启动环境不上传。

Private v1.0.1 已创建，target_commitish 和附注标签均为 9341e03；新默认 main 可追溯该发布提交。后续验收文档提交不改变已安装组件或标签。
