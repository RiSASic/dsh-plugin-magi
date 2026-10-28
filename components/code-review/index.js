import {CodeReviewEngine} from './code-review.js'
import {FindingStore} from './findings.js'
import {createCodeCollector,createCheckRunner} from './code-snapshot.js'
import {assertComponentCompatibility} from '../../lib/component-sdk.js'
import {defineJsonTool} from '../../lib/component-sdk.js'
export const name='magi-code-review'
export const inject=['magiCore','tools','llm']
export const manifest={name:'dsh-plugin-magi-code-review',version:'3.4.0-alpha.2',coreApi:1,coreLine:'3.4'}
export async function apply(ctx){
 const core=ctx.magiCore;assertComponentCompatibility(core,manifest)
 const env=core.codeReviewEnvironment(),findings=await new FindingStore(env.dir).init()
 const service=await new CodeReviewEngine({...env,ctx,findings,collect:createCodeCollector(ctx),checks:createCheckRunner(ctx,env.preferences)}).init()
 const disposers=[]
 try{
  const output={schema:{type:'json'},render:(_a,value)=>[{type:'text',text:JSON.stringify(value,null,2)}]}
  disposers.push(ctx.tools.register(defineJsonTool({name:'magi_code_review',description:'Review a bounded code scope; never authorizes execution.',parameters:{input:{type:'json',required:true}},output,execute:(args,exec)=>service.run(args.input,exec)})))
  disposers.push(ctx.tools.register(defineJsonTool({name:'magi_code_verify',description:'Verify Findings through explicitly configured native checks.',parameters:{findingId:{type:'string',required:true},input:{type:'json',required:true}},output,execute:(args,exec)=>service.verify(args.findingId,args.input,exec)})))
  const unregister=core.registerComponent(manifest,{codeReview:service,findings},{codeReview:{CodeReviewEngine,FindingStore}})
  ctx.effect(()=>()=>{unregister();for(const d of disposers.splice(0))d();service.dispose()})
 }catch(error){for(const d of disposers)d();service.dispose();throw error}
}

export {CodeReviewEngine} from './code-review.js'
export {FindingStore} from './findings.js'
