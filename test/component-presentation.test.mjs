import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
let api
vm.runInNewContext(readFileSync(new URL('../components/suite/client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:({factory})=>{api=factory(()=>({}))}}}})
const row={rowId:'magi-synthesis',entryId:'test',moduleName:'dsh-plugin-magi-synthesis',enabled:true,phase:'active'}
const suite={name:'dsh-plugin-magi-suite',enabled:true,rows:[row]}
const component={name:row.moduleName,enabled:false,version:'3.4.0-alpha.2'}
const entry={entryId:'test',moduleName:row.moduleName,enabled:true,fiberPhase:'active'}
const actual=(b=[suite,component],p=[entry])=>api.projectState(b,p).find(r=>r.id==='magi-synthesis')
test('native bundle selection is distinct from actual managed execution',()=>{const r=actual();assert.equal(r.status,'managed');assert.equal(r.independent,false);assert.equal(r.activeInstances,1)})
test('disabled and missing inventory never claim the component is running',()=>{assert.equal(actual([suite,component],[]).status,'stopped');assert.equal(actual([suite,component],[{...entry,enabled:false,fiberPhase:null}]).status,'stopped')})
test('dependency pending and failed fibers are explained truthfully',()=>{assert.equal(actual(undefined,[{...entry,fiberPhase:'pending'}]).status,'waiting');assert.equal(actual(undefined,[{...entry,fiberPhase:'failed'}]).status,'failed')})
test('independent and duplicate execution are identified without masking',()=>{assert.equal(actual([{...suite,enabled:false},{...component,enabled:true}]).status,'standalone');assert.equal(actual(undefined,[entry,{...entry,entryId:'second'}]).status,'duplicate')})
