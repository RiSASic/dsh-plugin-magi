import { digest } from './v3-state.js'
export function classifyTask(text){
 if(/(?:请|使用|用|让|交给|召集|请求|please|use|ask)[\s\S]{0,40}MAGI[\s\S]{0,30}(?:审议|表决|review|vote)|MAGI\s*(?:审议|表决|review|vote)/i.test(text))return{level:1,reason:'user_explicit',scope:'explicit'}
 if(/(?:科研|研究|实验|research|experiment)[\s\S]{0,80}(?:重要|关键|方案|假说|路线|hypothesis|proposal|plan)|(?:重要|关键)[\s\S]{0,30}(?:科研|实验|research)/i.test(text))return{level:1,reason:'critical_plan',scope:'research'}
 if(/(?:重大|重要|核心|critical|major)[\s\S]{0,40}(?:架构|重构|迁移|architecture|refactor|migration)/i.test(text))return{level:1,reason:'critical_plan',scope:'architecture'}
 return{level:0,reason:'ordinary_task',scope:'normal'}
}
const textOf=message=>(message?.content??[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
export function bridgeTask(agent){
 const session=agent?.session;if(!session?.snapshotEvents)return null
 const events=session.snapshotEvents();let start=-1
 for(let i=events.length-1;i>=0;i--)if(events[i].type==='turn/start'){start=i;break}
 if(start<0)return null
 const own=events.slice(start),users=own.filter(e=>e.type==='user/message'&&!['dsh-plugin-magi-bridge','runtime-context'].includes(e.data?.source?.kind))
 const user=users.map(e=>textOf(e.data)).join('\n')
 const messages=own.filter(e=>e.type==='assistant/message'),latest=messages.at(-1)
 const candidate=textOf(latest?.data?.message)
 return {id:digest([session.id,events[start].seq??start]),sessionId:String(session.id),reviewTaskId:digest([String(session.id),events[start].seq??start,'active-task']),user,candidate,classification:classifyTask(user)}
}
export function formedCandidate(task){return !!task?.candidate&&task.candidate.length>=80&&(task.classification.reason==='user_explicit'||/(?:候选|方案|计划|proposal|candidate|plan|步骤|迁移|实验)/i.test(task.candidate))}
