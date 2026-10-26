import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {EvalRunner} from '../lib/eval-runner.js'
import {SettingsStore} from '../lib/settings-store.js'
import {ProfileRegistry} from '../lib/profile-registry.js'
import {normalizeConfig} from '../lib/config.js'
let sourceRevision='exported-source; see implementationHash'
try{sourceRevision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()+(execFileSync('git',['status','--porcelain'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()?'+working-tree':'')}catch{}
const dir=await mkdtemp(join(tmpdir(),'magi32-eval-'))
try{
 const config=normalizeConfig({llmMode:'stub',stubDelayMs:0}).config,store=await new SettingsStore({dir:join(dir,'settings'),config,ctx:{}}).init(),profiles=await new ProfileRegistry({dir:join(dir,'profiles'),store,ctx:{}}).init()
 const runner=await new EvalRunner({dir:join(dir,'runs'),profiles,config,ctx:{},sourceCommit:sourceRevision}).init()
 const start=await runner.start({mode:'mock',protocols:['single-melchior','triad','selective_critique','full_critique','code-single','code-triad','code-critique','finding-verification'],repeats:2,budget:{maxCases:3,maxCalls:200,maxTokens:10000000,maxCost:0,concurrency:1,timeoutMs:90000}})
 const report=await runner.wait(start.runId),prefix=resolve('evals/results32/cd-mock-comparison');await mkdir(resolve(prefix,'..'),{recursive:true})
 for(const [format,ext]of [['json','json'],['markdown','md'],['csv','csv']])await writeFile(prefix+'.'+ext,runner.export(start.runId,format))
 console.log(JSON.stringify({status:report.status,rows:report.rows.length,modelCalls:report.summary.modelCalls,mode:report.mode,qualityClaim:false,output:prefix}));if(report.status!=='completed')throw new Error(report.error??report.status)
}finally{await rm(dir,{recursive:true,force:true})}
