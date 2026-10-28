import { validateRoutes } from './routes.js'
/**
 * 插件配置：默认值 + 容错归一化。
 *
 * 本插件**不导出 `Config`**（Schemastery），因此包在模块顶层零依赖、加载期不会因解析
 * 依赖失败而整包挂掉；代价是配置需要自己校验。归一化只做保守处理：类型不对或越界就回落
 * 默认值，并把每一次修正记进 `warnings`，由调用方写日志。
 */

export const DEFAULT_CONFIG = Object.freeze({
  unitRoutes: Object.freeze({}),
  dataDir: '',
  provider: '',
  model: '',
  timeoutMs: 90_000,
  stubDelayMs: 18,
  passTemperature: false,
  temperature: Object.freeze({ melchior: 0.2, balthasar: 0.5, casper: 0.9 }),
  useWeights: false,
  weights: Object.freeze({ melchior: 1, balthasar: 1, casper: 1 }),
  llmMode: 'live',
  ledgerDir: '.magi',
  // 人格提示词的外部文件目录；空 = 只用 lib/personas.js 的内置默认。
  // 目录下按 melchior.md / balthasar.md / casper.md 覆盖对应单元，每次表决现读。
  personasDir: '',
  historyLimit: 50,
  ui: Object.freeze({ crtEffects: true, bootSequence: false }),
})

const LLM_MODES = new Set(['live', 'stub'])

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

const pickString = (value, fallback) => (typeof value === 'string' ? value : fallback)

const pickBoolean = (value, fallback) => (typeof value === 'boolean' ? value : fallback)

const pickEnum = (value, allowed, fallback) => (typeof value === 'string' && allowed.has(value) ? value : fallback)

/**
 * 生成一个数值读取器：类型不对或超出范围都**回落默认值**（而不是悄悄夹紧），
 * 并把每一次修正记进 warnings —— 配置写错时应当看得见。
 */
const makeNumberReader = (warnings) => (value, fallback, { min, max, integer = false }, label) => {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    warnings.push(`${label} 不是有限数字，已回落为 ${fallback}`)
    return fallback
  }
  if (value < min || value > max) {
    warnings.push(`${label}=${value} 超出 [${min}, ${max}]，已回落为 ${fallback}`)
    return fallback
  }
  if (integer && !Number.isInteger(value)) {
    warnings.push(`${label}=${value} 不是整数，已取整`)
    return Math.round(value)
  }
  return value
}

/**
 * 把行内 config 归一化成完整配置。
 * @param {unknown} raw - `cordis.patch.yml` 中该插件行的 config。
 * @returns {{ config: typeof DEFAULT_CONFIG, warnings: string[] }}
 */
export function normalizeConfig(raw) {
  const warnings = []
  const input = isPlainObject(raw) ? raw : {}
  const num = makeNumberReader(warnings)
  if (raw !== undefined && !isPlainObject(raw)) warnings.push('config 不是对象，已整体回落为默认值')

  const normalizeWeights = (value, fallback) => {
    if (!isPlainObject(value)) return { ...fallback }
    const out = { ...fallback }
    for (const key of Object.keys(fallback)) {
      if (value[key] === undefined) continue
      if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0) {
        warnings.push(`weights.${key} 不是非负数，已忽略`)
        continue
      }
      out[key] = value[key]
    }
    return out
  }

  const ui = isPlainObject(input.ui) ? input.ui : {}
  if (input.ui !== undefined && !isPlainObject(input.ui)) warnings.push('ui 不是对象，已整体回落为默认值')

  const llmMode = pickEnum(input.llmMode, LLM_MODES, DEFAULT_CONFIG.llmMode)
  if (input.llmMode !== undefined && llmMode !== input.llmMode) {
    warnings.push(`llmMode="${String(input.llmMode)}" 不是 live|stub，已回落为 ${llmMode}`)
  }

  const config = {
    unitRoutes: validateRoutes(input.unitRoutes ?? {}),
    dataDir: pickString(input.dataDir, "").trim(),
    provider: pickString(input.provider, DEFAULT_CONFIG.provider),
    model: pickString(input.model, DEFAULT_CONFIG.model),
    timeoutMs: num(input.timeoutMs, DEFAULT_CONFIG.timeoutMs, { min: 1_000, max: 600_000, integer: true }, 'timeoutMs'),
    passTemperature: pickBoolean(input.passTemperature, DEFAULT_CONFIG.passTemperature),
    temperature: {
      melchior: num(input.temperature?.melchior, DEFAULT_CONFIG.temperature.melchior, { min: 0, max: 2 }, 'temperature.melchior'),
      balthasar: num(input.temperature?.balthasar, DEFAULT_CONFIG.temperature.balthasar, { min: 0, max: 2 }, 'temperature.balthasar'),
      casper: num(input.temperature?.casper, DEFAULT_CONFIG.temperature.casper, { min: 0, max: 2 }, 'temperature.casper'),
    },
    useWeights: pickBoolean(input.useWeights, DEFAULT_CONFIG.useWeights),
    weights: normalizeWeights(input.weights, DEFAULT_CONFIG.weights),
    llmMode,
    ledgerDir: pickString(input.ledgerDir, DEFAULT_CONFIG.ledgerDir) || DEFAULT_CONFIG.ledgerDir,
    personasDir: pickString(input.personasDir, DEFAULT_CONFIG.personasDir).trim(),
    historyLimit: num(input.historyLimit, DEFAULT_CONFIG.historyLimit, { min: 1, max: 1_000, integer: true }, 'historyLimit'),
    stubDelayMs: num(input.stubDelayMs, DEFAULT_CONFIG.stubDelayMs, { min: 0, max: 500, integer: true }, 'stubDelayMs'),
    ui: {
      crtEffects: pickBoolean(ui.crtEffects, DEFAULT_CONFIG.ui.crtEffects),
      bootSequence: pickBoolean(ui.bootSequence, DEFAULT_CONFIG.ui.bootSequence),
    },
  }


  return { config, warnings }
}

/** 只暴露给前端的配置子集（不含任何可能敏感的字段）。 */
export function publicConfig(config) {
  return {
    unitRoutes: config.unitRoutes,
    useWeights: config.useWeights,
    weights: config.weights,
    timeoutMs: config.timeoutMs,
    llmMode: config.llmMode,
    provider: config.provider,
    model: config.model,
    historyLimit: config.historyLimit,
    personasDir: config.personasDir,
    ui: config.ui,
  }
}
