> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 安装与验证

本轮交付版本：3.3.0-beta.3.core.1，维护分支 magi-core-decoupling。实际 Web Profile 尚未升级。`dist/BUILD.json` 记录源码提交、归档路径及 SHA256；安装前核对版本和哈希。

## 先在隔离副本复验

不要通过工作树中指向宿主的 node_modules 链接安装依赖。独立检出后安装锁定的 DSH 0.2.1-rc.3 开发依赖，或用 MAGI_DEV_MODULES 引用精确版本的只读缓存。不要重建整个实际 Profile 依赖。

```sh
npm test
npm run locale:check
npm run security:check
npm run package:check
npm run test:package
npm run test:web
npm run test:core:web
# 可选，明确产生少量真实调用；默认测试不会运行
node tools/test-core-provider.mjs --allow-live
```

`tools/build-verified.mjs` 只从干净、已提交的源码构建，不打包测试注入器、凭据、运行数据或 node_modules。用户人格、五场景、语言、质询/综合器、Evidence 和 Policy 格式无需迁移，默认金额预算仍关闭。

## 实际维护步骤（尚未执行）

1. 检查实际 Profile 是否有 Agent 任务、模型请求、投票、评测或待审批。确认有可恢复的完整备份，包括自定义 dataDir 和 ledgerDir，而不只是 Profile 内文件。
2. 若需停止或重启正在使用的 DSH，先取得该次维护操作的用户授权；使用原有正常停止/启动流程。不要强制杀进程。
3. 保存 Profile 的 package/lock/cordis.patch.yml、MAGI 数据/人格和当前已知可用归档。保留权限，不把凭据和私有历史提交 Git。
4. 在维护窗口内，通过官方安装器安装本地归档：

```sh
dsh plugin --profile web add ./dist/dsh-plugin-magi-3.3.0-beta.3.core.1.tgz --ignore-scripts --offline --save-exact
```

5. 正常启动，检查实际插件版本、单设置入口/五标签、三路 Model 与人格哈希、五场景、既有历史、Policy 白名单、Auto review 共存及审批。先做只读检查，再由用户按需发起少量表决；不要自动批量评测。
6. 成功结果应显示 saved；若显示 unsaved，结果仍可查看，但不得拿它作为执行授权。原生权限仍由 DSH 决定。

本轮已完成临时 Host/浏览器、包生命周期与备份恢复演练；它们不表示已取得真实 Host 维护重启许可。回滚见 ROLLBACK.md。
