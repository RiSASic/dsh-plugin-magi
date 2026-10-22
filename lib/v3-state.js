import { mkdir, readFile, lstat, realpath } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { atomicWrite } from './settings-store.js'
export const digest = value => createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex')
export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
}
export function text(value, name, max = 32000, empty = false) {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error(`${name} 长度/类型无效`)
  return value.trim()
}
export const conflict = () => Object.assign(new Error('版本已变化，请重新载入核对'), { status: 409 })
export class DocumentStore {
  constructor(dir, file, initial, validate = () => {}) { this.dir = resolve(dir); this.path = join(this.dir, file); this.state = structuredClone(initial); this.validate = validate; this.queue = Promise.resolve() }
  async init() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    if (await realpath(this.dir) !== this.dir) throw new Error('数据目录不允许符号链接')
    const st = await lstat(this.path).catch(e => { if (e.code !== 'ENOENT') throw e })
    if (st) { if (!st.isFile() || st.isSymbolicLink()) throw new Error('非法数据文件'); this.state = JSON.parse(await readFile(this.path, 'utf8')) }
    this.validate(this.state); return this
  }
  snapshot() { return structuredClone(this.state) }
  update(revision, mutate) {
    const task = async () => {
      if (revision !== undefined && revision !== this.state.revision) throw conflict()
      const next = this.snapshot(); const result = await mutate(next)
      next.revision++; this.validate(next)
      await atomicWrite(this.path, JSON.stringify(next, null, 2) + '\n'); this.state = next
      return { revision: next.revision, ...result }
    }
    const run = this.queue.then(task); this.queue = run.catch(() => {}); return run
  }
}
