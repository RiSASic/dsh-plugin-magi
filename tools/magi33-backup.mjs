/** Explicit local deployment backup. No network, no plugin code writes, no secret output. */
import {readFile,writeFile,mkdir,readdir,lstat,cp,chmod,readlink,mkdtemp,rm} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {Settings31} from '../lib/settings31.js'
import {Settings32} from '../lib/settings32.js'
import {normalizeConfig} from '../lib/config.js'
const option=k=>process.argv[process.argv.indexOf(k)+1]
if(!process.argv.includes('--output')||!process.argv.includes('--profile')||!process.argv.includes('--old-archive')||!process.argv.includes('--ledger'))throw new Error('Required: --output NEW_DIR --profile PROFILE --old-archive ARCHIVE --ledger LEDGER')
const output=resolve(option('--output')),profile=resolve(option('--profile')),ledger=resolve(option('--ledger')),oldArchive=resolve(option('--old-archive')),home=resolve(profile,'../..')
assert.notEqual(output,profile);assert.notEqual(output,home)
const hash=b=>createHash('sha256').update(b).digest('hex')
async function fingerprint(root){const found={};async function walk(path,rel){const st=await lstat(path);if(st.isSymbolicLink())found[rel]={kind:'link',target:await readlink(path)};else if(st.isDirectory()){found[rel]={kind:'directory'};for(const entry of (await readdir(path)).sort())await walk(join(path,entry),rel?rel+'/'+entry:entry)}else if(st.isFile())found[rel]={kind:'file',sha256:hash(await readFile(path)),bytes:st.size};else throw new Error('Unsupported file type in backup')}await walk(root,'');return found}
async function protect(path){const st=await lstat(path);if(st.isSymbolicLink())return;await chmod(path,st.isDirectory()?0o700:0o600);if(st.isDirectory())for(const file of await readdir(path))await protect(join(path,file))}
await mkdir(output,{mode:0o700})
await mkdir(join(output,'snapshots'),{mode:0o700})
const roots=[join(profile,'.magi'),ledger,...['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml','cordis.yml'].map(p=>join(profile,p)),...['.credentials.yaml','settings.yaml','settings.yaml.imported','storages','state'].map(p=>join(home,p))]
const sources=[...new Set(roots)].filter(p=>p!==output),entries=[]
for(const source of sources){if(!await lstat(source).catch(()=>null))continue;const index=entries.length,snapshot='snapshots/'+index,before=await fingerprint(source);await cp(source,join(output,snapshot),{recursive:true,dereference:false,preserveTimestamps:true});assert.deepEqual(await fingerprint(source),before,'Source changed during backup');assert.deepEqual(await fingerprint(join(output,snapshot)),before,'Backup bytes differ');await protect(join(output,snapshot));entries.push({source,snapshot,files:before})}
await cp(oldArchive,join(output,'magi-3.1.0-alpha.1.tgz'));await chmod(join(output,'magi-3.1.0-alpha.1.tgz'),0o600)
const archiveHash=hash(await readFile(oldArchive));assert.equal(hash(await readFile(join(output,'magi-3.1.0-alpha.1.tgz'))),archiveHash)
// Validate the re-installable archive against every currently installed file; root dirs are allowed.
const inventory=execFileSync('tar',['-tzf',oldArchive],{encoding:'utf8'}).trim().split('\n');const installed=join(profile,'node_modules','dsh-plugin-magi');let archiveFiles=0
for(const entry of inventory){assert.ok(entry.startsWith('package/')&&!entry.split('/').includes('..'));if(entry.endsWith('/'))continue;const bytes=execFileSync('tar',['-xOzf',oldArchive,entry],{maxBuffer:16*1024*1024});assert.equal(hash(bytes),hash(await readFile(join(installed,entry.slice(8)))),'Old archive differs from installed source');archiveFiles++}
const oldMeta=JSON.parse(execFileSync('tar',['-xOzf',oldArchive,'package/package.json'],{encoding:'utf8'}));assert.equal(oldMeta.version,'3.1.0-alpha.1')
const restore=await mkdtemp(join(tmpdir(),'magi33-restore-'));let restoreFiles=0,migration
try{
 for(const entry of entries){const target=join(restore,entry.snapshot);await mkdir(resolve(target,'..'),{recursive:true,mode:0o700});await cp(join(output,entry.snapshot),target,{recursive:true,dereference:false});assert.deepEqual(await fingerprint(target),entry.files,'Restored snapshot differs');restoreFiles+=Object.values(entry.files).filter(f=>f.kind==='file').length}
 const dataEntry=entries.find(e=>e.source===join(profile,'.magi'));assert.ok(dataEntry,'MAGI settings root missing')
 const settingsDir=join(restore,dataEntry.snapshot,'settings'),original=await fingerprint(settingsDir),config=normalizeConfig({}).config
 const p31=await new Settings31({dir:settingsDir,config}).init(),p32=await new Settings32(settingsDir).init(),first31=p31.snapshot(),first32=p32.snapshot()
 assert.deepEqual((await new Settings31({dir:settingsDir,config}).init()).snapshot(),first31);assert.deepEqual((await new Settings32(settingsDir).init()).snapshot(),first32)
 const after=await fingerprint(settingsDir);for(const [name,value]of Object.entries(original))if(name&&!['preferences31.json','preferences32.json'].includes(name))assert.deepEqual(after[name],value,'Legacy data changed during migration')
 assert.equal(first31.settings.deliberator.enabled,false)
 if(!original['preferences32.json'])assert.equal(first32.settings.deliberation.enabled,false)
 const ledgerEntry=entries.find(e=>e.source===ledger);let ledgerRows=0;if(ledgerEntry&&ledgerEntry.files['ledger.jsonl'])for(const line of (await readFile(join(restore,ledgerEntry.snapshot,'ledger.jsonl'),'utf8')).split('\n').filter(Boolean)){JSON.parse(line);ledgerRows++}
 migration={idempotent:true,legacyFilesPreserved:true,deliberatorDefaultOff:true,ledgerRows,profileSettingsFiles:Object.keys(original).length}
}finally{await rm(restore,{recursive:true,force:true})}
const manifest={schemaVersion:1,createdAt:new Date().toISOString(),profile,ledger,home,oldVersion:oldMeta.version,oldArchive:'magi-3.1.0-alpha.1.tgz',oldArchiveSha256:archiveHash,oldArchiveFiles:archiveFiles,entries,restoreCheck:{passed:true,files:restoreFiles},migration}
await writeFile(join(output,'backup.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600})
console.log(JSON.stringify({backup:output,oldVersion:oldMeta.version,oldArchiveFiles:archiveFiles,restoredFiles:restoreFiles,restoreCheck:true,migration},null,2))
