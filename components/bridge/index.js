import {AgentBridge} from './agent-bridge.js'
import {assertComponentCompatibility} from '../../lib/component-sdk.js'
export const name='magi-agent-bridge'
export const inject=['magiCore','tools']
export const manifest={name:'dsh-plugin-magi-agent-bridge',version:'3.4.0-alpha.3',coreApi:1,coreLine:'3.4'}
export async function apply(ctx){
 const core=ctx.magiCore;assertComponentCompatibility(core,manifest)
 const bridge=await new AgentBridge({...core.bridgeEnvironment(),ctx}).init()
 try{bridge.install();const unregister=core.registerComponent(manifest,{agentBridge:bridge});ctx.effect(()=>()=>{unregister();return bridge.dispose()})}catch(error){bridge.dispose();throw error}
}
