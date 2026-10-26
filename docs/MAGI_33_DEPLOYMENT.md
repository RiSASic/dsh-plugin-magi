# 本机升级部署

使用标准DSH插件归档3.3.0-beta.1，禁止复制源码覆盖node_modules，不升级宿主/其他插件，不推送GitHub或发布Release。

隔离验证：

```sh
MAGI_CHROME="$CHROME_BINARY" MAGI_ARTIFACT_DIR=release-artifacts/magi33-final node tools/verify-isolated.mjs
node tools/security-check.mjs
```

本机实际执行次序：确认运行Host、Profile与模块解析 → 验证旧3.1可安装归档 → 停止目标Web Host → 备份加载配置、MAGI设置/人格/账本/证据/Finding/轨迹/Policy及相关宿主审批配置 → SHA256验证并隔离还原 → 迁移幂等检查 → 正式安装 → 重启原Web → 浏览器有限烟雾和策略差异检查。严重错误立即使用回滚流程。

正式安装必须通过当前宿主CLI：

```sh
node "$DSH_CLI" plugin --profile web add "$MAGI_ARCHIVE" --ignore-scripts --offline --save-exact
```

只允许MAGI依赖声明/锁记录变更，其他插件版本和文件保持不变。重启使用原Node、工作目录和环境，启动日志和认证URL仅保存在受限本地备份目录，不公开令牌。最终对外地址沿用原Web，不打印登录token。

验证Host诊断版本与DOM data-magi-client-version一致，加载列表仅一份MAGI。检查三路模型、五场景、原Prompt哈希、账本、质询开关保存/重启、证据/Finding服务、独立综合器配置、三种UI语言及原生审批。实际Profile不启用综合器、不扩大Agent权限，不运行真实危险动作或大规模模型实验。

实际执行状态、备份路径、归档SHA、前后版本及配置比较保存在本机受限部署记录和release-artifacts/magi33-final；不能将隔离成功当作实际升级成功。最终中文交付报告说明实际结果。

## 本机验证补充

实际升级与重启验收已完成，Web地址保持不变。私有备份目录的actual-web-smoke与actual-web-restart保存实际截图和机器结果；截图含用户环境信息，不放入Git或公开发布。

该机安装环境保留全局宿主的peer符号链接。常规离线安装曾在解包MAGI后因其他运行时归档缺缓存退出；验证已安装MAGI全部文件后，通过正式CLI的--lockfile-only完成清单/锁对齐，再用记录的原目标恢复peer链接。其余15090个模块内容/链接核对一致。没有用源码覆盖node_modules，没有更新其他插件或宿主。
