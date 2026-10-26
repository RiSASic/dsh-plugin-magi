/** Selective local MAGI backup, archive verification and byte-for-byte restore drill. */
import {readFile,writeFile,mkdir,readdir,lstat,cp,chmod,readlink,mkdtemp,rm,realpath} from 'node:fs/promises'
import {join,resolve,relative} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.umask(0o077)
const [outputArg,profileArg,ledgerArg]=process.argv.slice(2)
if(!outputArg||!profileArg||!ledgerArg)throw new Error('Usage: NEW_BACKUP_DIR PROFILE LEDGER_DIR')
const output=resolve(outputArg),profile=await realpath(profileArg),ledger=await realpath(ledgerArg),installed=join(profile,'node_modules/dsh-plugin-magi')
assert.ok(!output.startsWith(profile+'/')&&!output.startsWith(ledger+'/'))
const sha=b=>createHash('sha256').update(b).digest('hex')
async function inventory(root,skipMagi=false){const map={};async function walk(path,rel){if(skipMagi&&rel==='dsh-plugin-magi')return;const st=await lstat(path);if(st.isSymbolicLink())map[rel]='link:'+await readlink(path);else if(st.isFile())map[rel]='sha256:'+sha(await readFile(path));else if(st.isDirectory())for(const name of (await readdir(path)).sort())await walk(join(path,name),rel?rel+'/'+name:name)}await walk(root,'');return map}
await mkdir(output,{mode:0o700});await mkdir(join(output,'old-package'),{mode:0o700})
execFileSync('npm',['pack',installed,'--ignore-scripts','--pack-destination',join(output,'old-package')],{cwd:output,stdio:'pipe'})
const archiveName=(await readdir(join(output,'old-package'))).find(f=>f.endsWith('.tgz')),archive=join(output,'old-package',archiveName)
const entries=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n');let archiveFiles=0
const installedFiles=await inventory(installed),packed={}
for(const entry of entries){assert.ok(entry.startsWith('package/')&&!entry.split('/').includes('..'));if(entry.endsWith('/'))continue;const name=entry.slice(8),bytes=execFileSync('tar',['-xOzf',archive,entry],{maxBuffer:16*1024*1024});packed[name]='sha256:'+sha(bytes);assert.equal(packed[name],installedFiles[name],'Old archive must match installed bytes: '+name);archiveFiles++}
assert.deepEqual(packed,installedFiles,'Old archive must contain every installed file')
const snapshots=[]
for(const [source,name]of [[join(profile,'.magi'),'profile-magi'],[ledger,'ledger'],...['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml','cordis.yml'].map(n=>[join(profile,n),'profile-config/'+n])]){
 if(!await lstat(source).catch(()=>null))continue
 const before=await inventory(source);await mkdir(resolve(output,name,'..'),{recursive:true,mode:0o700});await cp(source,join(output,name),{recursive:true,dereference:false});assert.deepEqual(await inventory(source),before,'Source changed during backup');assert.deepEqual(await inventory(join(output,name)),before,'Backup differs');snapshots.push({source,snapshot:name,files:before})
}
const restore=await mkdtemp(join(tmpdir(),'magi-ui-restore-'));let restoredFiles=0
try{for(const entry of snapshots){const target=join(restore,entry.snapshot);await mkdir(resolve(target,'..'),{recursive:true,mode:0o700});await cp(join(output,entry.snapshot),target,{recursive:true,dereference:false});assert.deepEqual(await inventory(target),entry.files);restoredFiles+=Object.keys(entry.files).length}}finally{await rm(restore,{recursive:true,force:true})}
const otherModules=await inventory(join(profile,'node_modules'),true)
await writeFile(join(output,'other-modules.json'),JSON.stringify(otherModules,null,2)+'\n')
const meta=JSON.parse(await readFile(join(installed,'package.json'),'utf8'))
const manifest={createdAt:new Date().toISOString(),profile,ledger,oldVersion:meta.version,archive:'old-package/'+archiveName,archiveSha256:sha(await readFile(archive)),archiveFiles,snapshots,otherModulesEntries:Object.keys(otherModules).length,restoreCheck:{passed:true,files:restoredFiles}}
await writeFile(join(output,'backup.json'),JSON.stringify(manifest,null,2)+'\n')
async function protect(path){const s=await lstat(path);if(s.isSymbolicLink())return;await chmod(path,s.isDirectory()?0o700:0o600);if(s.isDirectory())for(const n of await readdir(path))await protect(join(path,n))}await protect(output)
console.log(JSON.stringify({backup:output,oldVersion:meta.version,archiveFiles,restoreCheck:manifest.restoreCheck,otherModulesEntries:manifest.otherModulesEntries}))
