/** Re-run the preserved pre-3.1 protocol from Git; synthetic stub only. */
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
const sourceCommit = 'ab0d138'
const repo = resolve(new URL('..', import.meta.url).pathname)
const kit = JSON.parse(await readFile(join(repo, 'evals/cases.json'), 'utf8'))
const dir = await mkdtemp(join(tmpdir(), 'magi30-baseline-'))
try {
  await writeFile(join(dir,'source.tar'),execFileSync('git', ['archive', sourceCommit, 'lib'], {cwd:repo,maxBuffer:4*1024*1024}))
  execFileSync('tar',['-xf',join(dir,'source.tar'),'-C',dir])
  await writeFile(join(dir,'package.json'),'{"type":"module"}')
  const {createVoteRunner} = await import(pathToFileURL(join(dir,'lib/vote.js')))
  const {normalizeConfig}=await import(pathToFileURL(join(dir,'lib/config.js')))
  const {Ledger}=await import(pathToFileURL(join(dir,'lib/ledger.js')))
  const {createBus}=await import(pathToFileURL(join(dir,'lib/bus.js')))
  // Legacy callUnit resolves dsh-llm factories even in stub mode. Reuse read-only dependency link.
  await import('node:fs/promises').then(fs=>fs.symlink(join(repo,'node_modules'),join(dir,'node_modules')))
  const {config}=normalizeConfig({llmMode:'stub',stubDelayMs:0,timeoutMs:5000})
  const rows=[]
  for(const c of kit.cases){
    const runner=createVoteRunner({ctx:{},config,ledger:new Ledger({dir:join(dir,'ledger'),historyLimit:100}),bus:createBus(),logger:{}})
    const before=Date.now()
    const result=await runner.runVote({question:c.input,criticality:c.scene==='operations'?'critical':'normal'})
    rows.push({caseId:c.caseId,scene:c.scene,protocol:'triad',mode:'mock',latencyMs:Date.now()-before,modelCalls:0,simulatedUnits:3,tokens:null,cost:null,result})
  }
  const report={schemaVersion:1,runId:'pre31-legacy-mock',mode:'mock',sourceCommit,caseVersion:kit.version,generatedAt:new Date().toISOString(),description:'Frozen pre-3.1 legacy triad protocol executed from git archive. Offline stub output only; not real model performance. Legacy protocol has no explicit scene overlays.',realModelCalls:0,rows,limitations:['Five synthetic cases; no statistical performance claim.','Stub opinions do not test factual correctness or evidence benefits.','No provider usage or prices; token and cost unknown.','Legacy votes used legacy personas; scene marks case category only.']}
  const out=join(repo,'evals/baselines/pre31-legacy-mock.json');await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(out)
} finally {await rm(dir,{recursive:true,force:true})}
