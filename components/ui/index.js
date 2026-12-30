import {createApi,API_PATHS} from './api.js'
import {assertComponentCompatibility,connectionRejection,hostService} from '../../lib/component-sdk.js'
export const name='magi-ui'
// Cordis 4.3 has no optional inject declaration: required host services only.
// settings / llm / agentDefaultModel are optional here and read with hostService().
export const inject=['magiCore','webServer','connection','connection:authentication']
export const manifest={name:'dsh-plugin-magi-ui',version:'1.2.0-rc.2',coreApi:1,coreLine:'1.2'}
export function apply(ctx){
 const core=ctx.magiCore;assertComponentCompatibility(core,manifest)
 const webServer=hostService(ctx,'webServer'),connection=hostService(ctx,'connection')
 if(typeof webServer?.register!=='function')throw new Error('MAGI UI 需要宿主 webServer 服务')
 const authorize=req=>connectionRejection(connection,req)
 const env=core.uiEnvironment(),api=createApi({...env,ctx,authorize,v3:{...env.v3,handle:(req,res)=>env.v3.handle(req,res,ctx)}})
 const disposers=[]
 try{
  for(const [key,path]of Object.entries(API_PATHS))if(typeof api[key]==='function')disposers.push(webServer.register({kind:'exact',path,handler:api[key]}))
  const unregister=core.registerComponent(manifest,{ui:{status:()=>({available:true})}})
  ctx.effect(()=>()=>{unregister();for(const d of disposers.splice(0))d()})
 }catch(error){for(const d of disposers)d();throw error}
}
