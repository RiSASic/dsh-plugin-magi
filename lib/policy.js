import { DEFAULT_AUTOMATION } from './agent-bridge-policy.js'
import { isAbsolute } from 'node:path'
import { DocumentStore, text, digest } from './v3-state.js'
import { fields } from './routes.js'
export const DEFAULT_POLICY = Object.freeze({ integrationEnabled: false, reviewPlans: false, toolGate: false, gateMode: 'audit', autoExecutePreapproved: false, maxAutoReviewsPerTask: 2, maxVotesPerTask: 3, maxTokensPerTask: 120000, timeoutMs: 90000, approvalTtlMs: 60000, redactSensitive: true, preauthorizations: [], automation:DEFAULT_AUTOMATION })
export function validatePolicy(p) {
  fields(p, Object.keys(DEFAULT_POLICY), '联动策略')
  for (const k of ['integrationEnabled', 'reviewPlans', 'toolGate', 'autoExecutePreapproved', 'redactSensitive']) if (typeof p[k] !== 'boolean') throw new Error(k + ' 必须是 boolean')
  if(p.automation!==undefined){
    fields(p.automation,Object.keys(DEFAULT_AUTOMATION),'自动审议规则')
    if(!['off','suggest','rules','required'].includes(p.automation.mode))throw new Error('自动审议模式无效')
    for(const k of ['scopes','protectedTools','excludedTools'])if(!Array.isArray(p.automation[k])||p.automation[k].length>40||p.automation[k].some(v=>typeof v!=='string'||! /^[a-zA-Z0-9_.-]{1,100}$/.test(v)))throw new Error('自动审议范围/工具规则无效')
    if(!Number.isSafeInteger(p.automation.ttlMs)||p.automation.ttlMs<1000||p.automation.ttlMs>86400000)throw new Error('审议有效期超出范围')
  }
  if (p.redactSensitive !== true) throw new Error('密钥/凭据防泄漏预检不可关闭')
  if (!['audit', 'enforce'].includes(p.gateMode)) throw new Error('网关模式无效')
  const limits = { maxAutoReviewsPerTask: [0, 2], maxVotesPerTask: [1, 3], maxTokensPerTask: [300, 200000], timeoutMs: [1000, 180000], approvalTtlMs: [1000, 300000] }
  for (const [k, [min, max]] of Object.entries(limits)) if (!Number.isSafeInteger(p[k]) || p[k] < min || p[k] > max) throw new Error(k + ' 超出范围')
  if (!Array.isArray(p.preauthorizations) || p.preauthorizations.length > 30) throw new Error('预授权白名单无效')
  const ruleIds = new Set()
  for (const r of p.preauthorizations) {
    if(ruleIds.has(r.id))throw new Error('预授权 ID 不能重复');ruleIds.add(r.id)
    fields(r, ['id', 'toolName', 'workspace', 'pathRoot', 'environment', 'maxBytes', 'maxUses', 'expiresAt', 'backupSha256'], '预授权')
    text(r.id, '授权 ID', 100); text(r.toolName, '工具名', 200)
    if (!['write', 'edit'].includes(r.toolName)) throw new Error('自动放行仅支持已验证的原生 write/edit；shell/MCP 未知语义必须人工审批')
    if (!isAbsolute(r.workspace) || !isAbsolute(r.pathRoot) || r.environment !== 'local-reversible') throw new Error('预授权必须限定绝对工作区/路径和 local-reversible 环境')
    for (const k of ['maxBytes', 'maxUses']) if (!Number.isSafeInteger(r[k]) || r[k] < 1 || r[k] > (k === 'maxBytes' ? 1000000 : 100)) throw new Error('额度无效')
    if (!Number.isFinite(Date.parse(r.expiresAt))) throw new Error('过期时间无效')
    if (r.backupSha256 !== undefined && !/^[a-f0-9]{64}$/.test(r.backupSha256)) throw new Error('备份哈希无效')
  }
}
export class PolicyStore {
  constructor(dir) { this.doc = new DocumentStore(dir, 'policy.json', { schemaVersion: 3, revision: 0, policy: structuredClone(DEFAULT_POLICY) }, s => { if (s.schemaVersion !== 3) throw new Error('策略版本无效'); validatePolicy(s.policy) }) }
  async init() { await this.doc.init(); return this }
  snapshot() { const s = this.doc.snapshot(); return { ...s.policy, revision: s.revision, sha256: digest(s) } }
  save(body) { fields(body, ['revision', 'policy'], '策略请求'); if (!Number.isSafeInteger(body.revision)) throw new Error('必须提供策略 revision'); validatePolicy(body.policy); return this.doc.update(body.revision, s => { s.policy = structuredClone(body.policy) }) }
}
/** Minimize outbound data; reject material that cannot safely be summarized. */
export function privacyCheck(value) {
  // JSON escaping must not hide credentials inside quoted code/document strings.
  if (value !== null && typeof value === 'object') {
    const pending = [value], visited = new Set()
    while (pending.length) {
      const item = pending.pop()
      if (typeof item === 'string') privacyCheck(item)
      else if (item && typeof item === 'object' && !visited.has(item)) {
        visited.add(item)
        if (visited.size > 10000) throw new Error('资料结构过于复杂')
        pending.push(...Object.values(item))
      }
    }
  }
  const raw = typeof value === 'string' ? value : JSON.stringify(value)
  if (raw.length > 80000) throw new Error('送审资料过长，请先提供最小化摘要')
  const credential = () => { throw Object.assign(new Error('资料疑似包含密钥/凭据，未发送模型；请移除敏感内容后提交'),{code:'PRIVACY_REJECTED',status:400}) }
  if (/-----BEGIN .*PRIVATE KEY-----|\bsk-[a-zA-Z0-9_-]{12,}|\bBearer\s+(?!<|\$\{)[a-zA-Z0-9_.~+/-]{8,}/i.test(raw)) credential()
  for (const match of raw.matchAll(/(?:api[_ -]?key|access[_ -]?token|password|secret|密码|密钥)\s*[=:：]\s*["']?([^\s"',}]+)/gi)) {
    const value=match[1]
    // Code references and explicit placeholders contain no credential value.
    if (/^(?:<[^>]*>|\$\{|process\.env[.[]|os\.(?:getenv|environ)|env[.[]|null$|undefined$|None$|false$|true$|YOUR_|REPLACE_|EXAMPLE_|redacted$|example$|placeholder$|secret$|password$)/i.test(value)) continue
    if(value.length>=8 && /[a-zA-Z]/.test(value) && /[0-9_./+-]/.test(value))credential()
    if(value.length>=4 && /["']/.test(match[0]))credential()
  }
  // Bare numbers in code/scientific data are not sufficient evidence of PII.
  if (/(?:身份证|身份证号|手机号|联系电话|Contact|phone|identity[_ -]?number)\s*(?:[=:：]|\s)\s*["']?(?:\d{17}[\dXx]|1[3-9]\d{9})\b/i.test(raw)) throw Object.assign(new Error('资料可能包含身份/联系方式，未发送模型'),{code:'PRIVACY_REJECTED',status:400})
  return raw
}
