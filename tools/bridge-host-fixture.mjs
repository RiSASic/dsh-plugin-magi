/** Synthetic Agent driver in a real isolated DSH. Never shipped. */
import {LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
export const name='magi-bridge-driver-fixture'
export const inject=['llm','tools','agents','webServer','connection','connection:authentication','permissionPresets','agentTeams']
const candidate='候选方案：先审查当前接口，保留核心表决和历史数据，增加模型结束原因适配层，再用隔离宿主验证回滚；最后再按稳定边界拆分组件。每步都有验收，失败时保留原票并停止执行。'
function* textStream(text){yield{type:'block-start',index:0,blockType:'text'};yield{type:'text-delta',index:0,text};yield{type:'block-end',index:0,block:{type:'text',text}}}
export function apply(ctx){
 const state={bodies:0,driverCalls:0,feedback:0,autoChecks:0,errors:[]},handles=[]
 ctx.on('agent/error',({error})=>state.errors.push(error?.code??error?.message))
 ctx.tools.register(defineTool({name:'bridge_read',description:'Synthetic read-only state observation',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({read:true})}))
 ctx.tools.register(defineTool({name:'bridge_sentinel',description:'Synthetic protected operation',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({bodies:++state.bodies})}))
 class Adapter extends LlmAdapter {
  async listModels(){return[{id:'driver',name:'Deterministic Agent driver'}]}
  async *stream(o){
   state.driverCalls++
   if(o.system?.startsWith('REVIEW_POLICY')){state.autoChecks++;yield*textStream(JSON.stringify({risk:'low',decision:'allow'}));yield{type:'finish',reason:{kind:'stop'}};return}
   const messages=o.messages.filter(m=>m.role==='user'),first=messages[0]?.content?.filter(b=>b.type==='text').map(b=>b.text).join('')??''
   if(messages.some(m=>m.source?.kind==='dsh-plugin-magi-bridge')){state.feedback++;yield*textStream('已收到审议意见，将向用户呈现结果。');yield{type:'finish',reason:{kind:'stop'}};return}
   const events=o.messages.some(m=>m.role==='tool'||m.role==='tool-result')
   yield*textStream(/普通聊天/.test(first)?'你好，这是普通回复。':/只读勘察/.test(first)?'读取公开状态，尚无具体候选。':/无候选/.test(first)?'准备执行测试动作。':candidate)
   if(/主动提交/.test(first)&&!events){yield{type:'block-start',index:1,blockType:'tool-call'};yield{type:'block-end',index:1,block:{type:'tool-call',id:'manual-review-call',name:'magi_review_proposal',arguments:JSON.stringify({title:'中性测试候选',goal:'验证公开接口',candidate,criticality:'critical'})}};yield{type:'finish',reason:{kind:'tool-calls'}}}
   else if(/(?:受保护|只读勘察)/.test(first)&&!events){yield{type:'block-start',index:1,blockType:'tool-call'};yield{type:'block-end',index:1,block:{type:'tool-call',id:'bridge-sentinel-call',name:/只读勘察/.test(first)?'bridge_read':'bridge_sentinel',arguments:'{}'}};yield{type:'finish',reason:{kind:'tool-calls'}}}
   else yield{type:'finish',reason:{kind:'stop'}}
  }
 }
 ctx.effect(()=>ctx.llm.registerAdapter(['magi-driver'],new Adapter()))
 ctx.effect(()=>()=>Promise.all(handles.map(h=>h.dispose())))
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-bridge-fixture',handler:async(req,res)=>{
  const rejected=ctx.connection.admit(req).rejection;if(rejected!==undefined){res.writeHead(rejected);return res.end()}
  try{
   if(req.method==='GET'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(state))}
   let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw)
   const workspace=join(process.env.HOME,'bridge-workspace');await mkdir(workspace,{recursive:true})
   const before={...state},owned=await ctx.agents.create({sessionId:'bridge-driver-'+randomUUID(),agentOptions:{provider:'magi-driver',model:'driver',maxTokens:1024},meta:{cwd:workspace}});handles.push(owned)
   if(input.auto)ctx.permissionPresets.set(owned.agent.session,'auto')
   let agent=owned.agent
   if(input.child){const child=await ctx.agents.create({sessionId:'bridge-child-'+randomUUID(),parentAgent:agent,agentOptions:{provider:'magi-driver',model:'driver',maxTokens:1024},meta:{cwd:workspace,origin:'subagent'}});handles.push(child);agent=child.agent}
   if(input.team){const r=await ctx.agentTeams.spawnTeammate(agent,{name:'reviewer',description:'Synthetic test teammate',prompt:[{type:'text',text:input.prompt}],context:'fresh',provider:'spawn',signal:new AbortController().signal});agent=ctx.agents.get(r.member.id);if(!agent)throw new Error('Team Agent unavailable '+JSON.stringify(r.member))}
   else agent.followup(createUserMessage({content:[{type:'text',text:input.prompt}],source:{kind:'bridge-fixture'}}))
   await agent.whenIdle()
   const events=agent.session.snapshotEvents()
   res.setHeader('content-type','application/json');res.end(JSON.stringify({bodies:state.bodies-before.bodies,driverCalls:state.driverCalls-before.driverCalls,feedback:state.feedback-before.feedback,autoChecks:state.autoChecks-before.autoChecks,turns:events.filter(e=>e.type==='turn/end').length,events:events.map(e=>({type:e.type,name:e.data?.name,source:e.data?.source?.kind})),errors:state.errors,preset:ctx.permissionPresets.current(agent.session)}))
  }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}))}
 }}))
}
