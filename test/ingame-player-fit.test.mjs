import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPlayerFit} from '../src/ingame-player-fit.mjs';
const roles=['top','jng','mid','bot','sup'];
const state={status:'decision_state_only',version:'16.4.1',side:'B',asOf:600,regime:'behind_ahead',growth:{current:{roleDifferences:roles.map((role,i)=>({role,blue:String(i+1),red:String(i+6)}))}},facts:{'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false,'side:wait_safe':true,'side:urgent_loss':false},paths:[]};
const roster=Object.fromEntries(roles.map((r,i)=>[r,'p'+(i+1)]));
const ev={source:'coach scenario',knownAt:600,version:state.version};
const situations=[{id:'dragon',area:'objective',actors:['1','2']},{id:'side',area:'side',actors:['3','4','5']}];
const task=(id,actionId,actors,location)=>({id,actionId,actors,location,role:'main',start:600,end:610,spend:{},spendCoverage:'complete'});
const plans=[{id:'plan',end:610,coverage:'complete',tasks:[task('take','dragon/secure',['1','2'],'river'),task('wait','side/wait',['3','4','5'],'side')]}];
const readiness=roles.map((role,i)=>({player:roster[role],role,champion:String(i+1),status:'ready',...ev}));
const requirements=plans[0].tasks.map(t=>({planId:'plan',taskId:t.id,context:t.id,coverage:'complete',individual:t.actors.map(actor=>({actor,minimum:{judgment:'medium'}})),teamMinimum:'medium',...ev}));
const abilities=roles.map((role,i)=>({player:roster[role],role,champion:String(i+1),context:i<2?'take':'wait',values:{judgment:'high'},...ev}));
const coordination=[{players:['p1','p2'],context:'take',level:'high',...ev},{players:['p3','p4','p5'],context:'wait',level:'high',...ev}];
const base={state,situations,plans,roster,readiness,requirements,abilities,coordination,initialLocations:roles.map((_,i)=>({actor:String(i+1),location:i<2?'river':'side',...ev}))};
test('exact lineup and team evidence establish declared fit',()=>{
 const out=reviewPlayerFit(base);
 assert.equal(out.plans[0].status,'reviewable_with_declared_fit');
 assert.equal(out.plans[0].fit,'matched');
 assert.equal(out.winProbability,null);
});
test('champion-role readiness is separate from tactical ability',()=>{
 const unavailable=reviewPlayerFit({...base,readiness:readiness.map((r,i)=>i? r:{...r,status:'unavailable'})});
 assert.equal(unavailable.plans[0].status,'blocked');
 const low=reviewPlayerFit({...base,abilities:abilities.map((r,i)=>i?r:{...r,values:{judgment:'low'}})});
 assert.equal(low.plans[0].status,'declared_skill_gap');
 assert.equal(low.plans[0].allocationStatus,'reviewable');
});
test('wrong patch, group or context is not transferable',()=>{
 const out=reviewPlayerFit({...base,readiness:readiness.map((r,i)=>i?r:{...r,version:'16.3.1'}),coordination:[{...coordination[0],players:['p1','p3']},coordination[1]]});
 assert.equal(out.plans[0].fit,'unresolved');
 assert.equal(out.staleEvidence.length,1);
 assert.equal(out.plans[0].tasks[0].teamCheck.status,'unresolved');
 assert.equal(reviewPlayerFit({...base,requirements:[]}).plans[0].fit,'unresolved');
});
test('no future evidence, duplicate player assignments or unassigned requirements',()=>{
 assert.throws(()=>reviewPlayerFit({...base,abilities:[{...abilities[0],knownAt:601}]}));
 assert.throws(()=>reviewPlayerFit({...base,roster:{...roster,top:'p2'}}));
 assert.throws(()=>reviewPlayerFit({...base,requirements:[{...requirements[0],individual:[{actor:'5',minimum:{judgment:'high'}}]}]}));
});
test('allocation conflicts remain blocked even when all abilities fit',()=>{
 const out=reviewPlayerFit({...base,initialLocations:base.initialLocations.map((l,i)=>i?l:{...l,location:'base'}),travel:[{actor:'1',from:'base',to:'river',duration:10,...ev}]});
 assert.equal(out.plans[0].fit,'matched');
 assert.equal(out.plans[0].status,'blocked');
});
