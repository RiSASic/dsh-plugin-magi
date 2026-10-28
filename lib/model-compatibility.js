/** Explicit, one-call protocol probe. No provider-wide sweep or automatic paid tests. */
import { readFile } from 'node:fs/promises'
import { DocumentStore, digest } from './v3-state.js'
import { callUnit } from './llm-bridge.js'
import { PERSONAS } from './personas.js'
import { defaultRoute, routeFor } from './routes.js'
const TTL=7*86400000
export class ModelCompatibility {
  constructor({dir,ctx,store,usage,logger}){Object.assign(this,{ctx,store,usage,logger});this.active=new Map();this.generation=0;this.versions={};this.doc=new DocumentStore(dir,'model-compatibility.json',{schemaVersion:1,revision:0,results:{}})}
  async init(){
    for(const name of ['dsh-llm','dsh-llm-pi-ai','dsh-llm-deepseek'])try{const p=JSON.parse(await readFile(new URL(import.meta.resolve('@deepseek-ai/'+name+'/package.json')),'utf8'));this.versions[name]=p.version}catch{this.versions[name]=null}
    await this.doc.init();return this
  }
  invalidate(){this.generation++}
  key(route){return digest(route)}
  describe(route){const r=this.doc.state.results[this.key(route)];return r?{...r,stale:Date.now()-Date.parse(r.testedAt)>TTL||r.generation!==this.generation||digest(r.adapterVersions)!==digest(this.versions)||r.configRevision!==(this.store.state?.revision??null)}:{status:'untested',provider:route.provider,model:route.model,stale:false}}
  list(){const config=this.store.config();return Object.fromEntries(PERSONAS.map(p=>{try{return[p.temperatureKey,this.describe(routeFor(config,p.temperatureKey,defaultRoute(this.ctx)))]}catch{return[p.temperatureKey,{status:'untested'}]}}))}
  async test(unit){
    const persona=PERSONAS.find(p=>p.temperatureKey===unit);if(!persona)throw Object.assign(new Error('无效单元'),{status:400})
    if(this.active.size)throw Object.assign(new Error('已有兼容性检测运行中'),{status:409})
    const token={};this.active.set(unit,token)
    try{
      const snapshot=await this.store.snapshot(),route=routeFor(snapshot.config,unit,snapshot.fallback),index=PERSONAS.indexOf(persona),controller=new AbortController(),timeoutMs=Math.min(snapshot.config.timeoutMs,30000)
      const config={...snapshot.config,maxTokens:Math.min(route.maxTokens??snapshot.config.maxTokens,1024)},probeRoute={...route,maxTokens:config.maxTokens}
      const tracking={attempts:[]};let result,error,timer
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Object.assign(new Error('兼容性检测超时'),{code:'TIMEOUT',modelStatus:'timeout'}))},timeoutMs)})
      try{result=await Promise.race([callUnit({ctx:this.usage?this.usage.context(this.ctx,unit):this.ctx,config,persona,route:probeRoute,resolvedPersona:snapshot.inputs.units[index],contract:snapshot.inputs.contract,signal:controller.signal,tracking,request:{question:'协议检测：是否可以整理三条公开测试笔记？仅检测输出契约，不授权执行。',criticality:'normal'},maxAttempts:1}),timeout])}catch(e){error=e}finally{clearTimeout(timer)}
      const diagnostics=result?.diagnostics??error?.diagnostics
      const value={provider:route.provider,model:route.model,routeHash:this.key(route),configRevision:this.store.state?.revision??null,status:result?'protocol_passed':error?.code==='INVALID_JSON'&&diagnostics?.textChars?'connected':diagnostics?.textChars?'limited':'failed',connected:!!result||!!diagnostics?.chunkKinds?.['text-delta'],protocolPassed:!!result,testedAt:new Date().toISOString(),generation:this.generation,adapterVersions:this.versions,adapterOwner:'not exposed by DSH public provider directory',mode:config.llmMode,modelStatus:result?'completed':error?.modelStatus??'provider_error',code:error?.code??null,diagnostics,tokens:result?.tokens??error?.tokens??null,cost:null,calls:tracking.attempts.length,maxOutputTokens:config.maxTokens,limitations:['One neutral protocol sample for the selected unit; other personas are not tested.','No provider filtering induced; fault states are tested with synthetic adapters.','DSH rc.3 has no public native JSON output capability; strict text JSON used.']}
      try{await this.doc.update(undefined,s=>{s.results[this.key(route)]=value})}catch{value.persistenceStatus='unsaved'}
      return {...value,route,stale:false,error:error?.message}
    }finally{this.active.delete(unit)}
  }
}
