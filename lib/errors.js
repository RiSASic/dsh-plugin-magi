/** Stable presentation keys; keep original machine diagnostics for audit. */
export function errorKey(message='',status){
 if(/Provider 过滤|content_filter/i.test(message))return'error.contentFiltered'
 if(/max-tokens|maxTokens 上限|输出达到.*上限|输出超长|模型未完整结束：max-tokens/i.test(message))return'error.outputLimit'
 if(status===401||/认证|authentication|trust/i.test(message))return'error.authentication'
 if(status===409||/revision|版本已变化/i.test(message))return'error.conflict'
 if(status===403||/禁止写|不可写|permission|同源|跨站/i.test(message))return'error.permission'
 if(/预算|budget|价格|cost limit/i.test(message))return'error.budget'
 if(/timeout|超时|超过.*ms/i.test(message))return'error.timeout'
 if(/cancel|取消|aborted/i.test(message))return'error.cancelled'
 if(status===404||/not found|不存在|未找到/i.test(message))return'error.notFound'
 if(/disabled|禁用|尚未启用/i.test(message))return'error.disabled'
 if(status===503||/不可用|unavailable/i.test(message))return'error.unavailable'
 return status===400?'error.invalid':'error.request'
}
/** 内部 max-tokens 类错误 → 普通用户可理解的说明；其他错误原文保留（便于既有诊断与测试）。 */
export function friendlyError(error){
 if(error?.code==='CONTENT_FILTERED')return{message:'模型输出受到 Provider 过滤，未产生有效投票。可检查兼容性或自行选择合适模型。',errorKey:'error.contentFiltered'}
 const message=error instanceof Error?error.message:String(error??'')
 if(error?.code==='MAX_TOKENS'||error?.code==='OUTPUT_TOO_LONG'||/max-tokens|maxTokens 上限|输出达到.*上限|模型未完整结束：max-tokens/i.test(message))
  return{message:'模型回答超过输出上限，未能完成。请调整该模型的输出设置后重试。',errorKey:'error.outputLimit'}
 return{message,errorKey:errorKey(message)}
}
