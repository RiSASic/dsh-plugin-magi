import { buildSystemPrompt, buildUserContent } from './personas.js'
import { randomUUID } from 'node:crypto'
import { readFileSync, lstatSync, realpathSync, readdirSync } from 'node:fs'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve, dirname, join, relative, isAbsolute } from 'node:path'
import { actor } from './review.js'
import { digest, canonical } from './v3-state.js'
import { privacyCheck } from './policy.js'
import { fields } from './routes.js'
import { gatewayCapabilities } from './runtime-compat.js'
const within = (root, path) => { const rel = relative(root, path); return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)) }
const sensitive = path => /(^|\/)(\.git|\.ssh|\.dsh|\.env(?:\.|$)|credentials|secrets)(\/|$)/i.test(path)
function fileStamp(path) {
  const parent = realpathSync(dirname(path))
  if (parent !== dirname(path)) throw new Error('目标路径包含符号链接')
  try {
    const s = lstatSync(path)
    if (!s.isFile() || s.isSymbolicLink() || s.size > 1000000) throw new Error('目标不是受支持的小型普通文件')
    return digest({ parent, dev:s.dev, ino:s.ino, mode:s.mode, content:digest(readFileSync(path)) })
  } catch (e) { if (e.code === 'ENOENT') return digest({ parent, absent:true }); throw e }
}
function environmentStamp(workspace, path) {
  if (path) return digest({ workspace: realpathSync(workspace), path, file:fileStamp(path), head: headStamp(workspace) })
  let files=0, bytes=0; const entries=[]
  const scan = dir => {
    for (const name of readdirSync(dir).sort()) {
      const p=join(dir,name),st=lstatSync(p)
      if(st.isSymbolicLink()) throw new Error('动态执行环境含链接，无法完整绑定，拒绝自动执行')
      if(st.isDirectory()) scan(p)
      else { if(!st.isFile() || ++files>2000 || (bytes+=st.size)>32000000) throw new Error('动态执行环境过大/不明，请使用小型隔离工作区并由用户决定'); entries.push([relative(workspace,p),st.mode,digest(readFileSync(p))]) }
    }
  }
  scan(workspace); return digest({ entries, env:digest(process.env), head:headStamp(workspace) })
}
function headStamp(root) {
  let dir=resolve(root)
  while(true){
    const marker=join(dir,'.git')
    try{
      const st=lstatSync(marker)
      let gitDir=marker
      if(st.isFile()){
        const spec=readFileSync(marker,'utf8').trim()
        if(!spec.startsWith('gitdir: '))throw new Error('Git 工作树元数据不明')
        gitDir=resolve(dir,spec.slice(8))
      }
      const head=readFileSync(join(gitDir,'HEAD'),'utf8').trim()
      if(!head.startsWith('ref: '))return {gitDir,head}
      let ref
      try{ref=readFileSync(join(gitDir,head.slice(5)),'utf8').trim()}
      catch{try{ref=digest(readFileSync(join(gitDir,'packed-refs')))}catch{ref='unborn'}}
      return {gitDir,head,ref}
    }catch(e){if(e.code!=='ENOENT')throw e}
    const parent=dirname(dir);if(parent===dir)return 'no-git';dir=parent
  }
}

