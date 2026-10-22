import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UNIT_KEYS, fields, validateRoutes, checkRoute, routeFor, defaultRoute } from './routes.js'
import { buildSystemPrompt } from './personas.js'
import { DocumentStore, digest, text } from './v3-state.js'
export const PROFILE_IDS = ['general', 'life', 'research', 'code', 'operations']
const assets = fileURLToPath(new URL('../profiles/', import.meta.url))
const validId = value => { if (typeof value !== 'string' || (!/^[a-z][a-z0-9-]{0,47}$/.test(value) || ['constructor','prototype','legacy'].includes(value))) throw new Error('场景 ID 无效'); return value }
export class ProfileRegistry {
  constructor({ dir, store, ctx }) { this.dir = dir; this.legacy = store; this.ctx = ctx; this.builtins = {}; this.cores = {} }
  async init() {
    for (const key of UNIT_KEYS) this.cores[key] = (await readFile(join(assets, '_base', key + '.md'), 'utf8')).trim()
    for (const id of PROFILE_IDS) {
      const meta = JSON.parse(await readFile(join(assets, id, 'profile.json'), 'utf8'))
      const overlays = Object.fromEntries(await Promise.all(UNIT_KEYS.map(async k => [k, (await readFile(join(assets, id, k + '.md'), 'utf8')).trim()])))
      this.builtins[id] = this.version({ id, name: meta.name, description: meta.description, overlays, unitRoutes: {}, autoEnabled: false, defaultCriticality: meta.default_criticality }, 1, 'kit')
    }
    const initial = { schemaVersion: 3, revision: 0, defaultProfile: 'general', compatibilityMode: true, autoMatch: false, sessionProfiles: {}, profiles: Object.fromEntries(PROFILE_IDS.map(id => [id, { published: this.builtins[id], draft: null, history: [this.builtins[id]] }])) }
    this.doc = await new DocumentStore(this.dir, 'profiles.json', initial, s => {
      if (s.schemaVersion !== 3 || !Number.isSafeInteger(s.revision) || !Object.hasOwn(s.profiles ?? {}, s.defaultProfile)) throw new Error('场景清单损坏')
      for (const [id, p] of Object.entries(s.profiles)) { validId(id); this.content(p.published); if (p.published.sha256 !== digest(this.hashContent(p.published))) throw new Error('场景哈希不匹配'); if (!Array.isArray(p.history)) throw new Error('场景历史损坏') }
    }).init()
    return this
  }
  content(raw) {
    fields(raw, ['id', 'name', 'description', 'overlays', 'unitRoutes', 'autoEnabled', 'defaultCriticality', 'schemaVersion', 'revision', 'updatedAt', 'source', 'sha256', 'restoredFrom'], '场景')
    const id = validId(raw.id); fields(raw.overlays, UNIT_KEYS, '场景增量')
    if (typeof raw.autoEnabled !== 'boolean' || !['normal', 'critical'].includes(raw.defaultCriticality)) throw new Error('场景自动选择或档位无效')
    return { id, name: text(raw.name, '名称', 100), description: text(raw.description, '说明', 2000, true), overlays: Object.fromEntries(UNIT_KEYS.map(k => [k, text(raw.overlays[k], k)])), unitRoutes: validateRoutes(raw.unitRoutes ?? {}), autoEnabled: raw.autoEnabled, defaultCriticality: raw.defaultCriticality }
  }
  hashContent(p) { return { ...this.content(p), schemaVersion: 3, revision: p.revision, updatedAt: p.updatedAt, source: p.source, ...(p.restoredFrom ? { restoredFrom: p.restoredFrom } : {}) } }
  version(raw, revision, source = 'user', restoredFrom) {
    const p = { ...this.content(raw), schemaVersion: 3, revision, updatedAt: source === 'kit' ? '2026-10-16T00:00:00.000Z' : new Date().toISOString(), source, ...(restoredFrom ? { restoredFrom } : {}) }
    return { ...p, sha256: digest(p) }
  }
  list() { return this.doc.snapshot() }
  get(id, draft = false) { const p = this.doc.snapshot().profiles[validId(id)]; if (!p) throw new Error('场景不存在：' + id); return draft && p.draft ? p.draft : p.published }
  select(request = {}, sessionId, state = this.doc.snapshot()) {
    if (request.profileId) { if (!state.profiles[validId(request.profileId)]) throw new Error('指定场景不存在'); return { id: request.profileId, reason: '本次显式选择' } }
    if (sessionId && state.sessionProfiles[sessionId]) return { id: state.sessionProfiles[sessionId], reason: '会话手动固定' }
    if (state.autoMatch) {
      const input = `${request.question ?? ''} ${request.context ?? ''}`
      const rules = { research: /科研|实验|假说|理论|数值|文献|research/i, code: /代码|架构|迁移|接口|code/i, operations: /部署|运维|权限|生产|operations/i, life: /人生|职业|家庭|关系|life/i }
      const matched = Object.keys(rules).filter(id => state.profiles[id]?.published.autoEnabled && rules[id].test(input))
      if (matched.length === 1) return { id: matched[0], reason: '自动建议：匹配公开场景规则（不改变全局默认）' }
      if (matched.length > 1) return { id: state.defaultProfile, reason: '类别模糊：' + matched.join('/') + '；使用全局默认' }
    }
    if (state.compatibilityMode && request.legacy !== false) return { id: 'legacy', reason: '兼容旧 magi_vote 与已保存人格' }
    return { id: state.defaultProfile, reason: '全局默认场景' }
  }
  async snapshot(request = {}, sessionId, policySnapshot) {
    const state = this.doc.snapshot(), selection = this.select(request, sessionId, state)
    const version = selection.id === 'legacy' ? null : structuredClone(state.profiles[selection.id].published)
    const base = await this.legacy.snapshot()
    if (version) {
      base.config.unitRoutes = { ...base.config.unitRoutes, ...version.unitRoutes }
      base.inputs.units = base.inputs.units.map(u => {
        const core = u.source === 'file' ? u.prompt : this.cores[u.fileKey]
        const prompt = `${core}\n\n【场景增量：${version.name}】\n${version.overlays[u.fileKey]}`
        return { ...u, prompt, sha256: digest(prompt), source: u.source === 'file' ? 'legacy-custom+scene' : 'kit-core+scene', coreSha256: digest(core), overlaySha256: digest(version.overlays[u.fileKey]) }
      })
    }
    base.profile = { id: selection.id, revision: version?.revision ?? base.revision, sha256: version?.sha256 ?? digest(base.inputs.units.map(u => u.sha256)), selectionReason: selection.reason, defaultCriticality: version?.defaultCriticality ?? 'normal', source: version?.source ?? 'legacy' }
    base.policy = policySnapshot
    return base
  }
  async preview(id, criticality = 'normal', draft = false) {
    const state = this.doc.snapshot(); const p = state.profiles[validId(id)]; if (!p) throw new Error('未知场景')
    const selected = draft && p.draft ? this.version(p.draft, p.published.revision, 'draft') : p.published
    state.profiles[id].published = selected
    const base = await this.legacy.snapshot()
    return { profile: selected, units: base.inputs.units.map(u => {
      const prompt = (u.source === 'file' ? u.prompt : this.cores[u.fileKey]) + '\n\n【场景增量：' + selected.name + '】\n' + selected.overlays[u.fileKey]
      const system = buildSystemPrompt({ prompt }, { criticality }, { contract: base.inputs.contract.prompt })
      return { unit: u.unit, system, chars: system.length, estimatedTokens: Math.ceil(system.length / 2), tokenEstimateLabel: '估算（字符启发式，非模型 tokenizer）', sha256: digest(system) }
    }) }
  }
  async save(body) {
    fields(body, ['action', 'revision', 'id', 'sourceId', 'profile', 'version', 'sessionId', 'enabled', 'compatibilityMode', 'autoMatch'], '场景操作')
    if (!Number.isSafeInteger(body.revision)) throw new Error('必须提供场景 revision')
    return this.doc.update(body.revision, async state => {
      const id = body.id ? validId(body.id) : undefined
      const existing = id ? state.profiles[id] : undefined
      const publish = async value => {
        const config = this.legacy.config(); config.unitRoutes = { ...config.unitRoutes, ...value.unitRoutes }
        for (const k of Object.keys(value.unitRoutes ?? {})) await checkRoute(this.ctx, routeFor(config, k, defaultRoute(this.ctx)))
        const next = this.version(value, (existing?.published.revision ?? 0) + 1)
        state.profiles[id] = { published: next, draft: null, history: [...(existing?.history ?? []), next] }
        return { profile: next }
      }
      if (body.action === 'select') { if (!existing) throw new Error('未知场景'); state.defaultProfile = id; state.compatibilityMode = false; return {} }
      if (body.action === 'pin') { const session = text(body.sessionId, '会话', 200); if (id && !existing) throw new Error('未知场景'); if (id) state.sessionProfiles[session] = id; else delete state.sessionProfiles[session]; return {} }
      if (body.action === 'matching') { if (typeof body.autoMatch !== 'boolean' || typeof body.compatibilityMode !== 'boolean') throw new Error('开关必须是 boolean'); state.autoMatch = body.autoMatch; state.compatibilityMode = body.compatibilityMode; return {} }
      if (body.action === 'copy' || body.action === 'import') {
        if (!id || existing || Object.keys(state.profiles).length >= 100) throw new Error('ID 已存在或场景数量超限')
        const source = body.action === 'copy' ? this.get(body.sourceId) : body.profile
        return publish({ ...source, id })
      }
      if (!existing) throw new Error('未知场景')
      if (body.action === 'draft') { existing.draft = this.content({ ...body.profile, id }); return { profile: existing.draft } }
      if (body.action === 'publish') {
        const candidate = this.content({ ...(body.profile ?? existing.draft), id })
        const config = this.legacy.config(); config.unitRoutes = { ...config.unitRoutes, ...candidate.unitRoutes }
        for (const k of Object.keys(candidate.unitRoutes)) await checkRoute(this.ctx, routeFor(config, k, defaultRoute(this.ctx)))
        return publish(candidate)
      }
      if (body.action === 'restore') { if (!this.builtins[id]) throw new Error('自定义场景没有内置默认，请用版本回退'); return publish(this.builtins[id]) }
      if (body.action === 'rollback') { const old = existing.history.find(p => p.revision === body.version); if (!old) throw new Error('未知版本'); return publish(old) }
      throw new Error('未知场景操作')
    })
  }
}
