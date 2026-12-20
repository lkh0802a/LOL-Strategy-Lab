import test from 'node:test';
import assert from 'node:assert/strict';
import {assessRealization,compareExecution} from '../src/realization.mjs';
const version='1.2.3',lineup=['1','2','3','4','5'];
const profile=(champion,fn,conditions=[])=>({champion,version,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities:[{function:fn,state:'supported',conditions,sources:['https://example.com/fixture'],explanation:'synthetic'}]});
const path=(id,fn)=>({id,goal:id,axis:'교전 구도',stages:[{id:'s',function:fn,dependsOn:[],distinctFrom:[],conditions:[]}]});
const plan=(id,pathId,c,duration,amount)=>({id,pathId,providers:{s:c},duration,investments:amount?[{pool:'gold',recipient:c,amount}]:[]});
const strategy={version,lineup,profiles:[profile('1','engage',['$provider.ready']),profile('2','poke'),profile('3','side_pressure')],paths:[path('fight','engage'),path('poke','poke'),path('side','side_pressure')],
 plans:[plan('first','fight','1',10,7),plan('retry','fight','1',10,2),plan('poke','poke','2',10,5),plan('side','side','3',10,0)],
 pools:[{id:'gold',owner:'team',unit:'gold',available:10}],conditions:{'1.ready':true,vision:true},primary:'first',now:0,deadline:60};
const failure=(id,spent,accepted,conditions={'1.ready':false})=>({id,description:'fixture',acceptablePathIds:accepted,failure:{elapsed:10,spent:spent?[{pool:'gold',recipient:'1',amount:spent}]:[],poolChanges:{},conditions}});
const execution=(planId,champion,ms,units,actors=1)=>({planId,context:'same synthetic objective',coverage:'complete',basis:'fixture only',tasks:[{id:'a',actors:[champion],information:['vision'],reactionWindowMs:ms,positionToleranceUnits:units,simultaneousActors:actors}]});
test('recovery requires acceptable alternative, uses actual spent resources, and separates retry',()=>{
 const r=assessRealization({strategy,failures:[failure('cheap',4,['fight','poke']),failure('expensive',7,['fight','poke']),failure('retry',4,['fight'],{'1.ready':true})]});
 const [a,b,c]=r.coin.cases;
 assert.equal(a.status,'possible');assert.equal(a.retry,'no_declared_recovery');assert.equal(a.switch,'possible');
 assert.deepEqual(a.commonProviders,['2']);
 assert.equal(b.status,'no_declared_recovery'); // unrelated zero-cost side path is not accepted
 assert.equal(c.retry,'possible');
 assert.equal(r.coin.scenarioCounts.possible,2);assert.equal(r.coin.grade,'미평가');
});
test('conditional recovery is not confirmed and missing case coverage is explicit',()=>{
 const r=assessRealization({strategy,failures:[failure('unknown',4,['fight'],{})]});
 assert.equal(r.coin.cases[0].status,'conditional');
 assert.equal(assessRealization({strategy}).coin.coverage,'unassessed');
 const blocked=assessRealization({strategy:{...strategy,conditions:{'1.ready':false}},failures:[failure('x',4,['fight'])]});
 assert.equal(blocked.coin.cases[0].status,'initial_plan_not_established');
});
test('execution metrics are distinct from recovery and compare only comparable demands',()=>{
 const r=assessRealization({strategy,execution:[execution('first','1',100,50),execution('poke','2',200,60)]});
 const a=r.difficulty.own.find(p=>p.planId==='first'),b=r.difficulty.own.find(p=>p.planId==='poke');
 assert.equal(a.deadlineSlack,50);
 assert.equal(compareExecution(a,b).status,'B_no_more_demand');
 assert.equal(compareExecution(a,{...b,metrics:{...b.metrics,positionToleranceUnits:10}}).status,'tradeoff');
 assert.equal(compareExecution(a,{...b,context:'different objective'}).status,'not_comparable');
 assert.equal(compareExecution(a,{...b,coverage:'partial'}).status,'not_comparable');
 assert.equal(r.difficulty.grade,'미평가');assert.equal(r.winProbability,null);
});
test('response execution is separate and impact deadline is respected',()=>{
 const opponent={version,lineup:['6','7','8','9','10'],profiles:[profile('6','disengage')],paths:[path('escape','disengage')],
 plans:[plan('counter','escape','6',5,0)],pools:[],conditions:{vision:true},primary:'counter',now:0,deadline:60};
 const rule={id:'deny',responsePlanId:'counter',latestImpactAt:7,effects:{'1.ready':false},explanation:'fixture'};
 const r=assessRealization({strategy,opponent,responseRules:[rule],opponentExecution:[execution('counter','6',150,30)]});
 assert.equal(r.difficulty.opponentResponses[0].impact,'scenario_block');
 assert.equal(r.difficulty.opponentResponses[0].execution.impactSlack,2);
});
test('invalid acceptance, execution and unpaired response input are rejected',()=>{
 assert.throws(()=>assessRealization({strategy,failures:[failure('bad',4,['missing'])]}));
 assert.throws(()=>assessRealization({strategy,execution:[execution('first','6',100,50)]}));
 assert.throws(()=>assessRealization({strategy,responseRules:[{}]}));
});
