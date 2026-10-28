# 回滚与数据恢复

实际 Web Profile 本轮未升级，无需实际回滚。维护前已有仓库 bundle、Profile 数据及外部 ledgerDir 备份；备份存放仓库外、仅当前用户可读。隔离恢复演练不触碰实际 Profile。

1. 若未来已安装新包，先检查进行中的 Agent/模型/投票/审批并取得当次维护授权，正常停止 Host。
2. 再备份当前 Profile、全部 dataDir/ledgerDir 和新记录，避免回滚覆盖升级后新增数据。
3. 用官方安装器安装已知可用的 `3.3.0-beta.2.maxtokens.1` 私有归档，核对其来源为基线提交 73b65aa7b1f1a0bc56870418d2d10871816c25c7：

```sh
dsh plugin --profile web add ./known-good/dsh-plugin-magi-3.3.0-beta.2.maxtokens.1.tgz --ignore-scripts --offline --save-exact
```

4. 本轮不迁移配置 schema，不移除旧恢复文件；新结果字段和 revision 是增量，JSONL 仍可按旧格式读取。若需要回到完整原始状态，恢复同一时间点的 Profile 配置、人格 manifest/文件、Policy/审计与账本；不要单独回退 revision 或某个人格文件。
5. 正常启动并检查版本、模型路由、人格哈希、场景、账本记录、强制策略和审批。不要自动开启旧策略或扩大白名单。保留新版本未保存结果的导出副本供人工核对。

源码恢复优先从 bundle 新建独立检出，不使用 reset --hard 清掉用户工作。安装测试验证的是本归档与合成旧版本的生命周期；备份恢复演练另外验证了真实基线 bundle/配置。它不代表每一个历史 alpha 版都能不迁移降级。

故障时同 voteId 重试持久化不重新调用模型。重启后可从 completed checkpoint 恢复有效结果；running 状态不明时返回冲突，禁止未经核实的重复计费或执行。
