# 更新、回滚与卸载

所有步骤只针对指定 Profile；先退出该 Profile 的 DSH。先按 CROSS_DEVICE_INSTALL 做本机私有备份，保存旧版 tgz 与 SHA256SUMS。不要用全局包安装替换 DSH peers，不复制其他设备的凭据或审批策略。

## 更新

按 CROSS_DEVICE_INSTALL 下载并校验新版本，然后执行：

```bash
PROFILE=web
VERSION=3.0.0-beta.2
dsh plugin --profile "$PROFILE" add "$PWD/dsh-plugin-magi-$VERSION.tgz" --ignore-scripts --save-exact
dsh --profile "$PROFILE" --dump-config
```

DSH 更新同一个包与 bundle。核对单一 `id: magi`，保留 Profile overrides；首次启动检查场景、人格与历史，完成离线验证后再调用真实模型。不要同时运行两个实例共享 dataDir。

## 回滚

beta.1 只声明兼容 DSH 0.2.0-rc.2，不能在 0.2.1-rc.2 上回装 beta.1，也不能通过 allow-version 绕过。beta.2 的 index.js、lib 和出厂模板与 beta.1 相同，没有迁移数据 schema。若 0.2.1 上需停用本次修复，停止宿主并卸载 MAGI、保留全部本地数据；待已验证兼容的修复包再装回。保持 DSH 主程序不变。下述旧包回滚只适用于声明和数据 schema 都兼容当前宿主的版本。

先停止宿主，并另做一份当前状态备份。对于兼容相同数据 schema 的上一版本，在其下载目录执行：

```bash
OLD_VERSION=3.0.0-beta.2  # 替换为实际曾安装并验证过的旧版本
sha256sum --check SHA256SUMS
dsh plugin --profile "$PROFILE" add "$PWD/dsh-plugin-magi-$OLD_VERSION.tgz" --ignore-scripts --save-exact
dsh --profile "$PROFILE" --dump-config
```

仅降级代码会保留现存人格、Provider 凭据和历史，不会恢复旧审批令牌。3.0 的瞬时动作许可不跨进程复活。跨 schema 降级不保证安全；不要用旧数据快照直接覆盖更新后的用户记录。需要完整恢复时先把当前 Profile 改名保留，再把已校验的本机私有快照解压到新的恢复目录，人工核对数据差异后再切换。外部 dataDir/ledgerDir/personasDir 需分别处理。

自动化演练用特殊版本号的合成旧包，验证安装机制及数据不变；它不代表官方曾发布该版本，也不证明所有历史版本数据兼容。

## 卸载

```bash
npm_config_ignore_scripts=true dsh plugin --profile "$PROFILE" remove dsh-plugin-magi
dsh --profile "$PROFILE" --dump-config
```

确认 bundle 与 Loader 均消失。若有旧手工 insert／配置层引用 magi，先备份并移除对应项，避免缺包错误。保留设备的 `.magi`、自定义 dataDir、人格和历史；除非用户明确决定永久删除，不清理这些数据。移除 MAGI 后其他 DSH 原生权限仍照常工作，MAGI 网关约束随插件停止。
