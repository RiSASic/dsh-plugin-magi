/** Real isolated DSH conflict drill. Never installs a monolith into production. */
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,symlink,writeFile,readFile,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {initProfile} from '@deepseek-ai/dsh-app-boot'
import {installSuite,prepareOverrides} from './install-components.mjs'
const source=fileURLToPath(new URL('..',import.meta.url)),directory=resolve(process.argv[2]??'dist/magi101'),old=resolve(process.argv[3]??'dist/dsh-plugin-magi-3.4.0-alpha.1.tgz'),home=await mkdtemp(join(tmpdir(),'magi101-conflict-')),profile=join(home,'profiles/web'),cli=fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/lib/bin.js')),artifacts=resolve(process.env.MAGI_ARTIFACT_DIR??'release-artifacts/magi101/conflict')
const env={...process.env,HOME:home,DSH_HOME:home,npm_config_ignore_scripts:'true',npm_config_offline:'true',npm_config_verify_deps_before_run:'false'}
let host,log='';const sleep=ms=>new Promise(r=>setTimeout(r,ms))
try{
 await mkdir(join(home,'profiles'));await symlink(join(source,'node_modules'),join(home,'node_modules'));await symlink(join(source,'node_modules'),join(home,'profiles/node_modules'));initProfile(profile,['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app']);await installSuite({profile,directory,cli,env})
 const path=join(profile,'package.json'),before=await readFile(path,'utf8'),fake=JSON.parse(before);fake.dependencies['dsh-plugin-magi']='old';await writeFile(path,JSON.stringify(fake));const workspace=await readFile(join(profile,'pnpm-workspace.yaml'))
 await assert.rejects(prepareOverrides(profile,directory),e=>e.code==='MAGI_CORE_CONFLICT');assert.deepEqual(await readFile(join(profile,'pnpm-workspace.yaml')),workspace);await writeFile(path,before)
 execFileSync(process.execPath,[cli,'plugin','--profile','web','add',old,'--ignore-scripts','--offline','--save-exact'],{cwd:home,env,stdio:'pipe',timeout:120000})
 await writeFile(join(home,'probe.mjs'),`export const inject=['tools','webServer','connection','connection:authentication'];export function apply(ctx){let attempts=0;const register=ctx.tools.register.bind(ctx.tools);ctx.tools.register=function(t){if(t.name==='magi_vote')attempts++;return register(t)};ctx.effect(()=>()=>{ctx.tools.register=register});ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/conflict',handler:(req,res)=>{const denied=ctx.connection.admit(req).rejection;if(denied!==undefined){res.writeHead(denied);return res.end()}res.setHeader('content-type','application/json');res.end(JSON.stringify({attempts,modularCore:ctx.get('magiCore')?.version==='1.2.0-rc.1',coreVersion:ctx.get('magiCore')?.version,voteTool:!!ctx.tools.get('magi_vote'),entries:[...ctx.get('loader').entries()].filter(e=>String(e.options.id).startsWith('magi')).map(e=>({id:e.options.id,name:e.options.name,disabled:e.disabled}))}))}}))}`)
 await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([{insert:[{id:'conflict-probe',name:join(home,'probe.mjs')}]},...['magi','magi-core'].map(id=>({id,disabled:false,config:{llmMode:'stub',stubDelayMs:0,dataDir:join(home,'data'),ledgerDir:join(home,'ledger')}}))]))
 host=spawn(process.execPath,[cli,'--profile','web','--host','127.0.0.1','--port','0','--no-open'],{cwd:home,env,stdio:['ignore','pipe','pipe']});host.stdout.on('data',d=>log+=d);host.stderr.on('data',d=>log+=d)
 let url;for(let i=0;i<450;i++){url=log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0];if(url)break;if(host.exitCode!==null)break;await sleep(100)}assert.ok(url,'Isolated Host startup')
 const login=await fetch(url,{redirect:'manual'}),cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');await sleep(300)
 const response=await fetch(new URL('/conflict',url),{headers:{cookie}}),state=await response.json();assert.ok(state.attempts<=1,JSON.stringify(state));assert.equal(state.modularCore,false,JSON.stringify(state)+' '+log.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-2500));assert.ok(/旧单体|已注册|重复 Core/.test(log),'Clear runtime conflict error')
 await mkdir(artifacts,{recursive:true});const result={passed:true,host:'0.4.0-rc.1',installerPreflightRejected:true,profileUnchangedOnPreflight:true,legacyVersion:JSON.parse(execFileSync('tar',['-xOzf',old,'package/package.json'])).version,modularCoreRejected:true,...state,externalModelCalls:0};await writeFile(join(artifacts,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally{if(host&&host.exitCode===null){const exited=once(host,'exit');host.kill('SIGTERM');await Promise.race([exited,sleep(10000)]);assert.notEqual(host.exitCode,null)}await rm(home,{recursive:true,force:true})}
