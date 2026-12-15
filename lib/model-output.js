/** DSH rc.3 public stream boundary. Never parse text before verifying termination. */
import { randomUUID } from 'node:crypto'
import { hostService } from './runtime-compat.js'
export const MODEL_STATUSES = Object.freeze(['completed','max_tokens','content_filtered','invalid_structure','provider_error','timeout','cancelled','unsupported_capability'])
const codes = {max_tokens:'MAX_TOKENS',content_filtered:'CONTENT_FILTERED',invalid_structure:'INVALID_JSON',provider_error:'STREAM_ERROR',timeout:'TIMEOUT',cancelled:'CANCELLED',unsupported_capability:'UNSUPPORTED_CAPABILITY'}
export function modelFailure(status, diagnostics = {}) {
  const messages = {max_tokens:'模型未完整结束：max-tokens',content_filtered:'模型输出受到 Provider 过滤，未产生有效投票；请检查兼容性或自行选择合适模型。',invalid_structure:'模型 JSON 不符合投票契约',provider_error:'模型流未正常结束',timeout:'模型调用超时',cancelled:'模型调用已取消',unsupported_capability:'模型或宿主不支持请求的能力'}
  return Object.assign(new Error(messages[status]), { code:codes[status], modelStatus:status, diagnostics:{...diagnostics,status} })
}
export function failureStatus(error, signal) {
  const code = String(error?.code ?? '')
  if (/CONTENT_FILTER|SAFETY|MODERATION/i.test(code) || /Provider finish_reason:\s*content_filter\b/i.test(error?.message??'')) return 'content_filtered'
  if (/TIMEOUT|TIMEDOUT/.test(code) || signal?.reason?.name === 'TimeoutError') return 'timeout'
  if (signal?.aborted || /ABORT|CANCEL/.test(code) || error?.name === 'AbortError') return 'cancelled'
  if (/UNSUPPORTED|NO_ADAPTER|MODEL_NOT_FOUND/.test(code)) return 'unsupported_capability'
  if (code === 'MAX_TOKENS') return 'max_tokens'
  if (code === 'INVALID_JSON') return 'invalid_structure'
  return 'provider_error'
}
export function finishStatus(reason) {
  const kind = typeof reason === 'string' ? reason : reason?.kind
  if (['content_filter','content-filter','content_filtered','safety'].includes(kind)) return 'content_filtered'
  if (['length','max_tokens','max-tokens'].includes(kind)) return 'max_tokens'
  if (['aborted','cancelled'].includes(kind)) return 'cancelled'
  if (kind === 'stop' || kind === 'completed') return 'completed'
  return kind === 'error' ? failureStatus(reason.failure) : 'provider_error'
}
export function sumUsage(previous, current) {
  if (!current) return previous ?? null
  const out = {...previous}
  for (const key of ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens']) {
    if (Number.isFinite(current[key]) && current[key] >= 0) out[key] = (out[key] ?? 0) + current[key]
  }
  return Object.keys(out).length ? out : null
}
/** Across requests, a missing usage snapshot/field remains unknown instead of becoming zero. */
export function sumAttemptUsage(previous,current){
  if(previous===undefined)return current??null
  if(!previous||!current)return null
  const sum={}
  for(const key of ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens'])if(Number.isFinite(previous[key])&&Number.isFinite(current[key]))sum[key]=previous[key]+current[key]
  return Object.keys(sum).length?sum:null
}
// IDs/codes only. Provider error prose can contain request bodies or credentials.
const safeId = v => typeof v === 'string' && /^[\w.:/-]{1,160}$/.test(v) ? v : undefined
export async function readModelOutput({ctx,options,requestId=randomUUID(),attemptId=randomUUID(),attempt=1,onDelta}) {
  let raw='', tokens=null, reasoningChars=0, thrown
  const blocks=new Map(), deltas=new Set(), chunkKinds={}, finishes=[], providerRequestIds=new Set()
  const diagnostics={requestId,attemptId,attempt,provider:options.provider,model:options.model,maxOutputTokens:options.maxTokens}
  const hostLlm=hostService(ctx,'llm')
  if(typeof hostLlm?.stream!=='function')throw modelFailure('unsupported_capability',diagnostics)
  try {
    for await (const chunk of hostLlm.stream(options)) {
      if(options.signal?.aborted) throw modelFailure(failureStatus(null,options.signal))
      chunkKinds[chunk.type]=(chunkKinds[chunk.type]??0)+1
      const index=chunk.index??0
      if(chunk.type==='text-delta') { const text=typeof chunk.text==='string'?chunk.text:'';raw+=text;deltas.add(index);blocks.delete(index);onDelta?.(text) }
      if(chunk.type==='block-end'&&chunk.block?.type==='text'&&!deltas.has(index)) blocks.set(index,chunk.block.text??'')
      if(chunk.type==='reasoning-delta')reasoningChars+=(chunk.text??'').length
      if(chunk.type==='error')thrown=chunk.error??chunk.failure??{code:'STREAM_ERROR'}
      if(chunk.type==='tool-call-delta')finishes.push({kind:'tool-calls',status:'provider_error'})
      if(chunk.type==='usage') tokens=sumUsage(null,chunk.usage) // snapshots, never add repeated usage events
      if(chunk.type==='finish') {
        const reason=chunk.reason,kind=typeof reason==='string'?reason:reason?.kind
        finishes.push({kind:safeId(kind)??'unknown',providerFinishReason:/Provider finish_reason:\s*content_filter\b/i.test(reason?.failure?.message??'')?'content_filter':safeId(kind),status:finishStatus(reason),code:safeId(reason?.failure?.code)})
        const id=safeId(reason?.failure?.requestId??chunk.requestId);if(id)providerRequestIds.add(id)
      }
      if(raw.length>200000)throw modelFailure('invalid_structure')
    }
  } catch(error) { thrown=error }
  // A later stop must not erase an earlier filtering/error terminal event.
  const terminal=finishes.find(f=>f.status==='content_filtered')??finishes.find(f=>f.status!=='completed')??finishes.at(-1)
  const status=thrown?failureStatus(thrown,options.signal):terminal?.status??'provider_error'
  Object.assign(diagnostics,{status,finishReason:terminal?.kind??null,finishes,providerRequestIds:[...providerRequestIds],tokens,reasoningChars,chunkKinds,textChars:raw.length})
  if(thrown?.code)diagnostics.providerCode=safeId(thrown.code)
  if(status!=='completed') {const error=modelFailure(status,diagnostics);error.tokens=tokens;throw error}
  return {raw:raw+[...blocks].sort(([a],[b])=>a-b).map(([,v])=>v).join(''),tokens,diagnostics,status}
}
