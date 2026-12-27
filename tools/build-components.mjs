/** Independently package native Cordis components from one recorded source tree. */
import {mkdtemp,mkdir,readFile,writeFile,cp,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const root=resolve(new URL('..',import.meta.url).pathname),args=process.argv.slice(2)
const option=(flag,fallback)=>{const i=args.indexOf(flag);return i<0?fallback:args[i+1]}
const output=resolve(option('--output','dist/magi34')),selected=option('--component'),versionOverride=option('--version'),coreApiOverride=option('--core-api')
const groups=['core','ui','bridge','synthesis','code-review','suite'].filter(g=>!selected||g===selected)
if(!groups.length)throw new Error('Unknown component')
await mkdir(output,{recursive:true})
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
const sourceDirty=!!execFileSync('git',['status','--porcelain','--untracked-files=normal'],{cwd:root,encoding:'utf8'}).trim()
const manifest={schemaVersion:1,sourceCommit,sourceDirty,coreApi:1,host:JSON.parse(await readFile(join(root,'package.json'),'utf8')).engines.dsh,packages:[]}
const excluded=new Set(['api.js','client.js','agent-bridge.js','deliberator.js','code-review.js','code-snapshot.js','findings.js'])
for(const group of groups){
 const stage=await mkdtemp(join(tmpdir(),'magi34-pack-'))
 try{
  const meta=JSON.parse(await readFile(join(root,'components',group,'package.json'),'utf8'))
  if(versionOverride)meta.version=versionOverride
  meta.gitHead=sourceCommit
  await mkdir(join(stage,'lib'))
  for(const file of ['LICENSE','THIRD_PARTY_NOTICES.md','icon.svg'])await cp(join(root,file),join(stage,file))
  await cp(join(root,'components',group,'cordis.patch.yml'),join(stage,'cordis.patch.yml'))
  if(group==='core'){
   for(const file of ['index.js','core-entry.js'])await cp(join(root,file),join(stage,file))
   for(const file of await readdir(join(root,'lib')))if((file.endsWith('.js')||file.endsWith('.d.ts'))&&!excluded.has(file))await cp(join(root,'lib',file),join(stage,'lib',file))
   for(const dir of ['profiles','locale'])await cp(join(root,dir),join(stage,dir),{recursive:true})
   await mkdir(join(stage,'evals'));await cp(join(root,'evals/cases.json'),join(stage,'evals/cases.json'))
   await mkdir(join(stage,'docs'));for(const file of ['CORE_ARCHITECTURE','CORE_DEPENDENCY_AUDIT','DEGRADATION_POLICY','API_CONTRACT','CONFIGURATION','MAGI34_ARCHITECTURE','MODEL_ADAPTER_REPORT','AGENT_TRIGGER_REPORT','COMPONENTIZATION_REPORT','MAGI34_TEST_REPORT','MAGI34_DEPLOYMENT','MAGI34_SUMMARY_ZH','MAGI_1.0_USER_GUIDE','MAGI_1.0_ARCHITECTURE','MAGI_1.0_MIGRATION','MAGI_1.0_TEST_REPORT','MAGI_1.0_DEPLOYMENT','MAGI_1.0_ROLLBACK'])try{await cp(join(root,'docs',file+'.md'),join(stage,'docs',file+'.md'))}catch(e){if(e.code!=='ENOENT')throw e}
  }else{
   for(const file of await readdir(join(root,'components',group)))if(file.endsWith('.js')&&file!=='client.js'){
    let code=await readFile(join(root,'components',group,file),'utf8')
    code=code.replaceAll("'../../lib/component-sdk.js'","'dsh-plugin-magi-core/sdk'")
    code=code.replaceAll("new URL('../../assets/","new URL('../assets/")
    code=code.replaceAll("version:'1.2.0-rc.1'",`version:'${meta.version}'`)
    if(coreApiOverride)code=code.replaceAll('coreApi:1',`coreApi:${Number(coreApiOverride)}`)
    await writeFile(join(stage,'lib',file),code)
   }
  }
  if(group!=='ui')await writeFile(join(stage,'THIRD_PARTY_NOTICES.md'),'# Third party notices\n\nThis component distributes no font assets. The MAGI UI component carries the terminal font subset and its included SIL OFL 1.1 license. No FC Mincho font is distributed.\n')
  if(group==='ui'){
   for(const dir of ['assets','locale'])await cp(join(root,dir),join(stage,dir),{recursive:true})
   let client=await readFile(join(root,'lib/client.js'),'utf8')
   client=client.replace('id: "dsh-plugin-magi"','id: "dsh-plugin-magi-ui"').replace("const MAGI_CLIENT_VERSION = '1.2.0-rc.1'",`const MAGI_CLIENT_VERSION = '${meta.version}'`).replace("const MAGI_CLIENT_SOURCE_COMMIT = 'development'",`const MAGI_CLIENT_SOURCE_COMMIT = '${sourceCommit}'`)
   await writeFile(join(stage,'lib/client.js'),client)
  }
  if(group==='core'&&versionOverride){const p=join(stage,'index.js');await writeFile(p,(await readFile(p,'utf8')).replace("version:'1.2.0-rc.1'",`version:'${meta.version}'`))}
  if(group==='suite'){await cp(join(root,'tools'),join(stage,'tools'),{recursive:true});meta.files.push('tools');await mkdir(join(stage,'docs'));for(const report of ['MAGI_1.0_USER_GUIDE','MAGI_1.0_ARCHITECTURE','MAGI_1.0_MIGRATION','MAGI_1.0_TEST_REPORT','MAGI_1.0_DEPLOYMENT','MAGI_1.0_ROLLBACK'])await cp(join(root,'docs',report+'.md'),join(stage,'docs',report+'.md'))}
  if(['core','suite'].includes(group)){await cp(join(root,'docs/maintenance101'),join(stage,'docs/maintenance101'),{recursive:true});for(const file of await readdir(join(root,'docs')))if(file.startsWith('MAGI_1.0.1_'))await cp(join(root,'docs',file),join(stage,'docs',file));await cp(join(root,'README.md'),join(stage,'README.md'));await cp(join(root,'CHANGELOG.md'),join(stage,'CHANGELOG.md'))}
  await mkdir(join(stage,'locale'),{recursive:true})
  for(const language of ['en','zh','ja','zh-CN']){
   const target=join(stage,'locale',language+'.json'),base=await readFile(target,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {}})
   const display=JSON.parse(await readFile(join(root,'components',group,'locale',(language==='zh-CN'?'zh':language)+'.json'),'utf8'))
   await writeFile(target,JSON.stringify({...base,meta:display.meta},null,2)+'\n')
  }
  await writeFile(join(stage,'package.json'),JSON.stringify(meta,null,2)+'\n')
  const packed=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--pack-destination',output],{cwd:stage,encoding:'utf8',stdio:['ignore','pipe','pipe']}))[0]
  const file=packed.filename,sha256=createHash('sha256').update(await readFile(join(output,file))).digest('hex')
  manifest.packages.push({group,name:meta.name,version:meta.version,file,sha256,bytes:packed.size,coreApi:1})
 }finally{await rm(stage,{recursive:true,force:true})}
}
await writeFile(join(output,'BUILD.json'),JSON.stringify(manifest,null,2)+'\n')
await cp(join(root,'tools/install-components.mjs'),join(output,'install.mjs'))
await cp(join(root,'tools/magi34-migration.mjs'),join(output,'migrate.mjs'))
await cp(join(root,'tools/install-stable.mjs'),join(output,'install-stable.mjs'))
for(const file of ['backup-stable.mjs','clean-legacy-config.mjs','magi33-restart.mjs','stable-preflight.mjs'])await cp(join(root,'tools',file),join(output,file))
await writeFile(join(output,'SHA256SUMS'),manifest.packages.map(p=>p.sha256+'  '+p.file).join('\n')+'\n')
console.log(JSON.stringify({output,sourceCommit,sourceDirty,packages:manifest.packages.map(p=>({name:p.name,version:p.version,bytes:p.bytes}))}))
