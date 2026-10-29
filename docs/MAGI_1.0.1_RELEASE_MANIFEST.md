# MAGI 1.0.1 发行清单

仅六个 npm 组件，全部 1.0.1、private=true、repository 指向 Ritacuk/dsh-plugin-magi-private，Core SDK API 1，宿主 DSH 0.2.1-rc.3。

| 归档 | 字体分发 | 许可 |
|---|---|---|
| dsh-plugin-magi-core-1.0.1.tgz | 无 | MIT、无字体专属 notice |
| dsh-plugin-magi-ui-1.0.1.tgz | MAGI Terminal Serif OFL 子集 | MIT、SIL OFL 1.1 原文及署名 |
| dsh-plugin-magi-agent-bridge-1.0.1.tgz | 无 | MIT、无字体专属 notice |
| dsh-plugin-magi-synthesis-1.0.1.tgz | 无 | MIT、无字体专属 notice |
| dsh-plugin-magi-code-review-1.0.1.tgz | 无 | MIT、无字体专属 notice |
| dsh-plugin-magi-suite-1.0.1.tgz | 无 | MIT、无字体专属 notice |

BUILD.json 记录最终提交、脏树状态、六包 SHA256 和字节数，SHA256SUMS 用于安装前复核。完整离线总包 magi-suite-1.0.1-offline.tar.gz 包含相同六归档及上述清单、安装/备份/配置清理工具和维护报告。总包另附 SHA256；不是额外组件。

Suite 分发本轮修复后的维护脚本源文件；Core/Suite 包含四份 1.0.1 报告和中性测试截图。测试工具须在具备开发依赖的源码环境运行，不能把仅安装六运行包视为已经装好 Chromium/测试依赖。

正式发布门禁：干净源码、包内 gitHead=标签提交、六包离线安装、许可和安全检查、生产实际验收、Private 仓库验证、--target 最终 SHA、标签远程回读。v1.0.0 标签、Release ID、附件 ID/digest 和本机稳定包逐项保留。远程完成证明附 REMOTE_VERIFICATION.json；冻结源码文档中的本地准备状态不能替代该证明。
