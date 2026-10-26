/** Reproducible offline run. Live evaluations use the host UI/API and explicit pricing authorization. */
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {EvalRunner} from '../lib/eval-runner.js'
import {EvidenceBroker} from '../lib/evidence-broker.js'
import {SettingsStore} from '../lib/settings-store.js'
import {ProfileRegistry} from '../lib/profile-registry.js'
import {normalizeConfig} from '../lib/config.js'
const args=process.argv.slice(2)
if(args.includes('--live'))throw new Error('CLI is offline only. Explicit host live start with trusted pricing is required.')
const flag=(name,fallback)=>{const index=args.indexOf(name);return index<0?fallback:args[index+1]}
const output=resolve(flag('--output','evals/baselines/magi31-mock-comparison'))
const protocols=flag('--protocols','single-melchior,single-balthasar,single-casper,triad,triad-evidence').split(',')
const repeats=Number(flag('--repeats','2'))
const dir=await mkdtemp(join(tmpdir(),'magi-eval-offline-'))
try {
 const config=normalizeConfig({llmMode:'stub',stubDelayMs:0}).config
 const store=await new SettingsStore({dir:join(dir,'settings'),config,ctx:{}}).init()
 const profiles=await new ProfileRegistry({dir:join(dir,'profiles'),store,ctx:{}}).init()
 const evidenceBroker=await new EvidenceBroker({dir:join(dir,'evidence'),settings:()=>({enabled:true})}).init()
 let sourceCommit='unavailable-git-metadata; see implementationHash'
 try {
  const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  const dirty=execFileSync('git',['status','--porcelain'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().length>0
  sourceCommit=revision+(dirty?'+working-tree':'')
 } catch { /* An exported source archive retains implementationHash instead of a Git revision. */ }
 const runner=await new EvalRunner({dir:join(dir,'runs'),profiles,config,evidenceBroker,sourceCommit}).init()
 const start=await runner.start({mode:'mock',protocols,repeats,budget:{maxCases:5,maxCalls:500,maxTokens:10000000,maxCost:0,concurrency:1,timeoutMs:30000}})
 const report=await runner.wait(start.runId)
 report.limitations.push('pre31-legacy-mock.json uses legacy personas. This run freezes scene-specific 3.1 personas. Compare evidence treatment only within this run; pre/post personality differences are confounded.')
 await mkdir(resolve(output,'..'),{recursive:true})
 for(const [format,ext]of [['json','json'],['csv','csv'],['markdown','md']]){if(format==='json')await writeFile(output+'.'+ext,JSON.stringify(report,null,2)+'\n');else await writeFile(output+'.'+ext,runner.export(start.runId,format))}
 console.log(JSON.stringify({status:report.status,mode:report.mode,rows:report.rows.length,modelCalls:report.summary.modelCalls,tokens:report.summary.tokenUsage.total,cost:report.summary.cost,output}))
 if(report.status!=='completed')process.exitCode=1
}finally {await rm(dir,{recursive:true,force:true})}
