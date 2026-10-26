import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { profileFixture } from './v3-fixture.mjs'
import { finishV3 } from '../lib/v3.js'
import { AuditStore } from '../lib/audit.js'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
test('MAGI3 HTTP: 认证、CSRF、策略权限、导入路径/并发 revision、只读 Agent 工具',async t=>{
 const f=await profileFixture(t),ctx=new Context();ctx.provide('settings',{writable:true});ctx.provide('systemPrompt',{tools(){},section(){}});new ToolRuntime(ctx)
 const audit=await new AuditStore(join(f.dir,'v3')).init()
 const v3=await finishV3({ctx,store:f.store,runner:f.runner,dir:join(f.dir,'v3'),profiles:f.profiles,policy:f.policy,audit,authorize:req=>req.headers.authorization==='operator-test'?undefined:401});t.after(()=>v3.gateway.dispose())
 const server=createServer(v3.handle);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
 const base='http://127.0.0.1:'+server.address().port
 const call=(resource,body,headers={})=>fetch(base+'/magi/api/v3?resource='+resource,{method:body?'POST':'GET',headers:{authorization:'operator-test',origin:base,'content-type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})})
 assert.equal((await call('profiles',null,{authorization:''})).status,401)
 assert.equal((await call('profiles',{action:'select',id:'research',revision:0},{origin:'https://evil.example'})).status,403)
 assert.equal((await call('profiles',{action:'copy',id:'../evil',sourceId:'research',revision:0})).status,400)
 assert.equal((await call('profiles',{action:'select',id:'research',revision:0})).status,200)
 assert.equal((await call('profiles',{action:'select',id:'general',revision:0})).status,409)
 assert.equal((await call('profiles',{action:'matching',autoMatch:true,compatibilityMode:false})).status,400)
 const p={...f.policy.snapshot()};delete p.revision;delete p.sha256
 assert.equal((await call('policy',{revision:0,policy:{...p,toolGate:'false'}})).status,400)
 assert.equal((await call('policy',{revision:0,policy:p})).status,200)
 const profiles=await(await call('profiles')).json();assert.equal(Object.keys(profiles.profiles).length,5)
 assert.ok(ctx.tools.get('magi_review_proposal'));assert.ok(ctx.tools.get('magi_policy_status'))
 for(const def of ctx.tools.schemas())assert.ok(!/policy_(set|write)|profiles_(save|write)/.test(def.name))
 assert.equal((await call('decision',{id:'forged',actionHash:'x',nonce:'x',sessionId:'other',policyVersion:0,decision:'approve'})).status,400)
 assert.equal((await call('preview&id=research')).status,200)
})
