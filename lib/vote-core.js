/** Three independent calls only. No storage, policy, broker or enhancement services. */
import { PERSONAS } from './personas.js'
import { callUnit } from './llm-bridge.js'
import { friendlyError } from './errors.js'
function combinedUsage(previous, current) {
  if (!previous) return current
  if (!previous.tokens || !current) return null
  const combined={}
  for(const key of ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens']) {
    if(Number.isFinite(previous.tokens[key]) && Number.isFinite(current[key])) combined[key]=previous.tokens[key]+current[key]
  }
  return Object.keys(combined).length ? combined : null
}
const errorMessage = error => error instanceof Error ? error.message : String(error)
export async function runIndependent({ snapshot, job, contextFor, signal, bus, logger, previous }) {
 const config = snapshot.config, startedMs = Date.now()
    /** 本次表决各单元实际生效的人格来源（unit → { source, sha256, chars, path }）。 */
    const personaUsage = new Map((job.personaSources ?? []).map(source => [source.unit, source]))

    const runUnit = async (persona) => {
      const index = PERSONAS.indexOf(persona), frozenRoute = snapshot.routes[index]
      const resolvedPersona = snapshot.inputs.units[index], contract = snapshot.inputs.contract
      const personaUsedSnapshot = { unit: persona.unit, source: resolvedPersona.source, sha256: resolvedPersona.sha256, chars: resolvedPersona.prompt.length, contractSource: contract.source, contractSha256: contract.sha256 }
      personaUsage.set(persona.unit, personaUsedSnapshot)
      bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'analyzing', route: frozenRoute })

      const prior = previous?.[index]
      const tracking = { attempts: [] }
      const recoveryHistory = prior ? [...(prior.recoveryHistory ?? []), { status:prior.status,error:prior.error,errorKey:prior.errorKey,attempts:prior.attempts,tokens:prior.tokens ?? null }] : undefined
      const controller = new AbortController()
      let timedOut = false
      const onOuterAbort = () => controller.abort()
      if (signal?.aborted) controller.abort()
      else signal?.addEventListener?.('abort', onOuterAbort, { once: true })
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, config.timeoutMs)

      try {
        if (frozenRoute.error) throw new Error(frozenRoute.error)
        let onAbort
        const abort = new Promise((_, reject) => {
          onAbort = () => reject(new Error('aborted'))
          if (controller.signal.aborted) onAbort()
          else controller.signal.addEventListener('abort', onAbort, { once: true })
        })
        const { opinion, claims, latencyMs, tokens, route, personaUsed } = await Promise.race([callUnit({
          route: frozenRoute, resolvedPersona, contract, tracking,
          ctx: contextFor(persona),
          config,
          persona,
          request: { outputLanguage:snapshot.outputLanguage, question: job.question, context: job.context, criticality: job.criticality, evidencePacket: snapshot.evidencePacket, includeClaims: snapshot.protocol !== 'independent' },
          signal: controller.signal,
          sessionId: job.sessionId,
          logger,
          onDelta: (text) => !controller.signal.aborted && bus.publish({ sessionId: job.sessionId, type: 'unit-delta', id: job.key, unit: persona.unit, text }),
        }), abort]).finally(() => controller.signal.removeEventListener('abort', onAbort))
        if (personaUsed) personaUsage.set(persona.unit, personaUsed)

        const finished = {
          ...opinion,
          ...(claims ? { claims } : {}),
          status:'completed', validVote:true,
          ...(job.evidenceSnapshot ? { evidenceSnapshot: job.evidenceSnapshot } : {}),
          route,
          attempts: [...(prior?.attempts ?? []), ...tracking.attempts],
          ...(recoveryHistory ? { recoveryHistory } : {}),
          personaSha256: personaUsedSnapshot.sha256,
          cost: null,
          model: route?.model,
          provider: route?.provider,
          latencyMs,
          tokens: combinedUsage(prior, tokens),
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
          errorDetail: { code: timedOut?'TIMEOUT':error?.code ?? null, modelStatus:timedOut?'timeout':error?.modelStatus??(signal?.aborted?'cancelled':'provider_error'), diagnostics:error?.diagnostics, stage: 'vote', provider: frozenRoute.provider, model: frozenRoute.model, maxOutputTokens: tracking.attempts.at(-1)?.maxTokens ?? frozenRoute.maxTokens ?? config.maxTokens, attempts: tracking.attempts.length, tokens: tracking.tokens ?? null, raw: String(rawMessage).slice(0, 300) },
          degraded: true, status:'failed', validVote:false, reportedStance:null,
          attempts: [...(prior?.attempts ?? []), ...tracking.attempts],
          ...(recoveryHistory ? { recoveryHistory } : {}),
          tokens: combinedUsage(prior, tracking.tokens),
          provider: frozenRoute.provider, model: frozenRoute.model, route: frozenRoute,
          personaSha256: personaUsedSnapshot.sha256, cost: null,
          latencyMs: Date.now() - startedMs,
        }
        bus.publish({ sessionId: job.sessionId, type: 'unit', id: job.key, unit: persona.unit, state: 'error' })
        bus.publish({ sessionId: job.sessionId, type: 'unit-done', id: job.key, unit: persona.unit, opinion: degraded })
        logger?.warn?.(`[magi] ${persona.unit} failed code=${degraded.errorDetail.code??'STREAM_ERROR'}`)
        return degraded
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener?.('abort', onOuterAbort)
      }
    }

    const opinions = await Promise.all(PERSONAS.map((persona, i) => previous?.[i] && !previous[i].error ? previous[i] : runUnit(persona)))

 return { opinions, personaUsage }
}
