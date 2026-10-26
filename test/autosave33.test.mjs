/** Exercise the real autosave hook with React's ref/effect lifecycle, without a DOM. */
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('        function magiClone'), source.indexOf('        function settingsStatusLabel'))
const tick = () => new Promise(resolve => setImmediate(resolve))
function harness() {
  const slots = [], effects = []; let cursor = 0
  const changed = (a,b) => !a || a.length !== b.length || a.some((v,i) => !Object.is(v,b[i]))
  const React = {
    useRef(value) { const i=cursor++; return slots[i] ||= {current:value} },
    useState(value) { const i=cursor++; if (!(i in slots)) slots[i]=typeof value==='function'?value():value; return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next}] },
    useMemo(build,deps) { const i=cursor++; if (!slots[i] || changed(slots[i].deps,deps)) slots[i]={deps,value:build()}; return slots[i].value },
    useCallback(fn,deps) { return this.useMemo(()=>fn,deps) },
    useEffect(effect,deps) { const i=cursor++; if (!slots[i] || changed(slots[i].deps,deps)) effects.push(()=>{slots[i]?.cleanup?.();slots[i]={deps,cleanup:effect()}}) },
  }
  const listeners = new Map()
  const target = {addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),visibilityState:'visible'}
  const context={...Object.fromEntries(Object.entries(React).map(([k,v])=>[k,v.bind(React)])), structuredClone, setTimeout, clearTimeout, t:k=>k, document:target, window:target}
  vm.createContext(context)
  vm.runInContext(helpers+'\nglobalThis.hooks={useAutoSave,useRevisionQueue,waitForSettingsSaves}',context)
  return {
    render(fn) {cursor=0;const result=fn(context.hooks);while(effects.length)effects.shift()();return result},
    unmount() { for (const slot of slots) slot?.cleanup?.() },
    pagehide() {listeners.get('pagehide')?.({type:'pagehide'})},
    unload() {let prevented=false;listeners.get('beforeunload')?.({preventDefault(){prevented=true}});return prevented},
  }
}
test('autosave: close during an in-flight save flushes the final edit with keepalive', async () => {
  const app=harness(), calls=[]; let release
  const save=async(value,opts)=>{calls.push({value,opts});if(calls.length===1)await new Promise(r=>release=r)}
  const render=value=>app.render(h=>h.useAutoSave(value,save,{delay:10000}))
  render('initial'); let auto=render('first'); const first=auto.flush()
  auto=render('last edit'); app.unmount(); release(); await first; await tick()
  assert.deepEqual(calls.map(c=>c.value),['first','last edit'])
  assert.equal(calls[1].opts.keepalive,true)
})
test('autosave: pagehide flushes even before visibility changes', async () => {
  const app=harness(), calls=[]; const save=async(v,opts)=>calls.push({v,opts})
  app.render(h=>h.useAutoSave('initial',save,{delay:10000}))
  app.render(h=>h.useAutoSave('draft',save,{delay:10000}));app.pagehide();await tick();app.unmount()
  assert.equal(calls.length,1);assert.equal(calls[0].v,'draft');assert.equal(calls[0].opts.keepalive,true)
})
test('autosave: request failure is visible and revision conflict blocks blind retries', async () => {
  const app=harness(), states=[];let count=0,status=500
  const save=async()=>{count++;throw Object.assign(new Error('write failed'),{status})}
  const render=v=>app.render(h=>h.useAutoSave(v,save,{delay:10000,onState:s=>states.push(s.status)}))
  render('initial');let auto=render('draft');await auto.flush();assert.equal(states.at(-1),'error')
  status=409;await auto.flush();assert.equal(states.at(-1),'conflict');await auto.flush();assert.equal(count,2)
  auto.resync('latest server value');auto=render('new draft');status=500;await auto.flush();assert.equal(count,3);app.unmount();await tick()
})
test('settings queue: rapid writes serialize revisions; section reads wait for completed writes', async () => {
  const app=harness();let revision=7,release;const calls=[]
  const queue=app.render(h=>h.useRevisionQueue(revision))
  assert.equal(app.render(h=>h.useRevisionQueue(revision)),queue,'queue identity stays stable')
  const first=queue.enqueue(async r=>{calls.push(r);await new Promise(resolve=>release=resolve);assert.equal(r,revision);return {revision:++revision}})
  const second=queue.enqueue(async r=>{calls.push(r);assert.equal(r,revision);return {revision:++revision}})
  let read=false;const barrier=app.render(h=>h.waitForSettingsSaves()).then(()=>{read=true})
  await tick();assert.equal(read,false);release();await Promise.all([first,second,barrier]);assert.deepEqual(calls,[7,8]);assert.equal(revision,9)
})

test('autosave: closing a dirty browser tab requests confirmation, a saved tab does not', async () => {
  const app=harness(),save=async()=>{};
  const render=v=>app.render(h=>h.useAutoSave(v,save,{delay:10000}));
  render('initial');assert.equal(app.unload(),false);
  const auto=render('draft');assert.equal(app.unload(),true);await tick();await auto.flush();assert.equal(app.unload(),false);app.unmount();
})
