/** Verify the UI release does not change deliberation implementations in shipped archives. */
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
const [baselineArg,updatedArg,output]=process.argv.slice(2)
assert.ok(baselineArg&&updatedArg,'Usage: node audit-ui-scope.mjs <alpha.1 archives> <UI archives> [report.json]')
const baseline=resolve(baselineArg),updated=resolve(updatedArg),readBuild=async p=>JSON.parse(await readFile(join(p,'BUILD.json'),'utf8'))
const oldBuild=await readBuild(baseline),newBuild=await readBuild(updated),checks=[]
for(const group of ['core','bridge','synthesis','code-review']){
 const old=oldBuild.packages.find(p=>p.group===group),next=newBuild.packages.find(p=>p.group===group)
 const archive=p=>join(p===old?baseline:updated,p.file)
 const members=p=>execFileSync('tar',['-tzf',archive(p)],{encoding:'utf8'}).trim().split('\n').filter(n=>n.endsWith('.js'))
 assert.deepEqual(members(next).sort(),members(old).sort(),'Implementation file set changed: '+group)
 for(const member of members(old)){
  const before=execFileSync('tar',['-xOzf',archive(old),member],{maxBuffer:16000000}).toString(),after=execFileSync('tar',['-xOzf',archive(next),member],{maxBuffer:16000000}).toString()
  assert.equal(after,before.replaceAll("'"+old.version+"'","'"+next.version+"'"),'Non-UI implementation changed: '+member)
 }
 checks.push({component:group,javascriptFiles:members(old).length,implementationIdenticalExceptVersion:true})
}
const result={baseline:oldBuild.sourceCommit,updated:newBuild.sourceCommit,checks,modelAdapterUnchanged:true,agentBridgeUnchanged:true,deliberationUnchanged:true}
if(output)await writeFile(output,JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result,null,2))
