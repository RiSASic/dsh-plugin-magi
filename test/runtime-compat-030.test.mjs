import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import vm from 'node:vm'
import {
  assertHostCapabilities,
  connectionRejection,
  executeSingleTool,
  safeEmit,
} from '../lib/runtime-compat.js'
import { hostEvidenceCollectors } from '../lib/evidence-host.js'

const ROOT = new URL('..', import.meta.url).pathname

test('connectionRejection prefers 0.3.0 admit() and falls back to 0.2.x requestRejection()', () => {
  const req = { headers: {} }
  assert.equal(connectionRejection({ admit: () => ({ peer: { id: 'p1' } }) }, req), undefined)
  assert.equal(connectionRejection({ admit: () => ({ rejection: 401 }) }, req), 401)
  assert.equal(connectionRejection({ admit: () => ({ rejection: { status: 403, message: 'denied' } }) }, req), 403)
  assert.equal(connectionRejection({ admit: () => null }, req), 403)
  assert.equal(connectionRejection({ requestRejection: () => undefined }, req), undefined)
  assert.equal(connectionRejection({ requestRejection: () => 401 }, req), 401)
  assert.equal(connectionRejection({}, req), 503)
})

test('connectionRejection unwraps Cordis service tracking before calling admit()', () => {
  // Cordis 0.3.0 resolves connection.authentication through the caller's inject
  // while connection.admit() runs. Calling the underlying service instance keeps
  // that sub-service requirement out of this plugin (0.2.x has no such service).
  let called = false
  const raw = { admit() { called = true; return {} } }
  const tracked = new Proxy({}, {
    get(_target, property) {
      if (property === Symbol.for('cordis.original')) return raw
      throw new Error(`cannot get property "${String(property)}" without inject`)
    },
  })
  assert.equal(connectionRejection(tracked, { headers: {} }), undefined)
  assert.equal(called, true)
})

test('assertHostCapabilities accepts either connection.admit or connection.requestRejection', () => {
  const base = {
    tools: { register() {}, get() {} },
    llm: { stream() {} },
    webServer: { register() {} },
    on() {},
    effect() {},
  }
  assert.doesNotThrow(() => assertHostCapabilities({ ...base, connection: { admit() {} } }))
  assert.doesNotThrow(() => assertHostCapabilities({ ...base, connection: { requestRejection() {} } }))
  assert.throws(() => assertHostCapabilities({ ...base, connection: {} }), /connection\.admit\|requestRejection/)
})

test('executeSingleTool supports 0.3.0 batch execute({ calls }) and caches batch mode', async () => {
  const received = []
  const tools = {
    async execute(input) {
      received.push(input)
      assert.ok(Array.isArray(input.calls), 'expected batch calls array')
      const block = input.calls[0]
      assert.equal(block.type, 'tool-call')
      assert.equal(typeof block.arguments, 'string')
      const parsed = JSON.parse(block.arguments)
      return {
        results: [{ callId: block.id, result: { isError: false, value: { ok: true, echo: parsed } } }],
        additionalContexts: [],
        concluded: false,
      }
    },
  }
  const signal = new AbortController().signal
  const first = await executeSingleTool(tools, { name: 'read', arguments: { file_path: 'a.txt' }, agent: { id: 'a1' }, signal, callId: 'c1' })
  const second = await executeSingleTool(tools, { name: 'read', arguments: { file_path: 'b.txt' }, agent: { id: 'a1' }, signal, callId: 'c2' })
  assert.equal(first.isError, false)
  assert.deepEqual(first.value, { ok: true, echo: { file_path: 'a.txt' } })
  assert.deepEqual(second.value, { ok: true, echo: { file_path: 'b.txt' } })
  assert.equal(received.length, 2)
})

