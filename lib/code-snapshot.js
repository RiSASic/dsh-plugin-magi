import { isAbsolute, resolve, relative } from 'node:path'
import { hostEvidenceCollectors } from './evidence-host.js'
import { digest, text } from './v3-state.js'
import { actor } from './review.js'
import { privacyCheck } from './policy.js'
export const safeFile=value=>{const p=text(value,'file',2000).replaceAll('\\','/');if(isAbsolute(p)||p.split('/').includes('..')||/[\x00-\x1f]/.test(p)||/(^|\/)(\.git|\.env(?:\.|$)|\.ssh|credentials|secrets)(\/|$)/i.test(p))throw new Error('文件超出允许审查范围');return p.replace(/^\.\//,'')}
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'"
const revision=s=>{if(typeof s!=='string'||! /^[a-fA-F0-9]{7,64}$/.test(s))throw new Error('提交范围必须使用明确commit哈希');return s}
export async function nativeCommand(ctx,exec,command,signal){
 if(!exec?.agent||!ctx.tools.get('bash',exec.agent))throw new Error('当前会话没有已授权bash工具；请先使用宿主收集资料')
 const def=ctx.tools.get('bash',exec.agent),parameter=def.parameters?.properties?.command?'command':def.parameters?.properties?.cmd?'cmd':null
 if(!parameter)throw new Error('宿主bash参数契约不兼容，拒绝猜测执行')
 const args={[parameter]:command};if(def.parameters.properties.description)args.description='MAGI inspect scoped code or run registered checks';if(def.parameters.properties.timeoutMs)args.timeoutMs=600000;if(def.parameters.properties.run_in_background)args.run_in_background=false;if(def.parameters.properties.workdir&&exec.agent.session?.header?.cwd)args.workdir=exec.agent.session.header.cwd
 const result=await ctx.tools.execute({name:'bash',arguments:args,agent:exec.agent,signal:signal??exec.signal,callId:'magi-code-'+crypto.randomUUID()})
 if(result.isError)throw new Error('宿主命令被拒绝或执行失败')
 const meta=result.value??result.meta
 if(meta?.kind==='promoted'||meta?.kind==='background'){
  const kill=ctx.tools.get('job_kill',exec.agent)
  if(!kill?.parameters?.properties?.job_id)throw new Error('宿主把检查提升为后台任务，未验证完成；请在原生任务中取消 '+meta.jobId)
  const stopped=await ctx.tools.execute({name:'job_kill',arguments:{job_id:meta.jobId,...(kill.parameters.properties.reason?{reason:'MAGI bounded review cannot accept background checks'}:{})},agent:exec.agent,signal:AbortSignal.timeout(5000),callId:'magi-code-cancel-'+crypto.randomUUID()})
  throw new Error(stopped.isError?'原生守卫未允许取消后台检查，请在原生任务中处理 '+meta.jobId:'已请求原生取消后台检查；没有把未完成检查记作通过')
 }
 const stdout=typeof meta?.stdout==='string'?meta.stdout:meta?.stdout?.text
 if(!meta||!Number.isInteger(meta.exitCode)||typeof stdout!=='string'||meta.stdout?.truncated||meta.stderr?.truncated||meta.timedOut||meta.aborted||meta.signal||meta.sandbox?.denied)throw new Error('宿主命令缺少完整、可核验的exitCode/stdout规范输出')
 if(meta.exitCode!==0)throw new Error('宿主检查失败，exitCode='+meta.exitCode)
 privacyCheck(stdout);return{stdout,exitCode:meta.exitCode,commandSha256:digest(command),retrievedAt:new Date().toISOString()}
}
export function createCodeCollector(ctx){
 const read=hostEvidenceCollectors(ctx).workspace
 return async(input,{exec,signal,settings})=>{
  const who=actor(exec);if(!who.workspace)throw new Error('缺少宿主真实工作区')
  const run=cmd=>nativeCommand(ctx,exec,'GIT_OPTIONAL_LOCKS=0 git --literal-pathspecs --no-pager -c core.hooksPath=/dev/null -c core.fsmonitor=false -c core.attributesFile=/dev/null -c diff.external= '+cmd,signal)
  const root=(await run('rev-parse --show-toplevel')).stdout.trim()
  if(resolve(root)!==resolve(who.workspace))throw new Error('审查必须位于当前仓库根工作区，不能扩大到祖先目录')
  const head=(await run('rev-parse --verify HEAD')).stdout.trim();revision(head)
  const status=(await run('status --porcelain=v1 --untracked-files=no --ignore-submodules=all')).stdout
  let diff='',commit=head,paths=(input.files??[]).map(x=>typeof x==='string'?{file:safeFile(x),offset:1,limit:100}:{file:safeFile(x.file),offset:x.offset??1,limit:x.limit??100})
  if(input.kind==='diff'||input.kind==='commit_range'){
   const range=input.kind==='commit_range'?revision(input.base)+' '+revision(input.head):'HEAD'
   if(input.kind==='commit_range'){commit=revision(input.head);if(!head.startsWith(commit)&&!commit.startsWith(head))throw new Error('范围终点与当前HEAD不同；请在隔离工作树检出目标版本再审查')}
   if(!paths.length)throw new Error('必须显式限定文件，不能默认上传整个仓库Diff')
   diff=(await run('diff --no-ext-diff --no-textconv --ignore-submodules=all --unified=3 '+range+' -- '+paths.map(p=>quote(p.file)).join(' '))).stdout
  }else if(input.kind==='patch'){diff=text(input.patch,'patch',settings.maxBytes);const actual=(await run('diff --no-ext-diff --no-textconv --ignore-submodules=all --unified=3 HEAD -- '+paths.map(p=>quote(p.file)).join(' '))).stdout;if(actual.trim()!==diff.trim())throw new Error('待合并补丁与当前工作树不一致；请在隔离工作树应用补丁后审查')}
  if(paths.length===0||paths.length>settings.maxFiles)throw new Error('审查文件数量无效')
  const files=[];let bytes=Buffer.byteLength(diff)
  for(const p of paths){if(signal?.aborted)throw new Error('审查已取消');const sources=await read({sourceType:'workspace',filePath:resolve(root,p.file),offset:p.offset,limit:p.limit},{exec,signal});const s=sources[0]
   if(relative(root,s.filePath).startsWith('..')||isAbsolute(relative(root,s.filePath)))throw new Error('宿主返回位置超出工作区')
   bytes+=Buffer.byteLength(s.content);if(bytes>settings.maxBytes)throw new Error('最小审查上下文仍超出资料预算')
   files.push({file:p.file,content:s.content,startLine:s.lineStart??1,endLine:s.lineEnd??0,sha256:digest(s.content),retrievedAt:s.retrievedAt,provenance:'host-authorized-read'})
  }
  const afterHead=(await run('rev-parse --verify HEAD')).stdout.trim(),afterStatus=(await run('status --porcelain=v1 --untracked-files=no --ignore-submodules=all')).stdout
  if(afterHead!==head||afterStatus!==status)throw new Error('采集期间工作区版本变化，请重新审查')
  return{repositoryId:digest(root),commit,head,workspaceState:{statusSha256:digest(status),dirty:status.length>0,trackedFilesOnly:true},kind:input.kind??'files',diff,diffSha256:digest(diff),files,renames:[],collectedAt:new Date().toISOString(),provenance:'host-tool-runtime'}
 }
}

/** Only operator-saved checks can execute. A model supplies IDs, never shell text. */
export function createCheckRunner(ctx,preferences){
 return async(ids,{exec,signal,snapshot})=>{
  if(!Array.isArray(ids)||ids.length>20)throw new Error('必须显式选择已保存的检查ID')
  const definitions=preferences().codeReview.checks,results=[]
  for(const id of ids){const def=definitions.find(c=>c.id===id);if(!def)throw new Error('检查器未获用户配置授权：'+id)
   try{const result=await nativeCommand(ctx,exec,def.command,signal);results.push({id,role:def.role,exitCode:result.exitCode,commandHash:result.commandSha256,outputHash:digest(result.stdout),retrievedAt:result.retrievedAt,provenance:'host-executed-check',snapshotHash:digest(snapshot)})}
   catch(e){results.push({id,role:def.role,exitCode:null,error:e.message,provenance:'host-executed-check',snapshotHash:digest(snapshot)})}
  }
  return results
 }
}
