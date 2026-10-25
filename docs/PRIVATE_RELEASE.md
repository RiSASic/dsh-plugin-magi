# MAGI 3.0.0-beta.3 私有预发布

日期：2026-10-25。目标Ritacuk/dsh-plugin-magi-private必须保持Private，旧tag和Release保留、不覆盖、不强推。

## 解决的问题

beta.2的精确版本枚举拦下DSH0.2.1-rc.3。beta.3改为有界0.2.1系列策略：`0.2.0-rc.2 || >=0.2.1-rc.2 <0.2.2-0`，engines.dsh与所有DSH peers一致。已测三个版本，后续0.2.1被策略接纳但未冒称实测；不承诺全版本兼容。

增加宿主接口探测；强制网关缺失guard或原生审批时拒绝启动，不静默退化。无数据迁移，不重置用户配置，自动化默认关闭。详见DSH_COMPATIBILITY。

## 验证

三个已测版本各110/110。rc.3通过tgz安装／运行／重复安装／不兼容拒绝／模拟回滚／更新／卸载与数据保留；完整DSH Web和认证浏览器单次批准原生write通过，重放400、浏览器异常0。LlmRuntime使用三个合成Provider，未测付费模型服务或其他设备。

包白名单包含运行文件、23模板和审定文档，不含node_modules、DSH runtime、生产依赖、凭据、用户人格／历史／策略授权、测试路由或Chrome缓存。

## 发布与维护

`pnpm release:private`只能在独立checkout、匹配锁文件依赖和Chrome的环境执行；禁止安装到源码共享node_modules链接。脚本检查Private、origin、分支、干净工作区、runtime身份、安全、测试、包、安装及真实Web，再非强制推送和发布。GitHub Actions三版本矩阵通过后才在rc.3锁定环境完成同样验证并创建私有预发布。

新增compatibility-probe.yml可手动测试后续0.2.1版本，不自动修改配置或发布。无定时任务、npm publish或公共部署。

资产：dsh-plugin-magi-3.0.0-beta.3.tgz、SHA256SUMS。目标URL：https://github.com/Ritacuk/dsh-plugin-magi-private/releases/tag/v3.0.0-beta.3。

安装更新见CROSS_DEVICE_INSTALL；回滚见UPDATE_AND_ROLLBACK。rc.3上不能直接安装beta.2或beta.1；可停用卸载MAGI并保留数据，保持DSH不降级。
