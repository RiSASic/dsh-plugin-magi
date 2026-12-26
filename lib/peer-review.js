import { randomInt } from 'node:crypto'
import { modelJson } from './model-json.js'

const prompt =
  '匿名评审。只依据议题审查两份公开意见。按论证充分性分别给出 0 到 1 分及一条具体质疑，指出两者共同遗漏的信息。禁止猜测身份。仅返回 JSON {"reviews":[{"id":"A","score":0.8,"critique":"..."},{"id":"B","score":0.6,"critique":"..."}],"blindSpots":["..."]}，没有共同遗漏时用空数组。'
const brief = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 500
export async function peerReview({ ctx, job, opinions, sessions, budget, signal }) {
  const hidden = job.routes
    .flatMap((r) => [r.provider, r.model])
    .filter((x) => typeof x === 'string' && x.length >= 3)
  const mask = (s) =>
    hidden
      .reduce((value, token) => value.replaceAll(token, '[匿名]'), s)
      .replace(/(?:melchior|balthasar|casper)(?:-\d)?|梅尔基奥尔|巴尔萨泽|卡斯帕/gi, '[匿名]')
      .replaceAll(job.key, '[编号]')
  const tasks = opinions.map(async (o, i) => {
    const others = opinions.filter((x) => x.unit !== o.unit)
    if (randomInt(2)) others.reverse()
    const entries = others.map(({ stance, reason }, j) => ({
      id: 'AB'[j],
      stance,
      reason: mask(reason),
    }))
    budget.reserve(null, 'peer-review')
    const res = await modelJson({
      ctx: sessions.wrap(ctx, o.unit, 'peerReview'),
      route: job.routes[i],
      signal,
      prompt,
      data: { question: mask(job.question), context: mask(job.context ?? ''), entries },
      purpose: 'magi-peer-review',
      onRetry: () => budget.retry(null, 'peer-review'),
      stub: {
        reviews: entries.map((e) => ({ id: e.id, score: 0.5, critique: '模拟评审：需核验依据' })),
        blindSpots: [],
      },
    })
    budget.observe(res)
    const { reviews, blindSpots } = res.value
    if (
      !Array.isArray(reviews) ||
      reviews.length !== 2 ||
      !Array.isArray(blindSpots) ||
      blindSpots.length > 5 ||
      !blindSpots.every(brief)
    )
      throw Error('Invalid peer review')
    const marks = entries.map(({ id }, j) => {
      const r = reviews.find((x) => x.id === id)
      if (!Number.isFinite(r?.score) || r.score < 0 || r.score > 1 || !brief(r.critique))
        throw Error('Invalid anonymous score')
      return { unit: others[j].unit, score: r.score, critique: r.critique }
    })
    return { marks, blindSpots, tokens: res.tokens?.totalTokens }
  })
  const settled = await Promise.allSettled(tasks)
  if (settled.some((x) => x.status === 'rejected')) return
  const results = settled.map((x) => x.value)
  const rankings = opinions
    .map(({ unit }) => {
      const marks = results.flatMap((x) => x.marks).filter((x) => x.unit === unit)
      return {
        unit,
        score: (marks[0].score + marks[1].score) / 2,
        critiques: marks.map((x) => x.critique),
      }
    })
    .sort((a, b) => b.score - a.score)
    .map((x, i) => ({ ...x, rank: i + 1 }))
  return {
    rankings,
    blindSpots: results.flatMap((x) => x.blindSpots),
    tokens: results.every((x) => Number.isSafeInteger(x.tokens))
      ? results.reduce((n, x) => n + x.tokens, 0)
      : undefined,
  }
}
