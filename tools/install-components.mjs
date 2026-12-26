import {userInfo} from 'node:os'
/** Offline installation helper. Profile must already exist. Never targets production. */
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {resolve,join,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
/** Keep components installed, but expose only the composition Bundle to users. */
export function suiteProfileManifest(manifest){
 const result=structuredClone(manifest),bundles=result.dsh?.profile?.bundles
 if(!Array.isArray(bundles)||!bundles.includes('dsh-plugin-magi-suite'))throw new Error('MAGI Suite must be selected before consolidating its entries')
 delete result.dependencies?.['dsh-plugin-magi'] // Pure migration helper only; installer refuses an existing monolith before reaching this
 result.dsh.profile.bundles=bundles.filter(n=>!n.startsWith('dsh-plugin-magi')||n==='dsh-plugin-magi-suite')
 return result
}
export async function prepareOverrides(profile,directory){
 profile=await realpath(profile);directory=await realpath(directory)
 const production=await realpath(join(userInfo().homedir,'.dsh/profiles/web')).catch(()=>join(userInfo().homedir,'.dsh/profiles/web'))
 if(profile===production||profile.startsWith(production+'/'))throw new Error('此安装器仅用于隔离演练，拒绝生产 Web Profile；正式部署必须另行授权')
 const manifest=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'))
 if(manifest.coreApi!==1||!['>=0.2.0 <0.4.0-0 || >=0.2.1-rc.2 <0.2.1 || >=0.3.0-rc.0 <0.3.0','0.2.1-rc.3','>=0.2.1-rc.2 <0.4.0-0'].includes(manifest.host))throw new Error('Unsupported Suite manifest')
 const path=join(profile,'package.json'),original=await readFile(path,'utf8'),pkg=JSON.parse(original)
 if(pkg.dependencies?.['dsh-plugin-magi']||pkg.dsh?.profile?.bundles?.includes('dsh-plugin-magi'))throw Object.assign(new Error('检测到旧单体 dsh-plugin-magi 安装已中止 请先备份并显式迁移'),{code:'MAGI_CORE_CONFLICT'})
 const workspacePath=join(profile,'pnpm-workspace.yaml'),originalWorkspace=await readFile(workspacePath,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return ''})
 let workspace=originalWorkspace.replace(/\n?# MAGI34 COMPONENT OVERRIDES BEGIN[\s\S]*?# MAGI34 COMPONENT OVERRIDES END\n?/g,'')
 if(/^overrides:/m.test(workspace))throw new Error('隔离 profile 已有自定义 overrides，请先明确合并后再安装，未修改文件')
 const overrides={}
 for(const entry of manifest.packages){const file=join(directory,entry.file),hash=createHash('sha256').update(await readFile(file)).digest('hex');if(hash!==entry.sha256)throw new Error('Archive checksum mismatch: '+entry.name);overrides[entry.name]='file:'+file}
 workspace+='\n# MAGI34 COMPONENT OVERRIDES BEGIN\noverrides: '+JSON.stringify(overrides)+'\n# MAGI34 COMPONENT OVERRIDES END\n'
 await writeFile(workspacePath,workspace,{mode:0o600})
 return{manifest,original,path,workspacePath,originalWorkspace}
}
export async function installSuite({profile,directory,cli,env=process.env}){
 const actualHost=execFileSync(process.execPath,[cli,'--version'],{cwd:dirname(profile),env,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim()
 if(!/^0\.(?:2\.\d+(?:-rc\.\d+)?|3\.(?:0-rc\.\d+|\d+))$/.test(actualHost.trim()))throw new Error('隔离安装拒绝未经验证的宿主版本：'+actualHost)
 const prepared=await prepareOverrides(profile,directory)
 const suite=prepared.manifest.packages.find(p=>p.group==='suite');if(!suite)throw new Error('Suite archive missing')
 try{execFileSync(process.execPath,[cli,'plugin','--profile',basename(profile),'add',...prepared.manifest.packages.map(p=>join(directory,p.file)),'--ignore-scripts','--offline','--save-exact'],{cwd:dirname(profile),env:{...env,DSH_HOME:resolve(profile,'../..')},stdio:['ignore','pipe','pipe'],timeout:120000})}
 catch(error){await writeFile(prepared.path,prepared.original,{mode:0o600});await writeFile(prepared.workspacePath,prepared.originalWorkspace,{mode:0o600});throw Object.assign(new Error('隔离 Suite 安装失败；package.json 已恢复，请保留完整 profile 快照以恢复其他安装文件'),{cause:error})}
 const installed=JSON.parse(await readFile(prepared.path,'utf8'));await writeFile(prepared.path,JSON.stringify(suiteProfileManifest(installed),null,2)+'\n',{mode:0o600})
 return prepared.manifest
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [profile,directory,cli]=process.argv.slice(2)
 if(!profile||!directory||!cli)throw new Error('Usage: node install.mjs <isolated profile> <archive directory> <dsh lib/bin.js>')
 const result=await installSuite({profile:resolve(profile),directory:resolve(directory),cli:resolve(cli)})
 console.log(JSON.stringify({installed:true,coreApi:result.coreApi,components:result.packages.map(p=>p.name)}))
}
