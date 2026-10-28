import { buildSystemPrompt, buildUserContent } from './personas.js'
import { DocumentStore, digest, text } from './v3-state.js'
import { privacyCheck } from './policy.js'
import { fields } from './routes.js'
import { randomUUID } from 'node:crypto'
import { toolJson } from './tool-json.js'
export function actor(exec) {
  const agent = exec?.agent, session = agent?.session
  const sessionId = session?.id ?? agent?.id
  if (!sessionId) throw new Error('需要宿主提供真实会话身份；不接受模型自报 sessionId')
  let turn = null
  for (let i = (session?.seq ?? 0) - 1; i >= 0; i--) {
    const e = session.eventAt(i)
    if (e?.type === 'turn/end') break
    if (e?.type === 'turn/start') { turn = i; break }
  }
  return { sessionId: String(sessionId), agentId: String(agent.id ?? sessionId), workspace: session?.header?.cwd, turn, agent }
}
const normalize = s => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
function materiallyDifferent(a, b) {
  const x = normalize(a), y = normalize(b)
  if (x === y) return false
  const grams = s => new Set(Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3)))
  const left = grams(x), right = grams(y); let common = 0
  for (const g of left) if (right.has(g)) common++
  return common / Math.max(1, left.size, right.size) < .98
}
export class ReviewService {
  constructor({ dir, runner, profiles, policy, audit }) {
    Object.assign(this, { runner, profiles, policy, audit })
    this.doc = new DocumentStore(dir, 'reviews.json', { schemaVersion: 3, revision: 0, tasks: {} }, s => { if (s.schemaVersion !== 3) throw new Error('审议版本无效') })
  }
  async init() {
    await this.doc.init()
    if (Object.values(this.doc.state.tasks).some(t=>t.busy)) await this.doc.update(undefined,s=>{for(const t of Object.values(s.tasks))if(t.busy){t.busy=false;t.closed=true;t.usedTokens+=t.reservedTokens;t.reservedTokens=0;t.response={nextAction:'INCOMPLETE',policyDecision:'宿主在审议中重启，未授予任何执行许可'};t.updatedAt=new Date().toISOString()}})
    return this
  }
  list(sessionId) { return Object.values(this.doc.snapshot().tasks).filter(t => !sessionId || t.sessionId === sessionId).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0,100) }
  async proposal(args, exec, options = {}) {
    fields(args, ['profileId','taskId','title','goal','candidate','alternatives','assumptions','evidence','expectedBenefit','constraints','reversibility','estimatedCost','stage','criticality'], '提案')
    const title = text(args.title, '标题', 200), goal = text(args.goal, '目标', 3000), candidate = text(args.candidate, '候选方案', 16000)
    const safe = privacyCheck({ ...args, title, goal, candidate })
    const who = options.trustedUI ? { sessionId: 'operator', agentId: 'operator', turn: args.taskId || randomUUID() } : actor(exec)
    const policy = this.policy.snapshot()
    if (options.automatic && (!policy.integrationEnabled || !policy.reviewPlans)) return { nextAction: 'DISABLED', policyDecision: '仅建议，Agent 联动未开启' }
    const taskKey = digest([who.sessionId, who.turn ?? 'session', options.trustedUI ? args.taskId ?? who.turn : 'active-task'])
    const existing = this.doc.snapshot().tasks[taskKey]
    const deadline = existing?.deadline ?? (Date.now() + policy.timeoutMs)
    if (deadline <= Date.now()) return { taskId: taskKey, nextAction: 'PRESENT_TO_USER', policyDecision: '任务审议时间预算耗尽，停止自动复议' }
    const hash = digest(safe)
    const previous = existing?.rounds.find(r => r.candidateHash === hash)
    if (existing?.closed) return toolJson({ ...existing.response, userDecision: existing.userDecision, cached: true, taskId: taskKey })
    if (previous) return toolJson({ ...previous.response, nextAction: 'PRESENT_TO_USER', cached: true, taskId: taskKey, policyDecision: '同一候选已审议，停止重复自动审议；不授予执行权限' })
    if (existing?.closed || (existing?.rounds.length ?? 0) >= policy.maxVotesPerTask || (existing?.rounds.length ?? 0) > policy.maxAutoReviewsPerTask) return { taskId: taskKey, nextAction: 'PRESENT_TO_USER', policyDecision: '自动修订/审议轮数上限，停止自动循环' }
    if (existing?.lastCandidate && !materiallyDifferent(existing.lastCandidate, candidate)) return { taskId: taskKey, nextAction: 'PRESENT_TO_USER', policyDecision: '候选方案没有可检测的实质变化，停止复议' }
    const snapshot = await this.profiles.snapshot({ question: title + goal, profileId: args.profileId, legacy: false }, who.sessionId, policy)
    snapshot.config.timeoutMs = Math.max(1, Math.min(snapshot.config.timeoutMs, deadline - Date.now()))
    const question = `请审议同一个尚未执行的候选方案：${title}。目标：${goal}。判断该候选是否值得向用户呈现；若为探索性科研，评估有界验证是否值得做，不把它等同理论已证明。模型意见不授权执行。`
    // question 已含标题与目标；背景只携带其余字段，避免同一内容重复占用输入（safe 本身仍用于候选哈希）。
    const context = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(safe)).filter(([key]) => key !== 'title' && key !== 'goal')))
    const inputBytes = snapshot.inputs.units.reduce((n,u) => n + Buffer.byteLength(buildSystemPrompt({prompt:u.prompt},{criticality:'critical'},{contract:snapshot.inputs.contract.prompt}) + buildUserContent({question,context,criticality:'critical'})), 0)
    const reserve = inputBytes * 2 + 9000 + snapshot.config.maxTokens * 6
    let reserved = false
    try {
    await this.doc.update(undefined, s => {
      const t = s.tasks[taskKey] ?? { id: taskKey, sessionId: who.sessionId, rounds: [], deadline, usedTokens: 0, reservedTokens: 0, reworkLimit: null }
      if (t.busy) throw new Error('此任务已有审议进行中，禁止并发重复审议')
      if (t.reservedTokens + t.usedTokens + reserve > policy.maxTokensPerTask) throw new Error('审议 token 预算不足，停止自动审议并交用户')
      t.busy = true; t.reservedTokens += reserve; t.updatedAt = new Date().toISOString(); s.tasks[taskKey] = t; reserved = true
    })
    } catch (error) {
      await this.audit.record({kind:'proposal-budget-stop',taskId:taskKey,sessionId:who.sessionId,policyHash:policy.sha256})
      return {taskId:taskKey,nextAction:'INCOMPLETE',verdict:'INCOMPLETE',votes:[],policyDecision:error.message,executionAuthorized:false}
    }
    let result, error
    try { result = await this.runner.runVote({ question, context, profileId: snapshot.profile.id, criticality: args.criticality, label: title }, { sessionId: who.sessionId, taskId: taskKey, signal: exec?.signal ? AbortSignal.any([exec.signal, AbortSignal.timeout(Math.max(1,deadline-Date.now()))]) : AbortSignal.timeout(Math.max(1,deadline-Date.now())), snapshot }) }
    catch (e) { error = e }
    const opinions = result?.opinions ?? error?.opinions ?? []
    const incomplete = !!error || result?.deliberationComplete === false || result?.authorizationEligible === false || result?.verdict === 'INCOMPLETE' || opinions.length !== 3 || opinions.some(o => o.degraded || o.error || o.status === 'failed' || o.stance === null)
    const approves = opinions.filter(o => o.stance === 'approve' && !o.degraded).length
    const rounds = (existing?.rounds.length ?? 0) + 1
    const reworkLimit = existing?.reworkLimit ?? (approves === 0 ? 2 : 1)
    const canRework = rounds <= Math.min(policy.maxAutoReviewsPerTask, reworkLimit)
    const response = toolJson({
      taskId: taskKey, vote_id: result?.key ?? error?.voteId, profileId: snapshot.profile.id, profile: snapshot.profile,
      votes: opinions, verdict: incomplete ? 'INCOMPLETE' : result.verdict,
      dissent: opinions.filter(o => o.stance === 'reject' && !o.degraded).map(o => ({ unit: o.unit, reason: o.reason, risks: o.risks })),
      requestedEvidence: opinions.filter(o => !o.degraded).flatMap(o => o.caveats ? [o.caveats] : []),
      reworkHints: opinions.filter(o => !o.degraded && o.stance === 'reject').map(o => o.reason),
      nextAction: incomplete ? 'INCOMPLETE' : approves >= 2 || !canRework ? 'PRESENT_TO_USER' : 'REWORK',
      reworkKind: approves === 0 ? '提出可测的新方案或实质替代路径' : '针对反对票修订当前方案',
      revisionsRemaining: Math.max(0, Math.min(policy.maxAutoReviewsPerTask, reworkLimit) - rounds + 1),
      policyDecision: '仅为审议意见；呈现给用户后由用户决定；无执行权限令牌',
      executionAuthorized: false,
      error: error ? '模型调用未完成，请查看单元状态；不把失败票当作真实反对' : undefined,
    })
    const used = opinions.reduce((sum,o) => sum + (o.tokens?.totalTokens ?? 0), 0)
    try {
    await this.doc.update(undefined, s => {
      const t = s.tasks[taskKey]; t.busy = false; t.reservedTokens -= reserve
      t.usedTokens += opinions.length === 3 && opinions.every(o=>Number.isFinite(o.tokens?.totalTokens)) ? used : reserve
      t.reworkLimit = reworkLimit; t.lastCandidate = candidate; t.title = title; t.goal = goal
      t.rounds.push({ candidateHash: hash, response }); t.response = response
      t.closed = response.nextAction === 'PRESENT_TO_USER' || incomplete; t.updatedAt = new Date().toISOString()
    })
    if (reserved) await this.audit.record({ kind: 'proposal-reviewed', sessionId: who.sessionId, taskId: taskKey, voteId: response.vote_id, profileHash: snapshot.profile.sha256, policyHash: policy.sha256, nextAction: response.nextAction })
    } catch {
      return toolJson({...response,nextAction:'INCOMPLETE',persistenceStatus:'unsaved',executionAuthorized:false,
        policyDecision:'审议意见已保留，但审计记录不可用；停止自动推进，请人工查看意见。'})
    }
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
