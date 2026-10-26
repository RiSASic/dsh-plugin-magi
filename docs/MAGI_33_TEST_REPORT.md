# MAGI 3.3验收报告

基线：8770d32、3.2.0-alpha.2，190/190回归及真实DSH 0.2.1-rc.3隔离Web基线均通过，日志在release-artifacts/magi33-baseline。实际安装原版本另核对为3.1.0-alpha.1。

F1测试覆盖关闭/按需/自动、独立路由、Prompt哈希、冻结快照、三票与原账本不改、反对理由保留、引用完整性、原质询不完整、超时（包括模型目录检查）、预算、取消、JSON失败降级、持久化/重启、幻觉数值拒绝、原生认证/CSRF/只读与历史只读生成。EvalRunner新增第四调用单独预算及三票保真检查。

F2覆盖完整静态字典、英文无意外中文回退、三轴语言分离、固定中文不随英文UI改变、原人格/critical/JSON契约保持、3.1迁移幂等、真实DSH消息DTO、不翻译机器字段和历史。修正了原C/D模型JSON调用将字符串传入createUserMessage的问题，正式契约要求content/source对象；未用Mock结果掩盖Live兼容缺口。

原190项覆盖保留；原先将triad-synthesizer视为未实现协议的断言改为拒绝真正未知协议，新增测试单独验证现在已实现的协议。不得把移除旧非法协议假设当作减少预算安全覆盖。

隔离真实浏览器覆盖中英日主页面与原生设置、三种语言下深浅主题和640px窄屏、路由/人格保存恢复与切语言不变、独立综合器设置与Prompt保存/恢复、按需/自动报告、原投票逐字段不变、固定中文报告配英文界面、重启、插件停用卸载、原生审批/重放拒绝及Finding真实原生检查。脚本仅使用合成数据和Stub，不复制实际密钥或审批白名单。

复现：

```sh
MAGI_CHROME="$CHROME_BINARY" MAGI_ARTIFACT_DIR=release-artifacts/magi33-final node tools/verify-isolated.mjs
node tools/security-check.mjs
```

最终测试计数/日志、实际Web升级前后版本、备份恢复校验、策略对比与实际浏览器结果见该目录及最终中文交付记录。只有实际Profile运行新版本并验证成功才报告升级完成。

Mock与Live：综合器Mock证明接口、预算、原票保真及降级机制，不证明真实模型报告质量。测试中的live transport fixture是本地假stream，不是外部API调用。正式Profile烟雾不自动启用第四模型或启动昂贵评测；若没有实际模型请求，真实Token/费用与模型时延均为未知。

局限：自然语言语义保真不能仅靠结构校验证明；数值检查保守，可能拒绝未显式给出的合理计算；自动输入语言是有限字符规则；旧模型原文、Prompt和原始诊断不会随UI重译；通用数学证明/自动测试调度、长期记忆E未实现。没有公开发布或跨设备升级。

## 候选验收结果

3.3.0-beta.1最终隔离回归212/212：原190项覆盖＋22项F测试。语言同步、包内容、标准安装器生命周期和真实DSH Web浏览器均通过。外部模型请求0，浏览器异常0。截图包括language-{en,ja,zh-CN}-{dark,light,narrow}.png、main-language-*.png、english-ui-chinese-output.png、synthesizer-settings.png、synthesis-report.png；JSON/Markdown附件导出同时保存。

实际Profile验收另外记录，不能用上述结果代替。备份/迁移/实际部署工具仅用于开发者明确授权的本机维护，不作为Agent文件/命令工具提供。
