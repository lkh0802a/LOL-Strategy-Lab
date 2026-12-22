import test from 'node:test';
import assert from 'node:assert/strict';
import {swapOptions,candidateReadiness,swapScenarioGrid} from '../src/swap-options.mjs';
const picks=['A','B'],roster={top:'t',mid:'m'},allowed={A:['top','mid'],B:['top','mid']},current={top:'A',mid:'B'};
const e=(player,role,champion,status='ready')=>({player,role,champion,status});
const baseline=[e('t','top','A'),e('m','mid','B'),e('m','mid','A')];
test('unknown swap remains conditional even if current lineup is ready',()=>{
 const r=swapOptions({picks,roster,allowed,current,readiness:baseline});
 assert.equal(r.ready.length,1);
 assert.equal(r.ready[0].isCurrent,true);
 assert.equal(r.conditional.length,1);
 assert.equal(r.conditional[0].checks.find(x=>x.champion==='B').status,'unknown');
});
test('unavailable alternate role cannot be promoted; confirmation enables discovered swap',()=>{
 const blocked=swapOptions({picks,roster,allowed,current,readiness:[...baseline,e('t','top','B','unavailable')]});
 assert.equal(blocked.excluded.length,1);
 assert.equal(blocked.ready.length,1);
 const ready=swapOptions({picks,roster,allowed,current,readiness:[...baseline,e('t','top','B')]});
 assert.equal(ready.ready.length,2);
 assert.equal(ready.ready.find(x=>!x.isCurrent).moves.length,2);
 assert.equal(ready.remainingSlots,3);
});
test('changing player does not transfer old readiness; missing role info is not impossible',()=>{
 const r=swapOptions({picks:['A'],roster:{top:'other'},readiness:[e('t','top','A')]});
 assert.equal(r.ready.length,0);
 assert.equal(r.conditional.length,5);
 assert.equal(r.currentComplete,false);
});
test('explicit role constraints and duplicate player validation',()=>{
 assert.equal(swapOptions({picks:['A'],allowed:{A:[]}}).conditional.length,0);
 assert.throws(()=>swapOptions({picks,roster:{top:'t',mid:'t'}}));
 assert.throws(()=>swapOptions({picks,readiness:[...baseline,baseline[0]]}));
});

test('pre-pick candidate readiness preserves unknown and unavailable separately',()=>{
 const q=candidateReadiness({picks:['A'],roster,readiness:[e('t','top','A'),e('m','mid','B'),e('m','mid','C','unavailable')],
  allowed:{A:['top'],B:['mid'],C:['mid'],D:['mid']},current:{top:'A'},candidates:['B','C','D']});
 assert.deepEqual(q.map(x=>x.status),['ready','blocked','conditional']);
 assert.equal(q[0].remainingSlots,3);
});

test('flexibility counts only distinct roles in executable joint assignments',()=>{
 const q=swapOptions({picks,roster,allowed,current,readiness:baseline});
 assert.deepEqual(q.flexibility.A,{confirmedRoles:['top'],possibleRoles:['top','mid'],confirmedFlex:false,conditionalFlex:true});
 const blocked=swapOptions({picks,roster,allowed,current,readiness:[...baseline,e('t','top','B','unavailable')]});
 assert.deepEqual(blocked.flexibility.A.possibleRoles,['top']);
 const ready=swapOptions({picks,roster,allowed,current,readiness:[...baseline,e('t','top','B')]});
 assert.equal(ready.flexibility.A.confirmedFlex,true);
 assert.equal(ready.flexibility.A.conditionalFlex,false);
});

test('scenario grid separates confirmed and conditional opponent responses',()=>{
 const own={picks,roster,allowed,current,readiness:baseline};
 const opponent={picks:['C','D'],roster,allowed:{C:['top','mid'],D:['top','mid']},readiness:[e('t','top','C'),e('m','mid','D'),e('t','top','D','unavailable')]};
 const q=swapScenarioGrid({own,opponent});
 assert.equal(q.currentStatus,'ready');
 assert.equal(q.ready.length,1);
 assert.equal(q.conditional.length,1);
 assert.equal(q.opponentGroups.length,1);
 assert.equal(q.opponentGroups[0].ready.length,1);
 assert.equal(q.opponentGroups[0].conditional.length,0);
 assert.equal(q.excludedOpponent,1);
 assert.throws(()=>swapScenarioGrid({own,opponent:own}));
});
