import test from 'node:test'
import assert from 'node:assert/strict'
import {readModelOutput} from '../lib/model-output.js'
import {callUnit} from '../lib/llm-bridge.js'
import {modelJson} from '../lib/model-json.js'
import {privacyCheck} from '../lib/policy.js'
import {PERSONAS} from '../lib/personas.js'
import {normalizeConfig} from '../lib/config.js'
import {ModelCompatibility} from '../lib/model-compatibility.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const vote={stance:'reject',confidence:.8,reason:'公开测试依据',key_factors:[],risks:[],caveats:''}
const config=normalizeConfig({provider:'synthetic',model:'protocol',maxTokens:1024}).config
const input=ctx=>({ctx,config,persona:PERSONAS[0],request:{question:'公开测试',criticality:'normal'}})
const ctxFor=events=>({llm:{async *stream(){yield* events}}})
for(const [kind,status,code] of [['content_filter','content_filtered','CONTENT_FILTERED'],['max-tokens','max_tokens','MAX_TOKENS'],['aborted','cancelled','CANCELLED'],['unknown-terminal','provider_error','STREAM_ERROR']]){
 test('A: termination before JSON '+kind,async()=>{
  const ctx=ctxFor([{type:'text-delta',text:JSON.stringify(vote)},{type:'usage',usage:{totalTokens:18}},{type:'finish',reason:{kind}},{type:'finish',reason:{kind:'stop'}}])
  await assert.rejects(callUnit({...input(ctx),maxAttempts:1}),e=>{assert.equal(e.code,code);assert.equal(e.modelStatus,status);assert.equal(e.diagnostics.finishes.length,2);assert.equal(e.tokens.totalTokens,18);assert.ok(!e.message.includes('JSON'));return true})
  await assert.rejects(modelJson({ctx,route:{provider:'synthetic',model:'protocol'},prompt:'contract',data:{question:'公开测试'}}),e=>e.code===code)
 })
}
test('A: error code filtered, timeout and unsupported are distinct; no error prose leak',async()=>{
 for(const [code,status]of [['PI_AI_ERROR','content_filtered'],['CONTENT_FILTER','content_filtered'],['TIMEOUT','timeout'],['UNSUPPORTED_OPTION','unsupported_capability'],['ECONNRESET','provider_error']]){
  const ctx=ctxFor([{type:'finish',reason:{kind:'error',failure:{code,message:code==='PI_AI_ERROR'?'Provider finish_reason: content_filter':'Bearer synthetic-CREDENTIAL-123456',requestId:'request-1'}}}])
  await assert.rejects(callUnit(input(ctx)),e=>{assert.equal(e.modelStatus,status);assert.ok(!JSON.stringify(e).includes('CREDENTIAL'));return true})
 }
})
test('A: missing terminal event rejects even a complete JSON object',async()=>{await assert.rejects(callUnit(input(ctxFor([{type:'text-delta',text:JSON.stringify(vote)}]))),e=>e.code==='STREAM_ERROR')})
test('A: indexed text blocks, reasoning, usage snapshots and correlation',async()=>{
 const events=[{type:'reasoning-delta',text:'DO-NOT-LOG'},{type:'block-end',index:0,block:{type:'text',text:JSON.stringify(vote)}},{type:'usage',usage:{totalTokens:22}},{type:'usage',usage:{totalTokens:22}},{type:'finish',reason:{kind:'stop'}}]
 const r=await readModelOutput({ctx:ctxFor(events),options:{provider:'synthetic',model:'protocol'},requestId:'logical-1',attemptId:'attempt-1'})
 assert.equal(JSON.parse(r.raw).stance,'reject');assert.equal(r.tokens.totalTokens,22);assert.equal(r.diagnostics.requestId,'logical-1');assert.ok(!JSON.stringify(r).includes('DO-NOT-LOG'))
})
test('A: one format repair retains original reject, reversed repair is invalid',async()=>{
 for(const reversed of [false,true]){let calls=0
 const ctx={llm:{async *stream(o){calls++;assert.equal(o.response_format,undefined);yield{type:'text-delta',text:calls===1?'{"stance":"reject","reason":"公开测试依据",':JSON.stringify({...vote,stance:reversed?'approve':'reject'})};yield{type:'finish',reason:{kind:'stop'}}}}}
 if(reversed)await assert.rejects(callUnit(input(ctx)),e=>e.code==='INVALID_JSON');else assert.equal((await callUnit(input(ctx))).opinion.stance,'reject')
 assert.equal(calls,2)
 }
})
test('A: privacy ordinary first-round input blocks before any model call; code/science accepted',async()=>{
 let calls=0;const ctx={llm:{stream(){calls++;throw new Error('must not call')}}}
 await assert.rejects(callUnit({...input(ctx),request:{question:'api_key=sk-SYNTHETIC1234567890'}}),e=>e.code==='PRIVACY_REJECTED');assert.equal(calls,0)
 for(const text of ['const api_key = process.env.API_KEY','password = "<placeholder>"','const seed=13912345678; lambda=632.8e-9; secret = null'])assert.doesNotThrow(()=>privacyCheck(text))
 assert.throws(()=>privacyCheck('Contact 13912345678'),/联系方式/)
})
test('A: explicit compatibility probe is one call and stale state is reported',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'magi34-compat-'));t.after(()=>rm(dir,{recursive:true,force:true}));let calls=0
 const ctx={llm:{async *stream(){calls++;yield{type:'text-delta',text:JSON.stringify(vote)};yield{type:'finish',reason:{kind:'stop'}}}}}
 const route={provider:'synthetic',model:'protocol',source:'config'},store={config:()=>config,snapshot:async()=>({config,fallback:{},inputs:{units:PERSONAS.map(p=>({...p,source:'fixture'})),contract:{prompt:'JSON contract'}}})}
 const service=await new ModelCompatibility({dir,ctx,store}).init();assert.equal(service.describe(route).status,'untested')
 const r=await service.test('melchior');assert.equal(calls,1);assert.equal(r.protocolPassed,true);assert.equal(r.tokens,null);assert.ok(r.adapterVersions['dsh-llm']);store.state={revision:2};assert.equal(service.describe(r.route).stale,true);delete store.state;service.invalidate();assert.equal(service.describe(r.route).stale,true)
})
test('A: MiMo incident shape: 578 reasoning, 173 text, two finishes is one filtered attempt',async()=>{
 let calls=0
 const ctx={llm:{async *stream(){calls++;for(let i=0;i<578;i++)yield{type:'reasoning-delta',index:0,text:'hidden'};for(let i=0;i<173;i++)yield{type:'text-delta',index:1,text:i===0?'x'.repeat(60):''};yield{type:'finish',reason:{kind:'error',failure:{code:'PI_AI_ERROR',message:'Provider finish_reason: content_filter'}}};yield{type:'finish',reason:{kind:'stop'}}}}}
 await assert.rejects(callUnit(input(ctx)),e=>{assert.equal(e.code,'CONTENT_FILTERED');assert.equal(e.diagnostics.chunkKinds['reasoning-delta'],578);assert.equal(e.diagnostics.chunkKinds['text-delta'],173);assert.equal(e.diagnostics.chunkKinds.finish,2);assert.equal(e.diagnostics.textChars,60);assert.ok(!JSON.stringify(e).includes('hidden'));assert.ok(!e.message.includes('JSON'));return true})
 assert.equal(calls,1)
})
test('A: partial usage across retries stays unknown, with known per-attempt diagnostics retained',async()=>{
 for(const firstKnown of [true,false]){
  let calls=0;const ctx={llm:{async *stream(){const first=calls++===0;if(first===firstKnown)yield{type:'usage',usage:{totalTokens:19}};yield{type:'text-delta',text:JSON.stringify(vote)};yield{type:'finish',reason:{kind:first?'max-tokens':'stop'}}}}}
  const result=await callUnit(input(ctx));assert.equal(result.opinion.stance,'reject');assert.equal(result.tokens,null);assert.equal(calls,2)
  calls=0;const enhanced=await modelJson({ctx,route:{provider:'synthetic',model:'protocol'},prompt:'contract',data:{question:'公开测试'},onRetry:()=>{}});assert.equal(enhanced.value.stance,'reject');assert.equal(enhanced.tokens,null);assert.equal(enhanced.modelCalls,2)
 }
})
