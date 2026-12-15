/** Acquire before any store or tool is created, including a legacy entrypoint. */
import {resolve} from 'node:path'
import {realpath} from 'node:fs/promises'
import {hostService} from './runtime-compat.js'
const key=Symbol.for('dsh-plugin-magi.core-owners')
const owners=globalThis[key]??=new Map()
export function assertNoLegacyConflict(manifest){
 if(manifest.dependencies?.['dsh-plugin-magi']||manifest.dsh?.profile?.bundles?.includes('dsh-plugin-magi'))throw conflict('检测到旧单体 dsh-plugin-magi 请先备份并显式停用或迁移旧单体 再安装 MAGI Suite 数据未删除')
}
const conflict=message=>Object.assign(new Error(message),{code:'MAGI_CORE_CONFLICT'})
export async function acquireCore(ctx,config){
 let entries=[]
 try{entries=[...ctx.get?.('loader')?.entries()??[]]}catch{}
 const legacy=entries.filter(e=>e.options?.name==='dsh-plugin-magi'&&!e.disabled)
 const suite=entries.filter(e=>['dsh-plugin-magi-core','dsh-plugin-magi-suite'].includes(e.options?.name)&&!e.disabled)
 if(legacy.length&&suite.length)throw conflict('旧单体 MAGI 与 Suite 同时启用 拒绝启动第二个 Core 请显式停用旧单体 数据未删除')
 const tools=hostService(ctx,'tools')
 if(tools?.get?.('magi_vote')||tools?.get?.('magi_review_proposal'))throw conflict('MAGI 原生工具已注册 拒绝重复 Core 请检查旧单体与 Suite')
 const path=await realpath(resolve(config.ledgerDir)).catch(()=>resolve(config.ledgerDir))
 if(owners.has(path))throw conflict('同一 MAGI 账本已有 Core 拒绝重复写入')
 const owner={};owners.set(path,owner)
 const off=()=>{if(owners.get(path)===owner)owners.delete(path)}
 try{ctx.effect(()=>off,'magi exclusive core lifetime')}catch(error){off();throw error}
 return off
}
