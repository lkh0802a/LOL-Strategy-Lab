import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateDraft} from '../src/draft-evaluator.mjs';
import {draftState} from '../src/draft.mjs';

const roles=['top','jng','mid','bot','sup'];
const ids=Array.from({length:24},(_,i)=>'c'+i);
const roster=Object.fromEntries(roles.map(r=>[r,r]));
const version='16.4.1';
const readiness=[6,9,10,17,18].map((i,j)=>({player:roles[j],role:roles[j],champion:'c'+i,status:'ready'}));
const draft={version,catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,17)};
const teams={B:{version,roster,readiness}};

test('complete candidate comparison separates confirmed and unconfirmed readiness',()=>{
 const q=evaluateDraft({draft,teams});
 assert.equal(q.actor,'B');
 assert.equal(q.coverage.compared,7);
 const good=q.rows.find(r=>r.id==='c17');
 assert.equal(good.status,'constraint_reviewable');
 assert.equal(good.completion.B.status,'confirmed');
 assert.equal(good.defense.B.confirmed,'guaranteed');
 const unknown=q.rows.find(r=>r.id==='c19');
 assert.equal(unknown.status,'readiness_unresolved');
 assert.equal(unknown.completion.B.status,'conditional');
 assert.equal(unknown.defense.B.confirmed,'deniable');
 assert.equal(good.power,null);
 assert.equal(good.strategicTier,null);
});

test('opponent denial is not equivalent to impossibility of own composition',()=>{
 const d={...draft,actions:ids.slice(0,15)};
 const q=evaluateDraft({draft:d,teams});
 assert.equal(q.actor,'B');
 const r=q.rows.find(r=>r.id==='c15');
 assert.equal(r.completion.B.status,'confirmed');
 assert.equal(r.defense.B.confirmed,'deniable');
 assert.equal(r.status,'completion_vulnerable');
});

test('hard constraints intersect all sources and exclude unavailable role assignments',()=>{
 const allowed=Object.fromEntries(ids.map(id=>[id,[]]));
 for(const e of readiness)allowed[e.champion]=[e.role];
 const q=evaluateDraft({draft,teams:{B:{...teams.B,allowed}}});
 assert.equal(q.rows.find(r=>r.id==='c19').status,'excluded');
 assert.equal(q.rows.find(r=>r.id==='c17').status,'constraint_reviewable');
});

test('incomplete catalogs do not claim response guarantee',()=>{
 const q=evaluateDraft({draft:{...draft,catalogComplete:false},teams,candidates:['c17']});
 assert.equal(q.rows[0].completion.B.status,'confirmed');
 assert.equal(q.rows[0].defense.B.status,'unknown');
 assert.equal(q.rows[0].status,'response_unresolved');
});

test('goal search is scoped to explicit legal candidates and never claims joint success',()=>{
 const goals=[{id:'a',kind:'secure',cards:['c17','c18'],deadlineStep:19,required:true}];
 const q=evaluateDraft({draft,teams,candidates:['c17','c19'],goals});
 assert.equal(q.rows[0].objectives[0].status,'success');
 assert.equal(q.rows[1].objectives[0].status,'failure');
 assert.equal(q.rows[0].objectives[0].required,true);
 assert.throws(()=>evaluateDraft({draft,teams,goals}),/Explicit candidate/);
 assert.throws(()=>evaluateDraft({draft,teams,candidates:['c0']}),/legal candidates/);
 assert.throws(()=>evaluateDraft({draft,teams:{B:{...teams.B,version:'16.3.1'}}}),/patch mismatch/);
});

test('soft and hard fearless candidate legality matches the existing state engine',()=>{
 const catalog=Array.from({length:40},(_,i)=>({id:'v'+i}));
 const history=[{B:catalog.slice(0,5).map(c=>c.id),R:catalog.slice(5,10).map(c=>c.id)}];
 const actions=catalog.slice(10,17).map(c=>c.id);
 for(const format of ['soft','hard']){
  const d={version,catalog,catalogComplete:true,history,actions,format};
  const q=evaluateDraft({draft:d,guardBudget:10});
  assert.deepEqual(new Set(q.rows.map(r=>r.id)),new Set(catalog.filter(c=>draftState(d).allowed(c.id)).map(c=>c.id)));
  assert(q.rows.every(r=>r.power===null));
 }
});
