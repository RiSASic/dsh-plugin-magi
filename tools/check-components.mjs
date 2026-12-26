/** Inspect the actual independently installable archives, not a source file list. */
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {inspect} from './security-check.mjs'
const directory=resolve(process.argv[2]??'dist/magi34'),build=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'))
if(process.argv.includes('--require-clean'))assert.equal(build.sourceDirty,false)
const findings=[],summary=[]
for(const entry of build.packages){
 const archive=join(directory,entry.file);assert.equal(createHash('sha256').update(await readFile(archive)).digest('hex'),entry.sha256)
 const names=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').filter(n=>!n.endsWith('/'))
 assert.ok(names.every(n=>n.startsWith('package/')&&!n.includes('../')&&!/\/(?:node_modules|test|release-artifacts|\.git|\.env|\.credentials)(?:\/|\.|$)/.test(n)))
 const metadata=JSON.parse(execFileSync('tar',['-xOzf',archive,'package/package.json'],{encoding:'utf8'}));assert.equal(metadata.name,entry.name);assert.equal(metadata.version,entry.version);assert.equal(metadata.gitHead,build.sourceCommit)
 for(const tag of ["dsh-plugin","deepseek-harness"])assert.ok(metadata.keywords.includes(tag))
 for(const locale of ["en","zh"])assert.match(metadata.dsh.catalog.summary[locale],/^.{1,200}$/)
 assert.equal(metadata.private,undefined);assert.equal(metadata.repository?.url,'git+https://github.com/RiSASic/dsh-plugin-magi.git')
 const notice=execFileSync('tar',['-xOzf',archive,'package/THIRD_PARTY_NOTICES.md'],{encoding:'utf8'})
 if(entry.group==='ui'){assert.ok(names.includes('package/assets/fonts/OFL.txt'));assert.ok(names.includes('package/assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2'))}else{assert.ok(!notice.includes('`assets/fonts/OFL.txt`'));assert.ok(!names.some(n=>/\.(woff2|ttc|ttf|otf)$/.test(n)))}
 assert.ok(names.includes('package/cordis.patch.yml'));assert.ok(names.includes('package/'+metadata.main))
 if(entry.group==='core'){assert.ok(metadata.exports['./sdk']);for(const prohibited of ['client','deliberator','code-review','code-snapshot','findings','agent-bridge','api'])assert.ok(!names.includes('package/lib/'+prohibited+'.js'));assert.ok(!metadata.dependencies)}
 if(entry.group==='suite'){assert.equal(Object.keys(metadata.dependencies).length,5);assert.ok(metadata.dsh.bundle);assert.equal(metadata.dsh.client,undefined);assert.ok(!names.includes('package/lib/client.js'))}else assert.equal(metadata.dsh?.bundle,undefined,'Only MAGI Suite declares a top-level Bundle')
 if(!['suite','core'].includes(entry.group))assert.ok(metadata.peerDependencies['dsh-plugin-magi-core'])
 for(const name of names){if(/\.(?:png|woff2)$/.test(name))continue;const bytes=execFileSync('tar',['-xOzf',archive,name],{maxBuffer:16*1024*1024});inspect(name,bytes,findings)
   if(entry.group!=='core'&&name.endsWith('.js'))assert.ok(!/dsh-plugin-magi-core\/lib\//.test(bytes.toString()),'No private Core import')
 }
 summary.push({name:entry.name,version:entry.version,members:names.length,sha256:entry.sha256})
}
assert.deepEqual(findings,[])
console.log(JSON.stringify({sourceCommit:build.sourceCommit,sourceDirty:build.sourceDirty,packages:summary,secretFindings:0,privateCoreImports:0},null,2))
