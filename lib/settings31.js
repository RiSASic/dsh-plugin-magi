import { DEFAULT_DELIBERATOR, validateDeliberator } from './deliberator-settings.js'
import { OUTPUT_LANGUAGES } from './language.js'
/** MAGI-owned revisioned preferences. DSH owns authentication and write capability. */
import { DocumentStore } from './v3-state.js'
import { fields } from './routes.js'

export const DEFAULT_APPEARANCE = Object.freeze({
  mode: 'detail',
  terminalFont: 'auto',
  fontSize: 'medium',
  crtEffects: true,
})
export const defaultSettings31 = config => ({
  basic: { enabled: true, defaultCriticality: 'normal', useWeights: config.useWeights, weights: structuredClone(config.weights), historyLimit: config.historyLimit },
  evidence: { enabled: false, allowedSourceTypes: ['user_text', 'document', 'test_report', 'program_output'], scope: 'explicit-submissions', ttlMs: 86400000, cacheEnabled: true, citationPolicy: 'strict', sensitivePolicy: 'reject', maxSources: 50 },
  evaluation: { mode: 'mock', repeats: 1, budget: { maxCases: 25, maxCalls: 150, maxTokens: 100000, maxCost: 0, concurrency: 1, timeoutMs: 90000, callTokenLimit: 2000 } },
  deliberator: structuredClone(DEFAULT_DELIBERATOR),
  language: { ui: 'inherit', prompt: 'profile', output: 'input' },
  budgets: { dailyMaxCalls: null, monthlyMaxCalls: null, dailyMaxTokens: null, monthlyMaxTokens: null, dailyMaxCost: null, monthlyMaxCost: null },
  appearance: structuredClone(DEFAULT_APPEARANCE),
})
const APPEARANCE_MODES = new Set(['detail', 'terminal'])
const TERMINAL_FONTS = new Set(['auto', 'source-serif', 'system', 'local-fc'])
const FONT_SIZES = new Set(['small', 'medium', 'large'])
export function validateAppearance(value) {
  fields(value, ['mode', 'terminalFont', 'fontSize', 'crtEffects'], '外观设置')
  if (!APPEARANCE_MODES.has(value.mode)) throw new Error('显示模式无效')
  if (!TERMINAL_FONTS.has(value.terminalFont)) throw new Error('端末字体无效')
  if (!FONT_SIZES.has(value.fontSize)) throw new Error('字体大小无效')
  bool(value.crtEffects, '终端动画效果')
}
const bool = (v, k) => { if (typeof v !== 'boolean') throw new Error(k + ' 必须为 boolean') }
const integer = (v, min, max, k) => { if (!Number.isSafeInteger(v) || v < min || v > max) throw new Error(k + ' 超出范围') }
export function validateSettings31(s) {
  fields(s, ['basic', 'evidence', 'evaluation', 'language', 'budgets', 'deliberator', 'appearance'], 'MAGI设置')
  fields(s.basic, ['enabled', 'defaultCriticality', 'useWeights', 'weights', 'historyLimit'], '基础设置')
  for (const k of ['enabled', 'useWeights']) bool(s.basic[k], k)
  if (!['normal', 'critical'].includes(s.basic.defaultCriticality)) throw new Error('默认档位无效')
  fields(s.basic.weights, ['melchior', 'balthasar', 'casper'], '权重')
  for (const k of ['melchior', 'balthasar', 'casper']) if (!Number.isFinite(s.basic.weights[k]) || s.basic.weights[k] < 0 || s.basic.weights[k] > 100) throw new Error('权重无效')
  if (Object.values(s.basic.weights).every(v => v === 0)) throw new Error('权重不可全部为零')
  integer(s.basic.historyLimit, 1, 1000, '历史显示数量')
  fields(s.evidence, ['enabled', 'allowedSourceTypes', 'scope', 'ttlMs', 'cacheEnabled', 'citationPolicy', 'sensitivePolicy', 'maxSources'], '证据设置')
  bool(s.evidence.enabled, '证据开关'); bool(s.evidence.cacheEnabled, '缓存开关')
  if (!Array.isArray(s.evidence.allowedSourceTypes) || s.evidence.allowedSourceTypes.length > 10 || s.evidence.allowedSourceTypes.some(k => !['user_text', 'document', 'workspace', 'web', 'paper', 'repository', 'test_report', 'program_output', 'history'].includes(k))) throw new Error('来源类型无效')
  if (s.evidence.scope !== 'explicit-submissions' || s.evidence.citationPolicy !== 'strict' || s.evidence.sensitivePolicy !== 'reject') throw new Error('当前版本仅支持显式提交、严格引用与敏感资料拒绝策略')
  integer(s.evidence.ttlMs, 1000, 31536000000, '证据有效期'); integer(s.evidence.maxSources, 1, 100, '来源上限')
  fields(s.evaluation, ['mode', 'repeats', 'budget'], '评测设置')
  if (s.evaluation.mode !== 'mock') throw new Error('持久化默认运行模式必须为 mock；真实模型需每次显式启动')
  integer(s.evaluation.repeats, 1, 20, '重复次数')
  const limits = { maxCases: [1, 1000], maxCalls: [1, 10000], maxTokens: [1, 10000000], concurrency: [1, 8], timeoutMs: [1000, 600000], callTokenLimit: [64, 32000] }
  fields(s.evaluation.budget, [...Object.keys(limits), 'maxCost'], '预算')
  for (const [k, [min, max]] of Object.entries(limits)) integer(s.evaluation.budget[k], min, max, k)
  if (!Number.isFinite(s.evaluation.budget.maxCost) || s.evaluation.budget.maxCost < 0 || s.evaluation.budget.maxCost > 1000) throw new Error('费用上限无效')
  fields(s.language, ['ui', 'prompt', 'output'], '语言')
  if (!['inherit', 'zh-CN', 'en', 'ja'].includes(s.language.ui) || s.language.prompt !== 'profile' || !OUTPUT_LANGUAGES.includes(s.language.output)) throw new Error('语言策略无效')
  if(s.deliberator!==undefined)validateDeliberator(s.deliberator)
  if(s.appearance!==undefined)validateAppearance(s.appearance)
  // Optional for early 3.1 preference files; missing budgets means no new business cap.
  if (s.budgets !== undefined) {
    fields(s.budgets, ['dailyMaxCalls', 'monthlyMaxCalls', 'dailyMaxTokens', 'monthlyMaxTokens', 'dailyMaxCost', 'monthlyMaxCost'], '业务预算')
    for (const k of ['dailyMaxCalls', 'monthlyMaxCalls', 'dailyMaxTokens', 'monthlyMaxTokens']) if (s.budgets[k] !== null) integer(s.budgets[k], 0, 1000000000, k)
    for (const k of ['dailyMaxCost', 'monthlyMaxCost']) if (s.budgets[k] !== null && (!Number.isFinite(s.budgets[k]) || s.budgets[k] < 0 || s.budgets[k] > 1000000)) throw new Error('业务费用预算无效')
  }
}
export class Settings31 {
  constructor({ dir, config, onChange }) {
    this.onChange = onChange
    this.doc = new DocumentStore(dir, 'preferences31.json', { schemaVersion: 1, revision: 0, settings: defaultSettings31(config) }, s => {
      if (s.schemaVersion !== 1 || !Number.isSafeInteger(s.revision) || s.revision < 0) throw new Error('MAGI设置版本损坏')
      validateSettings31(s.settings)
    })
  }
  async init() {
    await this.doc.init()
    const needsDeliberator = this.doc.state.settings.deliberator === undefined
    const needsAppearance = this.doc.state.settings.appearance === undefined
    if (needsDeliberator || needsAppearance) {
      await this.doc.update(this.doc.state.revision, s => {
        if (needsDeliberator) s.settings.deliberator = structuredClone(DEFAULT_DELIBERATOR)
        if (needsAppearance) s.settings.appearance = structuredClone(DEFAULT_APPEARANCE)
      })
    }
    return this
  }
  snapshot() { return this.doc.snapshot() }
  async save(body) {
    fields(body, ['revision', 'settings'], 'MAGI设置请求')
    if (!Number.isSafeInteger(body.revision)) throw new Error('必须提供 revision')
    validateSettings31(body.settings)
    const result = await this.doc.update(body.revision, s => { s.settings = structuredClone(body.settings) })
    this.onChange?.(this.snapshot())
    return result
  }
}