test('executeSingleTool falls back to 0.2.x single execute({ name, arguments }) and caches single mode', async () => {
  const calls = []
  const tools = {
    async execute(input) {
      calls.push(input)
      if (!input.name) throw new TypeError('missing name in single execute')
      return { isError: false, meta: { path: input.arguments.file_path, totalLines: 1, lines: [{ number: 1, text: 'hello' }] } }
    },
  }
  const signal = new AbortController().signal
  const first = await executeSingleTool(tools, { name: 'read', arguments: { file_path: 'x.js' }, agent: { id: 'a1' }, signal, callId: 's1' })
  const second = await executeSingleTool(tools, { name: 'read', arguments: { file_path: 'y.js' }, agent: { id: 'a1' }, signal, callId: 's2' })
  assert.equal(first.isError, false)
  assert.equal(first.meta.path, 'x.js')
  assert.equal(second.meta.path, 'y.js')
  // First call probed batch -> fell back to single (2); second call used cached single (1).
  assert.equal(calls.length, 3)
  assert.equal(calls[2].name, 'read')
})

test('hostEvidenceCollectors works with 0.3.0 batch tools.execute', async () => {
  const ctx = {
    tools: {
      get: (name) => (name === 'read' ? { name: 'read' } : undefined),
      async execute(input) {
        const block = input.calls[0]
        const args = JSON.parse(block.arguments)
        return {
          results: [{
            callId: block.id,
            result: { isError: false, meta: { path: args.file_path, totalLines: 2, lines: [{ number: 1, text: 'line1' }] } },
          }],
        }
      },
    },
  }
  const collector = hostEvidenceCollectors(ctx).workspace
  const out = await collector(
    { sourceType: 'workspace', sourceId: 's1', filePath: 'README.md', offset: 1, limit: 10 },
    { exec: { agent: { id: 'a1' }, signal: new AbortController().signal } },
  )
  assert.equal(out.length, 1)
  assert.equal(out[0].content, 'line1')
})

test('safeEmit catches synchronous listener errors without interrupting caller', () => {
  const warnings = []
  const ctx = {
    emit() { throw new Error('listener boom') },
    logger: { warn: (...args) => warnings.push(args) },
  }
  assert.doesNotThrow(() => safeEmit(ctx, 'system-prompt/change'))
  assert.equal(warnings.length, 1)
  assert.match(String(warnings[0][0]), /system-prompt\/change/)
})

test('client.js renders inline <style> in slot roots instead of mutating document.head', async () => {
  const code = await readFile(join(ROOT, 'lib/client.js'), 'utf8')
  let headAppends = 0
  let loadedFactory = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(mod) { loadedFactory = mod.factory },
      },
    },
    document: {
      head: { appendChild() { headAppends += 1 } },
      querySelector() { return null },
      createElement() { return { dataset: {}, textContent: '' } },
    },
    console,
    setTimeout,
    clearTimeout,
    URL,
  }
  vm.runInNewContext(code, sandbox)
  assert.ok(typeof loadedFactory === 'function')
  const ReactStub = {
    Fragment: Symbol.for('react.fragment'),
    createElement(type, props, ...children) { return { type, props, children } },
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect() {},
    useRef: (v) => ({ current: v }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  }
  const mod = loadedFactory((id) => (id === 'react' ? ReactStub : {}))
  assert.equal(headAppends, 0, 'loading client.js must not inject into document.head')

  const registered = new Map()
  const ctx = {
    effect(fn) { fn() },
    slots: {
      inject(_name, fn) {
        const res = fn()
        if (res && typeof res[Symbol.iterator] === 'function') {
          for (const _ of res) { /* consume generator */ }
        }
      },
      register(meta, Component) {
        registered.set(meta.name, Component)
        return () => {}
      },
    },
    locale: { register() { return () => {} }, getSnapshot: () => ({ locales: [{ id: 'ja' }] }) },
  }
  mod.apply(ctx)
  const findStyle = (node) => {
    if (!node || typeof node !== 'object') return null
    if (typeof node.type === 'function' && node.type.name === 'MagiInlineStyles') return node.type()
    if (node.type === 'style') return node
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        const hit = findStyle(child)
        if (hit) return hit
      }
    }
    return null
  }
  for (const slotName of ['main', 'settings.section', 'tool.call.toolview', 'sidebar.panellist', 'conversation.input.dock']) {
    const Comp = registered.get(slotName)
    assert.ok(typeof Comp === 'function', `expected registered component for ${slotName}`)
    const tree = Comp({})
    const styleEl = findStyle(tree)
    assert.ok(styleEl, `expected inline <style> in ${slotName}`)
    assert.equal(styleEl.type, 'style')
    assert.equal(styleEl.props['data-plugin'], 'dsh-plugin-magi')
    assert.equal(styleEl.props['data-plugin-css'], 'dsh-plugin-magi/MagiPanel.module.css')
    assert.ok(typeof styleEl.children[0] === 'string' && styleEl.children[0].includes('.magi-panel'))
  }
})

