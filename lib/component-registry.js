/** Versioned optional-service slots; absent or failed components never masquerade as available. */
export const CORE_API_VERSION=1
export function assertComponentCompatibility(core,manifest){
 if(core.apiVersion!==manifest.coreApi||!core.version.startsWith(manifest.coreLine+'.'))throw Object.assign(new Error(`组件 ${manifest.name} 与 Core ${core.version} / API ${core.apiVersion} 不兼容`),{code:'COMPONENT_INCOMPATIBLE'})
}
export class ComponentRegistry{
 constructor(){this.evaluators=new Map();this.onEvaluatorRemoved=()=>{};this.entries=new Map();this.proxies=new Map()}
 slot(name){
  if(!this.proxies.has(name))this.proxies.set(name,new Proxy({}, {get:(_,key)=>{
   const service=this.entries.get(name)?.service
   if(key==='then')return undefined
   if(key==='unavailable')return !service||service.unavailable===true
   if(key==='dispose')return()=>{}
   if(service){const value=service[key];return typeof value==='function'?value.bind(service):value}
   if(key==='configuration')return()=>({enabled:false})
   return()=>{throw Object.assign(new Error(`组件 ${name} 未装载或已停用`),{status:503,code:'COMPONENT_UNAVAILABLE'})}
  }}))
  return this.proxies.get(name)
 }
 register(core,manifest,services,evaluators={}){
  assertComponentCompatibility(core,manifest)
  const evaluationNames=Object.keys(evaluators)
  if(evaluationNames.some(n=>this.evaluators.has(n)))throw new Error('评测工厂重复注册')
  const names=Object.keys(services)
  if(names.some(name=>this.entries.has(name)))throw Object.assign(new Error('组件服务重复注册'),{code:'COMPONENT_DUPLICATE'})
  for(const name of names)this.entries.set(name,{manifest,service:services[name]})
  for(const name of evaluationNames)this.evaluators.set(name,{...evaluators[name],manifest})
  let disposed=false
  return()=>{if(disposed)return;disposed=true;for(const name of names)if(this.entries.get(name)?.service===services[name])this.entries.delete(name);for(const name of evaluationNames)this.evaluators.delete(name);if(evaluationNames.length)this.onEvaluatorRemoved()}
 }
 evaluator(name){const value=this.evaluators.get(name);if(!value)throw Object.assign(new Error('所选评测协议需要已启用组件 '+name),{code:'COMPONENT_UNAVAILABLE',status:503});return value}
 list(){return[...this.entries].map(([service,{manifest}])=>({service,name:manifest.name,version:manifest.version,coreApi:manifest.coreApi}))}
}
