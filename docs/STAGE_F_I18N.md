# 中英日国际化

3.3实现zh-CN/en/ja集中静态资源，补齐旧legacy及C/D英文、日文回退，并迁移主页面硬编码按钮/状态。普通文案不调用模型翻译。

沿用本机DSH 0.2.1-rc.3正式LocaleRuntime的register、bind、getSnapshot/subscribe及addLanguage。插件拥有dsh-plugin-magi命名空间，中文映射宿主zh；日文语言定义（若原先没有）由插件effect拥有，卸载时清理。原生设置与侧栏使用正式locale-aware label。MAGI单独覆盖不写宿主locale.preference，默认inherit。

三条轴：preferences31.language.ui控制界面；output支持input/dsh/zh-CN/en/ja，控制三贤人、质询、Finding prose与综合器回答；prompt固定profile，核心人格正文和版本不复制、不翻译。UI语言来自DSH的冻结语言标签，而非MAGI覆盖。input模式以假名→ja、汉字→zh-CN、其余→en作有限检测，混合或纯汉字日文不能保证自动识别，可手动固定。

公共输出语言指令附加在现有人格/JSON契约之后，不能改变职责、投票规则或权限。单次任务冻结语言；固定中文不因UI切英文而改变。历史原文、引文、ID、枚举、路径、SHA和机器JSON保持原值。语义内容不作实时重译。

界面覆盖主页面、原生设置、三票结果、综合器、证据、评测、质询、Finding及Agent/Gateway审批。已有诊断原文和模型历史作为原始数据保留；错误提供本地化类别提示，原始诊断可随附，不伪装成翻译后模型内容。JSON/CSV/SARIF字段稳定；Markdown提供本地化标题，历史正文不改。

字典键集合一致，英文文案检查无意外中文回退。缺失键通过可预测语言回退/“暂不可用”处理，不直接显示资源键。构建前执行node tools/sync-client-locales.mjs；--check也验证嵌入的Client版本与package一致。
