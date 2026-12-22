import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateDraftPower} from '../src/power-adapter.mjs';
import {draftState} from '../src/draft.mjs';
const roles=['top','jng','mid','bot','sup'];
const ids=Array.from({length:24},(_,i)=>'c'+i);
const version='16.4.1';
const draft={version,catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,17)};
const officialCatalog={patch:version,complete:true,champions:ids.map(name=>({name}))};
const final=draftState({...draft,actions:ids.slice(0,20)});
const B=Object.fromEntries(roles.map((r,i)=>[r,final.picks.B[i]]));
const R=Object.fromEntries(roles.map((r,i)=>[r,final.picks.R[i]]));
const scenario={id:'s1',candidate:'c17',continuation:['c18','c19'],B,R};
const context={day:'2026-12-22',patch:'16.24',region:'LCK',blue:'B',red:'R',patchMappingBasis:'test mapping',identityBasis:'synthetic'};
const infer=async({request})=>({status:'research_only',rows:request.scenarios.map(s=>({id:s.id,estimate:{status:'research_only',roles:Object.fromEntries(roles.map(r=>[r,{status:'estimated',blue:s.B[r],red:s.R[r],metrics:Object.fromEntries(['gold','xp','cs'].map(m=>[m,{blueMinusRed:100,observedResidualRange80:[-50,250],extrapolation:false}]))}]))}}))});
const input={draft,candidates:['c17','c18'],guardBudget:100};
const args={input,officialCatalog,context,scenarios:[scenario],infer};
test('full legal completion binds to candidate only, unscored candidates remain unknown',async()=>{
 const q=await evaluateDraftPower(args);
 assert.equal(q.rows[0].power.scenarios[0].status,'conditional_lineup_scenario');
 assert.equal(q.rows[0].power.scenarios[0].roles.top.gold.ownMinusEnemy,100);
 assert.equal(q.rows[1].power.status,'unassessed');
 assert.equal(q.rows[0].strategicTier,null);
});
test('reject invalid continuation, mismatched role assignment and catalog',async()=>{
 await assert.rejects(evaluateDraftPower({...args,scenarios:[{...scenario,continuation:['c0','c19']}]}),/선택 불가/);
 await assert.rejects(evaluateDraftPower({...args,scenarios:[{...scenario,B:{...B,top:R.top}}]}),/match legal/);
 await assert.rejects(evaluateDraftPower({...args,officialCatalog:{...officialCatalog,patch:'16.3.1'}}),/Matching official/);
});
test('blocked lineup not sent to model',async()=>{
 const blocked={...input,teams:{B:{allowed:{[B.top]:[]}}}};
 const q=await evaluateDraftPower({...args,input:blocked,infer:()=>{throw Error('must not call')}});
 assert.equal(q.rows[0].power.scenarios[0].status,'excluded');
 assert.equal(q.rows[0].power.scenarios[0].roles,null);
});
test('response must match declared scenario and role',async()=>{
 await assert.rejects(evaluateDraftPower({...args,infer:async()=>({status:'research_only',rows:[]})}),/coverage mismatch/);
});
