/** Explicit offline artifact allowlist; no device-owned state or credentials. */
import {readFile,writeFile,cp} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const directory=resolve(process.argv[2]??'dist/magi101'),root=resolve(new URL('..',import.meta.url).pathname),build=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8')),version=build.packages[0].version
await cp(join(root,'docs/maintenance101'),join(directory,'docs/maintenance101'),{recursive:true})
for(const name of ['MAINTENANCE_REPORT','JAPANESE_TERMINAL','TEST_REPORT','DEPLOYMENT','RELEASE_MANIFEST'])await cp(join(root,'docs/MAGI_1.0.1_'+name+'.md'),join(directory,'docs/MAGI_1.0.1_'+name+'.md'))
for(const name of ['README.md','CHANGELOG.md'])await cp(join(root,name),join(directory,name))
const file='magi-suite-'+version+'-offline.tar.gz',members=[...build.packages.map(p=>p.file),'BUILD.json','SHA256SUMS','install.mjs','install-stable.mjs','migrate.mjs','backup-stable.mjs','clean-legacy-config.mjs','magi33-restart.mjs','stable-preflight.mjs','docs','README.md','CHANGELOG.md']
execFileSync('tar',['-czf',join(directory,file),'-C',directory,...members],{stdio:'pipe'})
const sha=createHash('sha256').update(await readFile(join(directory,file))).digest('hex');await writeFile(join(directory,file+'.sha256'),sha+'  '+file+'\n')
console.log(JSON.stringify({file,sha256:sha,sourceCommit:build.sourceCommit,components:build.packages.length}))
