export const name='magi-suite'
export const inject=['magiCore']
export const manifest={name:'dsh-plugin-magi-suite',version:'3.4.0-alpha.2',coreApi:1,coreLine:'3.4'}
export function apply(ctx){
 const dispose=ctx.magiCore.registerComponent(manifest,{suite:{version:manifest.version,components:['core','ui','agent-bridge','synthesis','code-review'],compatibility:'Core API 1 / 3.4.x'}})
 ctx.effect(()=>dispose)
}
