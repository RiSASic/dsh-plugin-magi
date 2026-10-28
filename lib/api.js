import { errorKey } from './errors.js'
import { DEFAULT_DELIBERATOR_PROMPT } from './deliberator-settings.js'
import { fields } from './routes.js'
import { translate, reportLabels } from './i18n.js'
/**
 * `/magi/api/*` 的路由实现（与框架无关）。
 *
 * 抽出来的原因：DSH 里由 `index.js` 把它们挂到 `ctx.webServer`，
 * 离线开发服务器 `tools/magi-dev-server.mjs` 用同一份实现挂在纯 node:http 上，
 * 于是「面板看到的协议」和「真正跑起来的协议」不可能漂移。
 */

import { isCrossSite, readJsonBody, sendJson, sendText, startSse, writeSse } from './http.js'
import { readFile } from 'node:fs/promises'
import { modelCatalog, defaultRoute, routeFor } from './routes.js'
import { publicConfig } from './config.js'
import { describeContract, describePersonas } from './persona-files.js'
import { callUnit } from './llm-bridge.js'
import { PERSONAS } from './personas.js'
import { randomUUID } from 'node:crypto'

const PATH = Object.freeze({
  vote: '/magi/api/vote',
  retry: '/magi/api/retry',
  events: '/magi/api/events',
  history: '/magi/api/history',
  result: '/magi/api/result',
  config: '/magi/api/config',
  personas: '/magi/api/personas',
  debug: '/magi/api/debug',
  models: '/magi/api/models',
  v3: '/magi/api/v3',
  settings: '/magi/api/settings',
  evidence: '/magi/api/evidence',
  evaluations: '/magi/api/evaluations',
  settings32:'/magi/api/settings32',
  deliberations:'/magi/api/deliberations',
  codeReviews:'/magi/api/code-reviews',
  findings:'/magi/api/findings',
  syntheses:'/magi/api/syntheses',
  appearance:'/magi/api/appearance',
  font:'/magi/api/font',
})

export const API_PATHS = PATH

/**
 * @param {{ runner: any, ledger: any, bus: any, config: any, logger?: any, ctx?: any }} deps
 * @returns {Record<keyof typeof PATH, (req: any, res: any) => void>}
 */
