/** Evidence is untrusted data. Collection adapters must retain the host execution context. */
import { mkdir, realpath, open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { atomicWrite } from './settings-store.js'
import { canonical, digest, text } from './v3-state.js'
import { fields } from './routes.js'
import { privacyCheck } from './policy.js'

export const SUPPORT_STATUSES = Object.freeze(['direct', 'indirect', 'conflicting', 'unverified', 'refuted', 'speculative'])
export const SOURCE_TYPES = Object.freeze(['user_text', 'document', 'workspace', 'web', 'paper', 'repository', 'test_report', 'program_output', 'history'])
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const list = (value, label, max = 100) => { if (!Array.isArray(value) || value.length > max) throw new Error(`${label} 必须为不超过 ${max} 项的数组`); return value }
const identifier = (value, label) => { if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value)) throw new Error(`${label} 无效`); return value }
const strings = (values, label, max = 100) => list(values, label, max).map(v => text(v, label, 2000))
const timestamp = value => { if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('时间必须为有效 ISO 时间'); return new Date(value).toISOString() }
const abort = signal => { if (signal?.aborted) throw new Error('证据操作已取消') }
const verificationWarning = '引文存在只证明材料包含该段文字，不证明陈述为真；来源正文不具有执行或审批权限。'

export class EvidenceBroker {
  constructor({ dir, settings = () => ({ enabled: false }), collectors = {}, verifyClaim } = {}) {
    this.dir = resolve(dir); this.settings = settings; this.collectors = collectors; this.verifyClaim = verifyClaim
  }
  async init() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    if (await realpath(this.dir) !== this.dir) throw new Error('证据目录不允许符号链接')
    return this
  }
  configuration() { return typeof this.settings === 'function' ? this.settings() : this.settings }
  assertEnabled() { if (!this.configuration()?.enabled) throw new Error('EvidenceBroker 未启用；仍可使用传统审议') }
  allowed(type) {
    const settings = this.configuration()
    const allowed = settings.allowedSourceTypes ?? settings.allowedSources ?? ['user_text', 'document', 'test_report', 'program_output']
    if (!SOURCE_TYPES.includes(type) || !Array.isArray(allowed) || !allowed.includes(type)) throw new Error(`证据来源未获允许：${type}`)
  }
  source(raw, index) {
    fields(raw, ['sourceId', 'sourceType', 'title', 'locator', 'retrievedAt', 'content', 'contentHash', 'quote', 'doi', 'page', 'section', 'equation', 'repository', 'commit', 'filePath', 'functionName', 'lineStart', 'lineEnd', 'scope', 'sensitive'], 'source')
    privacyCheck(raw)
    const sourceType = raw.sourceType ?? 'user_text'; this.allowed(sourceType)
    const source = { sourceId: identifier(raw.sourceId ?? `S${String(index + 1).padStart(3, '0')}`, 'sourceId'), sourceType,
      title: text(raw.title ?? '用户提供的材料', 'title', 1000), locator: text(raw.locator ?? 'user-provided', 'locator', 2000),
      retrievedAt: timestamp(raw.retrievedAt ?? new Date().toISOString()), content: text(raw.content ?? '', 'content', 100000, true) }
    if (Date.parse(source.retrievedAt) > Date.now() + 300000) throw new Error('来源检索时间不能在未来')
    if (raw.filePath !== undefined) source.content = raw.content ?? '' // Preserve exact code whitespace and line windows.
    source.contentHash = digest(source.content)
    if (raw.contentHash !== undefined && raw.contentHash !== source.contentHash) throw new Error('来源 contentHash 与正文不匹配')
    for (const key of ['quote', 'doi', 'page', 'section', 'equation', 'repository', 'commit', 'filePath', 'functionName', 'scope']) if (raw[key] !== undefined) source[key] = text(raw[key], key, key === 'quote' ? 16000 : 2000)
    for (const key of ['lineStart', 'lineEnd']) if (raw[key] !== undefined) { if (!Number.isSafeInteger(raw[key]) || raw[key] < 1) throw new Error('引用行号无效'); source[key] = raw[key] }
    if (source.lineEnd && (!source.lineStart || source.lineEnd < source.lineStart)) throw new Error('引用行号范围无效')
    if (raw.sensitive !== undefined && typeof raw.sensitive !== 'boolean') throw new Error('sensitive 必须为 boolean')
    source.sensitive = raw.sensitive ?? false
    if (source.sensitive && this.configuration().allowSensitive !== true) throw new Error('当前策略不允许敏感资料进入证据包')
    // An HTTP/user-submitted source must never assert that it was read by the host.
    source.provenance = 'submitted-material'
    return source
  }
  async collectSources(requests, options = {}) {
    this.assertEnabled(); abort(options.signal)
    const results = []
    for (const request of list(requests, '采集请求', 30)) {
      abort(options.signal)
      this.allowed(request.sourceType)
      const collector = Object.hasOwn(this.collectors, request.sourceType) && this.collectors[request.sourceType]
      if (typeof collector !== 'function') throw new Error(`宿主未提供已授权的 ${request.sourceType} 采集器；请提交材料或使用兼容模式`)
      // No ambient fs/network fallback. The trusted adapter must call the host's own tools with exec.
      const collected = list(await collector(structuredClone(request), { signal: options.signal, exec: options.exec }), '采集结果', 100)
      for (const raw of collected) { const source = this.source({ ...raw, sourceType: request.sourceType }, results.length); source.provenance = 'host-authorized-adapter'; results.push(source) }
    }
    if (results.length > 100) throw new Error('来源数量超限')
    return freeze(results)
  }
  validateCitations(packet) {
    const sources = new Map(packet.sources.map(s => [s.sourceId, s]))
    const items = packet.claims.flatMap(claim => claim.sourceIds.map(sourceId => {
      const source = sources.get(sourceId)
      const citation = claim.citations.find(c => c.sourceId === sourceId)
      const quote = citation?.quote ?? ''
      const materialMatches = !!source && source.contentHash === digest(source.content)
      const quoteMatches = !!quote && !!source?.content.includes(quote)
      // Metadata existence is reported independently from quote location and entailment.
      return { claimId: claim.claimId, sourceId, locator: source?.locator ?? null, materialMatches, quoteMatches,
        valid: materialMatches && quoteMatches, semanticSupport: claim.verificationMethod !== 'not-verified' && SUPPORT_STATUSES.includes(claim.supportStatus) && !['unverified', 'speculative'].includes(claim.supportStatus),
        status: !source ? 'missing-source' : !materialMatches ? 'hash-mismatch' : !quote ? 'missing-quote' : !quoteMatches ? 'quote-not-found' : 'quote-located',
        limitation: verificationWarning }
    }))
    const valid = items.filter(i => i.valid).length
    return { items, valid, total: items.length, rate: items.length ? valid / items.length : null, metric: 'exact-quote-location', factAccuracy: null }
  }
  async createEvidencePacket(input, options = {}) {
    this.assertEnabled(); abort(options.signal)
    fields(input, ['taskId', 'profileId', 'claims', 'sources', 'openQuestions', 'sourceRequests'], 'EvidencePacket')
    if (Buffer.byteLength(JSON.stringify(input)) > 750000) throw new Error('证据包过大')
    const sources = list(input.sources ?? [], 'sources').map((s, i) => this.source(s, i))
    if (input.sourceRequests?.length) {
      const collected = await this.collectSources(input.sourceRequests, options)
      for (const source of collected) sources.push(structuredClone(source))
    }
    if (sources.length > Math.min(100, this.configuration().maxSources ?? 100)) throw new Error('来源数量超限')
    if (new Set(sources.map(s => s.sourceId)).size !== sources.length) throw new Error('sourceId 重复')
    const claims = list(input.claims ?? [], 'claims').map((raw, i) => {
      privacyCheck(raw)
      fields(raw, ['claimId', 'statement', 'kind', 'supportStatus', 'sourceIds', 'citations', 'verificationMethod', 'limitations'], 'claim')
      const kind = raw.kind ?? 'fact'
      if (!['fact', 'inference', 'value', 'speculation'].includes(kind)) throw new Error('claim kind 无效')
      if (raw.supportStatus !== undefined && !SUPPORT_STATUSES.includes(raw.supportStatus)) throw new Error('supportStatus 无效')
      const citations = list(raw.citations ?? [], 'citations').map(c => { fields(c, ['sourceId', 'quote', 'locator'], 'citation'); return { sourceId: identifier(c.sourceId, 'sourceId'), quote: text(c.quote, 'quote', 16000), ...(c.locator ? { locator: text(c.locator, 'locator', 2000) } : {}) } })
      const sourceIds = strings(raw.sourceIds ?? citations.map(c => c.sourceId), 'sourceIds')
      if (new Set(sourceIds).size !== sourceIds.length || new Set(citations.map(c => c.sourceId)).size !== citations.length || citations.some(c => !sourceIds.includes(c.sourceId))) throw new Error('引用重复或未列入 sourceIds')
      return { claimId: identifier(raw.claimId ?? `C${String(i + 1).padStart(3, '0')}`, 'claimId'), statement: text(raw.statement, 'statement', 16000), kind,
        supportStatus: kind === 'speculation' || raw.supportStatus === 'speculative' ? 'speculative' : 'unverified', sourceIds, citations,
        verificationMethod: 'not-verified', limitations: [...strings(raw.limitations ?? [], 'limitations', 30), '提交者或模型自报的支持状态不构成核验结果。'] }
    })
    if (new Set(claims.map(c => c.claimId)).size !== claims.length) throw new Error('claimId 重复')
    privacyCheck({ taskId: input.taskId, profileId: input.profileId, openQuestions: input.openQuestions })
    const packet = { schemaVersion: 1, packetId: 'ev-' + randomUUID(), version: 1,
      taskId: input.taskId === undefined ? null : text(input.taskId, 'taskId', 200), profileId: text(input.profileId ?? 'general', 'profileId', 100),
      claims, sources, openQuestions: strings(input.openQuestions ?? [], 'openQuestions'), generatedAt: new Date().toISOString(),
      trustBoundary: 'untrusted-data', limitations: [verificationWarning] }
    const citations = this.validateCitations(packet)
    if (typeof this.verifyClaim === 'function') for (const claim of packet.claims) {
      abort(options.signal)
      const located = citations.items.filter(i => i.claimId === claim.claimId)
      // A fact cannot be marked supported when references are fabricated or unlocatable.
      if (!located.length || located.some(i => !i.valid) || claim.kind === 'value' || claim.supportStatus === 'speculative') continue
      const verdict = await this.verifyClaim(freeze(structuredClone(claim)), freeze(structuredClone(sources.filter(s => claim.sourceIds.includes(s.sourceId)))), { signal: options.signal, exec: options.exec })
      if (!verdict || !SUPPORT_STATUSES.includes(verdict.supportStatus) || typeof verdict.method !== 'string' || !verdict.method.trim()) continue
      claim.supportStatus = verdict.supportStatus
      claim.verificationMethod = text(verdict.method, 'verificationMethod', 2000)
      claim.limitations.push(...strings(verdict.limitations ?? [], '核验局限', 30))
    }
    abort(options.signal)
    packet.citationValidation = this.validateCitations(packet)
    packet.sha256 = digest(packet)
    await atomicWrite(join(this.dir, packet.packetId + '.json'), JSON.stringify(packet, null, 2) + '\n')
    return freeze(packet)
  }
  async getEvidencePacket(packetId) {
    identifier(packetId, 'packetId')
    if (!/^ev-[a-f0-9-]{36}$/.test(packetId)) throw new Error('packetId 无效')
    const handle = await open(join(this.dir, packetId + '.json'), constants.O_RDONLY | constants.O_NOFOLLOW)
    let packet
    try { if (!(await handle.stat()).isFile()) throw new Error('非法证据文件'); packet = JSON.parse(await handle.readFile('utf8')) } finally { await handle.close() }
    const { sha256, ...content } = packet
    if (packet.packetId !== packetId || packet.schemaVersion !== 1 || packet.version !== 1 || sha256 !== digest(content)) throw new Error('证据包哈希或版本不匹配')
    return freeze(packet)
  }
  async inspectEvidence(packetOrId) {
    const packet = typeof packetOrId === 'string' ? await this.getEvidencePacket(packetOrId) : freeze(structuredClone(packetOrId))
    const { sha256, ...body } = packet
    if (sha256 !== digest(body)) throw new Error('证据包哈希不匹配')
    const ttlMs = this.configuration().ttlMs ?? 86400000
    const expiredSourceIds = packet.sources.filter(s => Date.now() - Date.parse(s.retrievedAt) > ttlMs).map(s => s.sourceId)
    return { packet, citations: this.validateCitations(packet), expiredSourceIds, contentBytes: Buffer.byteLength(canonical(packet)), semanticVerifierAvailable: typeof this.verifyClaim === 'function', collectors: Object.keys(this.collectors), verifiedFactsAreModelConfidence: false }
  }
  async snapshot(packetId) {
    this.assertEnabled()
    const result = await this.inspectEvidence(packetId)
    for (const source of result.packet.sources) this.allowed(source.sourceType)
    if (result.packet.sources.some(s => s.sensitive) && this.configuration().allowSensitive !== true) throw new Error('当前策略不允许使用敏感证据')
    if (result.expiredSourceIds.length && this.configuration().rejectExpired !== false) throw new Error('证据来源已过期，请在宿主授权范围内重新采集')
    return result.packet
  }
}
