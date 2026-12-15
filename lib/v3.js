import { optionalService } from './optional-capabilities.js'
import { defineJsonTool as defineTool } from './tool-json.js'
import { ProfileRegistry } from './profile-registry.js'
import { PolicyStore } from './policy.js'
import { AuditStore } from './audit.js'
import { ReviewService } from './review.js'
import { Gateway } from './gateway.js'
import { sendJson, readJsonBody, isCrossSite } from './http.js'
import { join } from 'node:path'
import { fields } from './routes.js'
import { connectionRejection, hostService, safeEmit } from './runtime-compat.js'
export async function prepareV3({ ctx, store }) {
  const dir=join(store.dir,'v3')
  const profiles=await new ProfileRegistry({dir,store,ctx}).init()
  const policy=await optionalService('policy',()=>new PolicyStore(dir).init(),ctx.logger)
  const audit=await optionalService('audit',()=>new AuditStore(dir).init(),ctx.logger)
  return {dir,profiles,policy,audit}
}
export async function finishV3({ctx,store,runner,authorize,modular=false,bridgeSlot,...prepared}) {
  const {dir,profiles,policy,audit}=prepared
  const review=await optionalService('review',()=>new ReviewService({dir,runner,profiles,policy,audit}).init(),ctx.logger)
  const gateway=new Gateway({ctx,dir,runner,profiles,policy,audit})
  const register=(name,description,parameters,execute)=>{
    const def=defineTool({name,description,parameters,output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v,null,2)}]},execute})
    ctx.tools.register(def);gateway.registerInternal(def)
  }
  const proposalParameters={
    protocol:{type:'string',description:'可选 independent / selective_critique / full_critique；与 magi_vote 共用协议和开关'},
    voteId:{type:'string',description:'可选 magi- 开头的幂等标识；重复调用返回已完成结果'},profileId:{type:'string',description:'场景 ID；未指定时按会话与默认规则选择'},taskId:{type:'string',description:'业务标签；真实任务身份由宿主会话/turn 绑定，不信任模型自报'},
    title:{type:'string',required:true},goal:{type:'string',required:true},candidate:{type:'string',required:true},
    ...Object.fromEntries(['alternatives','assumptions','evidence','expectedBenefit','constraints','reversibility','estimatedCost','stage','criticality'].map(k=>[k,{type:'string'}])),
  }
  register('magi_review_proposal','审议尚未执行的重要方案；返回完整三票、理由、风险和分歧；PRESENT_TO_USER 展示给用户；INCOMPLETE 如实报告未完成。审议不授权执行。',proposalParameters,(args,exec)=>review.proposal(args,exec))
  register('magi_review_action','只对工具动作提供审议建议，不执行工具，不授予权限；实际拦截由工具网关负责。',{
    toolName:{type:'string',required:true},canonicalArgs:{type:'json',required:true},profileId:{type:'string'},impactScope:{type:'string'},dryRun:{type:'boolean'},backup:{type:'string'},rollback:{type:'string'},reason:{type:'string'},criticality:{type:'string'},
  },(args,exec)=>review.action(args,exec))
  register('magi_profiles_list','查看人格场景库与已发布版本（只读）。',{},()=>({profiles:Object.values(profiles.list().profiles).map(p=>({id:p.published.id,name:p.published.name,revision:p.published.revision,sha256:p.published.sha256}))}))
  register('magi_profiles_get','查看指定场景增量人格（只读）。',{profileId:{type:'string',required:true}},args=>profiles.get(args.profileId))
  register('magi_policy_status','查看 MAGI 开关和权限边界；不能用此工具修改策略。',{},()=>({policy:policy.snapshot(),capability:gateway.capability,modelVotesAuthorizeExecution:false}))
  for(const name of ['magi_vote','magi_history','magi_personas','magi_evidence_create']){const d=ctx.tools.get(name);if(d)gateway.registerInternal(d)}
  try{gateway.capability=gateway.install()}catch(error){
    if(!modular)throw error
    gateway.dispose();gateway.capability={mode:'unavailable',reason:'Gateway initialization failed; mandatory execution remains blocked'}
  }
  ctx.effect?.(()=>()=>gateway.dispose(),'magi3: gateway lifetime')
  if(modular)ctx.effect(()=>ctx.tools.guard(exec=>{
    try{const p=policy.snapshot();if(!p.toolGate||p.gateMode!=='enforce'||gateway.capability.mode==='enforce-capable')return
      if(['magi_vote','magi_history','magi_personas','magi_review_proposal','magi_review_action','magi_profiles_list','magi_profiles_get','magi_policy_status'].some(name=>ctx.tools.get(name)===ctx.tools.get(exec.name,exec.agent))&&!(exec.name==='magi_personas'&&exec.arguments?.action==='export'))return
      return'MAGI 强制 Gateway 未装载；执行被阻断'
    }catch{return'MAGI 强制策略不可验证；执行被阻断'}
  }),'magi: permanent Gateway backstop')
  const bridge=modular?bridgeSlot:await optionalService('agentBridge',async()=>new (await import('./agent-bridge.js')).AgentBridge({ctx,dir,runner,policy,store,configurationVersion:()=>profiles.doc?.state?.revision??profiles.list().revision}).init(),ctx.logger)
  if(!modular&&!bridge.unavailable){bridge.install();ctx.effect?.(()=>()=>bridge.dispose(),'magi34: Agent Bridge lifetime')}
  const handle=async(req,res,uiCtx)=>{
    const auth=uiCtx ? req=>connectionRejection(hostService(uiCtx,'connection'), req) : authorize
    const requestCtx=uiCtx??ctx
    try{
      if(typeof auth!=='function')return sendJson(res,503,{error:'MAGI3 需要宿主认证，当前不可用'})
      const rejected=auth(req);if(rejected!==undefined)return sendJson(res,rejected,{error:'宿主认证/权限检查未通过'})
      const url=new URL(req.url,'http://127.0.0.1'),resource=url.searchParams.get('resource')??'profiles'
      if(req.method==='GET'){
        if(resource==='profiles')return sendJson(res,200,profiles.list())
        if(resource==='profile')return sendJson(res,200,profiles.get(url.searchParams.get('id'),url.searchParams.get('draft')==='true'))
        if(resource==='preview')return sendJson(res,200,await profiles.preview(url.searchParams.get('id'),url.searchParams.get('criticality')??'normal',url.searchParams.get('draft')==='true'))
        if(resource==='policy')return sendJson(res,200,{policy:policy.snapshot(),capability:gateway.capability,automation:bridge.unavailable?{installed:false,last:{reason:'bridge_unavailable'}}:bridge.status()})
        if(resource==='pending')return sendJson(res,200,{items:gateway.list()})
        if(resource==='reviews')return sendJson(res,200,{revision:review.doc.state.revision,items:review.list(url.searchParams.get('sessionId'))})
        if(resource==='audit')return sendJson(res,200,{items:audit.list(url.searchParams.get('sessionId'))})
        return sendJson(res,404,{error:'未知资源'})
      }
      if(req.method!=='POST'&&req.method!=='PUT')return sendJson(res,405,{error:'只接受 GET/POST/PUT'})
      const settings=hostService(requestCtx,'settings')
      if(settings?.writable!==true)return sendJson(res,403,{error:'DSH 设置禁止写入'})
      const origin=req.headers?.origin
      const desktopShell=origin==='dsh-app://app'&&req.headers['sec-fetch-site']!=='cross-site'
      if(!desktopShell&&(isCrossSite(req)||req.headers['sec-fetch-site']==='cross-site'))return sendJson(res,403,{error:'要求同源 Origin，拒绝 CSRF'})
      if(!String(req.headers['content-type']).startsWith('application/json'))return sendJson(res,415,{error:'要求 application/json'})
      const body=await readJsonBody(req)
      let result
      if(resource==='profiles')result=await profiles.save(body)
      else if(resource==='policy'){
        if(body.policy?.toolGate && body.policy?.gateMode==='enforce' && gateway.capability.mode!=='enforce-capable')throw new Error('宿主不支持强制网关')
        result=await policy.save(body)
        safeEmit(ctx,'system-prompt/change')
        await audit.record({kind:'policy-user-change',policyHash:policy.snapshot().sha256,revision:result.revision})
        for(const entry of gateway.pending.values())gateway.finish(entry,'unavailable')
      }
      else if(resource==='proposal')result=await review.proposal(body,null,{trustedUI:true})
      else if(resource==='feedback')result=await review.feedback(body)
      else if(resource==='decision')result=await gateway.decide(body)
      else throw new Error('此资源不可写')
      return sendJson(res,200,result)
    }catch(e){return sendJson(res,e.status??400,{error:e.message})}
  }
  return{...prepared,review,gateway,bridge,handle}
}
