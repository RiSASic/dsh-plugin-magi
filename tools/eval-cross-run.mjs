/** Offline only. Real runs require the authenticated DSH evaluation UI/API and explicit consent. */
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {EvalRunner} from '../lib/eval-runner.js'
if(process.argv.length>2)throw new Error('Offline-only command; no --live support')
let sourceCommit='exported-source'
try{sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()+(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim()?'+working-tree':'')}catch{}
const dir=await mkdtemp(join(tmpdir(),'magi-cross-mock-'))
try{
 const runner=await new EvalRunner({dir,config:{llmMode:'stub'},sourceCommit}).init()
 const {runId}=await runner.start({dataset:'cross-examination-v2',mode:'mock',protocols:['triad','selective_critique','full_critique'],repeats:2,budget:{maxCases:4,maxCalls:160,maxTokens:20000000,maxCost:0,timeoutMs:90000,concurrency:1,callTokenLimit:2000}})
 const report=await runner.wait(runId),prefix=resolve('evals/results32/cross-alpha2-mock');await mkdir(resolve(prefix,'..'),{recursive:true})
 for(const [format,ext]of [['json','json'],['csv','csv'],['markdown','md']])await writeFile(prefix+'.'+ext,runner.export(runId,format))
 console.log(JSON.stringify({status:report.status,mode:report.mode,rows:report.rows.length,qualityClaim:false,comparison:report.crossComparison,output:prefix},null,2))
 if(report.status!=='completed')throw new Error(report.error??report.status)
}finally{await rm(dir,{recursive:true,force:true})}
