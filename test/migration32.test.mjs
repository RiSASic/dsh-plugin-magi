import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Settings32,DEFAULT32} from '../lib/settings32.js'
import {SettingsStore} from '../lib/settings-store.js'
import {normalizeConfig} from '../lib/config.js'
import {createApi} from '../lib/api.js'
import {createServer} from 'node:http'
test('32 migration: independent defaults and separate file preserve legacy routes/personas across restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'migration32-'));t.after(()=>rm(dir,{recursive:true,force:true}));const config=normalizeConfig({}).config,legacy=await new SettingsStore({dir,config,ctx:{}}).init();await legacy.save({unit:'casper',prompt:'existing custom personality',revision:0});const before=await readFile(legacy.path)
 const prefs=await new Settings32(dir).init();assert.equal(prefs.snapshot().settings.deliberation.defaultProtocol,'independent');assert.equal(prefs.snapshot().settings.codeReview.enabled,false);const settings=structuredClone(DEFAULT32);settings.deliberation.sceneProtocols.code='selective_critique';await prefs.save({revision:0,settings});await assert.rejects(prefs.save({revision:0,settings}),e=>e.status===409);assert.deepEqual((await new Settings32(dir).init()).snapshot(),prefs.snapshot());assert.deepEqual(await readFile(legacy.path),before)
 const restored=await new SettingsStore({dir,config,ctx:{}}).init();assert.equal((await restored.inputs(config)).units[2].prompt,'existing custom personality')
 const bad=structuredClone(settings);bad.codeReview.checks=[{id:'bad',role:'targeted',command:'node --test --import unsafe.js'}];await assert.rejects(prefs.save({revision:1,settings:bad}),/明确node/)
})
test('32 HTTP: authenticated owner, native write capability, CSRF and stale revision are enforced',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'http32-'));t.after(()=>rm(dir,{recursive:true,force:true}));const preferences32=await new Settings32(dir).init(),ctx={settings:{writable:true}},api=createApi({ctx,preferences32,authorize:req=>req.headers.authorization==='synthetic-owner'?undefined:401})
 const server=createServer((req,res)=>api.settings32(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port,body={revision:0,settings:structuredClone(DEFAULT32)}
 const write=(headers={})=>fetch(base,{method:'PUT',headers:{authorization:'synthetic-owner',origin:base,'content-type':'application/json',...headers},body:JSON.stringify(body)})
 assert.equal((await fetch(base)).status,401);assert.equal((await write({origin:'https://invalid.example'})).status,403);ctx.settings.writable=false;assert.equal((await write()).status,403);ctx.settings.writable=true;assert.equal((await write()).status,200);assert.equal((await write()).status,409)
})
