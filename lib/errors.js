/** Stable presentation keys; keep original machine diagnostics for audit. */
export function errorKey(message='',status){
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