test('all package.json manifests match 0.2.x + 0.3.0-rc.x dual-compat policy', async () => {
  const expectedRange = '>=0.2.0 <0.4.0-0 || >=0.2.1-rc.2 <0.2.1 || >=0.3.0-rc.0 <0.3.0'
  const expectedPeerRange = '>=0.2.0 <0.4.0-0 || >=0.2.1-rc.2 <0.2.1 || >=0.3.0-rc.0 <0.3.0'
  const paths = [
    'package.json',
    'components/core/package.json',
    'components/ui/package.json',
    'components/bridge/package.json',
    'components/code-review/package.json',
    'components/synthesis/package.json',
    'components/suite/package.json',
  ]
  for (const rel of paths) {
    const pkg = JSON.parse(await readFile(join(ROOT, rel), 'utf8'))
    assert.equal(pkg.version, '1.1.0', `${rel} version`)
    assert.equal(pkg.engines?.dsh, expectedRange, `${rel} engines.dsh`)
    assert.equal(pkg.dsh?.client?.immediately, undefined, `${rel} must not set dsh.client.immediately`)
    if (rel === 'components/suite/package.json') {
      for (const [dep, version] of Object.entries(pkg.dependencies ?? {})) {
        if (dep.startsWith('dsh-plugin-magi-')) assert.equal(version, '1.1.0', `suite dependency ${dep}`)
      }
    }
    for (const [dep, range] of Object.entries(pkg.peerDependencies ?? {})) {
      if (dep.startsWith('@deepseek-ai/dsh')) assert.equal(range, expectedPeerRange, `${rel} peer ${dep}`)
      if (dep === '@deepseek-ai/cordis') assert.equal(range, '>=4.0.5 <5', `${rel} peer cordis`)
    }
  }
})

/**
 * A strict Cordis 4.2.0-style context: reading a service property that is not
 * declared in the plugin's `inject` throws exactly like Cordis does. `ctx.get`
 * remains the supported way to read optional services.
 */
function strictCordisContext(services, { inject = [], disposers } = {}) {
  const allowed = new Set(inject)
  const cleanup = disposers ?? []
  const builtins = {
    get(name) { return services.get(name) },
    provide(name, value) { services.set(name, value) },
    effect(fn) {
      const result = fn()
      if (typeof result === 'function') {
        cleanup.push(result)
        return () => {
          const index = cleanup.indexOf(result)
          if (index >= 0) cleanup.splice(index, 1)
          result()
        }
      }
      return () => {}
    },
    on() { return () => {} },
    emit() {},
    inject(deps, callback) {
      const scope = strictCordisContext(services, { inject: [...allowed, ...deps], disposers: cleanup })
      const result = callback(scope)
      if (typeof result === 'function') cleanup.push(result)
      return () => { if (typeof result === 'function') result() }
    },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
  }
  return new Proxy({}, {
    get(_target, property) {
      if (typeof property === 'symbol' || property === 'then') return undefined
      if (Object.hasOwn(builtins, property)) return builtins[property]
      if (allowed.has(property)) return services.get(property)
      throw new Error(`cannot get property "${String(property)}" without inject`)
    },
    has(_target, property) {
      if (typeof property === 'symbol') return false
      return Object.hasOwn(builtins, property) || allowed.has(property)
    },
  })
}

