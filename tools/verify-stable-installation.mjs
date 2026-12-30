/** Verify installed bytes, historical data preservation and unchanged unrelated plugins. */
import {readFile,readdir,realpath}from'node:fs/promises'
import {join,resolve}from'node:path'
import {createHash}from'node:crypto'
import assert from'node:assert/strict'
import {cleanLegacyLimits} from './clean-legacy-config.mjs'
import {createRequire} from 'node:module'
import {inventory,verifyPackages}from'./install-stable.mjs'
const [profileArg,directoryArg,backupArg,cliArg]=process.argv.slice(2),profile=resolve(profileArg),directory=resolve(directoryArg),backup=resolve(backupArg),cli=resolve(cliArg),sha=b=>createHash('sha256').update(b).digest('hex')
await verifyPackages(profile,directory,cli)
const build=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8')),manifest=JSON.parse(await readFile(join(backup,'backup.json'),'utf8')),oldProfile=manifest.entries.find(e=>e.name==='profile'),oldLedger=manifest.entries.find(e=>e.name==='ledger')
const before=oldProfile.files,after=await inventory(join(profile,'node_modules')),prefix='node_modules/'
const allowed=p=>/^dsh-plugin-magi(?:-|\/|$)/.test(p)||['.modules.yaml','.pnpm-workspace-state-v1.json','.pnpm/lock.yaml'].includes(p)||/^\.pnpm\/dsh-plugin-magi(?:-|@)/.test(p)||/^\.ignored\/dsh-plugin-magi(?:-|\/|$)/.test(p)
const oldModules=Object.fromEntries(Object.entries(before).filter(([n])=>n.startsWith(prefix)).map(([n,v])=>[n.slice(prefix.length),v]))
assert.deepEqual([...new Set([...Object.keys(oldModules),...Object.keys(after)])].filter(n=>oldModules[n]!==after[n]&&!allowed(n)),[],'Unrelated plugin files changed')
for(const name of ['cordis.patch.yml','cordis.yml','.magi/settings/settings.json','.magi/settings/preferences31.json','.magi/settings/v3/policy.json','.magi/settings/v3/profiles.json']){
 if(before[name]){
  const actual=await readFile(join(profile,name)),original=await readFile(join(oldProfile.snapshot,name))
  if(process.argv.includes('--legacy-cleanup')&&name==='cordis.patch.yml'){
   const yaml=createRequire(cli)('js-yaml'),expected=yaml.load(original.toString());for(const e of expected)if(e.id==='magi'||e.id?.startsWith('magi-'))e.config=cleanLegacyLimits(e.config);assert.deepEqual(yaml.load(actual.toString()),expected,'Unexpected Host patch change')
  }else if(process.argv.includes('--legacy-cleanup')&&['.magi/settings/settings.json','.magi/settings/preferences31.json','.magi/settings/v3/policy.json'].includes(name))assert.deepEqual(JSON.parse(actual),cleanLegacyLimits(JSON.parse(original)),'Unexpected effective config change '+name)
  else assert.equal('sha256:'+sha(actual),before[name],'Configuration or persona manifest changed '+name)
 }

}
const oldMeta=JSON.parse(await readFile(join(oldProfile.snapshot,'package.json'),'utf8')),meta=JSON.parse(await readFile(join(profile,'package.json'),'utf8'));for(const [n,v]of Object.entries(oldMeta.dependencies))if(!n.startsWith('dsh-plugin-magi'))assert.equal(meta.dependencies[n],v);assert.deepEqual(meta.dsh.profile.bundles,oldMeta.dsh.profile.bundles)
const oldRows=await readFile(join(oldLedger.snapshot,'ledger.jsonl')),rows=await readFile(join(oldLedger.source,'ledger.jsonl'));assert.deepEqual(rows.subarray(0,oldRows.length),oldRows,'Original ledger bytes changed')
let checkpoints=0;for(const [n,v]of Object.entries(oldLedger.files))if(n.startsWith('vote-recovery/')){assert.equal('sha256:'+sha(await readFile(join(oldLedger.source,n))),v,'Old checkpoint changed');checkpoints++}
let personas=0;for(const [n,v]of Object.entries(before))if(n.startsWith('.magi/settings/')&&n.endsWith('.md')){assert.equal('sha256:'+sha(await readFile(join(profile,n))),v,'Persona bytes changed');personas++}
console.log(JSON.stringify({passed:true,version:'1.2.0-rc.2',sourceCommit:build.sourceCommit,components:build.packages.map(p=>({name:p.name,version:p.version,sha256:p.sha256})),installedArchiveBytesVerified:true,otherPluginChanges:0,policySemanticsPreserved:true,hostConfigurationSemanticsPreserved:true,routeManifestSemanticsPreserved:true,legacyConfigCleanup:process.argv.includes('--legacy-cleanup'),oldLedgerBytesPreserved:true,oldCheckpointsPreserved:checkpoints,personaFilesPreserved:personas}))
