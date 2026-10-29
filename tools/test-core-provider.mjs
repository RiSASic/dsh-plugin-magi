/** Real MiMo/GLM/Qwen acceptance through the current six-component Suite. */
import {resolve} from 'node:path'
if(!process.argv.includes('--allow-live'))throw new Error('Explicit --allow-live required for real Provider validation')
if(process.argv.includes('--deepseek-only'))throw new Error('Use MAGI model settings compatibility testing for an individual Provider')
const directory=resolve(process.argv.slice(2).find(a=>!a.startsWith('--'))??'dist/magi101')
process.argv=[process.execPath,process.argv[1],directory,'--live','--claims-matrix']
await import('./test-stable-runtime.mjs')
