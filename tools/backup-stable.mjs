/** Full private snapshot and restore rehearsal before an explicitly authorized deployment. */
import assert from 'node:assert/strict'
import {cp,mkdir,readFile,writeFile,readlink,rm,mkdtemp} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {inventory} from './install-stable.mjs'
process.umask(0o077)
const [profileArg,ledgerArg,archivesArg,outputArg,pidArg]=process.argv.slice(2)
if(!pidArg)throw new Error('Usage: profile ledger original-archives new-private-backup pid')
const profile=await import('node:fs/promises').then(fs=>fs.realpath(profileArg)),ledger=resolve(ledgerArg),archives=resolve(archivesArg),output=resolve(outputArg),pid=Number(pidArg)
await mkdir(output,{mode:0o700});await mkdir(join(output,'snapshots'),{mode:0o700});const entries=[]
for(const [name,source]of [['profile',profile],['ledger',ledger],['archives',archives]]){
 const files=await inventory(source),snapshot=join(output,'snapshots',name)
 await cp(source,snapshot,{recursive:true,dereference:false,verbatimSymlinks:true,preserveTimestamps:true});assert.deepEqual(await inventory(snapshot),files);assert.deepEqual(await inventory(source),files,'Source changed while backing up')
 entries.push({name,source,snapshot,files})
}
const scratch=await mkdtemp(join(tmpdir(),'magi101-restore-'))
try{for(const entry of entries){const target=join(scratch,entry.name);await cp(entry.snapshot,target,{recursive:true,dereference:false,verbatimSymlinks:true});assert.deepEqual(await inventory(target),entry.files)}}finally{await rm(scratch,{recursive:true,force:true})}
const argv=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0').filter(Boolean),cli=argv.find(a=>a.endsWith('/@deepseek-ai/dsh/lib/bin.js'));assert.ok(cli)
const env=Object.fromEntries((await readFile('/proc/'+pid+'/environ','utf8')).split('\0').filter(Boolean).map(s=>{const i=s.indexOf('=');return[s.slice(0,i),s.slice(i+1)]}))
await writeFile(join(output,'runtime-env.json'),JSON.stringify(env),{mode:0o600})
await writeFile(join(output,'runtime.json'),JSON.stringify({node:await readlink('/proc/'+pid+'/exe'),nodeArgs:argv.slice(1,argv.indexOf(cli)),cli,args:argv.slice(argv.indexOf(cli)+1),cwd:await readlink('/proc/'+pid+'/cwd'),launcherScript:join(env.HOME,'.npm-global/bin/dsh')},null,2),{mode:0o600})
await writeFile(join(output,'backup.json'),JSON.stringify({createdAt:new Date().toISOString(),restoreVerified:true,entries},null,2),{mode:0o600})
console.log(JSON.stringify({backup:output,restoreVerified:true,entries:entries.map(e=>({name:e.name,items:Object.keys(e.files).length}))}))
