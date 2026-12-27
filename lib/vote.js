import { openSessions, projectSettings } from './child-sessions.js'
import { peerReview } from './peer-review.js'
import { decisionCard } from './decision-service.js'
import { privacyCheck } from './policy.js'
import { resolveOutputLanguage, LANGUAGES } from './language.js'
/**
 * 表决编排：把一次「待决事项」跑成一份完整结果。
 *
 * 流程：冻结配置与依赖校验 → 档位判定 → 分配决策编号
 *      → 三路**并发且互不可见**的人格调用 → 两档计票 → 落账 → 广播判决。
 *
 * 单元失败/超时保留故障状态与空立场，结果为未完成，不能自动放行。
 * 三台全失败则整次表决直接报错（不造判决）。
 */

import { randomUUID } from 'node:crypto'
import { PERSONAS } from './personas.js'
import { defaultRoute, routeFor, withModelStream } from './routes.js'
import { resolvePersonaPrompt, resolveContractPrompt } from './persona-files.js'
import { runIndependent } from './vote-core.js'
import { CallGuard } from './model-json.js'
import { applyResultState } from './vote-result.js'
import { OptionalCapabilities } from './optional-capabilities.js'
import { resolveCriticality } from './criticality.js'
import { tallyOpinions, VERDICT_LABEL } from './tally.js'
import { DEFAULT32, resolveProtocol, validate32 } from './settings32.js'
import { generateCaseTitle, CASE_TITLE_VERSION } from './case-title.js'
import { digest } from './v3-state.js'

const errorMessage = (error) => (error instanceof Error ? error.message : String(error))

