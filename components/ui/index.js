import {createApi,API_PATHS} from './api.js'
import {assertComponentCompatibility,connectionRejection} from '../../lib/component-sdk.js'
export const name='magi-ui'
export const inject=['magiCore','webServer','connection','settings','llm','agentDefaultModel']
export const manifest={name:'dsh-plugin-magi-ui',version:'1.0.5',coreApi:1,coreLine:'1.0'}
export function apply(ctx){
 const core=ctx.magiCore;assertComponentCompatibility(core,manifest)
 const authorize=req=>connectionRejection(ctx.connection,req)
 const env=core.uiEnvironment(),api=createApi({...env,ctx,authorize,v3:{...env.v3,handle:(req,res)=>env.v3.handle(req,res,ctx)}})
 const disposers=[]
 try{
  for(const [key,path]of Object.entries(API_PATHS))if(typeof api[key]==='function')disposers.push(ctx.webServer.register({kind:'exact',path,handler:api[key]}))
  const unregister=core.registerComponent(manifest,{ui:{status:()=>({available:true})}})
  ctx.effect(()=>()=>{unregister();for(const d of disposers.splice(0))d()})
 }catch(error){for(const d of disposers)d();throw error}
}
