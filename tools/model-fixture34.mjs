/** Synthetic auxiliary model transport for the packaged Suite's isolated hook tests. */
import {LlmAdapter} from '@deepseek-ai/dsh-llm'
export const name='magi-model34-fixture'
export const inject=['llm','webServer','connection','connection:authentication']
export function apply(ctx){
 const state={mode:'normal',calls:[],externalModelCalls:0}
 class Adapter extends LlmAdapter{
  async listModels(provider){return[{id:'core-'+provider.at(-1),name:'Synthetic test route'}]}
  async *stream(o){state.calls.push({provider:o.provider,model:o.model,maxTokens:o.maxTokens,purpose:o.purpose});yield{type:'block-start',index:0,blockType:'text'};yield{type:'text-delta',index:0,text:JSON.stringify({stance:'approve',confidence:.7,reason:'合成隔离协议依据',key_factors:[],risks:[],caveats:'仅测试协议'})};yield{type:'usage',usage:{inputTokens:3,outputTokens:7,totalTokens:10}};yield{type:'finish',reason:{kind:'stop'}}}
 }
 ctx.effect(()=>ctx.llm.registerAdapter(['magi-core-a','magi-core-b','magi-core-c'],new Adapter()))
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-core-fixture',handler:async(req,res)=>{const denied=ctx.connection.admit(req).rejection;if(denied!==undefined){res.writeHead(denied);return res.end()}res.setHeader('content-type','application/json');res.end(JSON.stringify(state))}}))
}
