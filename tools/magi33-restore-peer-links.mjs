/** Recovery of known installation symlinks, never copies or patches host source. */
import {readFile,lstat,readlink,rename,symlink,mkdir,writeFile} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import assert from 'node:assert/strict'
const root=resolve(process.argv[2]??''),apply=process.argv.includes('--apply'),plan=JSON.parse(await readFile(join(root,'runtime.json'),'utf8')),before=JSON.parse(await readFile(join(root,'other-modules.json'),'utf8')),changes=[]
assert.equal(plan.profile,join(resolve(plan.profile,'../..'),'profiles','web'),'Only the recorded Web profile may be restored')
for(const [name,value]of Object.entries(before)){
 if(!value.startsWith('link:'))continue
 const path=join(plan.profile,'node_modules',name),target=value.slice(5),st=await lstat(path).catch(()=>null)
 if(st?.isSymbolicLink()&&await readlink(path)===target)continue
 assert.ok(await lstat(resolve(dirname(path),target)).catch(()=>null),'Original peer target is missing')
 changes.push({name,path,target,exists:!!st})
}
if(apply&&changes.length){const recovery=join(root,'peer-recovery-'+Date.now());await mkdir(recovery,{mode:0o700});for(const c of changes){if(c.exists)await rename(c.path,join(recovery,c.name.replaceAll('/','__')));await symlink(c.target,c.path,'dir')}await writeFile(join(recovery,'restored.json'),JSON.stringify(changes,null,2)+'\n',{mode:0o600})}
console.log(JSON.stringify({apply,knownOriginalLinksToRestore:changes.length,hostSourceCopied:false}))
