/** Read-only restart gate. Emits counts, never session bodies, credentials or login URLs. */
import {readFile,readdir,readlink,lstat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {zstdDecompressSync} from 'node:zlib'
import assert from 'node:assert/strict'
const [profileArg,pidArg]=process.argv.slice(2),profile=resolve(profileArg),home=resolve(profile,'../..'),pid=Number(pidArg)
const cwd=await readlink('/proc/'+pid+'/cwd')
const argv=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0');assert.ok(argv.some(a=>a.endsWith('/@deepseek-ai/dsh/lib/bin.js'))&&argv.includes('web'))
const environment=Object.fromEntries((await readFile('/proc/'+pid+'/environ','utf8')).split('\0').filter(Boolean).map(v=>{const i=v.indexOf('=');return[v.slice(0,i),v.slice(i+1)]})),selected=argv.includes('--profile')?argv[argv.indexOf('--profile')+1]:'web'
assert.equal(resolve(environment.DSH_HOME??join(environment.HOME,'.dsh'),'profiles',selected),profile,'Wrong effective production Profile')
assert.ok(execFileSync('ss',['-ltnp'],{encoding:'utf8'}).split('\n').some(l=>l.includes(':3080')&&l.includes('pid='+pid+',')),'Target is not the production listener')
let sessions=0,openTurns=0,pendingApprovals=0,runningMagi=0
async function scan(dir){
 const entries=await readdir(dir,{withFileTypes:true}),logs=entries.filter(e=>e.isFile()&&e.name.endsWith('.zstd')).sort((a,b)=>(b.name.includes('.v4.')?4:b.name.includes('.v3.')?3:0)-(a.name.includes('.v4.')?4:a.name.includes('.v3.')?3:0))
 if(logs.length){const lines=zstdDecompressSync(await readFile(join(dir,logs[0].name))).toString().split('\n').filter(Boolean);let turn=false,pending=new Set()
  for(const line of lines){const e=JSON.parse(line);if(e.type==='turn/start')turn=true;if(e.type==='turn/end'){turn=false;pending.clear()}if(e.type==='approval/asked')pending.add((e.data??e).id);if(e.type==='approval/decided')pending.delete((e.data??e).id)}
  sessions++;if(turn)openTurns++;pendingApprovals+=pending.size
 }
 for(const e of entries)if(e.isDirectory())await scan(join(dir,e.name))
}
await scan(join(home,'sessions'))
for(const [file,key]of [['v32/deliberations.json','traces'],['v33/syntheses.json','reports'],['v3/reviews.json','tasks']]){const state=await readFile(join(profile,'.magi/settings',file),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return{};throw e});runningMagi+=Object.values(state[key]??{}).filter(v=>v.busy||['running','queued'].includes(v.status)).length}
for(const name of await readdir(join(home,'../.magi/vote-recovery')).catch(e=>{if(e.code==='ENOENT')return[];throw e})){
 const checkpoint=JSON.parse(await readFile(join(home,'../.magi/vote-recovery',name),'utf8'))
 if(checkpoint.state==='running')runningMagi++
}
const children=(await readFile('/proc/'+pid+'/task/'+pid+'/children','utf8')).trim(),outbound=execFileSync('ss',['-tpn'],{encoding:'utf8'}).split('\n').filter(l=>l.includes('pid='+pid+',')&&!l.split(/\s+/)[3]?.endsWith(':3080'))
const report={targetMatches:true,sessions,openTurns,pendingApprovals,runningMagi,childTasks:children?children.split(/\s+/).length:0,outboundRequests:outbound.length}
console.log(JSON.stringify(report))
assert.equal(openTurns,0,'Active Agent turn: cannot safely restart');assert.equal(pendingApprovals,0,'Pending approval: cannot safely restart');assert.equal(runningMagi,0,'Active MAGI task: cannot safely restart');assert.equal(children,'','Host has child tasks');assert.equal(outbound.length,0,'Host has outbound requests')