export class Gateway {
  constructor({ ctx, policy, profiles, runner, audit, dir }) {
    Object.assign(this,{ctx,policy,profiles,runner,audit,dir}); this.proofs=new WeakMap(); this.snapshots=new WeakMap(); this.pending=new Map(); this.requests=new WeakMap(); this.useCounts=new Map()
    for (const e of (audit.unavailable ? [] : audit.doc?.snapshot().items ?? [])) if(e.kind==='preauthorization-consumed')this.useCounts.set(e.key,(this.useCounts.get(e.key)??0)+1)
    this.budgets=new Map()
    for(const e of (audit.unavailable ? [] : audit.doc?.snapshot().items ?? []))if(e.kind==='gate-budget-reserved'){const b=this.budgets.get(e.key)??{votes:0,tokens:0};b.votes++;b.tokens+=e.tokens;b.deadline=e.deadline??b.deadline;this.budgets.set(e.key,b)}
    this.known=new Map(); this.knownScopes=new WeakMap(); this.internal=new Set(); this.disposers=[]
  }
  get active() { try { const p=this.policy.snapshot(); return p.integrationEnabled && p.toolGate } catch { return true } }
  trackAgent(agent) {
    if(!agent)return
    const definitions=new Map()
    for(const name of ['read','read_image','glob','grep','write','edit']){const d=this.ctx.tools.get(name,agent);if(d)definitions.set(name,d)}
    this.knownScopes.set(agent,definitions)
  }
  registerInternal(definition) { this.internal.add(definition) }
  install() {
    const capability=gatewayCapabilities(this.ctx)
    if(!capability.supported){
      let mandatory
      try { const policy=this.policy.snapshot(); mandatory=policy.integrationEnabled&&policy.toolGate&&policy.gateMode==='enforce' } catch { mandatory=true }
      if(mandatory)throw new Error('MAGI 强制网关不能启动，宿主缺少：'+capability.missing.join(', '))
      return {mode:'advisory',reason:'宿主缺少 '+capability.missing.join(', '),missing:capability.missing}
    }
    for(const name of ['read','read_image','glob','grep','write','edit']) { const d=this.ctx.tools.get(name); if(d)this.known.set(name,d) }
    this.disposers.push(this.ctx.on('agent/created',({agent})=>{this.trackAgent(agent)}))
    for(const agent of (this.ctx.get?.('agents')?.list?.()??[]))this.trackAgent(agent)
    this.disposers.push(this.ctx.on('approval/request', (req,next) => {
      const entry=this.requests.get(req)
      return entry ? entry.wait : next()
    }, {prepend:true}))
    this.disposers.push(this.ctx.on('tools/pre-execute', (exec,next)=>this.pre(exec,next)))
    this.disposers.push(this.ctx.tools.guard(exec=>this.guard(exec)))
    this.disposers.push(this.ctx.on('tools/result', (exec,result)=>{
      const proof=this.proofs.get(exec),policy=this.snapshots.get(exec)
      if(!proof && (!policy || this.classify(exec,{}).risk==='P0'))return
      let who
      try{who=actor(exec)}catch{who={sessionId:'unattributed'}}
      void this.audit.record({kind:'action-result',actionHash:proof?.hash,argsHash:proof?undefined:digest(exec.arguments),sessionId:who.sessionId,toolName:exec.name,status:result.isError?'FAILED_OR_BLOCKED':'EXECUTED',policyHash:(proof?.policy??policy).sha256}).catch(()=>{this.ctx.logger?.warn?.('[magi3] 执行结果审计写入失败，请检查私有数据目录')})
    }))
    for(const kind of ['write','edit']) this.disposers.push(this.ctx.on('fs/'+kind+'-intent',async(target,exec,next)=>{
      const prior=await next(),proof=exec && this.proofs.get(exec)
      if(!proof?.fsTarget)return prior
      if(proof.fsIntentUsed)throw new Error('MAGI 文件授权只能消费一次')
      if(target.targetKey!==proof.fsTarget.targetKey)throw new Error('MAGI 文件身份改变')
      const expected=proof.fsVersion
      if(kind==='write'){
        const own=expected===undefined?{kind:'createIfAbsent'}:{kind:'replaceIfVersion',version:expected}
        if(prior && canonical(prior)!==canonical(own))throw new Error('原生文件观察许可与 MAGI 快照不同')
        proof.fsIntentUsed=true;return own
      }
      if(expected===undefined || (prior && prior.version!==expected))throw new Error('原生编辑版本与 MAGI 快照不同')
      proof.fsIntentUsed=true;return {version:expected}
    },{prepend:true}))
    return {mode:'enforce-capable',approvalAvailable:typeof this.ctx.get?.('approval')?.request==='function',coverage:'DSH ToolRuntime 注册工具及嵌套 MCP/PTC 调度；不覆盖进程外执行'}
  }
  dispose() { for(const d of this.disposers)d?.(); for(const e of this.pending.values())this.finish(e,'unavailable') }
  classify(exec,who) {
    const def=this.ctx.tools.get(exec.name,exec.agent)
    if(!def)return {risk:'P4',reason:'工具在当前作用域不可用'}
    if(this.internal.has(def) && !(exec.name==='magi_personas' && exec.arguments?.action==='export'))return {risk:'P0',reason:'MAGI 已登记的内部审议工具'}
    const known=this.known.get(exec.name)===def || this.knownScopes.get(exec.agent)?.get(exec.name)===def
    if(known && ['read','read_image','glob','grep'].includes(exec.name))return {risk:'P0',reason:'已识别的原生只读工具'}
    if(known && ['write','edit'].includes(exec.name)){
      const args=exec.arguments
      const allowed=exec.name==='write'?['file_path','content']:['file_path','old_string','new_string','replace_all']
      if(!args || Object.keys(args).some(k=>!allowed.includes(k)))return {risk:'P3',reason:'包含提权/未验证写入参数'}
      if(!who.workspace || typeof args.file_path!=='string')return {risk:'P3',reason:'缺少真实工作区/文件路径'}
      const path=resolve(who.workspace,args.file_path)
      return {risk:within(resolve(who.workspace),path)&&!sensitive(path)?'P2':'P3',path,reason:'确切文件写入；需要可验证备份与范围授权',bytes:Buffer.byteLength(String(args.content??args.new_string??''))}
    }
    return {risk:'P3',reason:'动态 shell、外部 MCP 或未知工具语义，不能降为低风险',opaque:!['bash','exec','run_code'].includes(exec.name)}
  }
  /**
   * Official Auto review owns per-tool authorization only while the current
   * session's effective preset is `auto`. Presence of the plugin is not enough.
   */
  autoReviewActive(exec) {
    try {
      const presets=this.ctx.get?.('permissionPresets')
      const session=exec?.agent?.session
      return !!presets && typeof presets.current==='function' && !!session && presets.current(session)==='auto'
    } catch { return false }
  }
  async pre(exec,next) {
    let p
    try { p=this.policy.snapshot() } catch {
      if(this.internal.has(this.ctx.tools.get(exec.name,exec.agent)) && !(exec.name==='magi_personas' && exec.arguments?.action==='export')) return next()
      return {kind:'deny',reason:'MAGI 强制策略不可用，执行已停止'}
    }
    if(!p.integrationEnabled || !p.toolGate)return next()
    this.snapshots.set(exec,p)
    let who
    try { who=actor(exec) } catch { who={sessionId:'unattributed',agentId:'unattributed'} }
    const risk=this.classify(exec,who)
    if(risk.risk==='P0')return next()
    if(this.audit.unavailable)return {kind:'deny',reason:'MAGI 强制审计不可用，执行已停止'}
    if(p.gateMode==='audit'){
      await this.audit.record({kind:'gate-audit-only',sessionId:who.sessionId,toolName:exec.name,argsHash:digest(exec.arguments),risk:risk.risk,policyHash:p.sha256})
      return next()
    }
    // Official Auto review already performs the one per-call model decision.
    // MAGI only keeps its monotonic hard checks and TOCTOU binding here.
    if(this.autoReviewActive(exec)) return this.preDelegated(exec,next,p,who,risk)
    let waitingEntry
    try {
      let native=await next()
      if(native.kind==='ask') {
        const approval=this.ctx.get?.('approval')
        if(!approval?.request || !who.agent)return {kind:'deny',reason:'原生审批服务/真实会话不可用'}
        const outcome=await approval.request({agent:who.agent,toolName:exec.name,callId:exec.callId,reason:native.reason,signal:AbortSignal.any([exec.signal,AbortSignal.timeout(p.approvalTtlMs)])})
        native=outcome==='allowed-once'?{kind:'allow'}:{kind:'deny',reason:'原生审批未授权：'+outcome}
      }
      if(native.kind!=='allow')return native
      if(risk.risk==='P4')return {kind:'deny',reason:risk.reason}
      if(!who.agent || !who.workspace || !isAbsolute(who.workspace) || risk.opaque)throw new Error('无法可靠绑定真实会话/外部执行环境，已停止；不支持自动或人工令牌绕过')
      privacyCheck(exec.arguments)
      const taskBudgetKey=digest([who.sessionId,who.turn]),taskDeadline=this.budgets.get(taskBudgetKey)?.deadline??(Date.now()+p.timeoutMs)
      if(taskDeadline<=Date.now())throw new Error('任务时间预算耗尽')
      const env=environmentStamp(who.workspace,risk.path)
      const binding={toolName:exec.name,callId:exec.callId,rootCallId:exec.rootCallId,turn:who.turn,scope:risk.path??'dynamic-workspace',risk:risk.risk,canonicalArgs:exec.arguments,workspace:realpathSync(who.workspace),environment:env,sessionId:who.sessionId,agentId:who.agentId,policyVersion:p.revision,policyHash:p.sha256,nonce:randomUUID(),expiresAt:Math.min(Date.now()+p.approvalTtlMs,taskDeadline)}
      const hash=digest(binding)
      const proof={hash,binding,definition:this.ctx.tools.get(exec.name,exec.agent),who,policy:p,risk:risk.risk,used:false,path:risk.path}
      if(risk.path){
        const fs=exec.agent?.ctx?.get?.('fs')??this.ctx.get?.('fs')
        if(!fs?.resolve || !fs.processPathFromHostPath || fs.processPathFromHostPath(risk.path)!==risk.path)throw new Error('本机文件系统映射无法核实，拒绝放行')
        proof.fsTarget=await fs.resolve(risk.path,{cwd:who.workspace,signal:exec.signal})
        const info=await fs.stat(proof.fsTarget,exec.signal)
        proof.fsVersion=info?.version
        if(fs.processPath(proof.fsTarget)!==risk.path)throw new Error('文件别名/符号链接使动作不一致')
        if(info){
          const content=await readFile(risk.path)
          const backupHash=digest(content)
          await mkdir(join(this.dir,'backups'),{recursive:true,mode:0o700})
          await writeFile(join(this.dir,'backups',hash+'.bak'),content,{flag:'wx',mode:0o600})
          proof.backup={sha256:backupHash,restore:'手动核对后从私有备份恢复',file:hash+'.bak'}
        } else proof.backup={absent:true,restore:'仅撤销本次新增文件'}
      }
      const profile=await this.profiles.snapshot({profileId:'operations'},who.sessionId,p)
      profile.config.timeoutMs=Math.max(1,Math.min(profile.config.timeoutMs,taskDeadline-Date.now()))
      const summary={toolName:exec.name,argsHash:digest(exec.arguments),workspace:who.workspace,risk:risk.risk,path:risk.path,bytes:risk.bytes,backup:proof.backup?{available:true,sha256:proof.backup.sha256}:null,argumentsSummary:JSON.stringify(exec.arguments).slice(0,1800)}
      const budgetKey=digest([who.sessionId,who.turn]),budget=this.budgets.get(budgetKey)??{votes:0,tokens:0,deadline:taskDeadline}
      const voteQuestion='对此确切动作评估重大风险。模型投票不是用户许可：'+exec.name
      const inputBytes=profile.inputs.units.reduce((n,u)=>n+Buffer.byteLength(buildSystemPrompt({prompt:u.prompt},{criticality:'critical'},{contract:profile.inputs.contract.prompt})+buildUserContent({question:voteQuestion,context:JSON.stringify(summary),criticality:'critical'})),0)
      const reserved=inputBytes*2+9000+profile.config.maxTokens*6
      if(budget.votes>=p.maxVotesPerTask || budget.tokens+reserved>p.maxTokensPerTask)throw new Error('此任务的执行审议次数/token 预算已达上限')
      budget.votes++;budget.tokens+=reserved;this.budgets.set(budgetKey,budget)
      await this.audit.record({kind:'gate-budget-reserved',key:budgetKey,tokens:reserved,deadline:taskDeadline,sessionId:who.sessionId,actionHash:hash})
      const result=await this.runner.runVote({question:voteQuestion,context:JSON.stringify(summary),criticality:'critical',profileId:'operations'}, {sessionId:who.sessionId,signal:AbortSignal.any([exec.signal,AbortSignal.timeout(Math.max(1,taskDeadline-Date.now()))]),snapshot:profile})
      if(result.persistenceStatus==='unsaved' || result.deliberationComplete===false || result.authorizationEligible===false)throw new Error('质询不完整，执行网关 fail closed')
      if(result.opinions.length!==3 || result.opinions.some(o=>o.degraded || o.error))throw new Error('模型异常，执行网关 fail closed')
      proof.vote=result
      let rule
      if(p.autoExecutePreapproved && risk.risk==='P2' && result.tally.approve===3 && proof.backup)rule=p.preauthorizations.find(r=>r.toolName===exec.name && resolve(r.workspace)===realpathSync(who.workspace) && within(resolve(r.pathRoot),risk.path) && !sensitive(risk.path) && risk.bytes<=r.maxBytes && Date.parse(r.expiresAt)>Date.now() && (this.useCounts.get(p.sha256+':'+r.id)??0)<r.maxUses && (!r.backupSha256 || r.backupSha256===proof.backup.sha256))
      if(rule){
        const key=p.sha256+':'+rule.id,count=this.useCounts.get(key)??0
        if(count>=rule.maxUses)throw new Error('预授权已被并发动作消耗')
        this.useCounts.set(key,count+1)
        await this.audit.record({kind:'preauthorization-consumed',key,actionHash:hash,sessionId:who.sessionId})
        proof.preapproved=rule.id
      }
      else {
        if(!this.ctx.get?.('approval')?.request)throw new Error('宿主没有人工审批服务')
        const entry=this.createPending(proof,exec,summary); waitingEntry=entry
        const request={agent:who.agent,toolName:exec.name,callId:exec.callId,reason:'MAGI exact-action '+hash,signal:entry.signal}
        this.requests.set(request,entry)
        const outcome=await this.ctx.get('approval').request(request)
        this.requests.delete(request)
        if(outcome!=='allowed-once' || entry.decision!=='approve') {this.finish(entry,'unavailable');throw new Error(entry.decision==='rework'?'用户要求重新方案，当前动作未授权':entry.decision==='reject'?'用户拒绝当前动作':'没有确切动作的真实用户批准：'+outcome)}
        proof.humanApproved=true
      }
      if(exec.signal.aborted)throw new Error('调用已取消')
      this.proofs.set(exec,proof)
      await this.audit.record({kind:'action-reviewed',sessionId:who.sessionId,toolName:exec.name,actionHash:hash,nonce:binding.nonce,expiresAt:binding.expiresAt,risk:risk.risk,voteId:result.key,policyHash:p.sha256,profileHash:profile.profile.sha256,authorization:proof.humanApproved?'USER_APPROVED_ONCE':'PREAUTHORIZED_UNANIMOUS',status:'AUTHORIZED_NOT_EXECUTED'})
      return {kind:'allow'}
    } catch(e) {
      if(waitingEntry)this.finish(waitingEntry,'unavailable')
      await this.audit.record({kind:'gate-denied',sessionId:who.sessionId,toolName:exec.name,argsHash:digest(exec.arguments),risk:risk.risk,policyHash:p.sha256,reason:'审批、模型、环境或预算检查未通过'}).catch(()=>{})
      return {kind:'deny',reason:'MAGI 执行网关：'+e.message}
    }
  }
  async preDelegated(exec,next,p,who,risk) {
    try {
      const native=await next()
      if(native.kind==='deny'||native.kind==='cancel')return native
      if(risk.risk==='P4')return {kind:'deny',reason:risk.reason}
      if(risk.opaque)return {kind:'deny',reason:'MAGI 强制策略：未知工具语义不能由 Auto review 替代'}
      if(risk.path && sensitive(risk.path))return {kind:'deny',reason:'MAGI 强制策略：敏感路径不能由 Auto review 替代'}
      if(!who.agent || !who.workspace || !isAbsolute(who.workspace))throw new Error('无法可靠绑定真实会话/工作区')
      privacyCheck(exec.arguments)
      const taskDeadline=Date.now()+p.timeoutMs
      if(taskDeadline<=Date.now())throw new Error('任务时间预算耗尽')
      const env=environmentStamp(who.workspace,risk.path)
      const binding={toolName:exec.name,callId:exec.callId,rootCallId:exec.rootCallId,turn:who.turn,scope:risk.path??'dynamic-workspace',risk:risk.risk,canonicalArgs:exec.arguments,workspace:realpathSync(who.workspace),environment:env,sessionId:who.sessionId,agentId:who.agentId,policyVersion:p.revision,policyHash:p.sha256,nonce:randomUUID(),expiresAt:Math.min(Date.now()+p.approvalTtlMs,taskDeadline)}
      const hash=digest(binding)
      const proof={hash,binding,definition:this.ctx.tools.get(exec.name,exec.agent),who,policy:p,risk:risk.risk,used:false,path:risk.path,autoDelegated:true,humanApproved:false}
      if(risk.path){
        const fs=exec.agent?.ctx?.get?.('fs')??this.ctx.get?.('fs')
        if(!fs?.resolve || !fs.processPathFromHostPath || fs.processPathFromHostPath(risk.path)!==risk.path)throw new Error('本机文件系统映射无法核实，拒绝放行')
        proof.fsTarget=await fs.resolve(risk.path,{cwd:who.workspace,signal:exec.signal})
        const info=await fs.stat(proof.fsTarget,exec.signal)
        proof.fsVersion=info?.version
        if(fs.processPath(proof.fsTarget)!==risk.path)throw new Error('文件别名/符号链接使动作不一致')
        if(info){
          const content=await readFile(risk.path)
          const backupHash=digest(content)
          await mkdir(join(this.dir,'backups'),{recursive:true,mode:0o700})
          await writeFile(join(this.dir,'backups',hash+'.bak'),content,{flag:'wx',mode:0o600})
          proof.backup={sha256:backupHash,restore:'手动核对后从私有备份恢复',file:hash+'.bak'}
        } else proof.backup={absent:true,restore:'仅撤销本次新增文件'}
      }
      this.proofs.set(exec,proof)
      await this.audit.record({kind:'gate-auto-delegated',sessionId:who.sessionId,toolName:exec.name,actionHash:hash,risk:risk.risk,policyHash:p.sha256,authorization:'OFFICIAL_AUTO_REVIEW'})
      return native
    } catch(e) {
      await this.audit.record({kind:'gate-denied',sessionId:who.sessionId,toolName:exec.name,argsHash:digest(exec.arguments),risk:risk.risk,policyHash:p.sha256,reason:'Auto 协调的硬检查未通过'}).catch(()=>{})
      return {kind:'deny',reason:'MAGI 执行网关（Auto 共存）：'+e.message}
    }
  }
  guard(exec) {
    let p
    try { p=this.snapshots.get(exec)??this.policy.snapshot() } catch {
      if(this.internal.has(this.ctx.tools.get(exec.name,exec.agent)) && !(exec.name==='magi_personas' && exec.arguments?.action==='export')) return
      return 'MAGI 强制策略不可用，执行已停止'
    }
    if(!p.integrationEnabled || !p.toolGate || p.gateMode==='audit')return
    let who
    try {who=actor(exec)}catch{who={}}
    const risk=this.classify(exec,who)
    if(risk.risk==='P0')return
    if(this.audit.unavailable)return 'MAGI 强制审计不可用，执行已停止'
    const proof=this.proofs.get(exec)
    if(!proof)return 'MAGI 最终 guard：缺少此执行对象的许可'
    if(this.ctx.tools.get(exec.name,exec.agent)!==proof.definition)return 'MAGI 工具定义已改变，需重新审议'
    if(proof.used)return 'MAGI 授权不可重复消费'
    if(Date.now()>proof.binding.expiresAt)return 'MAGI 授权过期'
    if(this.policy.snapshot().sha256!==proof.policy.sha256)return 'MAGI 策略已变化，需重新审议'
    if(proof.binding.sessionId!==who.sessionId || digest({...proof.binding,canonicalArgs:exec.arguments,toolName:exec.name,workspace:realpathSync(who.workspace),agentId:who.agentId})!==proof.hash)return 'MAGI 动作/会话身份已变化'
    try {if(environmentStamp(who.workspace,proof.path)!==proof.binding.environment)return 'MAGI 环境/文件/分支已变化（TOCTOU），批准失效'}catch{return 'MAGI 无法复核执行环境'}
    if(proof.autoDelegated){
      if(!this.autoReviewActive(exec))return '官方 Auto review 已不在当前会话生效'
    } else {
      if(!proof.humanApproved && !proof.preapproved)return 'MAGI 模型意见不是执行授权'
    }
    if(proof.preapproved){
      const rule=proof.policy.preauthorizations.find(r=>r.id===proof.preapproved)
      if(!rule || Date.parse(rule.expiresAt)<=Date.now())return '预授权已过期'
    }
    proof.used=true
  }
  createPending(proof,exec,summary) {
    const controller=new AbortController(),signal=AbortSignal.any([exec.signal,controller.signal])
    const entry={id:randomUUID(),proof,summary,args:structuredClone(exec.arguments),status:'pending',decision:null,signal,controller}
    entry.wait=new Promise(resolve=>{entry.resolve=resolve})
    const expire=()=>this.finish(entry,'unavailable')
    entry.timer=setTimeout(expire,Math.max(1,proof.binding.expiresAt-Date.now()));entry.timer.unref?.()
    signal.addEventListener('abort',expire,{once:true});entry.cleanup=()=>signal.removeEventListener('abort',expire)
    this.pending.set(entry.id,entry);return entry
  }
  finish(entry,outcome) {
    if(entry.status!=='pending')return
    entry.status=outcome==='allowed-once'?'approved':entry.decision==='rework'?'rework':'rejected-or-unavailable'
    clearTimeout(entry.timer);entry.cleanup?.();entry.resolve(outcome)
  }
  list() {return [...this.pending.values()].slice(-100).map(e=>({id:e.id,status:e.status,actionHash:e.proof.hash,nonce:e.proof.binding.nonce,expiresAt:e.proof.binding.expiresAt,sessionId:e.proof.who.sessionId,toolName:e.proof.binding.toolName,canonicalArgs:e.args,workspace:e.proof.binding.workspace,environmentHash:e.proof.binding.environment,policyVersion:e.proof.policy.revision,risk:e.proof.risk,profile:e.proof.vote.profile,policyHash:e.proof.policy.sha256,votes:e.proof.vote.opinions,summary:e.summary,backup:e.proof.backup,authorization:'模型意见不是授权；仅此动作的一次人工审批'}))}
  async decide(body) {
    fields(body,['id','actionHash','nonce','sessionId','policyVersion','decision'],'动作批准')
    if(!['approve','reject','rework'].includes(body.decision))throw new Error('人工决定无效')
    const e=this.pending.get(body.id)
    if(!e || e.status!=='pending' || Date.now()>e.proof.binding.expiresAt || body.actionHash!==e.proof.hash || body.nonce!==e.proof.binding.nonce || body.sessionId!==e.proof.who.sessionId || body.policyVersion!==e.proof.policy.revision || this.policy.snapshot().sha256!==e.proof.policy.sha256)throw new Error('动作批准失效、已消费或身份不匹配')
    await this.audit.record({kind:'action-human-decision',actionHash:e.proof.hash,sessionId:e.proof.who.sessionId,decision:body.decision,approvalId:e.id})
    // Recheck after the durable write; competing approvals cannot both settle.
    if(e.status!=='pending')throw new Error('批准已被消费')
    e.decision=body.decision;this.finish(e,body.decision==='approve'?'allowed-once':'rejected')
    return {status:e.status,executionStatus:'NOT_YET_EXECUTED'}
  }
}
