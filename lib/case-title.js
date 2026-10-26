/**
 * Non-voting case titles for the terminal view.
 *
 * This module is deliberately local and deterministic: it never calls a model,
 * never reads evidence, and never feeds its output back into a persona prompt.
 * A title is display metadata only.  When no honest short title can be derived,
 * the caller falls back to the existing case number.
 */

const MAX_TITLE = 10
const MIN_TITLE = 4

const PLACES = [
  '英国', '美国', '日本', '澳大利亚', '澳洲', '加拿大', '德国', '法国', '新加坡',
  '香港', '澳门', '台湾', '欧洲', '海外', '国内',
]

// Ordered from specific to generic.  The first match wins.
const RULES = [
  [/辞职|离职|辞掉|退职|退出工作/, '退職判断'],
  [/创业|开公司|创办公司|自雇|个体经营/, '起業判断'],
  [/买房|购房|住宅|置业|房贷/, '住宅購入'],
  [/结婚|婚姻|婚礼|领证/, '婚姻判断'],
  [/离婚|分手|解除关系/, '関係判断'],
  [/手术|住院|医疗|治疗|用药|诊断/, '医療判断'],
  [/留学|交换生|访学|交流项目/, '留学進路'],
  [/读博|博士|科研|论文|实验|研究|课题|基金申请/, '研究方針'],
  [/就业|工作机会|offer|录用|求职|跳槽|转行/, '就職判断'],
  [/投资|理财|基金|股票|债券|资产配置/, '投資判断'],
  [/移民|移居|定居|签证/, '移住判断'],
  [/删除|删库|权限|审批|密钥|凭据|格式化/, '操作許可'],
  [/代码|重构|迁移|架构|部署|上线|发布|接口/, '開発方針'],
  [/合同|签署|付款|采购|付款|融资|贷款/, '契約判断'],
  [/升学|考研|保研|择校|专业选择|大学|学校/, '進学判断'],
  [/养老|照护|护理|父母|老人|介护/, '介護判断'],
  [/孩子|生育|育儿|教育|学校选择/, '育児判断'],
]

const LEADING_FILLERS = [
  '我想', '我要', '我该', '我是否', '我们', '请你', '请帮我', '帮我', '能不能',
  '可不可以', '是否应该', '是否', '应该', '一个', '关于', '对于', '这次', '目前',
  '现在', '这个', '那个', '项目', '问题', '想问问', '想问', '请问', '到底',
]

const TRAILING_PARTICLES = ['的', '了', '吗', '呢', '吧', '啊', '呀', '哦', '嘛']

/** Remove presentation noise but preserve the user's words. */
function normalizeQuestion(value) {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFKC')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_>#]/g, ' ')
    .replace(/[“”‘’"'「」『』【】]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripLeading(text) {
  let out = text
  let changed = true
  while (changed) {
    changed = false
    for (const filler of LEADING_FILLERS) {
      if (out.startsWith(filler)) {
        out = out.slice(filler.length).replace(/^[，,、：:\s]+/, '')
        changed = true
      }
    }
  }
  return out
}

function trimTitle(text) {
  let out = String(text || '').replace(/[^\u3400-\u9fff々ー]/g, '')
  for (const particle of TRAILING_PARTICLES) {
    if (out.endsWith(particle)) out = out.slice(0, -particle.length)
  }
  if (out.length > MAX_TITLE) out = out.slice(0, MAX_TITLE)
  return out.length >= MIN_TITLE ? out : ''
}

function titleFromLabel(value) {
  if (typeof value !== 'string') return ''
  return trimTitle(value.trim())
}

function titleFromQuestion(value) {
  const question = normalizeQuestion(value)
  if (question === '') return ''

  for (const place of PLACES) {
    if (question.includes(place) && /留学|交换|访学|交流项目/.test(question)) {
      const candidate = trimTitle(`${place}留学進路`)
      if (candidate !== '') return candidate
    }
  }

  for (const [pattern, title] of RULES) {
    if (pattern.test(question)) return trimTitle(title)
  }

  // Conservative fallback: only take a short leading noun phrase from the
  // first clause.  If it cannot form 4–10 ideographs, return no title.
  const firstClause = question.split(/[。！？?!\n；;]/)[0] || ''
  const cleaned = stripLeading(firstClause)
  const runs = cleaned.match(/[\u3400-\u9fff々ー]{4,10}/g) || []
  for (const run of runs) {
    const candidate = trimTitle(run.replace(/^(这个|那个|一个|项目|问题)/, ''))
    if (candidate !== '') return candidate
  }
  return ''
}

/**
 * Generate display-only case metadata.
 * @param {string} question
 * @param {string} [label] - an explicit user/tool label; never invented by MAGI.
 * @returns {{title: string, source: 'label'|'heuristic'|'fallback'}}
 */
export function generateCaseTitle(question, label) {
  const explicit = titleFromLabel(label)
  if (explicit !== '') return { title: explicit, source: 'label' }
  const derived = titleFromQuestion(question)
  if (derived !== '') return { title: derived, source: 'heuristic' }
  return { title: '', source: 'fallback' }
}

export const CASE_TITLE_VERSION = 1
export { MAX_TITLE, MIN_TITLE }
