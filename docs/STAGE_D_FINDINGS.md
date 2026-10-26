# 阶段 D：专业代码审查

CodeReviewEngine 支持明确文件窗口、限定文件的工作区 Git Diff、当前检出终点的提交范围、已在隔离工作树应用的待合并补丁、登记检查输出及已有 Finding 的修复复核。默认关闭，必须启用 Finding 和 EvidenceBroker。

生产代码没有 child_process 或独立工作区文件读取代理。createCodeCollector 仅通过真实 Agent 的 ToolRuntime read/bash，原生守卫和审批继续生效。限制文件数、代码字节及行窗口，不默认上传整个仓库。拒绝越界路径、敏感路径与可识别凭据。Git 只调用明确的只读命令，使用literal pathspec防止通配符扩大范围，禁用 external diff/textconv/hooks/fsmonitor并忽略子模块递归，不读取远程凭据或发起网络。缺少 bash 或 ToolRuntime规范value中的stdout/exitCode契约时失败关闭，不猜测执行。默认每个文件100行，宿主更小上限可使采集被拒绝；用户可选择更小窗口。

提交范围只接受明确 commit 哈希，终点必须等于当前 HEAD。审查任意历史终点需要用户在隔离工作树检出该版本，不能拿当前文件冒充历史文件。patch 必须匹配所选文件的实际工作区 Diff。记录 repositoryId、commit、Diff SHA、tracked状态 SHA、代码窗口 SHA、时间和 EvidencePacket ID；完成后重新采集，变化时标 stale/incomplete。状态记录仅跟踪已跟踪文件，明确不声称覆盖全部未跟踪文件。

三角色保持 code 人格：正确性/边界/测试/性能证据，安全/稳定/数据损害/回滚，隐藏假设/复杂度/更简实现。输出结构化 Finding；每项文件、行范围和逐字 anchor 必须命中已授权冻结窗口。定位只证明代码存在，不证明缺陷成立。不存在/歧义位置进入 leads，不产生已定位缺陷。

重复相同 fingerprint 保持 ID，行插入更新 occurrence；明确 rename 映射可保留身份。文件移动或语义不确定只提供 possibleDuplicates，不擅自合并。当前内置 Git 采集器保守不自动推断 rename，文件移动会进入人工候选。

High/Critical 主张存在明确 yes/no 冲突时可进入 C 的非计票复核；没有报告某缺陷不等于否认缺陷。否定性报告不单独生成缺陷。质询不把漏洞投票为真，冲突 Finding 保持 needs_information。

修复验证执行顺序：定位原 Finding、取原代码/证据、重新读取当前代码、生成旧/新变化记录、执行原错误条件检查、调用用户登记的 targeted/regression 检查、重新采集防止过期，然后以 revision 原子提交状态。Agent 只能提供检查 ID，不能把 shell 文本当作临时测试授权。仅允许设置中保存的明确 node --test 文件命令，仍通过原生工具审批；不自动安装依赖。

内置独立错误检查器目前仅支持简单单函数 reduce-empty（唯一 reduce、明确0初始值、函数身份和位置可定位）。其他规则保持待验证，提供 trusted conditionCheck 扩展接口，不凭“测试通过”一概宣布全部缺陷已修复。测试失败或原错误仍在时保持未解决。模型调用成本和真实质量未做付费测试。

清理只删除用户明确选定的已结束审查快照，保留 Finding 生命周期和 EvidencePacket；达到保留上限先停止而不自动丢审计。

原生bash若将检查提升为后台job，不接受其为通过结果；通过同一Agent的原生job_kill请求取消，仍受守卫约束。缺少取消能力或被守卫拒绝时明确报告job ID，需用户在原生任务面板处理，不声称已成功停止。
