/** Minimal host entry: usable without webServer, connection, UI or optional component packages. */
import {applyCore} from './index.js'
export const name='magi-core'
export const inject=['tools','llm','agentDefaultModel','settings']
export async function apply(ctx,config){await applyCore(ctx,config)}
