import {userInfo} from 'node:os'
/** Byte-preserving, read-stable data rehearsal. Never writes the source or production target. */
import {mkdir,readdir,lstat,readFile,writeFile,realpath} from 'node:fs/promises'
import {join,resolve,relative,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
async function files(root){
 const out=[]
 async function walk(dir){for(const name of (await readdir(dir)).sort()){const path=join(dir,name),st=await lstat(path);if(st.isSymbolicLink())throw new Error('迁移拒绝链接；请显式核对其目标');if(st.isDirectory())await walk(path);else if(st.isFile())out.push(path);else throw new Error('迁移拒绝非普通文件')}}
 await walk(root);return out
}
export async function copyForMigration({settings,ledger,target}){
 settings=await realpath(settings);ledger=await realpath(ledger);target=resolve(target)
 const parent=await realpath(dirname(target));if(parent!==dirname(target))throw new Error('迁移目标的父目录不能含符号链接')
 for(const source of [settings,ledger])if(target===source||relative(source,target).split('/')[0]!=='..')throw new Error('迁移目标不得位于源目录内')
 if(target.startsWith(join(userInfo().homedir,'.dsh')+'/')||target===join(userInfo().homedir,'.magi'))throw new Error('禁止向生产位置迁移')
 await mkdir(target,{mode:0o700}) // exclusive: existing target is never overwritten
 const entries=[]
 for(const [kind,root] of [['settings',settings],['ledger',ledger]])for(const path of await files(root)){
  const relativePath=relative(root,path),bytes=await readFile(path),destination=join(target,kind,relativePath)
  await mkdir(resolve(destination,'..'),{recursive:true,mode:0o700});await writeFile(destination,bytes,{mode:0o600,flag:'wx'})
  entries.push({kind,relativePath,sha256:hash(bytes),bytes:bytes.length})
 }
 // Detect concurrent source changes; no quiescent/transactional snapshot claim.
 for(const [kind,root]of [['settings',settings],['ledger',ledger]]){
  const current=await files(root),expected=entries.filter(e=>e.kind===kind)
  if(current.length!==expected.length)throw new Error('SOURCE_CHANGED: 源目录正在变化，请重新演练')
  for(const entry of expected){if(hash(await readFile(join(root,entry.relativePath)))!==entry.sha256||hash(await readFile(join(target,kind,entry.relativePath)))!==entry.sha256)throw new Error('SOURCE_CHANGED: 源文件变化或复制不一致')}
 }
 const legacyMonolith=await readFile(join(settings,'..','..','package.json'),'utf8').then(JSON.parse).then(p=>!!p.dependencies?.['dsh-plugin-magi']||!!p.dsh?.profile?.bundles?.includes('dsh-plugin-magi')).catch(()=>false)
 const report={legacyMonolith,requiresExplicitMonolithDisable:legacyMonolith,schemaVersion:1,sourceReadStable:true,bytePreserved:true,files:entries.length,bytes:entries.reduce((n,e)=>n+e.bytes,0),manifestHash:hash(JSON.stringify(entries)),entries}
 await writeFile(join(target,'migration-manifest.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600})
 return report
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [settings,ledger,target]=process.argv.slice(2);if(!settings||!ledger||!target)throw new Error('Usage: node magi34-migration.mjs <settings dir> <ledger dir> <new private target>')
 const r=await copyForMigration({settings,ledger,target});console.log(JSON.stringify({files:r.files,bytes:r.bytes,sourceReadStable:r.sourceReadStable,bytePreserved:r.bytePreserved,manifestHash:r.manifestHash}))
}
