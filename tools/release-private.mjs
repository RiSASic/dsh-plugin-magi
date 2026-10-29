/** Stable private publication only after verified production acceptance. Never force pushes/tags. */
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:64*1024*1024})
const gh=process.env.GH_BIN??'gh',repo='Ritacuk/dsh-plugin-magi-private',root=run('git',['rev-parse','--show-toplevel']).trim();process.chdir(root)
const directory=resolve(process.argv[2]??'dist/magi101'),proofPath=process.env.MAGI_PRODUCTION_PROOF
assert.ok(proofPath,'Set MAGI_PRODUCTION_PROOF to the protected actual deployment result')
const pkg=JSON.parse(readFileSync('package.json')),build=JSON.parse(readFileSync(join(directory,'BUILD.json'))),proof=JSON.parse(readFileSync(proofPath)),sha=run('git',['rev-parse','HEAD']).trim(),tag='v1.0.1'
assert.equal(pkg.version,'1.0.1');assert.equal(pkg.private,true);assert.equal(build.sourceCommit,sha);assert.equal(build.sourceDirty,false);assert.ok(build.packages.every(p=>p.version==='1.0.1'))
assert.equal(proof.passed,true);assert.equal(proof.version,'1.0.1');assert.equal(proof.sourceCommit,sha);assert.equal(proof.browserPassed,true);assert.equal(proof.providerPassed,true);assert.equal(proof.agentToolsPassed,true)
assert.equal(run('git',['status','--porcelain']).trim(),'','Review and commit all source before publication')
assert.equal(run('git',['remote','get-url','--push','origin']).trim(),'https://github.com/'+repo+'.git')
run(gh,['auth','status'])
function checkPrivate(){const r=JSON.parse(run(gh,['repo','view',repo,'--json','nameWithOwner,visibility']));assert.equal(r.nameWithOwner,repo);assert.equal(r.visibility,'PRIVATE');assert.equal(run(gh,['api','repos/'+repo,'--jq','.private']).trim(),'true')}
checkPrivate()
const previousTag=run('git',['ls-remote','origin','refs/tags/v1.0.0^{}']).split(/\s+/)[0];assert.equal(previousTag,'bd9e51e65f5694999516f0ceb14e972087d430c0')
const previousRelease=()=>{const r=JSON.parse(run(gh,['api','repos/'+repo+'/releases/tags/v1.0.0']));return{id:r.id,tag:r.tag_name,target:r.target_commitish,body:r.body,assets:r.assets.map(a=>({id:a.id,name:a.name,size:a.size,digest:a.digest})).sort((a,b)=>a.name.localeCompare(b.name))}}
const preservedRelease=previousRelease()
process.stdout.write(run(process.execPath,['tools/security-check.mjs']));process.stdout.write(run(process.execPath,['tools/check-components.mjs',directory,'--require-clean']))
const sums=build.packages.map(p=>{assert.equal(createHash('sha256').update(readFileSync(join(directory,p.file))).digest('hex'),p.sha256);return p.sha256+'  '+p.file}).join('\n')+'\n';writeFileSync(join(directory,'SHA256SUMS'),sums)
let local;try{local=run('git',['rev-parse',tag+'^{commit}']).trim()}catch{}
if(local)assert.equal(local,sha,'Existing tag differs; do not overwrite')
const remote=run('git',['ls-remote','origin','refs/tags/'+tag,'refs/tags/'+tag+'^{}']).trim()
if(remote){const row=remote.split('\n').find(l=>l.endsWith('^{}'))??remote.split('\n')[0];assert.equal(row.split(/\s+/)[0],sha,'Remote tag differs; do not overwrite')}
let release;try{release=JSON.parse(run(gh,['release','view',tag,'--repo',repo,'--json','url']))}catch{}
assert.ok(!release,'Existing release requires manual inspection; no overwrite')
checkPrivate()
const branch=run('git',['branch','--show-current']).trim();assert.ok(branch)
run('git',['push','--set-upstream','origin','HEAD:refs/heads/'+branch]);assert.equal(run('git',['ls-remote','origin','refs/heads/'+branch]).split(/\s+/)[0],sha)
const mainRef=run('git',['ls-remote','--heads','origin','refs/heads/main']).trim()
if(mainRef){run('git',['fetch','origin','main']);run('git',['merge-base','--is-ancestor','origin/main',sha])}
else{const currentDefault=JSON.parse(run(gh,['repo','view',repo,'--json','defaultBranchRef'])).defaultBranchRef.name;run('git',['fetch','origin',currentDefault]);run('git',['merge-base','--is-ancestor','origin/'+currentDefault,sha])}
run('git',['push','origin','HEAD:refs/heads/main']);assert.equal(run('git',['ls-remote','origin','refs/heads/main']).split(/\s+/)[0],sha)
run(gh,['repo','edit',repo,'--default-branch','main']);assert.equal(JSON.parse(run(gh,['repo','view',repo,'--json','defaultBranchRef'])).defaultBranchRef.name,'main')
if(!local)run('git',['tag','-a',tag,'-m','MAGI 1.0.1 stable private release'])
run('git',['push','origin','refs/tags/'+tag]);const checked=run('git',['ls-remote','origin','refs/tags/'+tag+'^{}']).split(/\s+/)[0];assert.equal(checked,sha)
checkPrivate()
const notes=join(directory,'RELEASE_NOTES.md');writeFileSync(notes,'# MAGI 1.0.1\n\n三贤人多模型决策系统。修复 claims 缺失时的核心判决与质询状态，统一 EVA 固定日语，修复组件生命周期、配置卫生和升级验证。保留无 Token/金额预算的六组件和原生安全边界。\n\n源码提交：'+sha+'\n\n344 项回归、隔离原生 Agent/浏览器与生产实际 Provider 验收已通过。安装和回滚见源码 docs/MAGI_1.0.1_*.md。六包均为 1.0.1；校验见 SHA256SUMS。\n')
run(process.execPath,['tools/build-offline.mjs',directory])
const assets=[...build.packages.map(p=>join(directory,p.file)),join(directory,'BUILD.json'),join(directory,'SHA256SUMS'),join(directory,'install.mjs'),join(directory,'install-stable.mjs'),join(directory,'migrate.mjs'),join(directory,'magi-suite-1.0.1-offline.tar.gz'),join(directory,'magi-suite-1.0.1-offline.tar.gz.sha256'),...['MAINTENANCE_REPORT','JAPANESE_TERMINAL','TEST_REPORT','DEPLOYMENT'].map(n=>join(directory,'docs/MAGI_1.0.1_'+n+'.md')),proofPath]
const result=run(gh,['release','create',tag,'--repo',repo,'--verify-tag','--target',sha,'--title','MAGI 1.0.1','--notes-file',notes,...assets]).trim();checkPrivate()
const releaseData=JSON.parse(run(gh,['api','repos/'+repo+'/releases/tags/'+tag]));assert.equal(releaseData.target_commitish,sha);assert.equal(releaseData.draft,false)
assert.deepEqual(previousRelease(),preservedRelease);assert.equal(run('git',['ls-remote','origin','refs/tags/v1.0.0^{}']).split(/\s+/)[0],previousTag)
const receipt={passed:true,repository:'https://github.com/'+repo,private:true,sourceCommit:sha,tag,tagCommit:checked,targetCommitish:releaseData.target_commitish,defaultBranch:'main',defaultBranchCommit:sha,release:releaseData.html_url,previousTagPreserved:true,previousReleaseAndAssetsPreserved:true,forcePushUsed:false}
const receiptPath=join(directory,'REMOTE_VERIFICATION.json');writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n');run(gh,['release','upload',tag,'--repo',repo,receiptPath])
console.log(JSON.stringify({repository:'https://github.com/'+repo,visibility:'PRIVATE',branch,commit:sha,tag,remoteTagCommit:checked,release:result,pushed:true}))
