/** Explicit review level; keyword classification never upgrades a request. */
const normalizeText = (value) => (typeof value === 'string' ? value : '')

/**
 * 判定本次表决的档位。
 * @param {{ question?: string, context?: string, criticality?: string }} request
 * @param {{ defaultCriticality?: string }} config
 * @returns {CriticalityDecision}
 */
export function resolveCriticality(request, config) {
  const explicit = normalizeText(request?.criticality).trim().toLowerCase()
  if (explicit === 'critical' || explicit === 'sensitive' || explicit === 'important') {
    return { criticality: 'critical', source: 'explicit', matchedKeywords: [] }
  }
  if (explicit === 'normal' || explicit === 'ordinary') {
    return { criticality: 'normal', source: 'explicit', matchedKeywords: [] }
  }

  if(explicit)throw new Error('criticality 必须为 normal 或 critical')
  return { criticality: config?.defaultCriticality === 'critical' ? 'critical' : 'normal', source: 'default', matchedKeywords: [] }
}
