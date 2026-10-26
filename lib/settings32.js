import { DocumentStore } from './v3-state.js'
import { fields } from './routes.js'
export const PROTOCOLS = ['independent','selective_critique','full_critique']
export const DISAGREEMENTS = ['fact','evidence','reasoning','risk','value','wording']
export const DEFAULT32 = {
  deliberation:{defaultProtocol:'independent',sceneProtocols:{},triggers:['fact','evidence','reasoning','risk'],maxRounds:1,maxCallsPerRound:3,maxCalls:9,maxTokens:200000,maxCost:null,timeoutMs:90000,requireComplete:true,saveDetailedTrace:true},
  codeReview:{enabled:false,scope:'files',severity:['critical','high','medium','low','info'],deduplication:'exact_context',verification:'explicit_host_checks',maxFiles:12,maxBytes:64000,maxFindings:100,maxStoredReviews:100,protocol:'independent',checks:[]},
}
export function validate32(s){
 fields(s,['deliberation','codeReview'],'MAGI32设置')
 const d=s.deliberation,c=s.codeReview;fields(d,Object.keys(DEFAULT32.deliberation),'审议协议');fields(c,Object.keys(DEFAULT32.codeReview),'代码审查')
 if(!PROTOCOLS.includes(d.defaultProtocol)||!d.sceneProtocols||typeof d.sceneProtocols!=='object'||Array.isArray(d.sceneProtocols)||Object.keys(d.sceneProtocols).length>100||Object.entries(d.sceneProtocols).some(([k,v])=>!/^[a-z][a-z0-9-]{0,47}$/.test(k)||!PROTOCOLS.includes(v)))throw new Error('协议选择无效')
 if(!Array.isArray(d.triggers)||d.triggers.some(x=>!DISAGREEMENTS.includes(x)))throw new Error('触发条件无效')
 for(const [k,min,max]of [['maxRounds',0,1],['maxCallsPerRound',1,3],['maxCalls',1,9],['maxTokens',64,10000000],['timeoutMs',10,600000]])if(!Number.isSafeInteger(d[k])||d[k]<min||d[k]>max)throw new Error(k+'超出范围')
 if(d.maxCost!==null&&(!Number.isFinite(d.maxCost)||d.maxCost<0))throw new Error('费用上限无效')
 for(const k of ['requireComplete','saveDetailedTrace'])if(typeof d[k]!=='boolean')throw new Error('开关类型无效')
 if(!Array.isArray(c.checks)||c.checks.length>20)throw new Error('检查器列表无效')
 for(const check of c.checks){fields(check,['id','role','command'],'已授权检查器');if(!/^[a-zA-Z0-9_-]{1,60}$/.test(check.id)||!['targeted','regression'].includes(check.role)||typeof check.command!=='string'||!/^node --test [A-Za-z0-9_./ -]+$/.test(check.command)||check.command.includes('..')||check.command.slice(12).split(' ').some(p=>!p||p.startsWith('-')||!/^[-A-Za-z0-9_./]+\.(?:mjs|cjs|js)$/.test(p)))throw new Error('只支持用户保存的明确node --test文件检查，不能安装依赖或动态命令')}
 if(typeof c.enabled!=='boolean'||!['files','diff','commit_range','patch'].includes(c.scope)||c.deduplication!=='exact_context'||c.verification!=='explicit_host_checks'||!PROTOCOLS.includes(c.protocol))throw new Error('审查配置无效')
 if(!Array.isArray(c.severity)||c.severity.some(x=>!['critical','high','medium','low','info'].includes(x)))throw new Error('严重度无效')
 for(const [k,min,max]of [['maxFiles',1,30],['maxBytes',100,200000],['maxFindings',1,200],['maxStoredReviews',1,1000]])if(!Number.isSafeInteger(c[k])||c[k]<min||c[k]>max)throw new Error(k+'超出范围')
}
export class Settings32{
 constructor(dir,onChange){this.onChange=onChange;this.doc=new DocumentStore(dir,'preferences32.json',{schemaVersion:1,revision:0,settings:structuredClone(DEFAULT32)},s=>{if(s.schemaVersion!==1)throw new Error('设置版本无效');validate32(s.settings)})}
 async init(){await this.doc.init();return this}
 snapshot(){return this.doc.snapshot()}
 async save(body){fields(body,['revision','settings'],'32设置请求');if(!Number.isSafeInteger(body.revision))throw new Error('必须提供revision');validate32(body.settings);const result=await this.doc.update(body.revision,s=>{s.settings=structuredClone(body.settings)});this.onChange?.();return result}
}