export function createVoteRunner({ projectConfig, shutdown, ctx, config, ledger, bus, logger, store, profiles, policy, evidenceBroker, usage, deliberation, preferences32, preferences, synthesizer }) {
  /** 各单元上一次生效人格的哈希：用于在人格文件被改动时留下可追溯的记录。 */
  const lastPersonaHashes = new Map()
  const snapshots = new WeakMap()
  const capabilityStates = new WeakMap()
  const retrySnapshots = new Map()
  const taskBudgets = new Map()
  const active = new Map()
  const completed = new Map()
  const failure = (message, status, code) => Object.assign(new Error(message), { status, code })

  async function commit(result) {
    // Cache before I/O: a storage outage cannot erase a valid in-session result.
    result.persistence = { status: 'pending' }
    completed.set(result.key, result)
    applyResultState(result)
    try { await ledger.checkpointVote?.(result, 'completed') } catch { /* append is independent of recovery storage */ }
    try {
      await ledger.append(applyResultState({ ...result, persistence: { status: 'recorded' } }))
      result.persistence = { status: 'recorded' }
      applyResultState(result)
    } catch (error) {
      let recorded
      try { recorded = await ledger.get(result.key) } catch { /* unreadable is not saved */ }
      if (recorded && (recorded.revision ?? 0) === (result.revision ?? 0)) {
        result.persistence = { status: 'recorded' }; applyResultState(result)
      } else {
        result.persistence = { status: 'unsaved', code: 'LEDGER_WRITE_FAILED' }
        applyResultState(result)
      }
    }
    // Checkpoint final truthful status, not a claimed successful append.
    try { await ledger.checkpointVote?.(result, 'completed') } catch { /* memory recovery remains available */ }
    bus.publish({ type: 'verdict', sessionId: result.sessionId, id: result.key, displayId: result.id, result })
    return result
  }

  function synthesize(result, snapshot) {
    if (!synthesizer || !snapshot.synthesisSettings?.config?.enabled || snapshot.synthesisSettings.config.mode !== 'automatic') return
    result.enhancements.synthesis = { status: 'running' }
    Promise.resolve().then(() => synthesizer.automatic(result, snapshot.synthesisSettings))
      .then(async handle => {
        const report = handle?.reportId ? await synthesizer.wait(handle.reportId) : undefined
        if (report?.status !== 'completed') throw new Error('综合报告暂不可用')
        result.enhancements.synthesis = { status: 'complete', reportId: report.reportId }
      }).catch(() => { result.enhancements.synthesis = { status: 'degraded', code: 'SYNTHESIS_UNAVAILABLE', message:'综合报告暂不可用，已保留原始意见' } })
      .finally(() => bus.publish({type:'verdict',id:result.key,sessionId:result.sessionId,result}))
  }

  /**
   * 校验请求、分配编号、广播开场帧。
   * @param {{ question?: string, context?: string, criticality?: string, label?: string }} request
   */
  async function createJob(request, options = {}) {
    const presentation=preferences?.snapshot().settings
    const frozenPreferences = preferences32?.snapshot() ?? {revision:0,settings:structuredClone(DEFAULT32)}
    const question = typeof request?.question === 'string' ? request.question.trim() : ''
    if ((request?.label?.length ?? 0) > 256) throw new Error('议题、背景或标签过长')
    if (question === '') throw new Error('question 不能为空')
    privacyCheck({question,context:request.context})
    if(request.uiLanguage!==undefined&&!LANGUAGES.includes(request.uiLanguage))throw new Error('Invalid UI language')
    const capabilities = new OptionalCapabilities(logger)
    const frozenSynthesis = synthesizer && !synthesizer.unavailable ? await capabilities.attempt('synthesis', () => synthesizer.freezeSettings({question},request.uiLanguage,presentation)) : undefined

    const context = typeof request?.context === 'string' && request.context.trim() !== ''
      ? request.context.trim()
      : undefined
    const policySnapshot = policy ? await capabilities.attempt('policy', () => policy.snapshot()) : undefined
    const snapshot = options.snapshot ? structuredClone(options.snapshot) : (profiles ? await profiles.snapshot(request, options.sessionId, policySnapshot) : store ? await store.snapshot() : { config: structuredClone(config), fallback: defaultRoute(ctx) })
    if (snapshot.config.enabled === false) throw new Error('MAGI 已禁用，不能发起新的审议')
    if (!snapshot.inputs) snapshot.inputs = {
      units: await Promise.all(PERSONAS.map(async (p) => ({ unit: p.unit, ...await resolvePersonaPrompt(snapshot.config.personasDir, p, { logger }) }))),
      contract: await resolveContractPrompt(snapshot.config.personasDir, { logger }),
    }
    const protocolPreferences = frozenPreferences.settings
    snapshot.protocolSelection = {...resolveProtocol(protocolPreferences,snapshot.profile?.id,request.protocol),settingsRevision:frozenPreferences.revision}
    const protocol = snapshot.protocolSelection.protocol
    snapshot.protocol = protocol
    snapshot.outputLanguage=presentation?resolveOutputLanguage(presentation.language,question,request.uiLanguage):undefined
    snapshot.synthesisSettings=frozenSynthesis
    snapshot.deliberationLimits = structuredClone(protocolPreferences.deliberation)
    // Old callers may send deliberationBudget: Token/cost fields have no effect.
    if (request.deliberationBudget !== undefined) {
      const allowed = ['maxRounds','maxCallsPerRound','maxCalls','maxTokens','maxCost','timeoutMs']
      if(Object.keys(request.deliberationBudget).some(k=>!allowed.includes(k)))throw new Error('未知审议选项')
      for (const k of ['maxRounds','maxCallsPerRound','maxCalls','timeoutMs']) {
        const value=request.deliberationBudget[k]
        if(value!==undefined) {
          if(!Number.isSafeInteger(value)||value<0||value>snapshot.deliberationLimits[k])throw new Error('单次任务不能扩大调用/超时保护')
          snapshot.deliberationLimits[k]=value
        }
      }
    }
    const brokerEnabled = !!evidenceBroker && await capabilities.attempt('evidence', () => evidenceBroker.configuration?.()?.enabled !== false)
    if (request.evidencePacketId !== undefined) {
      if (!evidenceBroker) throw failure('显式指定了证据包，但 EvidenceBroker 不可用；未忽略所指定的数据。', 503, 'EVIDENCE_UNAVAILABLE')
      if (!brokerEnabled) throw failure('EvidenceBroker 未启用，不能读取显式指定的证据包；请启用证据服务或明确移除证据包 ID。', 409, 'EVIDENCE_DISABLED')
    }
    if(protocol!=='independent'&&brokerEnabled&&request.evidencePacketId===undefined){
      snapshot.evidencePacket=await capabilities.attempt('evidence', () => evidenceBroker.createEvidencePacket({profileId:snapshot.profile?.id==='legacy'?'general':snapshot.profile?.id??'general',sources:[{sourceType:'user_text',title:'本次议题与背景',locator:'task:submitted-input',content:JSON.stringify({question,context})}],claims:[],openQuestions:['任务描述中的事实尚未自动核验']}))
    }
    if (request.evidencePacketId !== undefined) {
      if (typeof request.evidencePacketId !== 'string' || !/^ev-[a-f0-9-]{36}$/.test(request.evidencePacketId)) throw failure('显式证据包 ID 无效；未忽略所指定的数据。', 400, 'INVALID_EVIDENCE_PACKET')
      try { snapshot.evidencePacket = await evidenceBroker.snapshot(request.evidencePacketId) }
      catch (cause) { throw Object.assign(failure('显式指定的证据包不存在、不可访问或未通过完整性/有效期检查；本次未调用模型。', cause.code === 'ENOENT' ? 404 : 422, 'EVIDENCE_PACKET_UNAVAILABLE'), { cause }) }
      if (snapshot.evidencePacket.taskId && options.taskId && snapshot.evidencePacket.taskId !== options.taskId) throw new Error('证据包 taskId 与当前任务不匹配')
      if (snapshot.profile?.id && snapshot.profile.id !== 'legacy' && snapshot.evidencePacket.profileId !== snapshot.profile.id) throw new Error('证据包场景与当前审议不匹配')
    }
    snapshot.evidenceMode = snapshot.evidencePacket ? 'frozen-packet' : 'arguments-only'
    if (!snapshot.evidencePacket && capabilities.states.evidence.status !== 'degraded') capabilities.states.evidence={status:protocol==='independent'?'not_requested':'skipped'}
    if (frozenSynthesis?.config && (!frozenSynthesis.config.enabled || frozenSynthesis.config.mode!=='automatic')) capabilities.states.synthesis={status:'not_requested'}
    const project=await projectSettings(projectConfig, ctx, { ...options, signal: AbortSignal.any([options.signal, shutdown].filter(Boolean)) })
    const mode=request.mode??project.mode??(protocolPreferences.deliberation.peerReview?'peer-review':'fast')
    if(!['fast','peer-review'].includes(mode))throw Error('Invalid decision mode')
    snapshot.routes = PERSONAS.map((p) => {
      if (snapshot.config.llmMode === 'stub') return { provider: 'stub', model: 'stub', source: 'stub' }
      if(project.models?.[p.temperatureKey])return {...project.models[p.temperatureKey],source:'project'}
      try { return routeFor(snapshot.config, p.temperatureKey, snapshot.fallback) } catch (e) { return { source: 'invalid', error: e.message } }
    })
    const decision = resolveCriticality({ question, context, criticality: request?.criticality ?? (snapshot.config.defaultCriticality === 'critical' || snapshot.profile?.defaultCriticality === 'critical' ? 'critical' : undefined) }, snapshot.config)

    const seq = await capabilities.attempt('persistence', () => ledger.nextSeq())
    const sequence = Number.isSafeInteger(seq) ? String(seq).padStart(4, '0') : 'UNSAVED-' + randomUUID().slice(0, 8)
    const key = request.voteId ?? `magi-${sequence}-${randomUUID().slice(0, 6)}`
    const displayId = `MAGI-DECISION No.${sequence}`
    const startedAt = new Date().toISOString()
    // Display-only metadata.  It is derived locally, never sent to a model and
    // never participates in tallying, routing, evidence or authorization.
    const caseTitle = generateCaseTitle(question, request?.label)
    const titleMetadata = {
      caseTitle: caseTitle.title,
      caseTitleSource: caseTitle.source,
      caseTitleVersion: CASE_TITLE_VERSION,
    }

    const job = {
      ...(snapshot.evidencePacket ? {
        evidencePacket: snapshot.evidencePacket,
        evidenceSnapshot: Object.freeze({ packetId: snapshot.evidencePacket.packetId, version: snapshot.evidencePacket.version, sha256: snapshot.evidencePacket.sha256 }),
      } : {}),
      coreStatus: 'running', persistenceStatus: 'pending', authorizationStatus: 'pending', executionAuthorized:false,
      outputLanguage:snapshot.outputLanguage,
      languagePolicy:presentation?.language,
      protocol: snapshot.protocol,
      evidenceMode: snapshot.evidenceMode,
      protocolSelection: snapshot.protocolSelection,
      profile: snapshot.profile,
      policyHash: snapshot.policy?.sha256,
      policyVersion: snapshot.policy?.revision,
      sessionId: options.sessionId,
      taskId: options.taskId, mode, reference:request.reference,
      key,
      id: displayId,
      seq,
      createdAt: startedAt,
      question,
      context,
      label: typeof request?.label === 'string' && request.label.trim() !== '' ? request.label.trim() : undefined,
      ...titleMetadata,
      criticality: decision.criticality,
      criticalitySource: decision.source,
      matchedKeywords: decision.matchedKeywords,
    }

    capabilityStates.set(job, capabilities)
    taskBudgets.set(job.key, (protocol !== 'independent' || mode==='peer-review' || request.deliberationBudget) ? new CallGuard(snapshot.deliberationLimits, {mock:snapshot.config.llmMode==='stub'}) : undefined)
    snapshots.set(job, snapshot)
    retrySnapshots.set(job.key, snapshot)
    job.settingsRevision = snapshot.revision
    job.routes = snapshot.routes.map((r, i) => ({ unit: PERSONAS[i].unit, ...r }))
    bus.publish({ sessionId: job.sessionId,
      profile: job.profile,
      policyHash: job.policyHash,
      routes: job.routes,
      type: 'vote',
      id: key,
      displayId,
      question,
      context,
      ...titleMetadata,
      criticality: job.criticality,
      criticalitySource: job.criticalitySource,
      matchedKeywords: job.matchedKeywords,
      startedAt,
    })

    return job
  }

  /** 跑完三个单元并产出结果。 */
  async function execute(job, options = {}) {
    const run = () => executeSessions(job, options)
    return ctx.fiber ? ctx.fiber.task(run) : run()
  }
  async function executeSessions(job, options) {
    const snapshot=snapshots.get(job)
    const signal=AbortSignal.any([options.signal,shutdown].filter(Boolean))
    const sessions=await openSessions(ctx,job,{...options,signal},!signal.aborted&&snapshot.config.llmMode!=='stub')
    try{return await executeVote(job,{...options,signal},sessions)}
    finally{await sessions.close()}
  }
  async function executeVote(job,options,sessions) {
    const snapshot = snapshots.get(job)
    const capabilities = capabilityStates.get(job)
    const config = snapshot.config
    const startedMs = Date.now()
    const taskBudget = taskBudgets.get(job.key)
    const contextFor = persona => {
      const base = sessions.wrap(usage ? usage.context(ctx, persona.temperatureKey, error => capabilities.degrade('usage', error)) : ctx,persona.unit,'independent')
      if (!taskBudget) return base
      let calls = 0
      const recovering = !!options.previous
      return withModelStream(base, async function* (options) {
        const reservation = calls++ || recovering ? taskBudget.retry(null,'initial-retry') : taskBudget.reserve(null,'initial')
        let tokens
        try { for await (const chunk of base.llm.stream(options)) { if(chunk.type==='usage') tokens=chunk.usage; yield chunk } }
        finally { taskBudget.observe({tokens},reservation,options) }
      })
    }
    const { opinions, personaUsage } = await runIndependent({ snapshot, job, signal: options.signal, bus, logger,
      previous: options.previous,
      contextFor,
    })

    // 三台全失败时**不造判决**：这不是「否決」，而是这次表决没有结果，如实报错。
    const failed = opinions.filter((opinion) => opinion.error)
    if (failed.length === 3) {
      const result = applyResultState({ ...job, opinions, initialOpinions: opinions, verdict:'INCOMPLETE', tally:{approve:0,reject:0,failed:3}, unanimity:false, deliberationComplete:false, persistence:{status:'unsaved'}, cancelled:options.signal?.aborted===true })
      completed.set(job.key, result)
      throw Object.assign(new Error(`三台单元全部调用失败，本次表决没有结果：${failed.map(o=>o.unit+'('+o.error+')').join('；')}`), { opinions, voteId:job.key, result })
    }
    let independentTrace, outcome, latestTrace
    if (snapshot.protocol !== 'independent' && !failed.length && !options.signal?.aborted) {
      const critiqueController = new AbortController()
      const critiqueSignal = options.signal ? AbortSignal.any([options.signal,critiqueController.signal]) : critiqueController.signal
      outcome = await capabilities.attempt('critique', async () => {
        if (!deliberation) throw new Error('交叉质询服务不可用')
        const initialVotes = opinions.map(o => ({ unit:o.unit, status:'completed', value:o, opinion:o, stance:o.stance,
          claims:o.claims, route:o.route, tokens:o.tokens, modelCalls:o.attempts?.length ?? 0 }))
        return deliberation.run({ voteId:job.key, question:job.question, context:job.context, criticality:job.criticality,
          snapshot, protocol:snapshot.protocol, limits:snapshot.deliberationLimits, signal:critiqueSignal, initialVotes, taskBudget, onProgress: trace => {latestTrace=structuredClone(trace)}, recovery: !!job.critiqueRetries })
      }, {timeoutMs:snapshot.deliberationLimits.timeoutMs,signal:options.signal,onTimeout:()=>critiqueController.abort('timeout')})
      if (!outcome && latestTrace) independentTrace={...latestTrace,complete:false,status:'incomplete'}
      if (outcome) {
        independentTrace = outcome.trace
        if (!outcome.trace.complete) capabilities.degrade('critique', new Error('质询未完成，已保留首轮结果'))
      }
    } else if (snapshot.protocol !== 'independent') capabilities.degrade('critique', new Error('首轮不完整或任务取消，未完成质询'))
    if (snapshot.protocol === 'independent' && deliberation) {
      independentTrace = await capabilities.attempt('trace', () => deliberation.recordIndependent(job, opinions, snapshot))
    }
    const finalOpinions = outcome?.trace.complete ? outcome.opinions : opinions
    let review
    if(job.mode==='peer-review'&&!failed.length&&!options.signal.aborted&&snapshot.deliberationLimits.maxRounds>0){
      const signal=AbortSignal.any([options.signal,AbortSignal.timeout(snapshot.deliberationLimits.timeoutMs)])
      review=await peerReview({ctx,job,opinions:finalOpinions,sessions,budget:taskBudget,signal})
    }
    const tally = tallyOpinions(finalOpinions, { criticality: job.criticality, useWeights: config.useWeights, weights: config.weights })

    const notes = [...tally.notes]
    if (failed.length > 0) {
      notes.push(`以下单元调用失败，未产生有效投票：${failed.map((o) => o.unit).join(', ')}`)
    }


    // 生效人格的来源与哈希：谁在什么时候改了哪台的人格，都能从账本追溯
    const personaSources = PERSONAS.map((persona) => personaUsage.get(persona.unit) ?? {
      unit: persona.unit,
      source: 'unresolved',
    })
    const changedPersonas = []
    for (const source of personaSources) {
      const hash = typeof source.sha256 === 'string' ? source.sha256 : ''
      const previous = lastPersonaHashes.get(source.unit)
      if (hash !== '' && previous !== undefined && previous !== hash) {
        changedPersonas.push(`${source.unit} ${previous.slice(0, 8)}→${hash.slice(0, 8)}（来源 ${source.source}）`)
      }
      if (hash !== '') lastPersonaHashes.set(source.unit, hash)
    }
    if (changedPersonas.length > 0) {
      notes.push(`人格文件已变更：${changedPersonas.join('；')}`)
    }

    const result = {
      ...job,
      cancelled: options.signal?.aborted === true,
      opinions: finalOpinions,
      initialOpinions: opinions,
      enhancements: capabilities.snapshot(),
      deliberationComplete: snapshot.protocol === 'independent' ? failed.length === 0 : outcome?.trace.complete === true,
      enhancementStatus: snapshot.protocol === 'independent' ? 'not_requested' : independentTrace?.enhancementStatus ?? 'failed',
      coreVerdict: tallyOpinions(opinions,{criticality:job.criticality,useWeights:config.useWeights,weights:config.weights}).verdict,
      authorizationEligible: snapshot.protocol === 'independent' ? failed.length === 0 : outcome?.authorizationEligible === true,
      ...(independentTrace?{deliberationTrace:independentTrace,realTally:{approve:opinions.filter(o=>!o.error&&o.stance==='approve').length,reject:opinions.filter(o=>!o.error&&o.stance==='reject').length,failed:failed.length}}:{}),
      tally: tally.counts,
      verdict: tally.verdict,
      verdictLabel: VERDICT_LABEL[tally.verdict],
      unanimity: tally.unanimity,
      confidenceAvg: tally.confidenceAvg,
      personaSources: personaSources.map((source) => ({
        unit: source.unit,
        source: source.source,
        systemSha256: source.systemSha256,
        coreSha256: source.coreSha256,
        overlaySha256: source.overlaySha256,
        sha256: typeof source.sha256 === 'string' ? source.sha256 : undefined,
        chars: source.chars,
        contract: source.contractSource === undefined
          ? undefined
          : { source: source.contractSource, sha256: String(source.contractSha256 ?? '') },
      })),
      elapsedMs: Date.now() - startedMs,
      notes,
    }

    if(job.mode==='peer-review'&&!review){
      result.deliberationComplete=false
      result.notes.push('匿名互评未完成，保留独立表决，禁止自动执行。')
    }
    result.decision=decisionCard(result,review,sessions.ids,job.mode??'fast',sessions.parentSessionId)
    await commit(result)
    synthesize(result, snapshot)
    logger?.info?.(
      `[magi] ${job.id} [${result.criticality}] ${result.verdict} ` +
      `(${result.tally.approve}:${result.tally.reject}) ${result.elapsedMs}ms`,
    )
    return result
  }

  async function recoverStored(voteId) {
    // A completed checkpoint proves no model recall is necessary, even if the ledger is unreadable.
    let checkpoint, checkpointError
    try { checkpoint = await ledger.recoverVote?.(voteId) } catch (error) { checkpointError = error }
    let recorded
    try { recorded = await ledger.get(voteId) } catch (error) { if (checkpoint?.state !== 'completed') throw error }
    if (!recorded && !checkpoint && checkpointError) throw checkpointError
    return { recorded, checkpoint }
  }

  async function start(request, options) {
    const voteId = request?.voteId
    if (voteId !== undefined && (typeof voteId !== 'string' || !/^magi-[a-zA-Z0-9-]{1,100}$/.test(voteId))) throw failure('Invalid voteId', 400, 'INVALID_VOTE_ID')
    const { voteId: ignored, ...input } = request ?? {}
    const requestHash = digest({ input, sessionId: options.sessionId ?? null })
    const matching = result => {
      if (result.requestHash ? result.requestHash !== requestHash : result.question !== input.question?.trim() || result.context !== (input.context?.trim() || undefined))
        throw failure('voteId 已用于其他请求；不能复用。', 409, 'VOTE_ID_CONFLICT')
      return result
    }
    const prepare = async () => {
      if (voteId) {
        if (completed.has(voteId)) { const cached = matching(completed.get(voteId)); return { job: cached, done: cached.persistenceStatus === 'saved' ? Promise.resolve(cached) : commit(cached), recovered: true } }
        const { recorded, checkpoint } = await recoverStored(voteId)
        const cached = checkpoint?.state === 'completed' ? checkpoint.result : undefined
        if (cached && (!recorded || (cached.revision ?? 0) > (recorded.revision ?? 0))) {
          matching(cached); const done = commit(cached); done.catch(() => {}); return { job: cached, done, recovered: true }
        }
        if (recorded) { matching(recorded); return { job: recorded, done: Promise.resolve(applyResultState({...recorded,persistence:{status:'recorded'}})), recovered: true } }
        if (checkpoint) throw Object.assign(failure('此 voteId 的执行状态不确定；已阻止重复模型调用，请检查已有记录。', 409, 'VOTE_INTERRUPTED'), { voteId })
      }
      const job = await createJob(request, options)
      job.requestHash = requestHash
      await capabilityStates.get(job).attempt('recovery', () => ledger.checkpointVote?.(job, 'running'))
      const done = execute(job, options).catch(error => {
        error.voteId ??= job.key
        bus.publish({ type: 'error', id: job.key, sessionId: job.sessionId, message: errorMessage(error), code: error.code ?? 'VOTE_FAILED', stage: error.stage ?? 'execution' })
        // Do not log provider errors, questions, or context.
        logger?.warn?.(`[magi] voteId=${job.key} code=${error.code ?? 'VOTE_FAILED'}`)
        throw error
      })
      done.catch(() => {})
      return { job, done }
    }
    if (!voteId) return prepare()
    const previous = active.get(voteId)
    if (previous) {
      if (previous.requestHash !== requestHash) throw failure('voteId 已用于其他请求；不能复用。', 409, 'VOTE_ID_CONFLICT')
      return previous.promise
    }
    const promise = prepare()
    active.set(voteId, { requestHash, promise })
    try {
      const handle = await promise
      handle.done.finally(() => active.delete(voteId)).catch(() => {})
      return handle
    } catch (error) { active.delete(voteId); throw error }
  }

  async function lookupVote(voteId) {
      if (typeof voteId !== 'string' || !/^magi-[a-zA-Z0-9-]{1,100}$/.test(voteId)) return undefined
      if (completed.has(voteId)) return completed.get(voteId)
      const { recorded, checkpoint } = await recoverStored(voteId)
      if (checkpoint?.state === 'completed' && (!recorded || (checkpoint.result.revision ?? 0) > (recorded.revision ?? 0))) return applyResultState({ ...checkpoint.result, persistence: { status: 'pending' } })
      if (recorded) return applyResultState({ ...recorded, persistence: { status: 'recorded' } })
      return undefined
  }
  async function retry(voteId,{unit,critique=false},options) {
      if (active.has(voteId)) throw failure('此表决仍在运行', 409, 'VOTE_RUNNING')
      const result = await lookupVote(voteId)
      if (active.has(voteId)) throw failure('此表决仍在运行', 409, 'VOTE_RUNNING')
      if (!result) throw failure('未找到本轮结果', 404, 'VOTE_NOT_FOUND')
      const counter = critique ? 'critiqueRetries' : 'unitRetries'
      if (critique) {
        if (result.protocol === 'independent' || result.deliberationComplete !== false || result.coreStatus !== 'complete') throw failure('本轮没有可恢复的质询',409,'INVALID_RETRY_CRITIQUE')
      } else {
        const index = PERSONAS.findIndex(p => p.unit === unit)
        if (index < 0 || !result.opinions[index]?.error) throw failure('只能重试失败单元', 409, 'INVALID_RETRY_UNIT')
      }
      if ((result[counter] ?? 0) >= 1) throw failure('有界恢复次数已用尽', 409, 'RETRY_EXHAUSTED')
      const snapshot = retrySnapshots.get(voteId)
      if (!snapshot) throw failure('宿主已重启，无法核实原始冻结配置；请查看已保留意见', 409, 'RETRY_SNAPSHOT_UNAVAILABLE')
      const job = { ...result, revision: (result.revision ?? 0) + 1, [counter]: (result[counter] ?? 0) + 1 }
      const capabilities = new OptionalCapabilities(logger)
      capabilities.states = structuredClone(result.enhancements ?? {})
      snapshots.set(job, snapshot); capabilityStates.set(job, capabilities)
      // Explicit recovery has a fresh request deadline and a single bounded protocol pass.
      // The persisted recovery counter above prevents an unlimited retry loop.
      taskBudgets.set(voteId, snapshot.protocol!=='independent'||job.mode==='peer-review' ? new CallGuard(snapshot.deliberationLimits,{mock:snapshot.config.llmMode==='stub'}) : undefined)
      const previous = result.initialOpinions ?? result.opinions
      // Lock before the first model await, sharing retry identity across HTTP/tool callers.
      const done = execute(job, { ...options, previous })
      active.set(voteId, { requestHash: result.requestHash, promise: Promise.resolve({ job, done }) })
      try { return await done } finally { active.delete(voteId) }
  }

  return {
    lookupVote,
    retryUnit: (voteId,unit,options={}) => retry(voteId,{unit},options),
    retryCritique: (voteId,options={}) => retry(voteId,{critique:true},options),
    async runVote(request, options = {}) {
      return (await start(request, options)).done
    },
    /**
     * 立即返回句柄、后台跑（HTTP 路径，进度靠 SSE）。
     * @returns {Promise<{ job: object, done: Promise<object> }>}
     */
    async startVote(request, options = {}) {
      return start(request, options)
    },
  }
}
