import test from 'node:test'
import assert from 'node:assert/strict'
import {suiteProfileManifest} from '../tools/install-components.mjs'
const manifest={dependencies:{'dsh-plugin-magi':'old','dsh-plugin-magi-core':'core','dsh-plugin-magi-ui':'ui','dsh-plugin-magi-suite':'suite',other:'1'},dsh:{profile:{bundles:['base','dsh-plugin-magi','dsh-plugin-magi-core','dsh-plugin-magi-suite','other']}},custom:{retained:true}}
test('single entry removes legacy registration and redundant Bundle selections, retaining component packages',()=>{const m=suiteProfileManifest(manifest);assert.deepEqual(m.dsh.profile.bundles,['base','dsh-plugin-magi-suite','other']);assert.equal(m.dependencies['dsh-plugin-magi'],undefined);assert.equal(m.dependencies['dsh-plugin-magi-core'],'core');assert.equal(m.dependencies['dsh-plugin-magi-ui'],'ui');assert.deepEqual(m.custom,manifest.custom)})
test('single-entry normalization is idempotent and does not mutate the current profile',()=>{const before=structuredClone(manifest),m=suiteProfileManifest(manifest);assert.deepEqual(suiteProfileManifest(m),m);assert.deepEqual(manifest,before)})
test('independent configuration is not silently converted into an active Suite',()=>{assert.throws(()=>suiteProfileManifest({dependencies:{},dsh:{profile:{bundles:['dsh-plugin-magi-core']}}}),/must be selected/)})
