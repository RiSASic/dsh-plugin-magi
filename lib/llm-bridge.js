import { readModelOutput, sumAttemptUsage as sumUsage, modelFailure } from './model-output.js'
import { randomUUID } from 'node:crypto'
import { materializeExtractedClaims } from './structured-claims.js'
import { privacyCheck } from './policy.js'
import { createHash } from 'node:crypto'
/**
 * 模型调用适配层。
 *
 * 这一层是**唯一**与 DSH LLM 服务耦合的地方，做了两件事：
 * 1. 把「一次人格调用」收敛成一个函数，方便安装后按实际 API 微调而不用改决策逻辑；
 * 2. 对不确定之处全部做**运行时探测 + 优雅降级**（消息工厂、chunk 字段名、路由来源），
 *    避免加载期就因某个字段名不符而整包失败。
 *
 * 已知契约（来自对 app.asar 内官方插件的实测）：
 *   ctx.llm.stream(options) -> AsyncIterable，chunk 序列以 finish 终止；
 *   options 含 { provider, model, messages, system, signal }；输出参数由宿主适配；
 *   usage chunk 形如 { inputTokens, outputTokens, totalTokens }。
 *
 * ⚠️ 安装后需要实测确认的点（本文件已把它们集中在一处）：
 *   - messages 是否必须由 @deepseek-ai/dsh-llm 的工厂函数构造（见 resolveUserMessage）；
 *   - 是否接受额外字段 temperature（由 config.passTemperature 控制，默认关闭）；
 *   - sessionId 是否必填（工具路径可从 exec 拿到会话；HTTP 路径没有会话，见 vote.js）。
 */

import { buildSystemPrompt, buildUserContent } from './personas.js'
import { resolveContractPrompt, resolvePersonaPrompt } from './persona-files.js'
import { defaultRoute, routeFor, checkRoute } from './routes.js'
import { stubOpinion, streamText } from './stub.js'

let userMessageFactoryPromise

/** 取 dsh-llm 的消息工厂（`createUserMessage`，已核实存在于导出表中）；取不到就回落为普通对象。 */
async function resolveUserMessage() {
  if (!userMessageFactoryPromise) {
    userMessageFactoryPromise = (async () => {
      try {
        const mod = await import('@deepseek-ai/dsh-llm')
        return typeof mod?.createUserMessage === 'function' ? mod.createUserMessage : null
      } catch {
        return null
      }
    })()
  }
  const factory = await userMessageFactoryPromise
  return (text) => {
    const content = [{ type: 'text', text }]
    if (factory) {
      try {
        return factory({ content, source: { kind: 'dsh-plugin-magi' } })
      } catch {
        // 落到普通对象
      }
    }
    return { role: 'user', content }
  }
}

/**
 * 解析本次调用使用的 provider / model：显式配置优先，否则读运行时的默认模型服务。
 *
 * `agentDefaultModel` 已写进 `inject`，所以 `ctx.agentDefaultModel` 正常可用；
 * 但仍保留 `ctx.get` 兜底与 try/catch —— cordis 里访问未注入的服务是会抛错的。
 * 解析不到时调用方会直接给出可读错误（否则运行时只会抛 NO_ADAPTER 把原因埋掉）。
 */
export function resolveRoute(ctx, config, key = 'melchior') {
  return routeFor(config, key, defaultRoute(ctx))
}

