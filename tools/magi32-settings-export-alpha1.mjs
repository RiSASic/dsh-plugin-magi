/** Read an exported settings32 document, write a NEW rollback document; never touch a running store. */
import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {toAlpha1Settings} from '../lib/settings32.js'
const [input,output]=process.argv.slice(2)
if(!input||!output||resolve(input)===resolve(output))throw new Error('Usage: node tools/magi32-settings-export-alpha1.mjs EXPORTED.json NEW-alpha1.json')
const document=JSON.parse(await readFile(resolve(input),'utf8'))
if(document.schemaVersion!==1||!Number.isSafeInteger(document.revision))throw new Error('Expected exported preferences32 document')
const result={schemaVersion:1,revision:document.revision+1,settings:toAlpha1Settings(document.settings)}
await writeFile(resolve(output),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600})
console.log('Wrote a new alpha.1-compatible settings document. Active profile was not changed.')
