# 回滚

1. 取消运行中的评测，停止隔离测试 Host。实际使用的 Web Profile 本轮未升级，无需回滚。
2. 已部署实验包的 Profile 先完整备份，再用 DSH `plugin --profile <测试profile> add <旧MAGI归档> --ignore-scripts --offline --save-exact` 安装已知可用的 3.0 私有包；不得用远程上游覆盖本地成果。
3. 旧版原有 settings.json、v3/profiles.json、v3/policy.json 结构保持不变；3.1 新文件 preferences31.json、business-usage.json、evidence/、evaluations/可保留为只读备份，旧版不读取。
4. 若要撤销实验期间用户实际修改过的路由、人格或策略，应停止 Host 后从同一时间点的完整备份恢复。不可只恢复 revision 或覆盖单个 Prompt 文件导致哈希不一致。
5. 重新启动后确认加载版本、三路 Provider/Model、人格哈希、默认场景、网关和审批状态。恢复不自动开启网关或扩展白名单。

源码回退使用保存的 Git 分支/bundle，先保护用户未提交更改，不执行 reset --hard。隔离安装/卸载测试会验证其他插件条目与配置不受影响，但合成旧版本归档测试不等同所有历史版本的数据兼容证明。
