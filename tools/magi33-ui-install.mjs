/** Explicit authorized local update. Keeps the original runtime environment only in memory. */
import {readFile,writeFile,readdir,lstat,readlink,open,cp} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.umask(0o077)
const [rootArg,archiveArg,pidArg]=process.argv.slice(2)
if(!rootArg||!archiveArg||!/^\d+$/.test(pidArg||''))throw new Error('Usage: VERIFIED_BACKUP ARCHIVE WEB_PID')
const root=resolve(rootArg),archive=resolve(archiveArg),pid=Number(pidArg),backup=JSON.parse(await readFile(join(root,'backup.json'),'utf8')),profile=backup.profile
const sha=b=>createHash('sha256').update(b).digest('hex'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const argv=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0').filter(Boolean),node=await readlink('/proc/'+pid+'/exe'),cwd=await readlink('/proc/'+pid+'/cwd'),cli=argv.find(v=>v.endsWith('/@deepseek-ai/dsh/lib/bin.js'))
assert.ok(cli&&argv.includes('web'),'PID must be an explicitly identified DSH Web host');assert.equal(cwd,profile)
const env=Object.fromEntries((await readFile('/proc/'+pid+'/environ','utf8')).split('\0').filter(Boolean).map(line=>{const n=line.indexOf('=');return [line.slice(0,n),line.slice(n+1)]}))
const plan={profile,node,cli,cwd,args:['web','--no-open'],originalPid:pid,originalArgv:argv,createdAt:new Date().toISOString()}
await writeFile(join(root,'runtime.json'),JSON.stringify(plan,null,2)+'\n')
const before=JSON.parse(await readFile(join(root,'other-modules.json'),'utf8'))
async function inventory(path,prefix='',skipMagi=false){const found={};async function walk(p,r){if(skipMagi&&r==='dsh-plugin-magi')return;const st=await lstat(p);if(st.isSymbolicLink())found[r]='link:'+await readlink(p);else if(st.isFile())found[r]='sha256:'+sha(await readFile(p));else if(st.isDirectory())for(const n of(await readdir(p)).sort())await walk(join(p,n),r?r+'/'+n:n)}await walk(path,prefix);return found}
for(const entry of backup.snapshots)assert.deepEqual(await inventory(entry.source),entry.files,'Backup is stale; make a new backup before stopping Web')
const modules=join(profile,'node_modules'),log=await open(join(root,'installation.log'),'a',0o600)
const installerEnv={...env,PATH:(process.env.MAGI_PNPM_BIN?resolve(process.env.MAGI_PNPM_BIN)+':':'')+env.PATH,npm_config_ignore_scripts:'true',npm_config_offline:'true'}
async function installer(file,lockOnly=false){const child=spawn(node,[cli,'plugin','--profile','web','add',file,'--ignore-scripts','--offline','--save-exact',...(lockOnly?['--lockfile-only']:[])],{cwd,env:installerEnv,stdio:['ignore',log.fd,log.fd]});return new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve)})}
// Compare maps without relying on tar traversal ordering.
async function matches(file){const {execFileSync}=await import('node:child_process');const current=await inventory(join(modules,'dsh-plugin-magi')),names=execFileSync('tar',['-tzf',file],{encoding:'utf8'}).trim().split('\n');let count=0;for(const n of names){assert.ok(n.startsWith('package/')&&!n.split('/').includes('..'));if(n.endsWith('/'))continue;count++;if(current[n.slice(8)]!=='sha256:'+sha(execFileSync('tar',['-xOzf',file,n],{maxBuffer:16*1024*1024})))return false}return count===Object.keys(current).length}
async function restoreLinks(){const child=spawn(node,[new URL('./magi33-restore-peer-links.mjs',import.meta.url).pathname,root,'--apply'],{cwd,env:installerEnv,stdio:['ignore',log.fd,log.fd]});const status=await new Promise((r,j)=>{child.on('error',j);child.on('exit',r)});assert.equal(status,0,'Peer link restoration failed')}
async function update(file){let status=await installer(file);if(status!==0){assert.ok(await matches(file),'Installer failed before installing a complete archive');status=await installer(file,true)}assert.equal(status,0,'Official installer could not finish');assert.ok(await matches(file),'Installed archive bytes differ');await restoreLinks();const after=await inventory(modules,'',true);const changes=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(n=>before[n]!==after[n]);assert.ok(changes.length===0,'Other dependency paths changed: '+changes.slice(0,20).join(', '))}
async function start(){const runtimeLog=await open(join(root,'web-runtime.log'),'a',0o600),offset=(await runtimeLog.stat()).size;const child=spawn(node,[cli,...plan.args],{cwd,env,detached:true,stdio:['ignore',runtimeLog.fd,runtimeLog.fd]});child.unref();await runtimeLog.close();for(let n=0;n<450;n++){const text=(await readFile(join(root,'web-runtime.log'))).subarray(offset).toString();if(/http:\/\/127\.0\.0\.1:3080\/\?token=/.test(text)){await writeFile(join(root,'launcher.json'),JSON.stringify({pid:child.pid,startedAt:new Date().toISOString()})+'\n');return child.pid}await sleep(100)}throw new Error('No Web startup URL observed; inspect protected runtime log')}
let stopped=false,installed=false
try{
 process.kill(pid,'SIGTERM')
 for(let n=0;n<150;n++){if(!await lstat('/proc/'+pid).catch(()=>null))break;await sleep(100);if(n===149)throw new Error('Web did not stop gracefully; forced kill prohibited')}
 stopped=true
 await update(archive);installed=true
 const launcherPid=await start();stopped=false
 for(const name of ['cordis.patch.yml','cordis.yml','pnpm-workspace.yaml'])assert.deepEqual(await readFile(join(profile,name)),await readFile(join(root,'profile-config',name)))
 await writeFile(join(root,'installation-result.json'),JSON.stringify({installed:true,archive,archiveSha256:sha(await readFile(archive)),officialInstaller:true,otherModuleEntriesUnchanged:Object.keys(before).length,launcherPid,url:'http://127.0.0.1:3080',runtimeEnvironmentWrittenToDisk:false},null,2)+'\n')
 console.log(JSON.stringify({installed:true,url:'http://127.0.0.1:3080',launcherPid,otherModulesUnchanged:true}))
}catch(error){
 await writeFile(join(root,'installation-error.txt'),String(error.stack)+'\n')
 if(stopped){await update(join(root,backup.archive));for(const name of ['package.json','pnpm-lock.yaml'])await cp(join(root,'profile-config',name),join(profile,name));await start();console.error('Installation failed; previous archive restored and Web restarted. Details in protected installation-error.txt.')}
 throw error
}finally{await log.close()}
