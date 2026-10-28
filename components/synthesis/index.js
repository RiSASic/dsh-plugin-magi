import {DeliberatorService} from './deliberator.js'
export const name='magi-synthesis'
export const inject=['magiCore']
export const manifest={name:'dsh-plugin-magi-synthesis',version:'3.4.0-alpha.3',coreApi:1,coreLine:'3.4'}
export async function apply(ctx){
 const core=ctx.magiCore
 const {assertComponentCompatibility}=await import('../../lib/component-sdk.js');assertComponentCompatibility(core,manifest)
 const service=await new DeliberatorService(core.synthesisEnvironment()).init()
 try{const unregister=core.registerComponent(manifest,{synthesizer:service},{synthesis:{DeliberatorService}});ctx.effect(()=>()=>{unregister();service.dispose()})}catch(error){service.dispose();throw error}
}

export {DeliberatorService} from './deliberator.js'
