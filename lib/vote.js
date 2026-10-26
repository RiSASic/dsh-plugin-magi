import { resolveOutputLanguage, LANGUAGES } from './language.js'
/**
 * 表决编排：把一次「待决事项」跑成一份完整结果。
 *
 * 流程：档位判定 → 分配决策编号 → 三路**并发且互不可见**的人格调用
 *      → 两档计票 → 广播判决 → 落账。
 *
 * 单个单元失败/超时**不会**让整次表决失败：该单元按保守默认记为**拒否**并附错误摘要，
 * 其余单元照常计票，结果 notes 里会写明降级。三台全失败则整次表决直接报错（不造判决）。
 */

import { randomUUID } from 'node:crypto'
import { PERSONAS } from './personas.js'
import { defaultRoute, routeFor } from './routes.js'
import { resolvePersonaPrompt, resolveContractPrompt } from './persona-files.js'
import { callUnit } from './llm-bridge.js'
import { resolveCriticality } from './criticality.js'
import { tallyOpinions, VERDICT_LABEL } from './tally.js'
import { DEFAULT32, resolveProtocol, validate32 } from './settings32.js'
import { generateCaseTitle, CASE_TITLE_VERSION } from './case-title.js'

const errorMessage = (error) => (error instanceof Error ? error.message : String(error))

export function createVoteRunner({ ctx, config, ledger, bus, logger, store, profiles, policy, evidenceBroker, usage, deliberation, preferences32, preferences, synthesizer }) {
  /** 各单元上一次生效人格的哈希：用于在人格文件被改动时留下可追溯的记录。 */
  const lastPersonaHashes = new Map()
  const snapshots = new WeakMap()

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
    if(protocol!=='independent'&&!request.evidencePacketId){
      if(!evidenceBroker)throw new Error('质询需要EvidenceBroker')
      snapshot.evidencePacket=await evidenceBroker.createEvidencePacket({profileId:snapshot.profile?.id==='legacy'?'general':snapshot.profile?.id??'general',sources:[{sourceType:'user_text',title:'本次议题与背景',locator:'task:submitted-input',content:JSON.stringify({question,context})}],claims:[],openQuestions:['任务描述中的事实尚未自动核验']})
    }
    if (request.evidencePacketId !== undefined) {
      if (!evidenceBroker) throw new Error('EvidenceBroker 不可用；请去除 evidencePacketId 使用兼容模式')
      snapshot.evidencePacket = await evidenceBroker.snapshot(request.evidencePacketId)
      if (snapshot.evidencePacket.taskId && options.taskId && snapshot.evidencePacket.taskId !== options.taskId) throw new Error('证据包 taskId 与当前任务不匹配')
      if (snapshot.profile?.id && snapshot.profile.id !== 'legacy' && snapshot.evidencePacket.profileId !== snapshot.profile.id) throw new Error('证据包场景与当前审议不匹配')
    }
    snapshot.routes = PERSONAS.map((p) => {
      if (snapshot.config.llmMode === 'stub') return { provider: 'stub', model: 'stub', source: 'stub' }
      try { return routeFor(snapshot.config, p.temperatureKey, snapshot.fallback) } catch (e) { return { source: 'invalid', error: e.message } }
    })
    const decision = resolveCriticality({ question, context, criticality: request?.criticality ?? (snapshot.config.defaultCriticality === 'critical' || snapshot.profile?.defaultCriticality === 'critical' ? 'critical' : undefined) }, snapshot.config)

    const seq = await ledger.nextSeq()
    const key = `magi-${String(seq).padStart(4, '0')}-${randomUUID().slice(0, 6)}`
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
      await ledger.append(result)
      bus.publish({type:'verdict',sessionId:job.sessionId,id:job.key,displayId:job.id,result})
      synthesizer?.automatic(result,snapshot.synthesisSettings).catch(e=>logger?.warn?.('[magi] synthesis: '+e.message))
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
        const message = timedOut ? `超过 ${config.timeoutMs}ms 未返回` : errorMessage(error)
        const degraded = {
          unit: persona.unit,
          ...(job.evidenceSnapshot ? { evidenceSnapshot: job.evidenceSnapshot } : {}),
          stance: 'reject',
          confidence: 0,
          reason: `单元调用失败，按保守默认记为拒否：${message}`,
          key_factors: [],
          risks: [],
          caveats: '',
          error: message,
          degraded: true, status:'failed', validVote:false, reportedStance:null,
          attempts: tracking.attempts,
          tokens: tracking.tokens,
          provider: frozenRoute.provider, model: frozenRoute.model, route: frozenRoute,
          personaSha256: personaUsedSnapshot.sha256, cost: null,
          latencyMs: Date.now() - startedMs,
        }
        bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'error' })
        bus.publish({ sessionId: job.sessionId, type: 'unit-done', id: job.key, unit: persona.unit, opinion: degraded })
        logger?.warn?.(`[magi] ${persona.unit} 降级：${message}`)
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

    const tally = tallyOpinions(opinions, {
      criticality: job.criticality,
      useWeights: config.useWeights,
      weights: config.weights,
    })

    const notes = [...tally.notes]
    if (failed.length > 0) {
      notes.push(`以下单元调用失败并按保守默认记为拒否：${failed.map((o) => o.unit).join(', ')}`)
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

    bus.publish({ sessionId: job.sessionId, type: 'verdict', id: job.key, displayId: job.id, result })
    try {
      await ledger.append(result)
    } catch (error) {
      logger?.warn?.(`[magi] 账本写入失败：${errorMessage(error)}`)
      result.notes.push(`账本写入失败：${errorMessage(error)}`)
    }
    synthesizer?.automatic(result,snapshot.synthesisSettings).catch(e=>logger?.warn?.('[magi] synthesis: '+e.message))
    logger?.info?.(
      `[magi] ${job.id} [${result.criticality}] ${result.verdict} ` +
      `(${result.tally.approve}:${result.tally.reject}) ${result.elapsedMs}ms`,
    )
    return result
  }

  return {
    /** 等结果（工具路径）。 */
    async runVote(request, options = {}) {
      const job = await createJob(request, options)
      try { return await execute(job, options) }
      catch (error) { bus.publish({ type: 'error', id: job.key, sessionId: job.sessionId, message: errorMessage(error) }); throw error }
    },
    /**
     * 立即返回句柄、后台跑（HTTP 路径，进度靠 SSE）。
     * @returns {Promise<{ job: object, done: Promise<object> }>}
     */
    async startVote(request, options = {}) {
      const job = await createJob(request, options)
      const done = execute(job, options).catch((error) => {
        bus.publish({ sessionId: job.sessionId, type: 'error', id: job.key, message: errorMessage(error) })
        logger?.warn?.(`[magi] 表决失败：${errorMessage(error)}`)
        throw error
      })
      done.catch(() => {
        // 后台任务，错误已经广播
      })
      return { job, done }
    },
  }
}
