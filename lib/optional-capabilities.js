/** Explicit optional-service boundary; no fallback can authorize execution. */
export class OptionalCapabilities {
  constructor(logger) { this.states = Object.fromEntries(['evidence','critique','synthesis','trace','usage','policy','persistence','recovery'].map(name=>[name,{status:'not_requested'}])); this.logger = logger }
  degrade(name, error) {
    this.states[name] = { status: 'degraded', code: error?.code ?? 'CAPABILITY_UNAVAILABLE', message: String(error?.message ?? error).slice(0, 400) }
    this.logger?.warn?.(`[magi] capability=${name} code=${this.states[name].code}`)
  }
  async attempt(name, operation, {timeoutMs=5000,signal,onTimeout} = {}) {
    this.states[name] = { status: 'running' }
    let timer, abort
    const stopped = new Promise((_,reject) => {
      abort=()=>reject(Object.assign(new Error('可选增强已取消'),{code:'CANCELLED'}))
      signal?.addEventListener('abort',abort,{once:true})
      if(signal?.aborted)abort()
      timer=setTimeout(()=>{onTimeout?.();reject(Object.assign(new Error('可选增强超时'),{code:'CAPABILITY_TIMEOUT'}))},timeoutMs)
    })
    try { const value = await Promise.race([Promise.resolve().then(operation),stopped]); this.states[name] = { status: 'complete' }; return value }
    catch (error) { this.degrade(name, error); return undefined }
    finally { clearTimeout(timer); signal?.removeEventListener('abort',abort) }
  }
  snapshot() { return structuredClone(this.states) }
}
/** Unavailable enhancements keep their API registered with an explicit 503. */
export async function optionalService(name, initialize, logger) {
  try { return await initialize() }
  catch (cause) {
    logger?.warn?.(`[magi] optional service unavailable: ${name}`)
    const error = () => Object.assign(new Error(`${name} 暂不可用`), { code: 'CAPABILITY_UNAVAILABLE', status: 503, cause })
    return new Proxy({ unavailable: true, dispose() {} }, { get(target, key) {
      if (key === 'then') return undefined
      if (key in target) return target[key]
      return () => { throw error() }
    } })
  }
}
