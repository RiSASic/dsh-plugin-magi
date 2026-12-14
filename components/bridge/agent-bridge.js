/** Agent chooses when to call MAGI. No candidate detection, scheduling or execution guard. */
import { safeEmit } from '../../lib/component-sdk.js'
export const MAGI_AGENT_REMINDER = 'MAGI 是可主动调用的三贤人多模型决策系统。普通任务无需调用；形成值得比较的重要方案时，建议使用 magi_review_proposal；科研、复杂代码架构、重大运维和重要人生决策可优先考虑。单个议题使用 magi_vote。用户明确要求 MAGI 时直接调用相应工具。只凭真实工具结果报告已完成的三票、理由、风险和分歧，不得在文字中虚称已审议。normal 为默认多数决，显式 critical 要求三票一致。失败时如实说明并保留有效意见。MAGI 建议不能替代用户决定、Gateway、DSH 权限或原生审批。'
export class AgentBridge {
 constructor({ctx,policy}) {this.ctx=ctx;this.policy=policy;this.disposers=[];this.stopped=true}
 async init(){return this}
 status(){return{installed:!this.stopped,last:{reason:this.stopped?'disabled':'agent_discretion'},coverage:{nativeSystemPrompt:true,automaticReview:false,turnStopping:false,toolPreExecute:false,externalAgents:false},executionAuthorized:false}}
 install(){
  this.stopped=false
  if(typeof this.ctx.inject==='function')this.disposers.push(this.ctx.inject(['systemPrompt'],scope=>{
   scope.systemPrompt.section({name:'magi:agent-reminder',order:690,text:()=>!this.stopped&&this.policy.snapshot().integrationEnabled?MAGI_AGENT_REMINDER:''})
  }))
  safeEmit(this.ctx,'system-prompt/change')
  return this
 }
 dispose(){this.stopped=true;for(const d of this.disposers.splice(0).reverse())if(typeof d==='function')d();else d?.dispose?.();safeEmit(this.ctx,'system-prompt/change')}
}
