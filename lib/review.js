import { DocumentStore, digest, text } from './v3-state.js'
import { privacyCheck } from './policy.js'
import { fields } from './routes.js'
import { randomUUID } from 'node:crypto'
import { toolJson } from './tool-json.js'
import { hostService } from './runtime-compat.js'
export function actor(exec, ctx) {
  const agent = exec?.agent, session = agent?.session
  const sessionId = session?.id ?? agent?.id
  if (!sessionId) throw new Error('需要宿主提供真实会话身份；不接受模型自报 sessionId')
  const turn = hostService(ctx ?? agent.ctx, 'agents')?.turnBoundaryOf?.(session).openTurnStartSeq ?? null
  const registry = hostService(ctx ?? agent.ctx, 'workspaceRegistry')
  const space = registry?.resolveBySession(sessionId)
  const workspace = space ? registry.environments.mainDirectory(space.defaultEnvironmentId) : session?.header?.cwd
  return { sessionId: String(sessionId), agentId: String(agent.id ?? sessionId), workspace, turn, agent }
}
export class ReviewService {
  constructor({ dir, runner, profiles, policy, audit }) {
    Object.assign(this, { runner, profiles, policy, audit });this.pending=new Map()
    this.doc = new DocumentStore(dir, 'reviews.json', { schemaVersion: 3, revision: 0, tasks: {} }, s => { if (s.schemaVersion !== 3) throw new Error('审议版本无效') })
  }
  async init() {
    await this.doc.init()
    if (Object.values(this.doc.state.tasks).some(t=>t.busy)) await this.doc.update(undefined,s=>{for(const t of Object.values(s.tasks))if(t.busy){t.busy=false;t.closed=true;t.response={nextAction:'INCOMPLETE',policyDecision:'宿主在审议中重启，未授予任何执行许可'};t.updatedAt=new Date().toISOString()}})
    return this
  }
  list(sessionId) { return Object.values(this.doc.snapshot().tasks).filter(t => !sessionId || t.sessionId === sessionId).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0,100) }
  async proposal(args, exec, options = {}) {
    fields(args, ['profileId','protocol','taskId','voteId','title','goal','candidate','alternatives','assumptions','evidence','expectedBenefit','constraints','reversibility','estimatedCost','stage','criticality'], '提案')
    const title=text(args.title,'标题',200),goal=text(args.goal,'目标',3000),candidate=text(args.candidate,'候选方案',64000)
    privacyCheck(args)
    const who=options.trustedUI?{sessionId:'operator',agentId:'operator',turn:args.taskId??'manual'}:actor(exec)
    const taskKey=digest([who.sessionId,who.turn??'session',options.trustedUI?args.taskId??'manual':'active-task'])
    const candidateHash=digest(args),voteId=args.voteId??'magi-proposal-'+digest([taskKey,candidateHash]).slice(0,40)
    const key=taskKey+':'+voteId
    if(this.pending.has(key))return this.pending.get(key)
    const task=this.runProposal({args,exec,title,goal,candidate,who,taskKey,candidateHash,voteId})
    this.pending.set(key,task)
    try{return await task}finally{this.pending.delete(key)}
  }
  async runProposal({args,exec,title,goal,candidate,who,taskKey,candidateHash,voteId}) {
    const existing=this.doc.snapshot().tasks[taskKey]?.rounds?.find(r=>r.candidateHash===candidateHash&&r.requestVoteId===voteId)
    if(existing)return toolJson({...existing.response,cached:true})
    const policy=this.policy.snapshot()
    const snapshot=await this.profiles.snapshot({question:title+' '+goal,profileId:args.profileId,legacy:false},who.sessionId,policy)
    const context=JSON.stringify(Object.fromEntries(Object.entries(args).filter(([k])=>!['title','goal','voteId'].includes(k))))
    let result,error
    try {result=await this.runner.runVote({voteId,question:`审议尚未执行的方案：${title}。目标：${goal}。请给出公开依据、风险和分歧；模型意见不授权执行。`,context,profileId:snapshot.profile.id,criticality:args.criticality,protocol:args.protocol,label:title},{sessionId:who.sessionId,taskId:taskKey,signal:exec?.signal,snapshot})}
    catch(e){error=e;result=e.result}
    const opinions=result?.opinions??error?.opinions??[]
    const incomplete=!!error||(result?.coreStatus!==undefined&&result.coreStatus!=='complete')||result?.deliberationComplete===false||opinions.length!==3||opinions.some(o=>o.error||o.status==='failed'||o.degraded||!['approve','reject'].includes(o.stance))
    const response=toolJson({taskId:taskKey,vote_id:result?.key??error?.voteId??voteId,profileId:snapshot.profile.id,profile:snapshot.profile,coreStatus:result?.coreStatus,coreVerdict:result?.coreVerdict??result?.verdict,enhancementStatus:result?.enhancementStatus,authorizationEligible:result?.authorizationEligible,deliberationComplete:result?.deliberationComplete,deliberationTrace:result?.deliberationTrace,enhancements:result?.enhancements,persistenceStatus:result?.persistenceStatus,notes:result?.notes,votes:opinions,verdict:result?.coreStatus==='complete'?result.verdict:incomplete?'INCOMPLETE':result.verdict,criticality:result?.criticality,dissent:opinions.filter(o=>o.stance==='reject'&&!o.error).map(o=>({unit:o.unit,reason:o.reason,risks:o.risks})),requestedEvidence:opinions.filter(o=>!o.error).flatMap(o=>o.caveats?[o.caveats]:[]),reworkHints:opinions.filter(o=>!o.error&&o.stance==='reject').map(o=>o.reason),nextAction:incomplete?'INCOMPLETE':'PRESENT_TO_USER',policyDecision:'向用户呈现真实意见，由用户决定；无执行权限；审议不授予执行权限',executionAuthorized:false,...(error?{error:{code:error.code??'VOTE_FAILED',message:error.message}}:{})})
    try {
      await this.doc.update(undefined,s=>{
        const t=s.tasks[taskKey]??={id:taskKey,sessionId:who.sessionId,rounds:[]}
        t.busy=false;t.title=title;t.goal=goal;t.updatedAt=new Date().toISOString();t.response=response
        t.rounds.push({candidateHash,requestVoteId:voteId,response})
      })
      await this.audit.record({kind:'proposal-reviewed',sessionId:who.sessionId,taskId:taskKey,voteId:response.vote_id,policyHash:policy.sha256,nextAction:response.nextAction})
    }catch(error){return toolJson({...response,persistenceStatus:'unsaved',persistenceError:{code:error.code??'PERSISTENCE_FAILED'},executionAuthorized:false})}
    return response
  }
  async feedback(body) {
    fields(body, ['revision','taskId','decision'], '用户回执')
    if (!Number.isSafeInteger(body.revision)) throw new Error('必须提供审议 revision')
    if (!['accept','reject','rework'].includes(body.decision)) throw new Error('回执无效')
    const result = await this.doc.update(body.revision, s => { const t = Object.hasOwn(s.tasks, body.taskId) ? s.tasks[body.taskId] : undefined; if (!t || t.busy) throw new Error('任务不可裁决'); t.userDecision = { accept: 'USER_ACCEPTED_ADVICE', reject: 'USER_REJECTED', rework: 'USER_REQUESTED_REWORK' }[body.decision]; t.closed = true; t.updatedAt = new Date().toISOString() })
    await this.audit.record({ kind: 'proposal-user-feedback', taskId: body.taskId, decision: body.decision, executionAuthorized: false })
    return result
  }
  async action(args, exec) {
    fields(args, ['profileId','sessionId','toolName','canonicalArgs','impactScope','dryRun','backup','rollback','reason','criticality'], '动作审议')
    const who = actor(exec); privacyCheck(args)
    const result = await this.runner.runVote({ question: '只对拟执行动作提供审议意见，不能执行或授权：' + text(args.toolName, '工具名', 200), context: JSON.stringify({ canonicalArgs: args.canonicalArgs, impactScope: args.impactScope, dryRun: args.dryRun, backup: args.backup, rollback: args.rollback, reason: args.reason }), profileId: args.profileId ?? 'operations', criticality: 'critical' }, { sessionId: who.sessionId, signal: exec?.signal })
    return { ...result, gate: 'ADVISORY_ONLY', executionAuthorized: false, sessionId: who.sessionId }
  }
}
