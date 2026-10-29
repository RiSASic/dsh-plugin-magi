/** Restart only the identified production Web launcher. Never stop unrelated Node processes. */
import {readFile,writeFile,readdir,open} from 'node:fs/promises'
import {join,resolve,basename} from 'node:path'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
const [rootArg,action]=process.argv.slice(2);if(!rootArg||!['start','stop'].includes(action))throw new Error('Usage: BACKUP_ROOT start|stop')
const root=resolve(rootArg),plan=JSON.parse(await readFile(join(root,'runtime.json'),'utf8'))
async function processes(){const found=[];for(const name of await readdir('/proc')){if(!/^\d+$/.test(name))continue;try{const argv=(await readFile('/proc/'+name+'/cmdline','utf8')).split('\0').filter(Boolean);const cwd=await import('node:fs/promises').then(fs=>fs.readlink('/proc/'+name+'/cwd'));if(cwd===plan.cwd&&basename(argv[0]??'')==='node'&&argv.includes('web')&&(argv.includes(plan.cli)||argv.includes(plan.launcherScript)))found.push(Number(name))}catch{}}return found}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
if(action==='stop'){
 const pids=await processes();for(const pid of pids)process.kill(pid,'SIGTERM')
 for(let n=0;n<100;n++){if(!(await processes()).length){console.log(JSON.stringify({stopped:pids}));process.exit(0)}await sleep(100)}
 throw new Error('Target Web did not stop gracefully; no forced kill performed')
}
assert.equal((await processes()).length,0,'An identified Web host is still running')
const env=JSON.parse(await readFile(join(root,'runtime-env.json'),'utf8')),log=await open(join(root,'web-runtime.log'),'a',0o600)
const initialLogBytes=(await log.stat()).size
const child=spawn(plan.node,[...(plan.nodeArgs??[]),plan.cli,...plan.args],{cwd:plan.cwd,env,detached:true,stdio:['ignore',log.fd,log.fd]});child.unref();await log.close()
await writeFile(join(root,'launcher.json'),JSON.stringify({pid:child.pid,startedAt:new Date().toISOString()})+'\n',{mode:0o600})
for(let n=0;n<300;n++){const text=(await readFile(join(root,'web-runtime.log'))).subarray(initialLogBytes).toString('utf8');if(text.match(/http:\/\/127\.0\.0\.1:3080\/\?token=[^\s\u001b]+/)){console.log(JSON.stringify({launcherPid:child.pid,url:'http://127.0.0.1:3080',ready:true}));process.exit(0)}await sleep(100)}
throw new Error('Web startup URL not observed; inspect protected web-runtime.log')
