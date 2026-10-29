import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
function load(options = {}) {
  let plugin
  const updates = []
  const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), useState: initial => { const value = typeof initial === 'function' ? initial() : initial; return [value, next => updates.push(typeof next === 'function' ? next(value) : next)] }, useEffect: () => {}, useRef: v => ({ current: v }), useCallback: v => v, useMemo: fn => fn() }
  const context = { window: { __ModuleLoader__: { load: entry => { plugin = entry.factory(id => { assert.equal(id, 'react'); return React }) } } }, navigator: { language: 'zh-CN' }, fetch: options.fetch, console }
  vm.runInNewContext(source, context)
  plugin.testUpdates = updates
  return plugin
}
test('MAGI native settings registers one settings.section with five internal tabs', () => {
  const plugin = load(), registrations = [], cleanups = []
  const slots = { inject: (_name, fn) => { const result=fn(); if(typeof result==='function')return result; const disposers=[...result]; return ()=>disposers.forEach(off=>off()); }, register: (options, Component) => { const record = { options, Component, disposed: false }; registrations.push(record); return () => { record.disposed = true } } }
  const ctx = { slots, locale: { getSnapshot: () => ({ active: 'zh' }) }, effect: fn => { const off = fn(); if (off) cleanups.push(off); return off } }
  plugin.apply(ctx)
  const sections = registrations.filter(r => r.options.name === 'settings.section')
  assert.equal(sections.length, 1)
  assert.equal(sections[0].options.id, 'magi-settings')
  assert.equal(sections[0].options.label(), 'MAGI 设置')
  assert.equal(sections[0].Component, plugin.MagiSettingsShell)
  const tree = plugin.MagiSettingsShell()
  assert.equal(tree.props.className.includes('magi-native-settings'), true)
  const nav = tree.children[0], panel = tree.children[1]
  const tabs = nodes(nav.children).filter(child => child && child.props && child.props.role === 'tab')
  assert.equal(tabs.length, 5)
  assert.deepEqual(tabs.map(tab => tab.children[0]), ['常用', '模型', '人格', '自动化', '外观'])
  assert.deepEqual(tabs.map(tab => tab.props['aria-selected']), ['true', 'false', 'false', 'false', 'false'])
  assert.equal(panel.props.role, 'tabpanel')
  assert.equal(panel.children[0].type, plugin.MagiCommonSettingsPage)
  nav.props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, currentTarget: { querySelector: () => ({ focus() {} }) } })
  assert.ok(plugin.testUpdates.includes('models'))
  for (const cleanup of cleanups) cleanup()
  assert.equal(sections[0].disposed, true)
})
test('Evidence view renders claims as data and does not create links for executable locators', () => {
  const plugin = load(), malicious = '<img src=x onerror=alert(1)>'
  const tree = plugin.EvidenceDetails({ packet: { packetId: 'P1', version: 1, sha256: 'hash', claims: [{ claimId: 'C1', statement: malicious, supportStatus: 'unverified', sourceIds: ['S1'], limitations: ['unknown'], citations: [{ sourceId: 'S1', quote: malicious }] }], sources: [{ sourceId: 'S1', title: malicious, locator: 'javascript:alert(1)' }] } })
  const types = []
  function walk(value) { if (!value || typeof value !== 'object') return; if (value.type) { types.push(value.type); assert.equal(value.props?.dangerouslySetInnerHTML, undefined) } for (const child of Object.values(value)) { if (Array.isArray(child)) child.forEach(walk); else if (child && typeof child === 'object') walk(child) } }
  walk(tree)
  assert.ok(types.includes('summary'))
  assert.ok(!types.includes('a'))
  assert.ok(JSON.stringify(tree).includes(malicious))
})
test('3.1 language resources share keys; new settings vocabulary has actual English and Japanese text', async () => {
  const dictionaries = await Promise.all(['zh-CN', 'en', 'ja'].map(async id => JSON.parse(await readFile(new URL('../locale/' + id + '.json', import.meta.url), 'utf8'))))
  assert.deepEqual(Object.keys(dictionaries[0]).sort(), Object.keys(dictionaries[1]).sort())
  assert.deepEqual(Object.keys(dictionaries[0]).sort(), Object.keys(dictionaries[2]).sort())
  assert.equal(dictionaries[1]['settings.title'], 'MAGI Settings')
  assert.equal(dictionaries[2]['settings.title'], 'MAGI 設定')
})

function nodes(tree) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  return [tree, ...nodes(tree.children)]
}
test('Model connection testing is explicit and labels stub results as offline', async () => {
  const calls = []
  const plugin = load({ fetch: async (url, options) => {
    calls.push({url, options})
    return {ok:true,json:async()=>({connected:true,mode:'stub',route:{provider:'stub',model:'stub'},latencyMs:0,tokens:null,cost:null})}
  } })
  const tree = plugin.UnitSettings({persona:{fileKey:'melchior',unit:'MELCHIOR-1',prompt:'saved prompt',sha256:'hash'},route:{mode:'default'},effective:{provider:'p',model:'m'},catalog:{providers:[]},writable:true,onSave:()=>{throw new Error('Must not save or call automatically')}})
  assert.equal(calls.length,0)
  const button=nodes(tree).find(n=>n.type==='button'&&n.children.includes('测试连接（调用模型）'))
  assert.ok(button)
  await button.props.onClick()
  assert.equal(calls.length,1)
  assert.equal(calls[0].url,'/magi/api/models')
  assert.deepEqual(JSON.parse(calls[0].options.body),{unit:'melchior'})
  assert.ok(plugin.testUpdates.some(value=>typeof value==='string'&&value.includes('离线 Stub')&&value.includes('未连接真实模型')))
})
test('Model connection testing shows host rejection without reporting success', async () => {
  const plugin=load({fetch:async()=>({ok:false,status:403,json:async()=>({error:'Host denied model connection test'})})})
  const tree=plugin.UnitSettings({persona:{fileKey:'casper',unit:'CASPER-3',prompt:'p',sha256:'hash'},route:{mode:'default'},effective:{},catalog:{providers:[]},writable:true,onSave:()=>{}})
  await nodes(tree).find(n=>n.type==='button'&&n.children.includes('测试连接（调用模型）')).props.onClick()
  assert.ok(plugin.testUpdates.some(value=>typeof value==='string'&&value.includes('连接测试失败')&&value.includes('Host denied')))
  assert.ok(!plugin.testUpdates.some(value=>typeof value==='string'&&value.includes('连接成功')))
})
