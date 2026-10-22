import { readFile, writeFile } from 'node:fs/promises'
export async function browserSession({base='http://127.0.0.1:18880',debug='http://127.0.0.1:18881',log}={}){
 const pages=await(await fetch(debug+'/json/list')).json(),ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl)
 await new Promise(r=>ws.addEventListener('open',r,{once:true}))
 let seq=0;const pending=new Map(),errors=[]
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text)}
 const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id,method,params}))})
 const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression:'(async()=>('+expression+'))()',awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
 const wait=ms=>evaluate(`new Promise(r=>setTimeout(r,${ms}))`)
 const until=async(expression)=>{for(let n=0;n<80;n++){if(await evaluate(expression))return;await wait(100)}throw new Error('Browser condition timed out: '+expression)}
 const click=label=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)});if(!b)throw new Error('Missing button');b.click()})()`)
 const fill=(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw new Error('Missing field');const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`)
 await command('Page.enable');await command('Runtime.enable')
 if(log){const source=await readFile(log,'utf8'),url=source.match(/http:\/\/[^\s]+\?token=[^\s]+/)?.[0];if(!url)throw new Error('No private login URL');await command('Page.navigate',{url});await wait(500)}
 await command('Page.navigate',{url:base+'/preview/live.html'});await until("!!document.querySelector('.magi-panel')")
 return{command,evaluate,wait,until,click,fill,errors,close:()=>ws.close(),screenshot:async(path)=>{const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(path,Buffer.from(r.data,'base64'))}}
}
