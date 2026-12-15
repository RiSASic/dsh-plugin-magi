/**
 * Minimal host entry: usable without webServer, connection, UI or optional
 * component packages. Only required services belong in `inject`; Cordis 4.2
 * has no optional inject form, so optional services (webServer, connection,
 * agentDefaultModel) are read through hostService()/ctx.get() when needed.
 */
import {applyCore} from './index.js'
export const name='magi-core'
export const inject=['tools','llm','settings']
export async function apply(ctx,config){await applyCore(ctx,config)}
