# Linux / WSL 跨设备安装

目标设备必须已安装 DeepSeek Harness 0.2.0-rc.2 或 0.2.1 系列（rc.2 起）（不是 Debian 的同名分布式 shell）、Node.js >=22.12.0 和 GitHub CLI。本仓库只发布私有 GitHub Release，不通过 npm 安装。engines.dsh 与三个 DSH peer 均限定为 `0.2.0-rc.2 || >=0.2.1-rc.2 <0.2.2-0`；0.2.1-rc.2/rc.3 已实测，后续 0.2.1 版本被策略接纳但不冒称已实测；0.2.2 起拒绝安装；不要使用 allow-version 豁免。

## 下载指定版本

```bash
gh auth login --hostname github.com --git-protocol https --web
gh repo view Ritacuk/dsh-plugin-magi-private --json visibility
VERSION=3.0.0-beta.3
mkdir -p "$HOME/Downloads/magi/v$VERSION"
cd "$HOME/Downloads/magi/v$VERSION"
gh release download "v$VERSION" --repo Ritacuk/dsh-plugin-magi-private \
  --pattern "dsh-plugin-magi-$VERSION.tgz" --pattern SHA256SUMS
sha256sum --check SHA256SUMS
node --version
dsh --version
```

下载目录已有文件时 gh 默认拒绝覆盖；核对已下载文件的校验和即可，无需使用 clobber。仓库访问权限由 GitHub 账号控制，每台设备各自登录。

## 指定 Profile 安装

先退出该 Profile 的 DSH。`DSH_HOME` 沿用目标设备的真实设置，未设置时默认 `$HOME/.dsh`。将 PROFILE 换为目标名称（例如 web），不要对 desktop 保留 Profile 擅自操作。

安装前为现存 Profile 做本机私有备份：

```bash
PROFILE=web
DSH_ROOT="${DSH_HOME:-$HOME/.dsh}"
BACKUP="$HOME/.local/state/magi-backups/$(date +%Y%m%dT%H%M%S)"
(umask 077; mkdir -p "$BACKUP"; if [ -d "$DSH_ROOT/profiles/$PROFILE" ]; then \
  tar -czf "$BACKUP/profile.tar.gz" -C "$DSH_ROOT/profiles" "$PROFILE"; fi)
```

备份含配置、潜在密钥及数据，留在本机，不上传为 Release 资产。默认 ledgerDir `.magi` 相对 DSH 启动工作目录；如账本在 Profile 之外，还要单独备份它。自定义 dataDir/personasDir 也要单独备份。

```bash
dsh plugin --profile "$PROFILE" add "$PWD/dsh-plugin-magi-$VERSION.tgz" --ignore-scripts --save-exact
dsh --profile "$PROFILE" --dump-config
```

DSH 负责登记 bundle；不要再手工 insert 第二个 magi。确认组合结果只有一个 `id: magi`，日志没有 skipped/incompatible MAGI；若重复，先停用旧手工加载层，保留备份后再启动。重复安装相同包仍应只有一个 bundle。

新命名 Profile 初始通常只有 base；需要 Web UI 时应按本机 DSH 的 Profile 初始化流程从 web 模板创建一个全新 Profile，不能用 `--from-default-profile` 覆盖已有 Profile。

## 首次启动与配置

在该设备原有工作目录中启动 `dsh --profile "$PROFILE"`。打开 MAGI，确认五场景、三单元配置和历史界面存在。目标设备自行配置 DSH Provider 凭据，在单元设置选择可用模型。包内只有内置模板，不含主设备人格、路由或审批许可。

安装及升级不启动宿主，不自动迁移凭据，也不启用联动／网关／自动放行。已有 config、dataDir、settings、人格和历史留在设备本地。若从旧版升级，先用同版本在独立 Profile 验证，再运行真实模型最小投票与认证 Web 审批验收。

本次自动化是在同一 Linux 主机的全新 DSH_HOME 验证，不冒称已在另一台物理设备执行。
