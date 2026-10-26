import {readFile} from 'node:fs/promises'
import {normalizeLanguage} from './language.js'
const resources=Object.fromEntries(await Promise.all(['zh-CN','en','ja'].map(async lang=>[lang,JSON.parse(await readFile(new URL('../locale/'+lang+'.json',import.meta.url),'utf8'))])))
export function translate(key,language='zh-CN'){
 const value=resources[normalizeLanguage(language)]?.[key]??resources['zh-CN'][key]
 return typeof value==='string'?value:(normalizeLanguage(language)==='ja'?'表示できません':normalizeLanguage(language)==='en'?'Unavailable':'暂不可用')
}
export function reportLabels(language){return Object.fromEntries(['title','originalDissent','unitSummaries','dissentSummary','agreements','disagreements','factualDisputes','methodDisputes','valueDisputes','evidenceGaps','recommendedNextSteps','questionsForUser','limitations','evidenceReferences'].map(k=>[k,translate('synthesis.'+k,language)]))}