test('Cordis 4.2 strict inject proxy: all five MAGI components activate without undeclared ctx reads', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-strict-inject-'))
  const cleanup = []
  t.after(async () => {
    for (const dispose of cleanup.splice(0).reverse()) {
      try { await dispose() } catch { /* best-effort fixture cleanup */ }
    }
    await rm(dir, { recursive: true, force: true })
  })

  const services = new Map()
  const tools = new Map()
  services.set('tools', {
    register(definition) {
      tools.set(definition.name, definition)
      const off = () => { if (tools.get(definition.name) === definition) tools.delete(definition.name) }
      cleanup.push(off)
      return off
    },
    get(name) { return tools.get(name) },
    guard() { return () => {} },
    async execute() { throw new Error('strict fixture does not execute tools') },
  })
  services.set('llm', {
    async *stream() { throw new Error('strict fixture runs in stub mode') },
    listProviders: async () => [],
    listModels: async () => [],
  })
  services.set('settings', { documentPath: join(dir, 'patch.yml'), writable: true })
  services.set('webServer', { register() { return () => {} } })
  services.set('connection', { admit: () => ({ peer: { id: 'strict-fixture' } }), requestRejection: () => undefined })
  services.set('agentDefaultModel', { currentSelection: () => ({ provider: 'stub', model: 'stub' }) })
  services.set('approval', { request: async () => ({ approved: false }) })
  services.set('systemPrompt', { section() { return () => {} }, tools() { return [] }, getSectionOrder: () => 9000 })

  const guard = strictCordisContext(services, { inject: [], disposers: cleanup })
  assert.throws(() => guard.connection, /cannot get property "connection" without inject/)
  assert.notEqual(guard.get('connection'), undefined)

  const coreEntry = await import('../core-entry.js')
  assert.ok(Array.isArray(coreEntry.inject), 'core-entry inject must use the Cordis inject array form')
  for (const optional of ['connection', 'webServer', 'agentDefaultModel']) {
    assert.ok(!coreEntry.inject.includes(optional), `core-entry keeps ${optional} optional`)
  }
  const coreCtx = strictCordisContext(services, { inject: coreEntry.inject, disposers: cleanup })
  await coreEntry.apply(coreCtx, { llmMode: 'stub', stubDelayMs: 0, dataDir: join(dir, 'settings'), ledgerDir: join(dir, 'ledger') })
  const core = services.get('magiCore')
  assert.ok(core && core.apiVersion === 1, 'magi-core must provide magiCore')

  const ui = await import('../components/ui/index.js')
  assert.ok(ui.inject.includes('webServer') && ui.inject.includes('connection'), 'magi-ui declares webServer and connection required')
  const others = [
    ['magi-agent-bridge', await import('../components/bridge/index.js')],
    ['magi-synthesis', await import('../components/synthesis/index.js')],
    ['magi-code-review', await import('../components/code-review/index.js')],
  ]
  for (const [label, component] of [['magi-ui', ui], ...others]) {
    assert.ok(Array.isArray(component.inject), `${label} inject must use the Cordis inject array form`)
    const ctx = strictCordisContext(services, { inject: component.inject, disposers: cleanup })
    await component.apply(ctx)
  }

  const registered = core.components().map((entry) => entry.name)
  for (const name of ['dsh-plugin-magi-ui', 'dsh-plugin-magi-agent-bridge', 'dsh-plugin-magi-synthesis', 'dsh-plugin-magi-code-review']) {
    assert.ok(registered.includes(name), `component not activated: ${name}`)
  }
})

test('failed batch execution never replays a tool after a provider error', async () => {
  let calls = 0
  await assert.rejects(executeSingleTool({ async execute() { calls++; throw Error('denied') } }, {name:'write'}), /denied/)
  assert.equal(calls,1)
})
