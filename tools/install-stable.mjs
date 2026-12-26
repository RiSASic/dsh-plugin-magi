/** Official DSH installer with archive verification and unchanged non-MAGI file checks. */
import {readFile,writeFile,lstat,readdir,readlink,realpath,open} from 'node:fs/promises'
import {join,resolve,dirname,basename} from 'node:path'
import {createHash} from 'node:crypto'
import {spawn,execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
export async function inventory(path){const out={};async function walk(p,r){const s=await lstat(p);if(s.isSymbolicLink())out[r]='link:'+await readlink(p);else if(s.isFile())out[r]='sha256:'+createHash('sha256').update(await readFile(p)).digest('hex');else if(s.isDirectory())for(const n of(await readdir(p)).sort())await walk(join(p,n),r?r+'/'+n:n);else throw Error('Unsupported file type')};await walk(path,'');return out}
const sha=b=>createHash('sha256').update(b).digest('hex')
const allowedModule=p=>/^dsh-plugin-magi(?:-|\/|$)/.test(p)||['.modules.yaml','.pnpm-workspace-state-v1.json','.pnpm/lock.yaml'].includes(p)||/^\.pnpm\/dsh-plugin-magi(?:-|@)/.test(p)||/^\.ignored\/dsh-plugin-magi(?:-|\/|$)/.test(p)
export async function verifyPackages(profile,directory,cli){
 const build=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'))
 for(const e of build.packages){const file=join(directory,e.file);assert.equal(sha(await readFile(file)),e.sha256);const expected={};for(const n of execFileSync('tar',['-tzf',file],{encoding:'utf8'}).trim().split('\n').filter(n=>!n.endsWith('/')))expected[n.slice(8)]='sha256:'+sha(execFileSync('tar',['-xOzf',file,n],{maxBuffer:16000000}));assert.deepEqual(await inventory(await realpath(join(profile,'node_modules',e.name))),expected,'Installed bytes mismatch '+e.name)}
 const native=createRequire(cli),core=createRequire(join(profile,'node_modules/dsh-plugin-magi-core/package.json'));for(const n of ['@deepseek-ai/cordis','@deepseek-ai/dsh-llm','@deepseek-ai/dsh-tools'])assert.equal(await realpath(core.resolve(n)),await realpath(native.resolve(n)),'Host peer identity mismatch '+n)
}
export async function installStable({profile,directory,cli,logDir,env=process.env,production=false,backup}){
 profile=await realpath(profile);directory=await realpath(directory)
 const productionPath=resolve(process.env.HOME,'.dsh/profiles/web')
 if(profile===productionPath){assert.equal(production,true,'Explicit production deployment required');const proof=JSON.parse(await readFile(join(backup,'backup.json'),'utf8'));assert.equal(proof.restoreVerified,true);assert.ok(proof.entries.some(e=>e.source===profile));const listeners=execFileSync('ss',['-ltnp'],{encoding:'utf8'});assert.ok(!listeners.split('\n').some(l=>/127\.0\.0\.1:3080\b/.test(l)),'Stop production gracefully before installation')}
 const host=execFileSync(process.execPath,[cli,'--version'],{encoding:'utf8',env});assert.ok(/^0\.(?:2\.\d+(?:-rc\.\d+)?|3\.(?:0-rc\.\d+|\d+))$/.test(host.trim()))
 const build=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'));assert.equal(build.packages.length,6);assert.ok(build.packages.every(e=>e.version===build.packages[0].version&&/^1\.0\.\d+$/.test(e.version)))
 for(const e of build.packages)assert.equal(sha(await readFile(join(directory,e.file))),e.sha256)
 const before=await inventory(join(profile,'node_modules')),full=JSON.parse(await readFile(join(profile,'package.json'),'utf8')),patchBefore=await readFile(join(profile,'cordis.patch.yml'))
 if(full.dependencies?.['dsh-plugin-magi']||full.dsh?.profile?.bundles?.includes('dsh-plugin-magi'))throw Object.assign(new Error('旧单体与 Suite 冲突 安装中止 数据保留'),{code:'MAGI_CORE_CONFLICT'})
 const workspacePath=join(profile,'pnpm-workspace.yaml'),originalWorkspace=await readFile(workspacePath,'utf8'),yaml=createRequire(cli)('js-yaml'),workspace=yaml.load(originalWorkspace)
 assert.ok(build.packages.every(e=>workspace.overrides?.[e.name]?.startsWith('file:')),'Expected existing local MAGI overrides')
 const overrides={...workspace.overrides,...Object.fromEntries(build.packages.map(e=>[e.name,'file:'+join(directory,e.file)]))},line=originalWorkspace.match(/^overrides: (\{.*\})$/m);assert.ok(line)
 await writeFile(workspacePath,originalWorkspace.replace(line[0],'overrides: '+JSON.stringify(overrides)),{mode:0o600})
 // Limit pnpm's installed dependency set to MAGI; preserve existing hoisted plugins byte-for-byte.
 const targetDeps=Object.fromEntries(Object.entries(full.dependencies).filter(([n])=>n.startsWith('dsh-plugin-magi')))
 await writeFile(join(profile,'package.json'),JSON.stringify({...full,dependencies:targetDeps},null,2)+'\n',{mode:0o600})
 const targetEnv={...env,DSH_HOME:resolve(profile,'../..'),npm_config_ignore_scripts:'true',npm_config_offline:'true',npm_config_verify_deps_before_run:'false'}
 async function run(lockOnly){const log=await open(join(logDir,lockOnly?'install-manifest-private.log':'install-packages-private.log'),'w',0o600);try{const child=spawn(process.execPath,[cli,'plugin','--profile',basename(profile),'add',...build.packages.map(e=>join(directory,e.file)),'--ignore-scripts','--offline','--save-exact','--config.node-linker=isolated',...(lockOnly?['--lockfile-only']:[])],{cwd:profile,env:targetEnv,stdio:['ignore',log.fd,log.fd]});const code=await new Promise((r,j)=>{child.once('error',j);child.once('exit',r)});assert.equal(code,0,'Official plugin installer failed; inspect private log')}finally{await log.close()}}
 try{
  await run(false)
  const selected=JSON.parse(await readFile(join(profile,'package.json'),'utf8')).dependencies
  await writeFile(join(profile,'package.json'),JSON.stringify({...full,dependencies:{...full.dependencies,...selected}},null,2)+'\n',{mode:0o600});await run(true)
  assert.deepEqual(await readFile(join(profile,'cordis.patch.yml')),patchBefore,'Unexpected Cordis policy change')
  await verifyPackages(profile,directory,cli)
  const after=await inventory(join(profile,'node_modules')),changed=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k]);assert.deepEqual(changed.filter(k=>!allowedModule(k)),[],'Unrelated plugin changed')
  return{installed:true,version:build.packages[0].version,sourceCommit:build.sourceCommit,otherPluginChanges:0,changedPackageManagerEntries:changed.length}
 }catch(error){await writeFile(join(profile,'package.json'),JSON.stringify(full,null,2)+'\n',{mode:0o600});throw error}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [profile,directory,cli,logDir,backup]=process.argv.slice(2);console.log(JSON.stringify(await installStable({profile,directory,cli,logDir,backup,production:process.argv.includes('--production')})))
}
