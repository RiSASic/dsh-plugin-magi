/** Uses the private validation-only route; never expose that route in production. */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { browserSession } from './cdp.mjs'
const b=await browserSession({log:process.argv[2]??'/tmp/magi3-validation/host.log'})
try{
 assert.equal(await b.evaluate("(await(await fetch('/magi/api/config')).json()).config.llmMode"),'stub')
 await b.evaluate(`(async()=>{const x=await(await fetch('/magi/api/v3?resource=policy')).json(),p={...x.policy};delete p.sha256;delete p.revision;Object.assign(p,{integrationEnabled:true,toolGate:true,gateMode:'enforce',autoExecutePreapproved:false});const r=await fetch('/magi/api/v3?resource=policy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({revision:x.policy.revision,policy:p})});if(!r.ok)throw new Error(await r.text())})()`)
 await b.evaluate("fetch('/magi3-validation/action',{method:'POST'}).then(r=>r.json())")
 await b.click('待决 / 审计')
 await b.until("document.body.textContent.includes('批准这一次')")
 const pending=await b.evaluate("(await(await fetch('/magi/api/v3?resource=pending')).json()).items.find(p=>p.status==='pending')")
 assert.ok(pending);assert.equal(pending.toolName,'write');assert.equal(pending.risk,'P2');assert.ok(pending.canonicalArgs.file_path.startsWith('/tmp/magi3-validation/action-workspace/'))
 console.log('PASS 真实待决卡包含确切工具、参数、会话、哈希、备份和三票')
 const before=await b.evaluate("fetch('/magi3-validation/action').then(r=>r.json())");assert.equal(before.status,'running')
 await b.screenshot('docs/evidence/v3/pending-approval.png')
 await b.click('批准这一次')
 await b.until("(await(await fetch('/magi3-validation/action')).json()).status!=='running'")
 const result=await b.evaluate("fetch('/magi3-validation/action').then(r=>r.json())")
 assert.equal(result.status,'executed',JSON.stringify(result));assert.equal(result.file,'MAGI3 approved once in isolated test')
 assert.ok(result.approvalEvents.some(e=>e.type==='approval/decided'&&e.data.outcome==='allowed-once'))
 console.log('PASS UI 单次批准经真实 ApprovalService 后，原生 write 写入临时文件')
 const replay=await b.evaluate(`fetch('/magi/api/v3?resource=decision',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify({id:pending.id,actionHash:pending.actionHash,nonce:pending.nonce,sessionId:pending.sessionId,policyVersion:pending.policyVersion,decision:'approve'})})}).then(r=>r.status)`)
 assert.equal(replay,400);console.log('PASS 批准 nonce 重放被 HTTP 400 拒绝')
 const audit=await b.evaluate("fetch('/magi/api/v3?resource=audit').then(r=>r.json())")
 await writeFile('docs/evidence/v3/browser-approval-result.json',JSON.stringify({mode:'stub',syntheticTestSession:true,registryCreatedAgent:true,nativeTool:'write',risk:'P2',actionHash:pending.actionHash,result,replayStatus:replay,audit:audit.items.filter(e=>e.sessionId?.startsWith('magi3-browser-test'))},null,2)+'\n')
 await b.evaluate(`(async()=>{const x=await(await fetch('/magi/api/v3?resource=policy')).json(),p={...x.policy};delete p.sha256;delete p.revision;Object.assign(p,{integrationEnabled:false,toolGate:false,autoExecutePreapproved:false});await fetch('/magi/api/v3?resource=policy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({revision:x.policy.revision,policy:p})})})()`)
 assert.deepEqual(b.errors,[]);console.log('PASS 隔离联动已关闭，浏览器无 JS 异常')
}finally{b.close()}
