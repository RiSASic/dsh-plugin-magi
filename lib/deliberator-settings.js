import {fields,validateRoute} from './routes.js'
export const DEFAULT_DELIBERATOR_PROMPT='You are MAGI Deliberator, a non-voting report synthesizer. Summarize only the supplied public decision record and frozen evidence. Preserve all three real positions, counts and dissent. Distinguish factual, methodological and value disputes. Propose verification conditions rather than invent facts. Never claim access to hidden reasoning, authorize actions, change votes, or treat confidence as correctness probability. Your narrative is an interpretation, not independent verification.'
export const DEFAULT_DELIBERATOR={enabled:false,mode:'on_demand',route:{mode:'default'},prompt:DEFAULT_DELIBERATOR_PROMPT,passTemperature:false,temperature:0.2,timeoutMs:30000,maxTokens:3000,maxInputTokens:100000,maxCost:null}
export function validateDeliberator(s){
 fields(s,Object.keys(DEFAULT_DELIBERATOR),'Deliberator settings')
 if(typeof s.enabled!=='boolean'||typeof s.passTemperature!=='boolean'||!['off','on_demand','automatic'].includes(s.mode))throw new Error('Invalid Deliberator switch/mode')
 validateRoute(s.route);if(s.route.mode==='legacy')throw new Error('Deliberator route must be default or fixed')
 if(typeof s.prompt!=='string'||!s.prompt.trim()||s.prompt.length>32000)throw new Error('Invalid Deliberator prompt')
 for(const [key,min,max]of [['timeoutMs',10,600000],['maxTokens',64,32000],['maxInputTokens',64,1000000]])if(!Number.isSafeInteger(s[key])||s[key]<min||s[key]>max)throw new Error('Invalid Deliberator '+key)
 if(!Number.isFinite(s.temperature)||s.temperature<0||s.temperature>2)throw new Error('Invalid temperature')
 if(s.maxCost!==null&&(!Number.isFinite(s.maxCost)||s.maxCost<0))throw new Error('Invalid cost limit')
}
