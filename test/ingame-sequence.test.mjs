import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewIngameSequence} from '../src/ingame-sequence.mjs';
const state={status:'decision_state_only',side:'B',asOf:600,regime:'ahead_behind',growth:{current:{roleDifferences:[{blue:'1',red:'6'},{blue:'2',red:'7'}]}},facts:{'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false},paths:[]};
const situations=[{id:'dragon',area:'objective',actors:['1','2']}];
const ev={source:'declared',knownAt:600};
const plan=(id,actionId,start,end,spend)=>({id,end,coverage:'complete',tasks:[{id:'task',actionId,actors:['1','2'],location:'river',role:'main',start,end,spend,spendCoverage:'complete'}]});
const terminal=(id,goal,spent)=>({id,outcome:'success',mode:null,explanation:'assumed terminal',next:null,goal,spent,costCoverage:'complete',facts:null,locations:null});
const edge={id:'fail',outcome:'failure',mode:'withdraw',explanation:'assumed failed objective',next:'recover',goal:null,spent:{spell:1},costCoverage:'complete',facts:{'dragon:wait_safe':true,'dragon:urgent_loss':false},locations:{'1':'river','2':'river'}};
const nodes=[{id:'root',at:600,plan:plan('take','dragon/secure',600,610,{spell:1}),branches:[terminal('win','objective',{spell:1}),edge]},{id:'recover',at:610,plan:plan('wait','dragon/wait',610,620,{}),branches:[terminal('survive','preserve',{})]}];
const base={state,situations,rootId:'root',nodes,acceptableGoals:['objective','preserve'],capacities:[{id:'spell',amount:1,...ev}],initialLocations:['1','2'].map(actor=>({actor,location:'river',...ev}))};
test('fresh assumed conditions and spent resource propagate into a recovery path',()=>{
 const out=reviewIngameSequence(base);
 assert.equal(out.nodes[0].status,'conditional');
 assert.equal(out.nodes[1].context,'counterfactual');
 assert.equal(out.recovery.conditional.length,1);
 assert.deepEqual(out.recovery.conditional[0].path,['fail','survive']);
 assert.equal(out.nodes[0].branches[1].remaining.spell,0);
 assert.ok(out.nodes[0].missingOutcomes.includes('interrupted'));
 assert.equal(out.winProbability,null);
});
test('stale facts are not inherited; spent resources cannot be reused',()=>{
 const changed=[nodes[0],{...nodes[1],plan:plan('retry','dragon/secure',610,620,{spell:1})}];
 const out=reviewIngameSequence({...base,nodes:changed});
 assert.equal(out.nodes[1].allocation.tasks[0].currentStatus,'unresolved');
 assert.ok(out.nodes[1].allocation.issues.some(i=>i.kind==='capacity_exceeded'));
 assert.equal(out.recovery.blocked.length,1);
});
test('unknown costs and positions never establish a conditional recovery',()=>{
 const changed=[{...nodes[0],branches:[{...edge,spent:{},locations:{}}]},nodes[1]];
 const out=reviewIngameSequence({...base,nodes:changed});
 assert.equal(out.nodes[0].branches[0].remaining.spell,null);
 assert.equal(out.recovery.unresolved.length,1);
});
test('reject invalid time, future initial provenance and unknown successor facts',()=>{
 assert.throws(()=>reviewIngameSequence({...base,nodes:[nodes[0],{...nodes[1],at:611}]}));
 assert.throws(()=>reviewIngameSequence({...base,initialLocations:[{actor:'1',location:'river',source:'future',knownAt:601}]}));
 assert.throws(()=>reviewIngameSequence({...base,nodes:[{...nodes[0],branches:[{...edge,facts:{bogus:true}}]},nodes[1]]}));
});
test('outcome cannot silently spend more than declared stage budget',()=>{
 const out=reviewIngameSequence({...base,nodes:[{...nodes[0],branches:[{...edge,spent:{spell:2}}]},nodes[1]]});
 assert.ok(out.nodes[0].branches[0].issues.some(i=>i.kind==='outcome_exceeds_declared_spend'));
 assert.equal(out.recovery.blocked.length,1);
});
