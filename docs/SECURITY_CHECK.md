# 私有发布安全检查

日期：2026-10-22（Asia/Shanghai）。推送前核对 Git 已跟踪／未跟踪内容、全部可达提交历史、提交消息、忽略规则、package.json、profiles、docs、脚本与测试夹具；包生成后再次逐项检查。

## 保护与分发边界

开始前完整备份源码和 `.git`，包括未跟踪／忽略文件；在临时目录解压并比较 229 个文件／链接的内容 hash、权限与链接目标，恢复验证通过。备份位置、校验和与原始日志仅在本机私有交付记录中保存，不进入安装包。

原许可证保留；已有源码不重置、不清理、不切换 main，不重写历史。origin 指向指定私有仓库；upstream fetch 保留原作者地址、push URL 设置为 DISABLED。

`.gitignore` 忽略环境文件、credentials、私钥、运行数据目录、node_modules、包与备份、日志及 Zone.Identifier。旧 docs/evidence、archive-v2、TEST_REPORT、DEPLOYMENT、ROLLBACK 含真实本机路径、调用路由、历史投票与其他项目布局，完整保留本机，排除提交和包。下载 ZIP 和 Zone.Identifier 已移动到源码外的私有备份目录。

安装包采用严格白名单：运行 JS、locale、图像、bundle patch、许可证、README、审定的十份文档和 23 个静态模板文件。不得包含 `.git`、环境／凭据、settings／policy／审批授权、账本、聊天记录或本机验收附件。用户数据不是 `profiles/` 中的出厂模板。

## 扫描与人工判断

`node tools/security-check.mjs` 扫描当前文件、全部可达历史 blob 和提交消息，输出位置而不输出密钥。GitHub token、常见 Provider key、私钥、带凭据 URL、显式赋值凭据均作阻塞项。历史中的真实密钥一旦发现，停止推送；先撤销／轮换，再制定历史清理方案，绝不自行强推。

两处测试假密钥有精确的“文件＋固定字符串”例外，专门验证凭据拒绝功能；不对整个 test 目录豁免。预览 ledger.sample.jsonl 为上游已有合成 stub 数据，内容对应代码内的模板，不是用户真实聊天；不进入运行包。

扫描未发现真实密钥匹配项。启发式扫描不证明任意编码／未知格式的凭据绝不存在，还必须人工审查暂存 diff、文件列表与包内容。下载 ZIP 的内容清单已在本机检查，不作为源码或 Release 资产分发。

合法绝对路径例子（例如 `/absolute/path/to/profile/magi-data`、Windows 示例）保留；实际设备 home 路径在分发文档中改为环境变量。旧本机报告独立保存，不粗暴删除含路径的源码。

## 本次依赖检查中的意外与恢复

初次 pnpm 11 test 自动安装到源码所链接的共享依赖目录，改写三个 DSH peer 入口并新增元数据／依赖目录。已恢复三个入口到原安装，隔离保存自动产生的文件，并恢复受影响的 CLI 入口指向原安装的程序。随后原环境 103/103 通过。后续安装／锁定／打包在全新构建目录进行，pnpm-workspace.yaml 禁用脚本执行前隐式安装；未批准或执行依赖构建脚本。

原始 46 个运行／模板文件与开发前备份逐项比较，内容完全一致。

新依赖环境固定 pnpm、DSH、Cordis 和锁文件；测试需要的 host 包显式声明为 devDependencies。依赖安装使用 ignore-scripts，原生终端模块未验证构建。此选择不妨碍本插件的离线包与工具链测试，但不等同整个 DSH 原生终端验收。

## 发布门槛

发布脚本及 Actions 要求仓库精确匹配且 Private；拒绝 dirty 工作区、错误版本／origin、失败测试或异常包成员。先校验源，再校验 tgz；不 npm publish、不公共部署、不向 upstream 推送、不覆盖已有 Release 资产。

## beta.2 兼容性修复

源码与.git再次完整备份并恢复校验330项。新版本仍保持运行文件白名单，不带DSH核心；engines/peers只允许两个已测版本。测试专用Web插件、合成Provider、临时Profile数据、Chrome缓存和授权均不进入tgz。未修改DSH主程序和其他插件代码；正式持久化MAGI数据与任务开始时hash一致。依赖安装全部在独立构建目录，不触碰旧共享node_modules。

## beta.3（2026-10-25）

修改前再次完整备份源码并恢复校验，另保存正式Profile配置副本和指纹。新范围只覆盖0.2.1补丁线，不无限放开；缺少认证／guard／原生审批不静默启用强制保护。未改动正式Profile安装、主程序、其他插件或共享依赖。第三方调研仅阅读公开文档和源码，没有执行第三方项目、复制实现或导入依赖。
