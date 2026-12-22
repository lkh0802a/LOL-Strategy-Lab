import test from 'node:test';
import assert from 'node:assert/strict';
import {loadProcessBundle} from '../src/process-evidence.mjs';
const metric=()=>({intercept:0,fields:['side','shared','role','patch','matchup','team','player','familiarity'],
 coefficients:{role:1,patch:2,matchup:1,team:99,player:99,familiarity:99},
 scale:{top:100,jng:100,mid:100,bot:100,sup:100},
 entries:[[['role','top','A'],.5,10],[['role','mid','A'],-.5,2],[['patch','2026','16.24','top','A'],.25,3],[['matchup','top','A','B'],.1,4]],
 parity:[{role:'top',blue:'A',red:'B',patchYear:'2026',patch:'16.24',expected:110}]});
const fixture=()=>({schema:1,status:'research_only',scope:'neutral_context',patches:['2026:16.24'],champions:['A','B'],metrics:Object.fromEntries(['gold10','gold15','xp15','cs15','goldDelta'].map(k=>[k,metric()]))});
test('role and patch evidence is separate and unknown role support is zero',()=>{
 const q=loadProcessBundle(fixture());
 const args={blue:'A',red:'B',patchYear:'2026',patch:'16.24'};
 const top=q.estimate({...args,role:'top'}).gold15;
 const mid=q.estimate({...args,role:'mid'}).gold15;
 assert.ok(Math.abs(top.blueMinusRed-110)<1e-9);
 assert.equal(mid.blueMinusRed,-50);
 assert.deepEqual(top.roleSupport,[10,0]);
 assert.deepEqual(top.patchSupport,[3,0]);
 assert.equal(top.matchupSupport,4);
 assert.ok(Math.abs(q.estimate({...args,role:'top',blue:'B',red:'A'}).gold15.blueMinusRed+110)<1e-9);
 assert.throws(()=>q.estimate({...args,role:'top',patch:'17.01'}));
});
test('invalid parity or duplicate evidence blocks import',()=>{
 const d=fixture();d.metrics.gold15.parity[0].expected=0;
 assert.throws(()=>loadProcessBundle(d),/불일치/);
 const e=fixture();e.metrics.gold15.entries.push(e.metrics.gold15.entries[0]);
 assert.throws(()=>loadProcessBundle(e),/관측 근거/);
});
