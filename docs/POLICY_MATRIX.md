> 历史文档：1.0.0 已移除 MAGI Token/金额预算与 Bridge 强制自动触发。旧行为描述不适用于当前版本；请以 README 和 MAGI_1.0 文档为准。

# 执行政策与授权矩阵

## 默认配置

integrationEnabled=false、reviewPlans=false、toolGate=false、autoExecutePreapproved=false。gateMode=audit 只是新开关启用后的初始记录模式；用户还须手动切到 enforce 才有强制拦截。手动投票不受联动总开关影响。启用/修改安全政策仅能通过宿主认证 Web 写接口，不提供 Agent 策略写工具。

maxAutoReviewsPerTask=2；maxVotesPerTask=3；maxTokensPerTask=120000；timeoutMs=90000；approvalTtlMs=60000。token 使用发送字节数加最多两次输出预算作保守预留；未知 usage 不按零处理。没有可信价格，费用与货币预算显示未知，不伪造价格。

## 风险与权限

| 风险 | 实现处理 | 自动放行 |
| --- | --- | --- |
| P0 | 可信宿主工具定义的 read/read_image/glob/grep 与确切登记的 MAGI 只读/审议工具，走原生路径 | 无额外 MAGI 门槛，无额外模型调用；宿主仍可拒绝 |
| P1 | 有界可逆的政策等级；当前未给未知工具推断 P1 的通用适配器，无法证明者提高到 P2/P3 | 不会凭 Agent 声称 dryRun/sandbox 降级 |
| P2 | 原生 write/edit，真实工作区内普通文件，无未知或提权参数 | 用户确切预授权范围、真实备份/新文件回退、3/3 无故障同意、额度/时间有效、宿主允许，全部成立才可 |
| P3 | 跨范围/敏感目录、动态 bash/exec/run_code 或不明执行语义 | 必须真实用户批准一次；无法完整绑定环境的外部工具直接拒绝，人工按钮也不能绕过 |
| P4 | 当前作用域无工具、原生 pre deny、其他最终 guard 拒绝、原生 never 或 sandbox 禁止 | 一律不覆盖 |

本机 DSH 原生工具主要在 Agent 作用域注册，全局同名入口禁用。网关通过公开 agent/created 和 agents.list 捕获作用域中的确切工具定义，执行时仍检查身份；重载/换定义不继承旧许可。信任前提是宿主及已安装预设中的原生实现可信；同进程恶意插件拥有等价权限，不是插件可以隔离的攻击者。

只读快路径不发送资料给模型。所有未知 MCP/网络动作都通过同一个 pre/guard 边界，不存在“只拦 bash、MCP 随意通过”的默认豁免。opaque 远程执行无法核实环境，当前强制拒绝，不能宣称已经提供任意 MCP 自动执行支持。

## 一次性动作绑定

Hash 输入：工具名、完整 canonicalArgs、call/rootCall、宿主 session/agent/turn、真实 workspace、文件/环境/分支哈希、scope/risk、policyVersion/hash、nonce、expiresAt。参数为 DSH 深冻结副本；模型自报身份或风险不参与授权。

通行记录只在宿主 execution 对象 WeakMap 中存在，不由 LLM 返回、不作为永久令牌发给 Agent。guard 检查过期、政策/工具定义/参数/身份/环境一致后仅消费一次；并发请求不能复用。原生 write/edit 还接入公开 fs/write-intent 与 fs/edit-intent，采用后端真实 FsVersion，将保护延伸到原子修改边界，避免最终 guard 之后的文件竞争。

文件自动范围限制为单文件小型普通文件（上限 1MB）、真实父目录、无路径穿越和符号链接，不触及 .git/.ssh/.dsh/.env/credentials/secrets。现存文件真实备份至私有 `<dataDir>/v3/backups/<actionHash>.bak`，留存 SHA；新文件回退为撤销该新增文件。不会自动执行回滚命令。预授权可额外锁定原文件 backupSha256；使用次数按政策版本持久记账，失败也可能保守消耗额度。

动态本机执行需要可核对的小型工作区完整树快照（最多 2000 文件、32MB，无符号链接），含环境变量摘要和 Git HEAD/refs。大仓库、未能遍历的依赖/远程世界会拒绝，用户应改用小型隔离目录或关闭 MAGI 强制网关仅走原生许可；不会为了“好用”降低为低风险。

## 人工审批

ctx.approval.request 需要真实 Agent 和活跃 turn。MAGI 创建专属 request 对象，仅对此对象的 approval/request 作答；其他审批继续原有 answerer 链。宿主 never 先行拒绝，缺通道、取消、超时均拒绝。

认证 Web 待决卡展示工具、确切参数、工作区/环境哈希、风险、三票、备份、过期和动作 SHA。批准/拒绝/重新方案要求 id/hash/nonce/session/policyVersion 全匹配。批准通过原生 ApprovalService 的 allowed-once 回到 runtime，再走其他 guard、取消检查与工具内部 sandbox；没有伪造原生结果。页面无应答到期拒绝。

UI 的“接受审议建议”只记方案回执，不是工具授权；只有待决动作中的“批准这一次”才是确切动作审批。审议通过、授权获得、实际执行是不同审计状态。重新方案会拒绝当前调用并向 Agent 返回明确原因。

## 外发与失败

送审只使用本次最小化方案/动作摘要；检测到凭据、私钥、疑似身份证/联系方式不发送，要求用户先清理。该规则是启发式预检，不能保证发现任意编码或任意敏感信息；不要送入完整私人上下文。审计不写完整参数或核心人格，保存 hash、标识、票与状态；待决确切参数只存在认证界面/进程内存，历史备份文件为私有。

模型失败不等同真实反对。方案审议返回 INCOMPLETE；强制动作网关 fail closed；全失败不生成虚假判决账本。批准后环境变化、政策变化、无 active turn、取消、过期均拒绝。

## 覆盖限制

边界是当前 DSH ToolRuntime 与已接入的原生文件 mutation seam，不覆盖 OS 其他进程、插件直接 fs/HTTP、已经在远程启动的作业、或恶意同进程插件。不能硬杀不遵守 signal 的第三方 pre Hook；本插件自有模型/审批过程设置时限并尊重取消。Agent 主动方案审议是可选指导，不是对所有自然语言回复的强制检查器。
