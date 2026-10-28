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
import { defaultRoute, routeFor } from './routes.js'
import { resolvePersonaPrompt, resolveContractPrompt } from './persona-files.js'
import { callUnit } from './llm-bridge.js'
import { resolveCriticality } from './criticality.js'
import { tallyOpinions, VERDICT_LABEL } from './tally.js'
import { friendlyError } from './errors.js'
import { DEFAULT32, resolveProtocol, validate32 } from './settings32.js'
import { generateCaseTitle, CASE_TITLE_VERSION } from './case-title.js'
import { digest } from './v3-state.js'

const errorMessage = (error) => (error instanceof Error ? error.message : String(error))

export function createVoteRunner({ ctx, config, ledger, bus, logger, store, profiles, policy, evidenceBroker, usage, deliberation, preferences32, preferences, synthesizer }) {
  /** 各单元上一次生效人格的哈希：用于在人格文件被改动时留下可追溯的记录。 */
  const lastPersonaHashes = new Map()
  const snapshots = new WeakMap()
  const active = new Map()
  const completed = new Map()
  const failure = (message, status, code) => Object.assign(new Error(message), { status, code })

  async function commit(result) {
    result.persistence = { status: 'recorded' }
    completed.set(result.key, result)
    try {
      await ledger.checkpointVote?.(result, 'completed')
      await ledger.append(result)
    } catch (cause) {
      // append may have succeeded before an index write failed.
      if (!await ledger.get(result.key)) {
        throw Object.assign(failure('投票已完成但账本尚未保存；请使用相同 voteId 恢复，勿重新调用模型。', 503, 'LEDGER_WRITE_FAILED'), { voteId: result.key, stage: 'persistence', cause })
      }
    }
    bus.publish({ type: 'verdict', sessionId: result.sessionId, id: result.key, displayId: result.id, result })
    return result
  }

  function synthesize(result, snapshot) {
    // Auxiliary work cannot retroactively fail a recorded decision, even if it
    // throws synchronously before returning a promise.
    if (synthesizer) Promise.resolve().then(() => synthesizer.automatic(result, snapshot.synthesisSettings))
      .catch(() => logger?.warn?.('[magi] synthesis failed; recorded vote retained'))
  }

  /**
   * 校验请求、分配编号、广播开场帧。
   * @param {{ question?: string, context?: string, criticality?: string, label?: string }} request
   */
  async function createJob(request, options = {}) {
    const presentation=preferences?.snapshot().settings
    const frozenPreferences = preferences32?.snapshot() ?? {revision:0,settings:structuredClone(DEFAULT32)}
    const question = typeof request?.question === 'string' ? request.question.trim() : ''
    if (question.length > 16000 || (request?.context?.length ?? 0) > 64000 || (request?.label?.length ?? 0) > 256) throw new Error('议题、背景或标签过长')
    if (question === '') throw new Error('question 不能为空')
    if(request.uiLanguage!==undefined&&!LANGUAGES.includes(request.uiLanguage))throw new Error('Invalid UI language')
    const frozenSynthesis=synthesizer?.freezeSettings({question},request.uiLanguage,presentation)

    const context = typeof request?.context === 'string' && request.context.trim() !== ''
      ? request.context.trim()
      : undefined
    const snapshot = options.snapshot ? structuredClone(options.snapshot) : (profiles ? await profiles.snapshot(request, options.sessionId, policy?.snapshot()) : store ? await store.snapshot() : { config: structuredClone(config), fallback: defaultRoute(ctx) })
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
    if (request.deliberationBudget !== undefined) {
      if(Object.keys(request.deliberationBudget).some(k=>!['maxRounds','maxCallsPerRound','maxCalls','maxTokens','maxCost','timeoutMs'].includes(k)))throw new Error('单次预算只能收紧资源限制')
      const candidate = {...snapshot.deliberationLimits,...request.deliberationBudget}
      validate32({...protocolPreferences,deliberation:candidate})
      for(const k of ['maxRounds','maxCallsPerRound','maxCalls','maxTokens','timeoutMs'])if(candidate[k]>snapshot.deliberationLimits[k])throw new Error('单次任务不能扩大宿主预算')
      if(snapshot.deliberationLimits.maxCost!==null&&(candidate.maxCost===null||candidate.maxCost>snapshot.deliberationLimits.maxCost))throw new Error('不能扩大费用预算')
      snapshot.deliberationLimits=candidate
    }
    const brokerEnabled = !!evidenceBroker && evidenceBroker.configuration?.()?.enabled !== false
    if (request.evidencePacketId !== undefined) {
      if (!evidenceBroker) throw failure('显式指定了证据包，但 EvidenceBroker 不可用；未忽略所指定的数据。', 503, 'EVIDENCE_UNAVAILABLE')
      if (!brokerEnabled) throw failure('EvidenceBroker 未启用，不能读取显式指定的证据包；请启用证据服务或明确移除证据包 ID。', 409, 'EVIDENCE_DISABLED')
    }
    if(protocol!=='independent'&&brokerEnabled&&request.evidencePacketId===undefined){
      snapshot.evidencePacket=await evidenceBroker.createEvidencePacket({profileId:snapshot.profile?.id==='legacy'?'general':snapshot.profile?.id??'general',sources:[{sourceType:'user_text',title:'本次议题与背景',locator:'task:submitted-input',content:JSON.stringify({question,context})}],claims:[],openQuestions:['任务描述中的事实尚未自动核验']})
    }
    if (request.evidencePacketId !== undefined) {
      if (typeof request.evidencePacketId !== 'string' || !/^ev-[a-f0-9-]{36}$/.test(request.evidencePacketId)) throw failure('显式证据包 ID 无效；未忽略所指定的数据。', 400, 'INVALID_EVIDENCE_PACKET')
      try { snapshot.evidencePacket = await evidenceBroker.snapshot(request.evidencePacketId) }
      catch (cause) { throw Object.assign(failure('显式指定的证据包不存在、不可访问或未通过完整性/有效期检查；本次未调用模型。', cause.code === 'ENOENT' ? 404 : 422, 'EVIDENCE_PACKET_UNAVAILABLE'), { cause }) }
      if (snapshot.evidencePacket.taskId && options.taskId && snapshot.evidencePacket.taskId !== options.taskId) throw new Error('证据包 taskId 与当前任务不匹配')
      if (snapshot.profile?.id && snapshot.profile.id !== 'legacy' && snapshot.evidencePacket.profileId !== snapshot.profile.id) throw new Error('证据包场景与当前审议不匹配')
    }
    snapshot.evidenceMode = snapshot.evidencePacket ? 'frozen-packet' : 'arguments-only'
    snapshot.routes = PERSONAS.map((p) => {
      if (snapshot.config.llmMode === 'stub') return { provider: 'stub', model: 'stub', source: 'stub' }
      try { return routeFor(snapshot.config, p.temperatureKey, snapshot.fallback) } catch (e) { return { source: 'invalid', error: e.message } }
    })
    const decision = resolveCriticality({ question, context, criticality: request?.criticality ?? (snapshot.config.defaultCriticality === 'critical' || snapshot.profile?.defaultCriticality === 'critical' ? 'critical' : undefined) }, snapshot.config)

    const seq = await ledger.nextSeq()
    const key = request.voteId ?? `magi-${String(seq).padStart(4, '0')}-${randomUUID().slice(0, 6)}`
    const displayId = `MAGI-DECISION No.${String(seq).padStart(4, '0')}`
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
      outputLanguage:snapshot.outputLanguage,
      languagePolicy:presentation?.language,
      protocol: snapshot.protocol,
      evidenceMode: snapshot.evidenceMode,
      protocolSelection: snapshot.protocolSelection,
      profile: snapshot.profile,
      policyHash: snapshot.policy?.sha256,
      policyVersion: snapshot.policy?.revision,
      sessionId: options.sessionId,
      taskId: options.taskId,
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

    snapshots.set(job, snapshot)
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
    const snapshot = snapshots.get(job)
    const config = snapshot.config
    if(snapshot.protocol!=='independent') {
      if(!deliberation)throw new Error('交叉质询服务不可用')
      const outcome=await deliberation.run({voteId:job.key,question:job.question,context:job.context,criticality:job.criticality,snapshot,protocol:snapshot.protocol,limits:snapshot.deliberationLimits,signal:options.signal})
      const result={...job,opinions:outcome.opinions,tally:outcome.tally.counts,verdict:outcome.tally.verdict,verdictLabel:VERDICT_LABEL[outcome.tally.verdict]??'未完成',unanimity:outcome.tally.unanimity,confidenceAvg:outcome.tally.confidenceAvg,notes:outcome.tally.notes,elapsedMs:outcome.trace.usage.elapsedMs,deliberationTrace:outcome.trace,deliberationComplete:outcome.trace.complete,authorizationEligible:outcome.authorizationEligible}
      result.notes=[...(result.notes??[]),...(snapshot.evidencePacket?[]:outcome.trace.verificationLimitations??[])]
      await commit(result)
      synthesize(result, snapshot)
      return result
    }
    const startedMs = Date.now()
    /** 本次表决各单元实际生效的人格来源（unit → { source, sha256, chars, path }）。 */
    const personaUsage = new Map()

    const runUnit = async (persona) => {
      const index = PERSONAS.indexOf(persona), frozenRoute = snapshot.routes[index]
      const resolvedPersona = snapshot.inputs.units[index], contract = snapshot.inputs.contract
      const personaUsedSnapshot = { unit: persona.unit, source: resolvedPersona.source, sha256: resolvedPersona.sha256, chars: resolvedPersona.prompt.length, contractSource: contract.source, contractSha256: contract.sha256 }
      personaUsage.set(persona.unit, personaUsedSnapshot)
      bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'analyzing', route: frozenRoute })

      const tracking = { attempts: [] }
      const controller = new AbortController()
      let timedOut = false
      const onOuterAbort = () => controller.abort()
      if (options.signal?.aborted) controller.abort()
      else options.signal?.addEventListener?.('abort', onOuterAbort, { once: true })
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, config.timeoutMs)
      timer.unref?.()

      try {
        if (frozenRoute.error) throw new Error(frozenRoute.error)
        let onAbort
        const abort = new Promise((_, reject) => {
          onAbort = () => reject(new Error('aborted'))
          if (controller.signal.aborted) onAbort()
          else controller.signal.addEventListener('abort', onAbort, { once: true })
        })
        const { opinion, latencyMs, tokens, route, personaUsed } = await Promise.race([callUnit({
          route: frozenRoute, resolvedPersona, contract, tracking,
          ctx: usage ? usage.context(ctx, persona.temperatureKey) : ctx,
          config,
          persona,
          request: { outputLanguage:snapshot.outputLanguage, question: job.question, context: job.context, criticality: job.criticality, evidencePacket: snapshot.evidencePacket },
          signal: controller.signal,
          sessionId: options.sessionId,
          logger,
          onDelta: (text) => !controller.signal.aborted && bus.publish({ sessionId: job.sessionId, type: 'unit-delta', id: job.key, unit: persona.unit, text }),
        }), abort]).finally(() => controller.signal.removeEventListener('abort', onAbort))
        if (personaUsed) personaUsage.set(persona.unit, personaUsed)

        const finished = {
          ...opinion,
          status:'completed', validVote:true,
          ...(job.evidenceSnapshot ? { evidenceSnapshot: job.evidenceSnapshot } : {}),
          route,
          attempts: tracking.attempts,
          personaSha256: personaUsedSnapshot.sha256,
          cost: null,
          model: route?.model,
          provider: route?.provider,
          latencyMs,
          tokens,
        }
        bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'output' })
        bus.publish({ sessionId: job.sessionId, type: 'unit-done', id: job.key, unit: persona.unit, opinion: finished })
        return finished
      } catch (error) {
        const rawMessage = timedOut ? `超过 ${config.timeoutMs}ms 未返回` : errorMessage(error)
        const friendly = timedOut ? { message: rawMessage, errorKey: 'error.timeout' } : friendlyError(error)
        const degraded = {
          unit: persona.unit,
          ...(job.evidenceSnapshot ? { evidenceSnapshot: job.evidenceSnapshot } : {}),
          stance: null,
          confidence: 0,
          reason: `单元调用失败，未产生有效投票：${friendly.message}`,
          key_factors: [],
          risks: [],
          caveats: '',
          error: friendly.message,
          errorKey: friendly.errorKey,
          errorDetail: { code: error?.code ?? null, stage: 'vote', provider: frozenRoute.provider, model: frozenRoute.model, maxOutputTokens: frozenRoute.maxTokens ?? config.maxTokens, attempts: tracking.attempts.length, tokens: tracking.tokens ?? null, raw: String(rawMessage).slice(0, 300) },
          degraded: true, status:'failed', validVote:false, reportedStance:null,
          attempts: tracking.attempts,
          tokens: tracking.tokens,
          provider: frozenRoute.provider, model: frozenRoute.model, route: frozenRoute,
          personaSha256: personaUsedSnapshot.sha256, cost: null,
          latencyMs: Date.now() - startedMs,
        }
        bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'error' })
        bus.publish({ sessionId: job.sessionId, type: 'unit-done', id: job.key, unit: persona.unit, opinion: degraded })
        logger?.warn?.(`[magi] ${persona.unit} 降级：${String(rawMessage).slice(0, 200)}`)
        return degraded
      } finally {
        clearTimeout(timer)
        options.signal?.removeEventListener?.('abort', onOuterAbort)
      }
    }

    const opinions = await Promise.all(PERSONAS.map((persona) => runUnit(persona)))

    // 三台全失败时**不造判决**：这不是「否決」，而是这次表决没有结果，如实报错。
    const failed = opinions.filter((opinion) => opinion.error)
    const independentTrace=deliberation?await deliberation.recordIndependent(job,opinions,snapshot):undefined
    if (failed.length === PERSONAS.length) {
      const error = new Error(`三台单元全部调用失败，本次表决没有结果：${failed.map((o) => `${o.unit}(${o.error})`).join('；')}`)
      error.opinions = opinions; error.voteId = job.key; throw error
    }

    const tally = failed.length ? {
      verdict: 'INCOMPLETE', counts: { approve: opinions.filter(o => !o.error && o.stance === 'approve').length, reject: opinions.filter(o => !o.error && o.stance === 'reject').length, failed: failed.length },
      unanimity: false, confidenceAvg: 0, notes: ['存在模型失败，未将其伪装为正常拒绝票；不能自动放行'],
    } : tallyOpinions(opinions, {
      criticality: job.criticality,
      useWeights: config.useWeights,
      weights: config.weights,
    })

    const notes = [...tally.notes]
    if (failed.length > 0) {
      notes.push(`以下单元调用失败，未产生有效投票：${failed.map((o) => o.unit).join(', ')}`)
    }
    if (job.criticalitySource === 'keyword') {
      notes.push(`议题命中敏感词（${job.matchedKeywords.join(', ')}），已按 critical 档表决：需三票一致`)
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
      opinions,
      deliberationComplete: independentTrace?.complete ?? failed.length === 0,
      authorizationEligible: independentTrace?.complete ?? failed.length === 0,
      ...(independentTrace?{deliberationTrace:independentTrace,deliberationComplete:independentTrace.complete,authorizationEligible:independentTrace.complete,realTally:{approve:opinions.filter(o=>!o.error&&o.stance==='approve').length,reject:opinions.filter(o=>!o.error&&o.stance==='reject').length,failed:failed.length}}:{}),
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

    await commit(result)
    synthesize(result, snapshot)
    logger?.info?.(
      `[magi] ${job.id} [${result.criticality}] ${result.verdict} ` +
      `(${result.tally.approve}:${result.tally.reject}) ${result.elapsedMs}ms`,
    )
    return result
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
        const recorded = await ledger.get(voteId)
        if (recorded) { matching(recorded); return { job: recorded, done: Promise.resolve(recorded), recovered: true } }
        const checkpoint = await ledger.recoverVote?.(voteId)
        const cached = completed.get(voteId) ?? (checkpoint?.state === 'completed' ? checkpoint.result : undefined)
        if (cached) { matching(cached); const done = commit(cached); done.catch(() => {}); return { job: cached, done, recovered: true } }
        if (checkpoint) throw Object.assign(failure('此 voteId 的执行状态不确定；已阻止重复模型调用，请检查已有记录。', 409, 'VOTE_INTERRUPTED'), { voteId })
      }
      const job = await createJob(request, options)
      job.requestHash = requestHash
      await ledger.checkpointVote?.(job, 'running')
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

  return {
    async lookupVote(voteId) {
      if (typeof voteId !== 'string' || !/^magi-[a-zA-Z0-9-]{1,100}$/.test(voteId)) return undefined
      const recorded = await ledger.get(voteId)
      if (recorded) return { ...recorded, persistence: { status: 'recorded' } }
      const checkpoint = await ledger.recoverVote?.(voteId)
      const result = completed.get(voteId) ?? (checkpoint?.state === 'completed' ? checkpoint.result : undefined)
      if (result) return { ...result, persistence: { status: 'pending' }, authorizationEligible: false }
      return undefined
    },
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
