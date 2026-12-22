import test from 'node:test';
import assert from 'node:assert/strict';
import {exploreTeamPlans} from '../src/ingame-team-search.mjs';
const state={status:'decision_state_only',side:'B',asOf:600,regime:'behind_ahead',growth:{current:{roleDifferences:[{blue:'1',red:'6'},{blue:'2',red:'7'},{blue:'3',red:'8'},{blue:'4',red:'9'},{blue:'5',red:'10'}]}},facts:{'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false,'top:wait_safe':true,'top:urgent_loss':false,'mid:wait_safe':true,'mid:urgent_loss':false},paths:[]};
const situations=[{id:'dragon',area:'objective',actors:['1','2']},{id:'top',area:'side',actors:['3','4','5']},{id:'mid',area:'fight',actors:['1','3','4','5']}];
const t=(actionId,actors,location,spend={})=>({id:'task',actionId,actors,location,role:'main',start:600,end:610,spend,spendCoverage:'complete'});
const evidence={source:'declared',knownAt:600};
const base={state,situations,end:610,initialLocations:['1','2','3','4','5'].map(actor=>({actor,location:['1','2'].includes(actor)?'dragon':'top',...evidence}))};
const groups=[{id:'objective',options:[{id:'take',tasks:[t('dragon/secure',['1','2'],'dragon')]},{id:'skip',tasks:[]}]},{id:'side',options:[{id:'hold',tasks:[t('top/wait',['3','4','5'],'top')]},{id:'overlap',tasks:[t('mid/wait',['1','3','4','5'],'top')]}]}];
test('enumerates all declared combinations with five actors and keeps unknowns',()=>{
 const out=exploreTeamPlans({...base,groups});
 assert.equal(out.combinationCount,4);
 assert.deepEqual(out.counts,{reviewable:1,unresolved:2,blocked:1});
 assert.deepEqual(out.outcomes.find(x=>x.status==='reviewable').optionIds,['take','hold']);
 assert.ok(out.outcomes.find(x=>x.status==='blocked').issues.some(i=>i.kind==='actor_overlap'));
 assert.equal(out.winProbability,null);
});
test('dependencies and explicit exclusions reject incompatible options',()=>{
 const out=exploreTeamPlans({...base,groups:[groups[0],{...groups[1],options:[{...groups[1].options[0],requires:['take']},{...groups[1].options[1],excludes:['take']}]}]});
 assert.ok(out.outcomes[1].issues.some(x=>x.kind==='excluded_option_selected'));
 assert.ok(out.outcomes[2].issues.some(x=>x.kind==='required_option_missing'));
});
test('shared resource constraints apply after combination',()=>{
 const altered=groups.map(g=>({...g,options:g.options.map(o=>({...o,tasks:o.tasks.map(t=>({...t,spend:{pool:1}}))}))}));
 const out=exploreTeamPlans({...base,groups:altered,capacities:[{id:'pool',amount:1,...evidence}]});
 assert.ok(out.outcomes[0].issues.some(x=>x.kind==='capacity_exceeded'));
});
test('bounds are explicit and empty selection is unresolved',()=>{
 assert.throws(()=>exploreTeamPlans({...base,groups,maxCombinations:3}),/exceeds limit/);
 const out=exploreTeamPlans({...base,groups:[{id:'one',options:[groups[0].options[0],groups[0].options[1]]}]});
 assert.equal(out.outcomes[1].status,'unresolved');
 assert.equal(out.outcomes[1].issues[0].kind,'no_declared_tasks');
 assert.throws(()=>exploreTeamPlans({...base,groups:[{id:'one',options:[{id:'bad',tasks:[],requires:['missing']},groups[0].options[0]]}]}));
});
