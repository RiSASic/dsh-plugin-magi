/** Profile-owned settings. One atomic manifest commits route + immutable .md personality together. */
import { mkdir, open, readFile, rename, unlink, lstat, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { PERSONAS } from './personas.js'
import { resolvePersonaPrompt, resolveContractPrompt } from './persona-files.js'
import { UNIT_KEYS, fields, validateRoutes, validateRoute, defaultRoute, routeFor, checkRoute } from './routes.js'

export const hashPrompt = (text) => createHash('sha256').update(text).digest('hex')
async function regular(path) {
  try { const info = await lstat(path); if (!info.isFile() || info.isSymbolicLink()) throw new Error('拒绝非普通文件或符号链接') } catch (e) { if (e.code !== 'ENOENT') throw e }
}
export async function atomicWrite(path, text) {
  await regular(path)
  const tmp = `${path}.${randomUUID()}.tmp`
  let handle
  try {
    handle = await open(tmp, 'wx', 0o600); await handle.writeFile(text, 'utf8'); await handle.sync(); await handle.close(); handle = null
    await rename(tmp, path)
  } finally { await handle?.close(); await unlink(tmp).catch(() => {}) }
}
export class SettingsStore {
  constructor({ dir, config, ctx, logger }) {
    if (!isAbsolute(dir)) throw new Error('dataDir 必须是绝对路径')
    this.dir = resolve(dir); this.base = config; this.ctx = ctx; this.logger = logger
    this.state = { version: 1, revision: 0, unitRoutes: {}, personas: {} }; this.queue = Promise.resolve()
  }
  async init() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    if ((await realpath(this.dir)) !== this.dir) throw new Error('dataDir 不允许包含符号链接')
    this.path = join(this.dir, 'settings.json')
    await regular(this.path)
    try {
      const state = JSON.parse(await readFile(this.path, 'utf8'))
      fields(state, ['version', 'revision', 'unitRoutes', 'personas'], 'settings')
      if (state.version !== 1 || !Number.isSafeInteger(state.revision) || state.revision < 0) throw new Error('不支持的配置版本')
      state.unitRoutes = validateRoutes(state.unitRoutes)
      fields(state.personas, UNIT_KEYS, 'personas')
      for (const [key, entry] of Object.entries(state.personas)) {
        fields(entry, ['builtin', 'file'], 'persona')
        if (entry.builtin === true && entry.file === undefined) continue
        if (entry.builtin !== undefined || typeof entry.file !== 'string' || !new RegExp(`^[a-f0-9]{64}-${key}\\.md$`).test(entry.file)) throw new Error('非法人格文件引用')
        await this.readPersona(entry.file) // fail closed on missing/corrupt content
      }
      this.state = state
    } catch (e) { if (e.code !== 'ENOENT') throw e; if (await lstat(this.path).catch(() => null)) throw e }
    return this
  }
  config(state = this.state) { return { ...structuredClone(this.base), ...this.preferences31?.snapshot().settings.basic, unitRoutes: { ...this.base.unitRoutes, ...structuredClone(state.unitRoutes) } } }
  async readPersona(file) {
    const path = join(this.dir, file)
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (!(await handle.stat()).isFile()) throw new Error('非法人格文件')
      const prompt = (await handle.readFile('utf8')).trim()
      if (hashPrompt(prompt) !== file.slice(0, 64)) throw new Error('人格文件哈希不一致')
      return { prompt, source: 'file', path, sha256: hashPrompt(prompt) }
    } finally { await handle.close() }
  }
  async inputs(config, state = this.state) {
    const copy = structuredClone(state)
    const contract = await resolveContractPrompt(config.personasDir, { logger: this.logger })
    const units = await Promise.all(PERSONAS.map(async (p) => {
      const entry = copy.personas[p.temperatureKey]
      const resolved = entry?.builtin ? { prompt: p.prompt, source: 'builtin', sha256: hashPrompt(p.prompt) }
        : entry?.file ? await this.readPersona(entry.file) : await resolvePersonaPrompt(config.personasDir, p, { logger: this.logger })
      return { ...resolved, unit: p.unit, fileKey: p.temperatureKey, attribute: p.attribute, chars: resolved.prompt.length, preview: resolved.prompt.split('\n').slice(0, 2).join(' ').slice(0, 80) }
    }))
    return { dir: config.personasDir || null, units, contract: { ...contract, fileKey: 'contract', chars: contract.prompt.length } }
  }
  async snapshot() {
    const state = structuredClone(this.state), config = this.config(state), fallback = defaultRoute(this.ctx)
    const inputs = await this.inputs(config, state)
    return { config, inputs, fallback, revision: state.revision }
  }
  save(body) {
    const task = async () => {
      fields(body, ['unit', 'route', 'prompt', 'reset', 'revision'], '保存请求')
      if (!UNIT_KEYS.includes(body.unit)) throw new Error('只允许编辑 melchior / balthasar / casper')
      if (body.revision !== this.state.revision) { const e = new Error('配置已被其他页面修改，请重新载入后保存'); e.status = 409; throw e }
      if (body.prompt !== undefined && (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 32000)) throw new Error('人格正文必须为 1–32000 字符')
      if (body.reset !== undefined && body.reset !== true) throw new Error('reset 必须为 true')
      if (body.reset && body.prompt !== undefined) throw new Error('reset 与 prompt 不能同时指定')
      if (body.route === undefined && body.prompt === undefined && !body.reset) throw new Error('没有可保存的更改')
      const next = structuredClone(this.state)
      if (body.route !== undefined) {
        next.unitRoutes[body.unit] = validateRoute(body.route)
        await checkRoute(this.ctx, routeFor(this.config(next), body.unit, defaultRoute(this.ctx)))
      }
      if (body.prompt !== undefined) {
        const prompt = body.prompt.trim(), file = `${hashPrompt(prompt)}-${body.unit}.md`
        await atomicWrite(join(this.dir, file), prompt + '\n')
        next.personas[body.unit] = { file }
      } else if (body.reset) next.personas[body.unit] = { builtin: true }
      next.revision++
      await atomicWrite(this.path, JSON.stringify(next, null, 2) + '\n')
      this.state = next // only publish after commit; failure keeps old state and manifest
      return { revision: next.revision }
    }
    const run = this.queue.then(task); this.queue = run.catch(() => {}); return run
  }
}
