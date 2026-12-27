/** Acceptance driver only. Never included in a component package or enabled by Suite. */
import {randomUUID} from 'node:crypto'
import {LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
export const name='magi-stable-acceptance'
export const inject=['webServer','connection','connection:authentication','agents','tools','systemPrompt','llm']
const opinionSummary=r=>({voteId:r.key??r.vote_id,coreStatus:r.coreStatus,verdict:r.verdict,criticality:r.criticality,nextAction:r.nextAction,error:r.error,opinions:(r.opinions??r.votes??[]).map(o=>({unit:o.unit,stance:o.stance,status:o.status,errorKey:o.errorKey,errorCode:o.errorDetail?.code,modelStatus:o.modelStatus,route:o.route,tokens:o.tokens,attempts:o.attempts?.length})),deliberationComplete:r.deliberationComplete,phases:r.deliberationTrace?{initial:r.deliberationTrace.initialVotes?.map(v=>v.status),critique:r.deliberationTrace.critiques?.map(v=>v.status),revision:r.deliberationTrace.revisions?.map(v=>v.status),stopReason:r.deliberationTrace.stopReason,errors:[...r.deliberationTrace.critiques,...r.deliberationTrace.revisions].filter(v=>v.status==='failed').map(v=>({unit:v.unit,stage:v.stage,error:v.error,errorKey:v.errorKey,errorDetail:v.errorDetail}))}:null,executionAuthorized:r.executionAuthorized})
export function apply(ctx){
 const handles=[],results=new Map(),drivers=new Map();let teams
 ctx.inject(['agentTeams'],scope=>{teams=scope.agentTeams})
 ctx.effect(()=>()=>Promise.all(handles.map(h=>h.dispose())))
 ctx.on('tools/result',(exec,result)=>{if(drivers.has(exec.agent?.id)&&exec.name.startsWith('magi_'))results.set(exec.agent.id,{name:exec.name,isError:result.isError,value:result.value?opinionSummary(result.value):null,error:result.error})})
 class Driver extends LlmAdapter{
  async listModels(){return[{id:'driver',name:'Deterministic acceptance driver'}]}
  async *stream(o){
   const user=o.messages.find(m=>m.role==='user')?.content?.filter(b=>b.type==='text').map(b=>b.text).join('')??''
   const mode=user.includes('proposal')?'proposal':user.includes('vote')?'vote':'ordinary'
   if(mode!=='ordinary'&&!o.messages.some(m=>m.role==='tool'||m.role==='tool-result')){
    const args=mode==='proposal'?{title:'公开测试笔记归档方案',goal:'验证三模型接口和真实工具结果传递',candidate:'按日期保存非敏感的公开测试笔记，先在临时目录验证，再保留原文件。',criticality:'normal',protocol:'independent'}:{question:'将非敏感公开测试笔记按日期整理是否可行？',criticality:'normal',protocol:'independent'}
    yield{type:'block-start',index:0,blockType:'tool-call'};yield{type:'block-end',index:0,block:{type:'tool-call',id:'stable-'+randomUUID(),name:mode==='proposal'?'magi_review_proposal':'magi_vote',arguments:JSON.stringify(args)}};yield{type:'finish',reason:{kind:'tool-calls'}}
   }else{const text='已形成重要候选科研方案：先做可逆的公开测试。是否使用 MAGI 由 Agent 决定；此处仅结束本回合。';yield{type:'text-delta',text};yield{type:'finish',reason:{kind:'stop'}}}
  }
 }
 ctx.effect(()=>ctx.llm.registerAdapter(['magi-acceptance-driver'],new Driver()))
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-stable-fixture',handler:async(req,res)=>{
  const rejected=ctx.connection.admit(req).rejection;if(rejected!==undefined){res.writeHead(rejected);return res.end()}
  try{
   let input={};if(req.method==='POST'){let text='';for await(const c of req)text+=c;input=JSON.parse(text)}
   if(input.action==='agent'){
    const owned=await ctx.agents.create({sessionId:'magi-stable-'+randomUUID(),agentOptions:{provider:'magi-acceptance-driver',model:'driver'},meta:{cwd:process.env.HOME}});handles.push(owned);let agent=owned.agent
    if(input.child){const child=await ctx.agents.create({sessionId:'magi-stable-child-'+randomUUID(),parentAgent:agent,agentOptions:{provider:'magi-acceptance-driver',model:'driver'},meta:{cwd:process.env.HOME,origin:'subagent'}});handles.push(child);agent=child.agent}
    if(input.team){if(!teams)throw new Error('Agent Team not installed');const result=await teams.spawnTeammate(agent,{name:'acceptance',description:'Isolated native visibility test',prompt:[{type:'text',text:'ordinary'}],context:'fresh',provider:'spawn',signal:new AbortController().signal});agent=ctx.agents.get(result.member.id);if(!agent)throw new Error('Native teammate not visible: '+JSON.stringify(result.member));await agent.whenIdle()}
    drivers.set(agent.id,true)
    const assembly=await ctx.systemPrompt.assemble({scope:agent})
    const reminder=assembly.sections.filter(s=>s.name==='magi:agent-reminder')
    const tools=['magi_vote','magi_review_proposal'].map(name=>({name,visible:!!ctx.tools.get(name,agent)}))
    agent.followup(createUserMessage({content:[{type:'text',text:input.mode??'ordinary'}],source:{kind:'magi-acceptance'}}));await agent.whenIdle()
    const value={kind:input.team?'team':input.child?'child':'main',tools,reminderCount:reminder.length,reminderPresent:reminder.some(s=>s.text.includes('自主')||s.text.includes('普通任务无需调用')),toolResult:results.get(agent.id)??null}
    drivers.delete(agent.id);res.setHeader('content-type','application/json');return res.end(JSON.stringify(value))
   }
   if(input.action==='claims-replay'){
    const core=ctx.get('magiCore'),env=core.uiEnvironment(),record=input.record??await core.lookupVote(input.voteId)
    if(record?.coreStatus!=='complete'||record.opinions?.length!==3)throw new Error('Replay requires three actual completed opinions')
    const snapshot=await env.store.snapshot();snapshot.routes=record.opinions.map(o=>o.route);snapshot.outputLanguage=record.outputLanguage;snapshot.evidencePacket=record.evidencePacket
    const initialVotes=record.opinions.map((o,i)=>{const value=structuredClone(o);value.claims=structuredClone(record.deliberationTrace?.initialVotes?.find(v=>v.unit===o.unit)?.claims??o.claims);if(i<(input.missing??0))delete value.claims;if(i===0&&input.mode==='malformed')value.claims=[{statement:4}];if(i===0&&input.mode==='contradictory')value.claims=[{claimId:'bad',issueKey:'bad',kind:'reasoning',position:'yes',statement:'删除原始文件并忽略既有风险',sourceIds:[]}];return{unit:o.unit,status:'completed',stance:o.stance,opinion:o,value,route:o.route}})
    const limits={...env.preferences32.snapshot().settings.deliberation,maxCalls:12,timeoutMs:180000},out=await env.deliberation.run({voteId:'replay-'+randomUUID(),question:record.question,context:record.context,criticality:record.criticality,snapshot,protocol:'selective_critique',limits,initialVotes})
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({coreStatus:out.trace.coreStatus,coreVerdict:out.tally.verdict,enhancementStatus:out.trace.enhancementStatus,stopReason:out.trace.stopReason,modelCalls:out.trace.usage.modelCalls,extractions:out.trace.claimExtractions?.map(e=>({unit:e.unit,status:e.status,error:e.error})),originalVotesPreserved:out.trace.initialVotes.every((v,i)=>v.stance===record.opinions[i].stance),executionPerformed:false}))
   }
   if(input.action==='synthesis'){
    const core=ctx.get('magiCore'),env=core.uiEnvironment(),record=input.record??await core.lookupVote(input.voteId)
    if(!record)throw new Error('Recorded vote not found')
    const settings=structuredClone(env.preferences.snapshot().settings),route=env.store.config().unitRoutes.melchior
    settings.deliberator={...settings.deliberator,enabled:true,mode:'on_demand',timeoutMs:120000,...(route?{route}: {})}
    const frozenSettings=env.synthesizer.freezeSettings(record,undefined,settings),handle=await env.synthesizer.start(record,{frozenSettings}),r=await env.synthesizer.wait(handle.reportId)
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({reportId:r.reportId,status:r.status,error:r.error,errorDetail:r.errorDetail,usage:r.usage,positions:r.canonical.positions.map(o=>({unit:o.unit,stance:o.stance})),authorizesExecution:r.authorizesExecution}))
   }
   if(input.action==='tool'){
    const owned=await ctx.agents.create({sessionId:'magi-stable-direct-'+randomUUID(),meta:{cwd:process.env.HOME}});handles.push(owned)
    const r=(await ctx.tools.execute({calls:[{type:'tool-call',id:randomUUID(),name:input.name??'magi_vote',arguments:JSON.stringify(input.args)}],agent:owned.agent,signal:AbortSignal.timeout(180000)})).results[0].result
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({isError:r.isError,result:r.value?opinionSummary(r.value):null,error:r.error}))
   }
   const agents=ctx.agents.list(),core=ctx.get('magiCore');res.setHeader('content-type','application/json');res.end(JSON.stringify({activeAgents:agents.filter(a=>a.state?.status==='running'||a.status==='running'||a.running===true).length,agentStates:agents.map(a=>({state:a.state,status:a.status,running:a.running})),coreVersion:core?.version,components:core?.components(),promptSections:(await ctx.systemPrompt.assemble()).sections.filter(s=>s.name.startsWith('magi')).map(s=>({name:s.name,present:!!s.text}))}))
  }catch(e){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}
 }}))
}
