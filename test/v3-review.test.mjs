import test from 'node:test'
import assert from 'node:assert/strict'
import { profileFixture } from './v3-fixture.mjs'
import { ReviewService } from '../lib/review.js'
import { AuditStore } from '../lib/audit.js'
import { join } from 'node:path'
const proposal=n=>({title:'科研计划',goal:'进行低成本探索验证',candidate:['先做有界实验检查边界条件，再考虑扩大范围','提出独立数值对照并采用不同离散方法验证收敛','改用竞争机制和可重复反例检验，公开不确定结果'][n],profileId:'research'})
async function setup(t,counts){
 const f=await profileFixture(t),audit=await new AuditStore(join(f.dir,'v3')).init();let n=0
 const runner={async runVote(){const count=counts[Math.min(n,counts.length-1)];n++;if(count==='error')throw new Error('offline');return{key:'vote-'+n,coreStatus:'complete',verdict:count>=2?'APPROVE':'REJECT',opinions:[0,1,2].map(i=>({unit:String(i),stance:i<count?'approve':'reject',reason:'反对依据或支持理由',risks:['风险'],caveats:'要求独立对照',tokens:{totalTokens:50},...(count==='partial'&&i===0?{degraded:true}: {})}))}}}
 const review=await new ReviewService({dir:join(f.dir,'v3'),runner,profiles:f.profiles,policy:f.policy,audit}).init()
 const exec={agent:{id:'real-S',session:{id:'real-S',seq:1,eventAt:()=>({type:'turn/start'}),header:{cwd:'/actual'}}},signal:new AbortController().signal}
 return{...f,review,exec,calls:()=>n}
}
for(const count of [3,2])test(`Stage C: ${count}: ${3-count} 呈现用户且不授权执行`,async t=>{
 const f=await setup(t,[count]),r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.nextAction,'PRESENT_TO_USER');assert.match(r.policyDecision,/无执行权限/);if(count===2)assert.equal(r.dissent.length,1)
})
test('Stage C: explicit new candidates can be reviewed without automatic revision quotas',async t=>{
 const f=await setup(t,[0]);for(let i=0;i<4;i++){const r=await f.review.proposal({...proposal(i%3),candidate:'不同方案 '+i},f.exec);assert.equal(r.nextAction,'PRESENT_TO_USER');assert.equal(r.executionAuthorized,false)}assert.equal(f.calls(),4)
})
test('Stage C: 相同候选缓存、标点变化无实质复议；错误/超时不冒充全票否决',async t=>{
 const f=await setup(t,[0]);const first=await f.review.proposal(proposal(0),f.exec);const same=await f.review.proposal(proposal(0),f.exec);assert.equal(same.cached,true);assert.equal(first.vote_id,same.vote_id);assert.equal(f.calls(),1)
 const minor=await f.review.proposal({...proposal(0),candidate:proposal(0).candidate+'！'},f.exec);assert.equal(minor.nextAction,'PRESENT_TO_USER');assert.equal(f.calls(),2)
 for(const broken of ['partial','error']){const g=await setup(t,[broken]);assert.equal((await g.review.proposal(proposal(0),g.exec)).nextAction,'INCOMPLETE')}
})
test('Stage C: 真实用户回执不授权工具，隐私预检/预算/开关',async t=>{
 const f=await setup(t,[3]);const r=await f.review.proposal(proposal(0),f.exec)
 await f.review.feedback({revision:f.review.doc.state.revision,taskId:r.taskId,decision:'reject'});assert.equal(f.review.list()[0].userDecision,'USER_REJECTED')
 await assert.rejects(f.review.proposal({...proposal(1),evidence:'api_key=sk-ABCDEF1234567890SECRETVALUE'},f.exec),/凭据/)
 assert.equal(f.calls(),1)
 assert.equal((await f.review.proposal(proposal(0),f.exec)).cached,true)
 await assert.rejects(f.review.proposal(proposal(0),{sessionId:'forged'}),/真实会话/)
})
test('Stage C: legacy Token policy is ignored and explicit requests retain caller identity',async t=>{
 const f=await setup(t,[3]),p=f.policy.snapshot();delete p.revision;delete p.sha256;p.maxTokensPerTask=1
 await f.policy.save({revision:0,policy:p});const r=await f.review.proposal(proposal(0),f.exec);assert.equal(r.nextAction,'PRESENT_TO_USER');assert.equal(f.calls(),1);assert.equal(r.executionAuthorized,false)
})
test('Stage C FI: post-vote review storage failure retains advice and stops automatic progression',async t=>{
 const f=await setup(t,[3]),update=f.review.doc.update.bind(f.review.doc);let writes=0
 f.review.doc.update=(...args)=>{if(++writes===1)throw new Error('review disk offline');return update(...args)}
 const r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.votes.length,3);assert.equal(r.nextAction,'PRESENT_TO_USER');assert.equal(r.persistenceStatus,'unsaved');assert.equal(r.executionAuthorized,false);assert.equal(f.calls(),1)
})
test('Stage C FI: post-vote audit failure retains advice without granting execution permission',async t=>{
 const f=await setup(t,[3]);f.review.audit.record=async()=>{throw new Error('audit unavailable')}
 const r=await f.review.proposal(proposal(0),f.exec)
 assert.equal(r.votes.length,3);assert.equal(r.nextAction,'PRESENT_TO_USER');assert.equal(r.persistenceStatus,'unsaved');assert.equal(r.executionAuthorized,false);assert.equal(f.calls(),1)
})