export function createApi({ runner, ledger, bus, config, logger, ctx, store, authorize, v3, preferences, evidenceBroker, evaluations, metadata, usage, preferences32, deliberation, codeReview, findings, synthesizer }) {
  const claim = (handler) => (req, res) => {
    const requestId = randomUUID()
    res.setHeader?.('x-request-id', requestId)
    Promise.resolve()
      .then(() => {
        if (authorize) {
          const status = authorize(req)
          if (status !== undefined) return sendJson(res, status, { error: '宿主认证或浏览器信任检查未通过' })
        }
        return handler(req, res)
      })
      .catch((error) => {
        if (!(error instanceof Error)) error = new Error('Unexpected route failure')
        const code = error.code ?? 'INTERNAL_ERROR'
        const stack = error instanceof Error ? error.stack?.split('\n').slice(1).filter(line => /^\s+at /.test(line)).join('\n') : ''
        logger?.warn?.(`[magi] requestId=${requestId} voteId=${error.voteId ?? req.magiVoteId ?? 'none'} code=${code}\n${stack ?? ''}`)
        try {
          sendJson(res, error.status ?? 500, {
            error: error.status ? error.message : '内部处理失败；请使用请求编号检查服务端日志。',
            code, requestId, voteId: error.voteId ?? req.magiVoteId,
            stage: error.stage ?? (req.magiVoteId ? 'submission' : undefined),
          })
        } catch {
          // 响应头已经发出去了，忽略
        }
      })
  }

  const vote = claim(async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: '只接受 POST' })
    if (isCrossSite(req)) return sendJson(res, 403, { error: '跨站请求被拒绝' })
    const body = await readJsonBody(req)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('投票请求必须是 JSON 对象'), { status: 400, code: 'INVALID_REQUEST' })
    if (typeof body.voteId === 'string' && /^magi-[a-zA-Z0-9-]{1,100}$/.test(body.voteId)) req.magiVoteId = body.voteId
    const { job, recovered } = await runner.startVote(body, {})
    req.magiVoteId = job.key
    return sendJson(res, 202, {
      profile: job.profile,
      id: job.key,
      coreStatus:job.coreStatus??'running',
      persistenceStatus:job.persistenceStatus??'pending',
      executionAuthorized:false,
      displayId: job.id,
      question: job.question,
      context: job.context,
      caseTitle: job.caseTitle,
      caseTitleSource: job.caseTitleSource,
      criticality: job.criticality,
      criticalitySource: job.criticalitySource,
      matchedKeywords: job.matchedKeywords,
      startedAt: job.createdAt,
      recovered: recovered === true,
    })
  })

  const retry = claim(async (req,res) => {
    if(req.method!=='POST') return sendJson(res,405,{error:'只接受 POST'})
    if(isCrossSite(req)) return sendJson(res,403,{error:'跨站请求被拒绝'})
    const body=await readJsonBody(req)
    fields(body,['voteId','unit','enhancement'],'表决恢复')
    if(body.enhancement!==undefined&&body.enhancement!=='critique')throw Object.assign(new Error('未知增强功能'),{status:400})
    req.magiVoteId=body.voteId
    return sendJson(res,200,body.enhancement==='critique' ? await runner.retryCritique(body.voteId) : await runner.retryUnit(body.voteId,body.unit))
  })

  const events = claim(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, '只接受 GET')
    const filterUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
    const filterId = filterUrl.searchParams.get('id'), filterSession = filterUrl.searchParams.get('sessionId')
    const matches = frame => (!filterId || frame.id === filterId) && (!filterSession || frame.sessionId === filterSession)
    startSse(res)
    for (const frame of bus.recent().slice(-200).filter(matches)) writeSse(res, frame)
    const unsubscribe = bus.subscribe((frame) => {
      if (!matches(frame)) return
      try {
        writeSse(res, frame)
      } catch {
        // 断开时由 close 事件清理
      }
    })
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n')
      } catch {
        // 忽略
      }
    }, 25_000)
    keepAlive.unref?.()
    res.on('close', () => {
      clearInterval(keepAlive)
      unsubscribe()
    })
  })

  const history = claim(async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET' })
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const param = url.searchParams.get('limit')
    const parsed = param === null || param === '' ? Number.NaN : Number(param)
    const limit = Number.isFinite(parsed) ? Math.min(100, Math.max(1, Math.round(parsed))) : 20
    return sendJson(res, 200, {
      items: await ledger.read(limit),
      summary: await ledger.summary(limit),
    })
  })

  const result = claim(async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET' })
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const key = url.searchParams.get('id') ?? ''
    const record = runner.lookupVote ? await runner.lookupVote(key) : await ledger.get(key)
    if (!record) return sendJson(res, 404, { error: `未找到表决 ${key}` })
    return sendJson(res, 200, record)
  })

  /**
   * 只读诊断：从**应用内部**回答「客户端半为什么没被 Web GUI 收录」。
   * 探测全部包在 try/catch 里 —— 诊断本身绝不能把插件搞挂。
   */
  const debug = claim(async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET' })
    const checks = []
    const record = (label, fn) => {
      try {
        checks.push({ label, value: fn() })
      } catch (error) {
        checks.push({ label, error: String(error?.message ?? error) })
      }
    }
    const get = (name) => {
      try {
        return ctx?.get?.(name)
      } catch (error) {
        return { __error: String(error?.message ?? error) }
      }
    }

    const loader = get('loader')
    record('loader 服务可用', () => loader !== undefined && loader !== null)
    record('loader 里 name 含 magi 的行', () => {
      const entries = typeof loader?.entries === 'function' ? loader.entries() : []
      return entries
        .filter((entry) => String(entry?.options?.name ?? '').toLowerCase().includes('magi'))
        .map((entry) => ({
          id: entry?.id,
          name: entry?.options?.name,
          disabled: entry?.disabled === true,
          hasFiber: entry?.fiber !== undefined && entry?.fiber !== null,
        }))
    })

    const clientModules = get('clientModules')
    record('clientModules 服务可用', () => clientModules !== undefined && clientModules !== null)
    record('clientModules 原型方法', () => (clientModules
      ? Object.getOwnPropertyNames(Object.getPrototypeOf(clientModules))
      : null))
    record('模块图 entries 的 id', () => {
      const graph = typeof clientModules?.graph === 'function' ? clientModules.graph() : undefined
      return (graph?.entries ?? []).map((entry) => entry?.id)
    })
    // pkgMeta 是关键：值为 null 表示「解析失败并被缓存」，那正是被静默跳过的证据
    record('pkgMeta 里与 magi 相关的条目', () => {
      const meta = clientModules?.pkgMeta
      if (!(meta instanceof Map)) return `pkgMeta 不是 Map（${typeof meta}）`
      const out = {}
      for (const [key, value] of meta.entries()) {
        if (String(key).toLowerCase().includes('magi')) out[String(key)] = value === null ? 'null（解析失败，已缓存）' : 'ok'
      }
      return out
    })
    record('sources 里与 magi 相关的条目', () => {
      const sources = clientModules?.sources
      if (!(sources instanceof Map)) return `sources 不是 Map（${typeof sources}）`
      const out = []
      for (const [key, value] of sources.entries()) {
        if (String(value?.loaderName ?? key).toLowerCase().includes('magi')) {
          out.push({ key: String(key), loaderName: value?.loaderName, packageName: value?.packageName, baseUrl: value?.baseUrl })
        }
      }
      return out
    })
    record('table（已收录的包）', () => {
      const table = clientModules?.table
      if (!(table instanceof Map)) return `table 不是 Map（${typeof table}）`
      return [...table.keys()]
    })
    record('artifactBaseline(dsh-plugin-magi)', () => {
      const fn = clientModules?.artifactBaseline
      return typeof fn === 'function' ? (fn.call(clientModules, 'dsh-plugin-magi') ?? null) : '方法不存在'
    })

    return sendJson(res, 200, { checks })
  })

  const currentConfig = () => store ? store.config() : config
  const write = async (req, res) => {
    if (!store || !authorize) return sendJson(res, 503, { error: '宿主认证写入服务不可用，配置只读' })
    if (ctx?.settings?.writable !== true) return sendJson(res, 403, { error: 'DSH 设置禁止写入' })
    const origin = req.headers?.origin, host = req.headers?.host
    if (typeof origin !== 'string' || !/^https?:\/\//.test(origin) || new URL(origin).host !== host || req.headers?.['sec-fetch-site'] === 'cross-site') return sendJson(res, 403, { error: '仅允许有 Origin 的同源设置写入' })
    if (!String(req.headers?.['content-type'] ?? '').toLowerCase().startsWith('application/json')) return sendJson(res, 415, { error: '只接受 application/json' })
    try { return sendJson(res, 200, await store.save(await readJsonBody(req))) }
    catch (e) { return sendJson(res, e.status ?? 400, { error: e.message }) }
  }
  const configHandler = claim(async (req, res) => {
    if (req.method === 'PUT') return write(req, res)
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET/PUT' })
    const effective = currentConfig(), fallback = defaultRoute(ctx)
    const routes = Object.fromEntries(['melchior', 'balthasar', 'casper'].map((key) => {
      try {
        const route = routeFor(effective, key, fallback)
        if (!route.provider || !route.model) route.error = 'DSH 默认模型不可用，请选择完整的固定 Provider/Model'
        return [key, route]
      } catch (e) { return [key, { error: e.message }] }
    }))
    return sendJson(res, 200, { config: publicConfig(effective), routes, revision: store?.state.revision ?? 0, writable: !!store && !!authorize && ctx?.settings?.writable === true })
  })
  const models = claim(async (req, res) => {
    if (req.method === 'POST') {
      requireWrite(req)
      const body = await readJsonBody(req)
      const persona = PERSONAS.find(p => p.temperatureKey === body.unit)
      if (!persona || Object.keys(body).some(k => k !== 'unit')) return sendJson(res, 400, { error: '必须指定有效单元' })
      const snapshot = await store.snapshot(), index = PERSONAS.indexOf(persona)
      const route = routeFor(snapshot.config, persona.temperatureKey, snapshot.fallback)
      const signal = AbortSignal.timeout(snapshot.config.timeoutMs)
      try {
        const aborted = new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('连接测试超时')), { once: true }))
        const result = await Promise.race([callUnit({ ctx: usage ? usage.context(ctx, persona.temperatureKey) : ctx, config: snapshot.config, persona, route, resolvedPersona: snapshot.inputs.units[index], contract: snapshot.inputs.contract, signal,
          request: { question: 'MAGI 连接测试：仅确认模型服务能够返回有效输出契约；不授权任何操作。', criticality: 'normal' }, logger }), aborted])
        return sendJson(res, 200, { connected: true, mode: snapshot.config.llmMode, route: result.route, latencyMs: result.latencyMs, tokens: result.tokens ?? null, cost: null })
      } catch (e) { return sendJson(res, 400, { error: e.message }) }
    }
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET' })
    return sendJson(res, 200, await modelCatalog(ctx))
  })

  /** 当前三台生效的人格：来源（内置/外部文件）、哈希与正文。 */
  const personas = claim(async (req, res) => {
    if (req.method === 'PUT') return write(req, res)
    if (req.method !== 'GET') return sendJson(res, 405, { error: '只接受 GET' })
    if (store) return sendJson(res, 200, { ...await store.inputs(store.config()), revision: store.state.revision })
    return sendJson(res, 200, {
      dir: config.personasDir || null,
      units: await describePersonas(config.personasDir, { logger }),
      contract: await describeContract(config.personasDir, { logger }),
    })
  })

  const requireWrite = req => {
    if (!authorize || ctx?.settings?.writable !== true) throw Object.assign(new Error('DSH 设置当前不可写'), { status: 403 })
    const origin = req.headers?.origin
    if (typeof origin !== 'string' || !/^https?:\/\//.test(origin) || new URL(origin).host !== req.headers?.host || req.headers?.['sec-fetch-site'] === 'cross-site') throw Object.assign(new Error('仅允许同源 Origin 写入'), { status: 403 })
    if (!String(req.headers?.['content-type']).toLowerCase().startsWith('application/json')) throw Object.assign(new Error('只接受 application/json'), { status: 415 })
  }
  const settings = claim(async (req, res) => {
    if (!preferences) return sendJson(res, 503, { error: 'MAGI31设置不可用' })
    if (req.method === 'GET') {
      if(new URL(req.url,'http://127.0.0.1').searchParams.get('view')==='presentation'){const pref=preferences.snapshot();return sendJson(res,200,{revision:pref.revision,writable:!!authorize&&ctx?.settings?.writable===true,settings:{language:pref.settings.language,appearance:pref.settings.appearance,deliberator:{enabled:pref.settings.deliberator?.enabled??false,mode:pref.settings.deliberator?.mode??'on_demand'}}})}
      const records = typeof ledger?.read === 'function' ? await ledger.read(500) : []
      const unitUsage = Object.fromEntries(PERSONAS.map(p => {
        const opinions = records.flatMap(r => r.opinions ?? []).filter(o => o.unit === p.unit)
        const known = opinions.filter(o => Number.isFinite(o.tokens?.totalTokens))
        return [p.temperatureKey, { observations: opinions.length, recordedAttempts: opinions.reduce((n, o) => n + (o.attempts?.length ?? 0), 0), failures: opinions.filter(o => o.error).length,
          knownTokens: known.reduce((n, o) => n + o.tokens.totalTokens, 0), unknownUsage: opinions.length - known.length,
          totalTokens: opinions.length && known.length === opinions.length ? known.reduce((n, o) => n + o.tokens.totalTokens, 0) : null, cost: null }]
      }))
      return sendJson(res, 200, { ...preferences.snapshot(), defaults:{deliberatorPrompt:DEFAULT_DELIBERATOR_PROMPT}, writable: !!authorize && ctx?.settings?.writable === true, diagnostics: {
      version: metadata?.version, sourceCommit: metadata?.gitHead ?? 'development', deliberatorRoute:synthesizer?.unavailable ? null : synthesizer?.freezeSettings().configuredRoute, dataDir: store?.dir, settingsAuthority: 'MAGI SettingsStore / preferences31 + profiles + policy; DSH authentication and writable capability',
      collectorTypes: Object.keys(evidenceBroker?.collectors ?? {}), hostSettingsWritable: ctx?.settings?.writable === true,
      modelCosts: null, evidenceCosts: null, evaluationRuns: evaluations?.unavailable ? null : evaluations?.list().length ?? 0,
      businessUsage: usage?.snapshot() ?? null,
      unitUsage, usageScope: '最近500条已落账投票；不含三单元全失败、连接测试或评测；非完整账单',
      limitations: ['未配置可信价格，真实费用未知；设置日/月费用上限时拒绝业务模型调用', '工作区仅使用原生read；未挂载网络检索器', '业务Token预算使用保守预留，不是Provider tokenizer；评测预算独立执行'],
    } })
    }
    if (req.method !== 'PUT') return sendJson(res, 405, { error: '只接受 GET/PUT' })
    requireWrite(req)
    try {
      const saved = await preferences.save(await readJsonBody(req))
      ledger.historyLimit = preferences.snapshot().settings.basic.historyLimit
      return sendJson(res, 200, saved)
    } catch (e) { return sendJson(res, e.status ?? 400, { error: e.message }) }
  })
  // Appearance is edited from two places: the native Appearance page and the
  // small mode control in the panel.  A narrow endpoint avoids resubmitting the
  // whole preferences document from the panel while still using revision CAS.
  const appearance = claim(async (req, res) => {
    if (!preferences) return sendJson(res, 503, { error: 'MAGI设置不可用' })
    if (req.method === 'GET') {
      const value = preferences.snapshot()
      return sendJson(res, 200, { revision: value.revision, appearance: value.settings.appearance, writable: !!authorize && ctx?.settings?.writable === true })
    }
    if (req.method !== 'PUT') return sendJson(res, 405, { error: '只接受 GET/PUT' })
    requireWrite(req)
    try {
      const body = await readJsonBody(req)
      fields(body, ['revision', 'appearance'], '外观设置请求')
      if (!Number.isSafeInteger(body.revision)) throw new Error('必须提供 revision')
      if (body.appearance === null || typeof body.appearance !== 'object' || Array.isArray(body.appearance)) throw new Error('外观设置必须是对象')
      const current = preferences.snapshot()
      const next = structuredClone(current.settings)
      next.appearance = { ...(next.appearance || {}), ...body.appearance }
      const saved = await preferences.save({ revision: body.revision, settings: next })
      return sendJson(res, 200, { revision: saved.revision, appearance: next.appearance })
    } catch (e) { return sendJson(res, e.status ?? 400, { error: e.message }) }
  })
  // The terminal font is a licensed, renamed subset served from this plugin.
  // Authentication still applies; the public URL is same-origin and immutable.
  let terminalFont = null
  const font = claim(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: '只接受 GET' })
    if (terminalFont === null) terminalFont = await readFile(new URL('../assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2', import.meta.url))
    res.writeHead(200, {
      'content-type': 'font/woff2',
      'content-length': String(terminalFont.length),
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    })
    res.end(req.method === 'HEAD' ? undefined : terminalFont)
  })
  const evidence = claim(async (req, res) => {
    if (!evidenceBroker) return sendJson(res, 503, { error: '证据服务不可用' })
    const url = new URL(req.url, 'http://127.0.0.1')
    if (req.method === 'GET') {
      const id = url.searchParams.get('id')
      if (!id) return sendJson(res, 200, { enabled: preferences.snapshot().settings.evidence.enabled, collectorTypes: Object.keys(evidenceBroker.collectors ?? {}), autonomousRetrieval: false })
      try {
        const packet = await evidenceBroker.getEvidencePacket(id)
        return packet ? sendJson(res, 200, packet) : sendJson(res, 404, { error: '证据包不存在' })
      } catch (e) {
        if (e.code === 'ENOENT') return sendJson(res, 404, { error: '证据包不存在' })
        return sendJson(res, e.status ?? 400, { error: '证据包 ID 无效或完整性检查失败' })
      }
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: '只接受 GET/POST' })
    requireWrite(req)
    try { return sendJson(res, 201, await evidenceBroker.createEvidencePacket(await readJsonBody(req))) }
    catch (e) { return sendJson(res, e.status ?? 400, { error: e.message }) }
  })
  const evaluationHandler = claim(async (req, res) => {
    if (!evaluations) return sendJson(res, 503, { error: '评测服务不可用' })
    const url = new URL(req.url, 'http://127.0.0.1'), id = url.searchParams.get('id'), format = url.searchParams.get('format')
    if (req.method === 'GET') {
      if (url.searchParams.get('resource') === 'cases') return sendJson(res, 200, evaluations.cases())
      if (!id) return sendJson(res, 200, { items: evaluations.list() })
      const report = evaluations.get(id)
      if (!report) return sendJson(res, 404, { error: '评测不存在' })
      if (format) {
        if (!['json', 'csv', 'markdown'].includes(format)) return sendJson(res, 400, { error: '导出格式无效' })
        return sendText(res, 200, evaluations.export(id, format,url.searchParams.has('language')?Object.fromEntries(Object.entries({title:'group.evaluation',mode:'eval.mode',caseVersion:'export.caseVersion',status:'cd.status',protocol:'cd.protocol',rows:'export.rows',failure:'eval.failure',contract:'export.contract',latency:'export.latency',cost:'budget.maxCost',limitations:'evidence.limitations'}).map(([key,value])=>[key,translate(value,url.searchParams.get('language'))])):undefined), format === 'csv' ? 'text/csv; charset=utf-8' : format === 'json' ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8')
      }
      return sendJson(res, 200, report)
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: '只接受 GET/POST' })
    requireWrite(req)
    const body = await readJsonBody(req)
    try {
      if (body.action === 'cancel') return sendJson(res, 200, evaluations.cancel(body.id))
      if (body.action === 'assess') return sendJson(res, 200, await evaluations.assess(body.id, body.review))
      if (body.action !== 'start') return sendJson(res, 400, { error: '未知评测操作' })
      const defaults = preferences.snapshot().settings.evaluation
      const options = { ...defaults, ...body.options, budget: { ...defaults.budget, ...body.options?.budget } }
      return sendJson(res, 202, await evaluations.start(options))
    } catch (e) { return sendJson(res, e.status ?? 400, { error: e.message }) }
  })
  const syntheses=claim(async(req,res)=>{
    if(!synthesizer || synthesizer.unavailable)return sendJson(res,503,{error:'Deliberator unavailable'})
    const url=new URL(req.url,'http://127.0.0.1'),id=url.searchParams.get('id'),format=url.searchParams.get('format')
    if(req.method==='GET'){
      if(format)return sendText(res,200,synthesizer.export(id,format,reportLabels(url.searchParams.get('language')??'en')),format==='markdown'?'text/markdown; charset=utf-8':'application/json; charset=utf-8')
      const value=id?synthesizer.get(id):{items:synthesizer.list(url.searchParams.get('voteId'))}
      return value?sendJson(res,200,value):sendJson(res,404,{error:'Synthesis not found'})
    }
    if(req.method!=='POST')return sendJson(res,405,{error:'Only GET/POST'})
    requireWrite(req)
    try{const body=await readJsonBody(req);fields(body,['action','voteId','id','uiLanguage'],'Synthesis request');if(body.uiLanguage!==undefined&&!['zh-CN','en','ja'].includes(body.uiLanguage))throw new Error('Invalid UI language')
    if(body.action==='cancel')return sendJson(res,200,synthesizer.cancel(body.id))
    if(body.action==='test'){
      const record={key:'connection-test-'+Date.now(),question:'Return a concise connection test summary.',criticality:'normal',verdict:'TEST_ONLY',tally:{approve:0,reject:0},opinions:PERSONAS.map(p=>({unit:p.unit,stance:null,status:'completed',reason:'Connection test only; no real vote'}))}
      return sendJson(res,202,await synthesizer.start(record,{uiLanguage:body.uiLanguage,connectionTest:true}))
    }
    if(body.action!=='generate')return sendJson(res,400,{error:'Unknown synthesis action'})
    const record=await ledger.get(body.voteId);if(!record)return sendJson(res,404,{error:'Recorded decision not found'})
    return sendJson(res,202,await synthesizer.start(record,{uiLanguage:body.uiLanguage}))
    }catch(e){return sendJson(res,e.status??400,{error:e.message,errorKey:errorKey(e.message,e.status??400)})}
  })
  const settings32=claim(async(req,res)=>{
    if(!preferences32)return sendJson(res,503,{error:'MAGI32服务不可用'})
    if(req.method==='GET')return sendJson(res,200,{...preferences32.snapshot(),writable:!!authorize&&ctx?.settings?.writable===true})
    if(req.method!=='PUT')return sendJson(res,405,{error:'只接受GET/PUT'})
    requireWrite(req);try{return sendJson(res,200,await preferences32.save(await readJsonBody(req)))}catch(e){return sendJson(res,e.status??400,{error:e.message})}
  })
  const deliberations=claim(async(req,res)=>{
    if(!deliberation || deliberation.unavailable)return sendJson(res,503,{error:'质询服务不可用'})
    const url=new URL(req.url,'http://127.0.0.1'),id=url.searchParams.get('id')
    if(req.method==='GET'){const value=id?deliberation.get(id):{items:deliberation.list()};return value?sendJson(res,200,value):sendJson(res,404,{error:'轨迹不存在'})}
    if(req.method!=='POST')return sendJson(res,405,{error:'只接受GET/POST'})
    requireWrite(req);try{const body=await readJsonBody(req);if(body.action!=='cancel')throw new Error('仅支持取消');return sendJson(res,200,deliberation.cancel(body.id))}catch(e){return sendJson(res,400,{error:e.message})}
  })
  const codeReviews=claim(async(req,res)=>{
    if(!codeReview || codeReview.unavailable)return sendJson(res,503,{error:'代码审查服务不可用'})
    const url=new URL(req.url,'http://127.0.0.1'),id=url.searchParams.get('id')
    if(req.method==='GET'){const value=id?codeReview.get(id):{items:codeReview.list()};return value?sendJson(res,200,value):sendJson(res,404,{error:'审查不存在'})}
    if(req.method!=='POST')return sendJson(res,405,{error:'只接受GET/POST'})
    requireWrite(req);try{const body=await readJsonBody(req);if(body.action==='cancel')return sendJson(res,200,codeReview.cancel(body.id));if(body.action==='cleanup')return sendJson(res,200,await codeReview.cleanup(body.ids));throw new Error('采集/执行须通过当前Agent原生工具上下文')}catch(e){return sendJson(res,400,{error:e.message})}
  })
  const findingHandler=claim(async(req,res)=>{
    if(!findings || findings.unavailable)return sendJson(res,503,{error:'Finding服务不可用'})
    const url=new URL(req.url,'http://127.0.0.1'),id=url.searchParams.get('id'),format=url.searchParams.get('format')
    if(req.method==='GET'){
      if(format){if(!['json','markdown','sarif'].includes(format))return sendJson(res,400,{error:'未知格式'});return sendText(res,200,codeReview.export(format,{repositoryId:url.searchParams.get('repositoryId')},url.searchParams.has('language')?{title:translate('cd.findings',url.searchParams.get('language')),fix:translate('cd.suggestedFix',url.searchParams.get('language')),fingerprint:translate('export.fingerprint',url.searchParams.get('language'))}:undefined),format==='markdown'?'text/markdown; charset=utf-8':'application/json; charset=utf-8')}
      const value=id?findings.get(id):{revision:findings.doc.state.revision,items:findings.list()};return value?sendJson(res,200,value):sendJson(res,404,{error:'Finding不存在'})
    }
    if(req.method!=='POST')return sendJson(res,405,{error:'只接受GET/POST'})
    requireWrite(req);try{const b=await readJsonBody(req);if(!Number.isSafeInteger(b.revision))throw new Error('必须提供Finding revision');return sendJson(res,200,await findings.transition(b.id,{status:b.status,reason:b.reason,evidence:b.evidence,revision:b.revision},'authenticated-dsh-ui'))}catch(e){return sendJson(res,e.status??400,{error:e.message})}
  })
  return { vote, retry, events, history, result, config: configHandler, personas, debug, models, settings, settings32, syntheses, deliberations, codeReviews, findings:findingHandler, evidence, appearance, font, evaluations: evaluationHandler, v3: v3?.handle ?? claim((_req,res)=>sendJson(res,503,{error:'MAGI3 当前不可用'})) }
}
