import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { SettingsStore } from '../lib/settings-store.js'
import { ProfileRegistry, PROFILE_IDS } from '../lib/profile-registry.js'
import { PolicyStore } from '../lib/policy.js'
import { normalizeConfig } from '../lib/config.js'
import { createVoteRunner } from '../lib/vote.js'
import { createBus } from '../lib/bus.js'
import { Ledger } from '../lib/ledger.js'
import { buildSystemPrompt, PERSONAS } from '../lib/personas.js'
export async function profileFixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'magi3-')),cleanup=[]
 t.after(async()=>{for(const dispose of cleanup)await dispose();await rm(dir,{recursive:true,force:true})})
 const calls=[],ctx={agentDefaultModel:{currentSelection:()=>({provider:'p',model:'m'})},llm:{stream(o){calls.push(o);return(async function*(){yield{type:'text-delta',text:JSON.stringify({stance:'approve',confidence:.8,reason:'独立判断',key_factors:[],risks:[],caveats:''})};yield{type:'finish',reason:{kind:'stop'}}})()}}}
 const config=normalizeConfig({stubDelayMs:0}).config
 const store=await new SettingsStore({dir,config,ctx}).init(),policy=await new PolicyStore(join(dir,'v3')).init(),profiles=await new ProfileRegistry({dir:join(dir,'v3'),store,ctx}).init()
 const ledger=new Ledger({dir:join(dir,'ledger')}),bus=createBus(),runner=createVoteRunner({ctx,config,store,profiles,policy,ledger,bus})
 return{dir,calls,ctx,config,store,policy,profiles,runner,ledger,bus,cleanup}
}
