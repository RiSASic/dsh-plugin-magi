import { DocumentStore } from './v3-state.js'
import { fields } from './routes.js'
export const PROTOCOLS = ['independent','selective_critique','full_critique']
export const DISAGREEMENTS = ['fact','evidence','reasoning','risk','omission','value','wording']
export const DEFAULT32 = {
  deliberation:{peerReview:false,enabled:false,defaultProtocol:'selective_critique',sceneProtocols:{},checkCriticalEvidenceConflict:true,triggers:['fact','evidence','reasoning','risk','omission'],maxRounds:1,maxCallsPerRound:3,maxCalls:12,timeoutMs:90000,requireComplete:true,saveDetailedTrace:true},
  codeReview:{enabled:false,scope:'files',severity:['critical','high','medium','low','info'],deduplication:'exact_context',verification:'explicit_host_checks',maxFiles:12,maxBytes:64000,maxFindings:100,maxStoredReviews:100,protocol:'independent',checks:[]},
}
export function validate32(s){
 fields(s,['deliberation','codeReview'],'MAGI32设置')
 const d=s.deliberation,c=s.codeReview;fields(d,[...Object.keys(DEFAULT32.deliberation),'maxTokens','maxCost'],'审议协议');fields(c,Object.keys(DEFAULT32.codeReview),'代码审查')
 if(d.peerReview!==undefined&&typeof d.peerReview!=='boolean')throw Error('匿名互评开关类型无效')
 if(!PROTOCOLS.includes(d.defaultProtocol)||!d.sceneProtocols||typeof d.sceneProtocols!=='object'||Array.isArray(d.sceneProtocols)||Object.keys(d.sceneProtocols).length>100||Object.entries(d.sceneProtocols).some(([k,v])=>!/^[a-z][a-z0-9-]{0,47}$/.test(k)||!['inherit','on','off',...PROTOCOLS].includes(v)))throw new Error('协议选择无效')
 if(!Array.isArray(d.triggers)||d.triggers.some(x=>!DISAGREEMENTS.includes(x)))throw new Error('触发条件无效')
 for(const [k,min,max]of [['maxRounds',0,1],['maxCallsPerRound',1,3],['maxCalls',1,12],['timeoutMs',10,600000]])if(!Number.isSafeInteger(d[k])||d[k]<min||d[k]>max)throw new Error(k+'超出范围')
 for(const k of ['enabled','checkCriticalEvidenceConflict','requireComplete','saveDetailedTrace'])if(typeof d[k]!=='boolean')throw new Error('开关类型无效')
 if(!Array.isArray(c.checks)||c.checks.length>20)throw new Error('检查器列表无效')
 for(const check of c.checks){fields(check,['id','role','command'],'已授权检查器');if(!/^[a-zA-Z0-9_-]{1,60}$/.test(check.id)||!['targeted','regression'].includes(check.role)||typeof check.command!=='string'||!/^node --test [A-Za-z0-9_./ -]+$/.test(check.command)||check.command.includes('..')||check.command.slice(12).split(' ').some(p=>!p||p.startsWith('-')||!/^[-A-Za-z0-9_./]+\.(?:mjs|cjs|js)$/.test(p)))throw new Error('只支持用户保存的明确node --test文件检查，不能安装依赖或动态命令')}
 if(typeof c.enabled!=='boolean'||!['files','diff','commit_range','patch'].includes(c.scope)||c.deduplication!=='exact_context'||c.verification!=='explicit_host_checks'||!PROTOCOLS.includes(c.protocol))throw new Error('审查配置无效')
 if(!Array.isArray(c.severity)||c.severity.some(x=>!['critical','high','medium','low','info'].includes(x)))throw new Error('严重度无效')
 for(const [k,min,max]of [['maxFiles',1,30],['maxBytes',100,200000],['maxFindings',1,200],['maxStoredReviews',1,1000]])if(!Number.isSafeInteger(c[k])||c[k]<min||c[k]>max)throw new Error(k+'超出范围')
}
export class Settings32{
 constructor(dir,onChange){this.onChange=onChange;this.doc=new DocumentStore(dir,'preferences32.json',{schemaVersion:1,revision:0,settings:structuredClone(DEFAULT32)},s=>{if(s.schemaVersion!==1)throw new Error('设置版本无效');const before=JSON.stringify(s.settings);migrate32(s.settings);this.needsMigration=JSON.stringify(s.settings)!==before;validate32(s.settings)})}
 async init(){await this.doc.init();if(this.needsMigration)await this.doc.update(this.doc.state.revision,()=>{});return this}
 snapshot(){const s=this.doc.snapshot();delete s.settings.deliberation.maxTokens;delete s.settings.deliberation.maxCost;return s}
 async save(body){fields(body,['revision','settings'],'32设置请求');if(!Number.isSafeInteger(body.revision))throw new Error('必须提供revision');validate32(body.settings);const result=await this.doc.update(body.revision,s=>{s.settings=structuredClone(body.settings);delete s.settings.deliberation.maxTokens;delete s.settings.deliberation.maxCost});this.onChange?.();return result}
}

// Additive migration in the original revisioned document. Never replace user routes/prompts.
export function migrate32(settings){
 const d=settings.deliberation
 d.peerReview??=false
 if(d.enabled===undefined){d.enabled=false;if(d.defaultProtocol==='independent')d.defaultProtocol='selective_critique'}
 if(d.checkCriticalEvidenceConflict===undefined)d.checkCriticalEvidenceConflict=true
 return settings
}
export function resolveProtocol(settings,scene,requested){
 const d=settings.deliberation
 if(requested!==undefined&&!PROTOCOLS.includes(requested))throw new Error('未知审议协议')
 const sceneRule=Object.hasOwn(d.sceneProtocols,scene)?d.sceneProtocols[scene]:'inherit'
 let selected=requested??(sceneRule==='off'?'independent':sceneRule==='on'||sceneRule==='inherit'?d.defaultProtocol:sceneRule)
 const reason=!d.enabled?'global_switch_off':requested?'explicit_task_protocol':sceneRule==='off'?'scene_disabled':'inherited_protocol'
 if(!d.enabled)selected='independent'
 return {requestedProtocol:requested??null,protocol:selected,enabled:d.enabled===true,sceneRule,reason}
}
/** Export only: caller writes a new file; never silently downgrade the active store. */
export function toAlpha1Settings(settings){
 validate32(settings)
 const out=structuredClone(settings),d=out.deliberation,enabled=d.enabled
 d.defaultProtocol=enabled?d.defaultProtocol:'independent'
 d.sceneProtocols=Object.fromEntries(Object.entries(d.sceneProtocols).filter(([,v])=>v!=='inherit').map(([scene,v])=>[scene,!enabled||v==='off'?'independent':v==='on'?d.defaultProtocol:v]))
 if(!enabled)out.codeReview.protocol='independent'
 d.triggers=d.triggers.filter(v=>v!=='omission')
 delete d.enabled;delete d.checkCriticalEvidenceConflict
 return out
}
