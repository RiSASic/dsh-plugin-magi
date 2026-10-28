import test from 'node:test'
import assert from 'node:assert/strict'
import { profileFixture } from './v3-fixture.mjs'
import { ReviewService } from '../lib/review.js'
import { AuditStore } from '../lib/audit.js'
import { join } from 'node:path'
const proposal=n=>({title:'科研计划',goal:'进行低成本探索验证',candidate:['先做有界实验检查边界条件，再考虑扩大范围','提出独立数值对照并采用不同离散方法验证收敛','改用竞争机制和可重复反例检验，公开不确定结果'][n],profileId:'research'})
async function setup(t,counts){
 const f=await profileFixture(t),audit=await new AuditStore(join(f.dir,'v3')).init();let n=0
 const runner={async runVote(){const count=counts[Math.min(n,counts.length-1)];n++;if(count==='error')throw new Error('offline');return{key:'vote-'+n,verdict:count>=2?'APPROVE':'REJECT',opinions:[0,1,2].map(i=>({unit:String(i),stance:i<count?'approve':'reject',reason:'反对依据或支持理由',risks:['风险'],caveats:'要求独立对照',tokens:{totalTokens:50},...(count==='partial'&&i===0?{degraded:true}: {})}))}}}
 const review=await new ReviewService({dir:join(f.dir,'v3'),runner,profiles:f.profiles,policy:f.policy,audit}).init()
 const exec={agent:{id:'real-S',session:{id:'real-S',seq:1,eventAt:()=>({type:'turn/start'}),header:{cwd:'/actual'}}},signal:new AbortController().signal}
 return{...f,review,exec,calls:()=>n}
}
for(const count of [3,2])test(`Stage C: ${count}: ${3-count} 呈现用户且不授权执行`,async t=>{
 const f=await setup(t,[count]),r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.nextAction,'PRESENT_TO_USER');assert.match(r.policyDecision,/无执行权限/);if(count===2)assert.equal(r.dissent.length,1)
})
test('Stage C: 1:2 最多修订一次，0:3 最多两次，任务身份不可伪造绕过',async t=>{
 for(const [count,limit]of [[1,1],[0,2]]){const f=await setup(t,[count]);for(let i=0;i<=limit;i++){const r=await f.review.proposal({...proposal(i),taskId:'fake-'+i},f.exec);assert.equal(r.nextAction,i<limit?'REWORK':'PRESENT_TO_USER')};const stopped=await f.review.proposal({...proposal(0),candidate:'企图第四次复议的新候选'},f.exec);assert.equal(stopped.nextAction,'PRESENT_TO_USER');assert.equal(f.calls(),limit+1)}
})
test('Stage C: 相同候选缓存、标点变化无实质复议；错误/超时不冒充全票否决',async t=>{
 const f=await setup(t,[0]);const first=await f.review.proposal(proposal(0),f.exec);const same=await f.review.proposal(proposal(0),f.exec);assert.equal(same.cached,true);assert.equal(first.vote_id,same.vote_id);assert.equal(f.calls(),1)
 const minor=await f.review.proposal({...proposal(0),candidate:proposal(0).candidate+'！'},f.exec);assert.equal(minor.nextAction,'PRESENT_TO_USER');assert.equal(f.calls(),1)
 for(const broken of ['partial','error']){const g=await setup(t,[broken]);assert.equal((await g.review.proposal(proposal(0),g.exec)).nextAction,'INCOMPLETE')}
})
test('Stage C: 真实用户回执不授权工具，隐私预检/预算/开关',async t=>{
 const f=await setup(t,[3]);const r=await f.review.proposal(proposal(0),f.exec)
 await f.review.feedback({revision:f.review.doc.state.revision,taskId:r.taskId,decision:'reject'});assert.equal(f.review.list()[0].userDecision,'USER_REJECTED')
 await assert.rejects(f.review.proposal({...proposal(1),evidence:'api_key=sk-ABCDEF1234567890SECRETVALUE'},f.exec),/凭据/)
 assert.equal(f.calls(),1)
 assert.equal((await f.review.proposal(proposal(0),f.exec,{automatic:true})).nextAction,'DISABLED')
 await assert.rejects(f.review.proposal(proposal(0),{sessionId:'forged'}),/真实会话/)
})
test('Stage C: 单任务时间/token 预算停止复议，不产生额外调用或执行许可',async t=>{
 const f=await setup(t,[0]),p={...f.policy.snapshot()};delete p.revision;delete p.sha256;p.timeoutMs=1000
 await f.policy.save({revision:0,policy:p});assert.equal((await f.review.proposal(proposal(0),f.exec)).nextAction,'REWORK')
 await new Promise(r=>setTimeout(r,1050))
 const expired=await f.review.proposal(proposal(1),f.exec);assert.equal(expired.nextAction,'PRESENT_TO_USER');assert.equal(f.calls(),1)
 const g=await setup(t,[3]),limited={...g.policy.snapshot()};delete limited.revision;delete limited.sha256;limited.maxTokensPerTask=300
 await g.policy.save({revision:0,policy:limited});const r=await g.review.proposal(proposal(0),g.exec);assert.equal(r.nextAction,'INCOMPLETE');assert.equal(r.executionAuthorized,false);assert.equal(g.calls(),0)
})
test('Stage C FI: post-vote review storage failure retains advice and stops automatic progression',async t=>{
 const f=await setup(t,[3]),update=f.review.doc.update.bind(f.review.doc);let writes=0
 f.review.doc.update=(...args)=>{if(++writes===2)throw new Error('review disk offline');return update(...args)}
 const r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.votes.length,3);assert.equal(r.nextAction,'INCOMPLETE');assert.equal(r.persistenceStatus,'unsaved');assert.equal(r.executionAuthorized,false);assert.equal(f.calls(),1)
})
test('Stage C FI: post-vote audit failure retains advice without granting execution permission',async t=>{
 const f=await setup(t,[3]);f.review.audit.record=async()=>{throw new Error('audit unavailable')}
 const r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.votes.length,3);assert.equal(r.nextAction,'INCOMPLETE');assert.equal(r.executionAuthorized,false);assert.equal(f.calls(),1)
})
