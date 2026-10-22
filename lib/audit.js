import { DocumentStore } from './v3-state.js'
import { randomUUID } from 'node:crypto'
export class AuditStore {
  constructor(dir) { this.doc = new DocumentStore(dir, 'audit.json', { schemaVersion: 3, revision: 0, items: [] }, s => { if (s.schemaVersion !== 3 || !Array.isArray(s.items)) throw new Error('审计清单损坏') }) }
  async init() { await this.doc.init(); return this }
  async record(event) {
    const item = { id: randomUUID(), at: new Date().toISOString(), ...structuredClone(event) }
    await this.doc.update(undefined, s => { s.items.push(item) }); return item
  }
  list(sessionId) { return this.doc.snapshot().items.filter(i => !sessionId || i.sessionId === sessionId).slice(-200).reverse() }
}
