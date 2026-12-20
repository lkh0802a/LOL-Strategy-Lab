import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeResponses} from '../src/responses.mjs';
const version='1.2.3';
const profile=(champion,fn,conditions=[])=>({champion,version,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',
 capabilities:[{function:fn,state:'supported',conditions,sources:['https://example.com/fixture'],explanation:'synthetic'}]});
const path=(id,fn,conditions=[])=>({id,axis:'교전 구도',goal:id,stages:[{id:'s',function:fn,conditions,dependsOn:[],distinctFrom:[]}]});
const plan=(id,pathId,champion,duration,amount)=>({id,pathId,providers:{s:champion},duration,
 investments:amount?[{pool:'time',recipient:champion,amount}]:[]});
const attacker={version,lineup:['1','2','3','4','5'],profiles:[profile('1','engage',['$provider.access']),profile('2','poke')],
 paths:[path('engage','engage'),path('poke','poke')],plans:[plan('attack','engage','1',20,0),plan('alternative','poke','2',10,0)],
 pools:[],now:0,deadline:60,conditions:{'1.access':true}};
const defender={version,lineup:['6','7','8','9','10'],profiles:[profile('6','disengage',['$provider.ready']),profile('7','objective_control')],
 paths:[path('escape','disengage'),path('objective','objective_control')],plans:[plan('counter','escape','6',5,7),plan('objective','objective','7',10,5)],
 pools:[{id:'time',unit:'seconds of intervention',owner:'team',available:10}],now:0,deadline:60,primary:'objective',conditions:{'6.ready':true}};
const rule={id:'deny-access',responsePlanId:'counter',latestImpactAt:10,effects:{'1.access':false},explanation:'synthetic counterfactual'};
const input={attacker,defender,threatId:'attack',rules:[rule]};
test('feasible response blocks declared prerequisite and preserves other path',()=>{
 const r=analyzeResponses(input).responses[0];
 assert.equal(r.impact,'scenario_block');
 assert.equal(r.threatIfDelivered,'blocked');
 assert.equal(r.alternativesIfDelivered[0].ifResponseDelivered,'possible');
 assert.deepEqual(r.displacedDefensePlansIfFunded,['objective']);
});
test('timing, unavailable resources and unknown readiness do not guarantee a block',()=>{
 let r=analyzeResponses({...input,rules:[{...rule,latestImpactAt:4}]}).responses[0];
 assert.equal(r.impact,'response_blocked');assert.equal(r.window,'blocked');
 r=analyzeResponses({...input,defender:{...defender,pools:[{...defender.pools[0],available:3}]}}).responses[0];
 assert.equal(r.impact,'response_blocked');
 r=analyzeResponses({...input,defender:{...defender,conditions:{}}}).responses[0];
 assert.equal(r.impact,'conditional_block');
 r=analyzeResponses({...input,defender:{...defender,pools:[{...defender.pools[0],available:null}]}}).responses[0];
 assert.equal(r.impact,'response_unassessed');
});
test('unknown effect is not a definite denial; omitted rule means unknown coverage',()=>{
 const r=analyzeResponses({...input,rules:[{...rule,effects:{'1.access':null}}]}).responses[0];
 assert.equal(r.impact,'scenario_degradation');assert.equal(r.threatIfDelivered,'conditional');
 const empty=analyzeResponses({...input,rules:[]});
 assert.equal(empty.responses.length,0);assert.equal(empty.initiative,'미평가');assert.equal(empty.winProbability,null);
});
test('rejects fabricated condition target, wrong patch and overlapping teams',()=>{
 assert.throws(()=>analyzeResponses({...input,rules:[{...rule,effects:{unrelated:false}}]}));
 assert.throws(()=>analyzeResponses({...input,defender:{...defender,version:'1.2.4'}}));
 assert.throws(()=>analyzeResponses({...input,defender:{...defender,lineup:['1','7','8','9','10']}}));
});
