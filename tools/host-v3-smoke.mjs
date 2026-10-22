/** Limited real/stub proposal test. Use an isolated profile; live requires --allow-live. */
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const args=process.argv.slice(2),base='http://127.0.0.1:18880'
const log=await readFile(args.find(a=>a.endsWith('.log'))??'/tmp/magi3-validation/host.log','utf8'),url=log.match(/http:\/\/127.0.0.1:18880\/\?token=[^\s]+/)?.[0]
if(!url)throw new Error('Host not ready')
const login=await fetch(url,{redirect:'manual'}),cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
const request=async(resource,body)=>{const r=await fetch(base+resource,{method:body?'POST':'GET',headers:{cookie,origin:base,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw new Error(r.status+' '+JSON.stringify(d));return d}
const config=await request('/magi/api/config'),policy=await request('/magi/api/v3?resource=policy')
if(config.config.llmMode==='live'&&!args.includes('--allow-live'))throw new Error('Live requires --allow-live')
assert.equal(policy.policy.integrationEnabled,false);assert.equal(policy.policy.autoExecutePreapproved,false)
const started=Date.now()
const review=await request('/magi/api/v3?resource=proposal',{profileId:'research',title:'低成本数值对照实验',goal:'区分有界数值验证的价值与理论已证明的主张',candidate:'在独立临时目录中，用100个合成采样点检查线性插值误差是否符合预期；最多一分钟，不含个人数据、不外发、不改生产文件。只评估是否值得做这个可撤回测试，不执行。',reversibility:'临时合成数据可丢弃，用户尚未批准执行',evidence:'仅为待验证提案，不声称已有实验结果'})
const record=review.vote_id?await request('/magi/api/result?id='+encodeURIComponent(review.vote_id)):null
const report={mode:config.config.llmMode,at:new Date().toISOString(),elapsedMs:Date.now()-started,voteId:review.vote_id,profile:review.profile,nextAction:review.nextAction,verdict:review.verdict,policyDecision:review.policyDecision,integrationEnabled:policy.policy.integrationEnabled,autoExecutePreapproved:policy.policy.autoExecutePreapproved,opinions:review.votes.map(o=>({unit:o.unit,provider:o.provider,model:o.model,route:o.route,attempts:o.attempts,stance:o.stance,degraded:o.degraded??false,error:o.error,tokens:o.tokens,personaSha256:o.personaSha256})),personaSources:record?.personaSources,historyVerified:!!record,executionPerformed:false,cost:null}
await writeFile('docs/evidence/v3/host-'+config.config.llmMode+'-proposal.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
if(review.nextAction==='INCOMPLETE')process.exitCode=1