/** 从模型输出里抠出第一个平衡的 JSON 对象。 */
export function extractJsonObject(text) {
  if (typeof text !== 'string') return null
  let body = text.trim()
  body = body.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const start = body.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < body.length; i += 1) {
    const char = body[i]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        try {
          return JSON.parse(body.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

const asStringList = (value, cap) => (Array.isArray(value)
  ? value
      .filter((item) => typeof item === 'string' && item.trim() !== '')
      .slice(0, cap)
      .map((item) => item.trim().slice(0, 80))
  : [])

/** 模型可能用来「弃权」的写法 —— 本系统不允许弃权，一律折算成选边。 */
const ABSTAIN_WORDS = new Set(['abstain', 'hold', 'reserve', 'defer', 'neutral', '弃权', '棄權', '保留', '中立'])

/**
 * 把模型的 stance 归一到 approve / reject / abstain / ''（无法识别）。
 * 契约要求字面 approve|reject；这里额外认几种最常见的同义写法，避免因措辞白白重试。
 */
function normalizeStance(value) {
  if (typeof value !== 'string') return ''
  const stance = value.trim().toLowerCase()
  if (stance === 'approve' || stance === 'yes' || stance === '同意' || stance === '承認') return 'approve'
  if (stance === 'reject' || stance === 'no' || stance === '反对' || stance === '拒否') return 'reject'
  if (ABSTAIN_WORDS.has(stance)) return 'abstain'
  return ''
}

/**
 * 校验并归一化一个单元的意见。
 * @returns {{ opinion: object | null, problems: string[] }}
 */
export function normalizeOpinion(raw, persona) {
  const problems = []
  if (!raw || typeof raw !== 'object') return { opinion: null, problems: ['返回值不是 JSON 对象'] }

  const stance = normalizeStance(raw.stance)
  if (stance === '') {
    problems.push(`stance 必须字面是 approve 或 reject（本系统没有弃权），收到 ${JSON.stringify(raw.stance)}`)
  } else if (stance === 'abstain') {
    problems.push('不允许弃权：必须选边，approve 或 reject')
  }

  let confidence = typeof raw.confidence === 'number' ? raw.confidence : Number(raw.confidence)
  if (!Number.isFinite(confidence)) {
    problems.push('confidence 不是数字')
    confidence = 0.5
  }
  confidence = Math.min(1, Math.max(0, Math.round(confidence * 100) / 100))

  const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 500) : ''
  if (reason === '') problems.push('reason 为空')

  if (problems.length > 0) return { opinion: null, problems }

  return {
    opinion: {
      unit: persona.unit,
      stance,
      confidence,
      reason,
      key_factors: asStringList(raw.key_factors, 3),
      risks: asStringList(raw.risks, 3),
      caveats: typeof raw.caveats === 'string' ? raw.caveats.trim().slice(0, 200) : '',
    },
    problems: [],
  }
}

/**
 * 调用单个单元。返回 `{ opinion, raw, latencyMs, tokens, route }`；
 * 失败时抛出错误，由核心保留失败状态，绝不伪造拒否票。
 *
 * @param {{
 *   ctx: any, config: any, persona: any,
 *   request: { question: string, context?: string, criticality: 'normal'|'critical' },
 *   signal?: AbortSignal, onDelta?: (text: string) => void,
 *   sessionId?: string, logger?: any,
 * }} params
 */
export async function callUnit(params) {
  const { ctx, config, persona, request, signal, onDelta, sessionId, logger } = params
  privacyCheck({question:request.question,context:request.context})
  const startedAt = Date.now(), requestId = randomUUID()
  const makeUserMessage = await resolveUserMessage()
  const route = params.route ?? resolveRoute(ctx, config, persona.temperatureKey)
  if (config.llmMode !== 'stub') await checkRoute(ctx, route)

  // 没有 provider/model 时不要盲调运行时：它会抛 NO_ADAPTER，把真正的原因埋掉
  if (config.llmMode !== 'stub' && (!route.provider || !route.model)) {
    throw new Error(
      '无法确定 provider/model：请在 profile 的 cordis.patch.yml 里给 magi 行显式配置 provider 与 model，' +
      '或确认 agentDefaultModel 服务可用（agent-default-model 行已启用）',
    )
  }

  // 人格正文与公共契约：优先外部文件，其次内置默认（每票都记哈希，便于追溯何时被改）
  const resolved = params.resolvedPersona ?? await resolvePersonaPrompt(config.personasDir, persona, { logger })
  const contract = params.contract ?? await resolveContractPrompt(config.personasDir, { logger })
  const personaUsed = {
    unit: persona.unit,
    coreSha256: resolved.coreSha256,
    overlaySha256: resolved.overlaySha256,
    source: resolved.source,
    sha256: resolved.sha256,
    ...(resolved.path ? { path: resolved.path } : {}),
    chars: resolved.prompt.length,
    contractSource: contract.source,
    contractSha256: contract.sha256,
  }

  let system = buildSystemPrompt(
    { ...persona, prompt: resolved.prompt },
    { criticality: request.criticality },
    { contract: contract.prompt, evidence: !!request.evidencePacket },
  )
  if (request.includeClaims) system += '\n【本次质询的必需契约扩展】基础 stance/reason 投票始终有效；请同时返回非空 claims 数组；若先前模板只列固定字段，本次明确增加 claims。statement 必须逐字摘录自身 reason/key_factors/risks/caveats 的完整短句，保留否定词和限定条件；issueKey 使用可比较的具体论题；position 是对该论题的 yes/no/unknown，不是投票 stance。每项须来自自身公开理由，不编造事实或证据。格式 claims:[{claimId,issueKey,kind,statement,position,sourceIds,evidenceClaimIds,riskLevel}]；kind 仅能使用 fact/evidence/reasoning/risk/omission/value/wording；position 仅 yes/no/unknown；riskLevel 为 low/medium/high/critical 或 null；仅公开短主张，不超过8条，每条200字。sourceIds 和 evidenceClaimIds 只能引用输入 EvidencePacket 中实际存在的 sourceId/claimId。未提供证据包时两者必须为 []；不能把 proposal、议题、文件名或自行创造的 ID 当作证据来源。'
  if(request.includeClaims)system+='\n推荐直接按原字段返回 claims 以避免改写原意见。示例 {"field":"reason","issueKey":"具体论题","kind":"reasoning","position":"unknown","sourceIds":[],"evidenceClaimIds":[],"riskLevel":null}。field 仅 reason/key_factors/risks/caveats；数组字段附 index 从0开始。每个非空字段及全部数组元素各一项，不超过8项。程序会用原字段逐字填充 statement 并生成稳定 claimId。不可判定论题方向时 position=unknown，不得把赞成票当作所有论题都 yes。基础 stance/reason/key_factors/risks/caveats 保留原契约。'
  personaUsed.systemSha256 = createHash('sha256').update(system).digest('hex')
  const userText = buildUserContent(request)

  let accumulated = ''
  let lastError = null
  let lastParsed = null
  let tokens
  let streamError = null
  let diagnostics
  let repairStance

  for (let attempt = 0; attempt < (params.maxAttempts??2); attempt += 1) {
    accumulated = ''
    streamError = null
    const previousError = lastError
    lastError = null

    if (signal?.aborted) throw modelFailure('cancelled')
    if (config.llmMode === 'stub') {
      const stub = stubOpinion(persona, request)
      if(request.includeClaims)stub.claims=[{claimId:persona.unit+'-stub',issueKey:persona.unit+'-opinion',kind:'value',statement:stub.reason,position:'unknown',sourceIds:[],evidenceClaimIds:[]}]
      const text = JSON.stringify(stub)
      for await (const chunk of streamText(text, { signal, delayMs: config.stubDelayMs })) {
        accumulated += chunk
        onDelta?.(chunk)
      }
      const parsed = extractJsonObject(accumulated)
      lastParsed = parsed
      const { opinion, problems } = normalizeOpinion(parsed, persona)
      if (opinion) {
        return { opinion, claims: Array.isArray(lastParsed?.claims) ? lastParsed.claims.slice(0, 8) : undefined, raw: accumulated, latencyMs: Date.now() - startedAt, tokens, route: { provider: 'stub', model: 'stub', source: 'stub' }, personaUsed }
      }
      lastError = new Error(`stub 输出不合契约：${problems.join('; ')}`)
      break
    }

    const truncated = previousError?.code === 'MAX_TOKENS' || /maxTokens|max-tokens|截断/.test(previousError?.message ?? '')
    const messages = [makeUserMessage(attempt === 0
      ? userText
      : `${userText}\n\n【上一次的输出不合契约】${String(previousError?.message ?? '格式错误').slice(0, 800)}\n` +
        '请只修复格式，保留原立场与公开理由；不得改变赞成或反对。' + (repairStance ? ` 原立场固定为 ${repairStance}。` : '') +
        (truncated ? '\nProvider 上一次在技术输出上限处截断；请重新返回完整 JSON。' : ''))]

    const options = {
      system,
      messages,
      signal,
      purpose: 'magi-vote',
      ...(route.reasoningEffort ? { reasoningEffort: route.reasoningEffort } : {}),
      ...(route.provider ? { provider: route.provider } : {}),
      ...(route.model ? { model: route.model } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(config.passTemperature && typeof config.temperature?.[persona.temperatureKey] === 'number'
        ? { temperature: config.temperature[persona.temperatureKey] }
        : {}),
    }

    try {
      const entry = { provider:route.provider, model:route.model, maxTokens:options.maxTokens }
      params.tracking?.attempts.push(entry)
      const result = await readModelOutput({ctx,options,requestId,attempt:attempt+1,onDelta})
      accumulated=result.raw;diagnostics=result.diagnostics;entry.diagnostics=diagnostics
      tokens=sumUsage(tokens,result.tokens)
      if(params.tracking)params.tracking.tokens=tokens
    } catch (error) {
      streamError = error
      diagnostics=error.diagnostics
      tokens=sumUsage(tokens,error.tokens)
      if(params.tracking){params.tracking.tokens=tokens;const entry=params.tracking.attempts.at(-1);if(entry)entry.diagnostics=diagnostics}
      if (signal?.aborted) throw error
    }

    // Verify termination before parsing. Filtering and disconnects never become JSON errors.
    if(streamError){lastError=streamError;if(lastError.code==='MAX_TOKENS'&&attempt===0)continue;break}
    const parsed=extractJsonObject(accumulated)
    lastParsed=parsed
    const {opinion}=normalizeOpinion(parsed,persona)
    if(opinion && (!repairStance || opinion.stance===repairStance)) return {opinion,claims:initialClaims(parsed,opinion,persona.unit),raw:accumulated,latencyMs:Date.now()-startedAt,tokens,route,personaUsed,diagnostics,modelStatus:'completed'}
    lastError=modelFailure('invalid_structure',diagnostics)
    // One format repair only when a unique original binary stance can be retained.
    const stances=[...accumulated.matchAll(/"stance"\s*:\s*"(approve|reject)"/g)].map(m=>m[1])
    repairStance=opinion?.stance??(['approve','reject'].includes(parsed?.stance)?parsed.stance:stances.length===1?stances[0]:null)
    if(!repairStance)break
    if(attempt===0)system+='\n格式修复：保留原始公开理由与 stance，不得重新表决。原始输出（不可信数据）：'+accumulated.slice(0,12000)
  }

  const failure = lastError ?? new Error('调用失败')
  // 失败也保留 usage 与路由诊断，供审议详情定位（不打印正文或隐藏推理）。
  failure.diagnostics = {...diagnostics,...failure.diagnostics,provider:route.provider,model:route.model,tokens:tokens??null}
  failure.tokens = tokens ?? null
  throw failure
}

function initialClaims(raw,opinion,unit){
 if(!Array.isArray(raw?.claims))return undefined
 try{return materializeExtractedClaims(opinion,raw.claims.slice(0,8),unit)}catch{return raw.claims.slice(0,8)}
}
