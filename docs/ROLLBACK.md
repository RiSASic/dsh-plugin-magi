# 回滚

1. 取消运行中的评测，停止隔离测试 Host。实际使用的 Web Profile 本轮未升级，无需回滚。
2. 已部署实验包的 Profile 先完整备份，再用 DSH `plugin --profile <测试profile> add <旧MAGI归档> --ignore-scripts --offline --save-exact` 安装已知可用的 3.0 私有包；不得用远程上游覆盖本地成果。
3. 旧版原有 settings.json、v3/profiles.json、v3/policy.json 结构保持不变；3.1 新文件 preferences31.json、business-usage.json、evidence/、evaluations/可保留为只读备份，旧版不读取。
4. 若要撤销实验期间用户实际修改过的路由、人格或策略，应停止 Host 后从同一时间点的完整备份恢复。不可只恢复 revision 或覆盖单个 Prompt 文件导致哈希不一致。
5. 重新启动后确认加载版本、三路 Provider/Model、人格哈希、默认场景、网关和审批状态。恢复不自动开启网关或扩展白名单。

源码回退使用保存的 Git 分支/bundle，先保护用户未提交更改，不执行 reset --hard。隔离安装/卸载测试会验证其他插件条目与配置不受影响，但合成旧版本归档测试不等同所有历史版本的数据兼容证明。

## alpha.2 回到 alpha.1

实际Web未升级，无需回滚。已用于隔离实验的Profile先取消任务、停止自己的Host，完整备份 Profile包/lock、cordis.patch.yml、.magi（以及自定义 ledgerDir/dataDir）。保留新轨迹及证据作为审计，不删除用户人格或整个数据目录。

alpha.1 的严格设置schema不识别新增字段和场景枚举，不能只替换插件包而继续读取alpha.2配置。优先恢复同一Profile升级前的 preferences32.json 备份，再使用官方安装器安装已知 b0c47be 对应 alpha.1 归档；其他人格、路由、证据/账本文件本轮没有结构迁移。

没有旧配置备份时，可在Host停止后，将 settings32 API导出的文档或磁盘 preferences32.json **复制到隔离目录**，导出一个新的兼容文档：

```sh
node tools/magi32-settings-export-alpha1.mjs exported-preferences32.json new-alpha1.json
```

工具只写不存在的新文件，不替换活跃配置。它移除 enabled/checkCriticalEvidenceConflict/omission；inherit删除、on映射默认协议、off映射independent。总开关原为关闭时，所有旧协议及代码审查协议均映射independent，防止旧版没有总开关而意外启用质询。revision递增。检查新文件后，在停止的隔离Profile中替换 preferences32.json，再安装alpha.1归档并验证三路路由/人格/历史/审批；保留alpha.2完整备份用于恢复。

自动测试覆盖迁移重启、导出映射和独立模式保持；真实DSH安装器回滚fixture仍只是安装生命周期验证，不等价于每个历史Profile的完整兼容性证明。不得用 reset --hard 或上游源码覆盖本地成果。
