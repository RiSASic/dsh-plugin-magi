/** TEST ONLY. Installed only by test-web-runtime in a fresh, disposable DSH_HOME. */
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as fileTools from '@deepseek-ai/dsh-tool-fs'
export const name = 'magi-web-compat-fixture'
export const inject = ['agents', 'tools', 'connection', 'webServer', 'fs', 'workingDirectory', 'systemPrompt']
export async function apply(ctx, { workspace }) {
  await mkdir(workspace, { recursive: true })
  let state = { status: 'idle' }, owned
  ctx.effect(() => () => owned?.dispose())
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/magi-compat/evidence', handler: async (req, res) => {
    const rejection = ctx.connection.requestRejection(req)
    if (rejection !== undefined) { res.writeHead(rejection); return res.end() }
    if (req.method !== 'POST' || !owned) { res.writeHead(405); return res.end() }
    const result = await ctx.tools.execute({ name: 'magi_evidence_create', arguments: { packet: { profileId: 'code', sourceRequests: [{ sourceType: 'workspace', filePath: join(workspace, 'approved.txt'), offset: 1, limit: 10 }] } }, agent: owned.agent, signal: new AbortController().signal, callId: 'magi-compat-host-evidence' })
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(result))
  } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/magi-compat/action', handler: async (req, res) => {
    const rejection = ctx.connection.requestRejection(req)
    if (rejection !== undefined) { res.writeHead(rejection); return res.end() }
    res.setHeader('content-type', 'application/json')
    if (req.method === 'POST' && state.status === 'idle') {
      state = { status: 'running' }
      void (async () => {
        try {
          owned = await ctx.agents.create({ sessionId: 'magi-compat-test', meta: { cwd: workspace }, setup: async scope => {
            await scope.plugin(fileTools, { read: true, write: true, edit: true, readImage: false, readLimit: 100, readMaxLineLength: 1000, readMaxBytes: 10000, readStreamMinSize: 10000 })
          } })
          const { agent } = owned
          agent.session.append('turn/start', {})
          const result = await agent.ctx.tools.execute({ name: 'write', arguments: { file_path: join(workspace, 'approved.txt'), content: 'MAGI native approval compatibility' }, callId: 'magi-compat-write', agent, signal: new AbortController().signal })
          state = { status: result.isError ? 'blocked' : 'executed', result, file: await readFile(join(workspace, 'approved.txt'), 'utf8').catch(() => null), approvalEvents: Array.from({ length: agent.session.seq }, (_, i) => agent.session.eventAt(i)).filter(e => e?.type.startsWith('approval/')) }
        } catch (e) { state = { status: 'failed', error: e.stack } }
      })()
    }
    res.end(JSON.stringify(state))
  } }))
}
