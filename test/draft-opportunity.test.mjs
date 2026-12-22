import test from 'node:test';
import assert from 'node:assert/strict';
import {assessDraftOpportunity} from '../src/draft-opportunity.mjs';
import {evaluateDraft} from '../src/draft-evaluator.mjs';
const ids=Array.from({length:32},(_,i)=>'c'+i);
const draft={version:'16.4.1',catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,6)};
const row=(...cards)=>cards.map(id=>({id}));
test('first pick versus delay exposes watched card to two opponent picks',()=>{
 const q=assessDraftOpportunity({draft,rows:row('c6','c7'),watchCards:['c6']});
 assert.equal(q.rows[0].cards[0].teams.B.after.status,'secured');
 assert.equal(q.rows[1].cards[0].teams.B.after.status,'exposed_before_next_pick');
 assert.deepEqual(q.rows[1].cards[0].teams.B.after.exposures.map(a=>a.step),[8,9]);
 assert.deepEqual(q.urgency[0].exposedAlternatives,['c7']);
});
test('consecutive own picks create no intervening opponent removal',()=>{
 const d={...draft,actions:ids.slice(0,9)};
 const q=assessDraftOpportunity({draft:d,rows:row('c9','c10'),watchCards:['c9']});
 assert.equal(q.rows[1].cards[0].teams.B.after.status,'no_intervening_enemy_removal');
 assert.equal(q.rows[1].cards[0].teams.B.after.nextPick,11);
});
test('soft fearless respects opposing pick exclusions and does not treat bans as picks',()=>{
 const history=[{B:ids.slice(22,27),R:ids.slice(17,22)}];
 const q=assessDraftOpportunity({draft:{...draft,format:'soft',history},rows:row('c6','c7'),watchCards:['c20','c23']});
 assert.equal(q.rows[0].cards[0].teams.B.after.status,'no_intervening_enemy_removal');
 assert.equal(q.rows[0].cards[1].teams.B.after.status,'fearless_excluded');
 const b=assessDraftOpportunity({draft:{...draft,format:'soft',history,actions:ids.slice(0,12)},rows:row('c12'),watchCards:['c23']});
 assert(b.rows[0].cards[0].teams.R.after.exposures.some(a=>a.kind==='ban'));
});
test('last own pick secures one target and loses incompatible remaining target',()=>{
 const d={...draft,actions:ids.slice(0,18)};
 const goals=[{id:'a',kind:'secure',cards:['c18'],deadlineStep:19,required:true},{id:'b',kind:'secure',cards:['c20'],deadlineStep:19}];
 const q=assessDraftOpportunity({draft:d,rows:row('c18','c20'),goals});
 assert.deepEqual(q.rows[0].goalChanges.map(g=>g.change),['fulfilled_now','lost_now']);
 assert.equal(q.rows[0].cards.find(c=>c.card==='c20').teams.B.after.status,'no_pick_remaining');
});
test('ban can deny enemy goal while removing an own goal',()=>{
 const goals=[{id:'a',kind:'secure',cards:['c0'],deadlineStep:7},{id:'b',kind:'deny',cards:['c0','c1'],deadlineStep:9}];
 const q=assessDraftOpportunity({draft:{...draft,actions:[]},rows:row('c0'),goals});
 assert.deepEqual(q.rows[0].goalChanges.map(g=>g.change),['lost_now','fulfilled_now']);
});
test('integrated opportunity reports confirmed completion lost after an unrelated last pick',()=>{
 const roles=['top','jng','mid','bot','sup'],version=draft.version;
 const roster=Object.fromEntries(roles.map(r=>[r,r]));
 const readiness=[6,9,10,17,18].map((i,j)=>({player:roles[j],role:roles[j],champion:'c'+i,status:'ready'}));
 const q=evaluateDraft({draft:{...draft,actions:ids.slice(0,18)},teams:{B:{version,roster,readiness}},candidates:['c18','c20'],watchCards:['c18']});
 assert.equal(q.opportunity.rows[0].composition.B.completion.change,'unchanged');
 assert.equal(q.opportunity.rows[1].composition.B.completion.change,'confirmed_completion_lost');
 assert.equal(q.opportunity.rows[1].composition.B.confirmedDefense.change,'guarantee_lost');
});
