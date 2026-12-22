import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIORITY_DIMENSIONS,reviewSituationPriority,reviewSituationResponses} from '../src/ingame-plans.mjs';
const state=(facts={})=>({status:'decision_state_only',side:'B',asOf:600,regime:'behind_ahead',growth:{current:{roleDifferences:[{blue:'1',red:'6'}]}},facts,paths:[]});
const situations=[{id:'dragon',area:'objective',actors:['1']}];
const facts={'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false,'dragon:wait_safe':true,'dragon:urgent_loss':false};
const values=level=>Object.fromEntries(PRIORITY_DIMENSIONS.map(k=>[k,level]));
const rating=(actionId,v)=>({actionId,values:v,source:'declared review',knownAt:600});
const choiceSets=[{id:'choice',reason:'same player and time window',actionIds:['dragon/secure','dragon/wait']}];
test('dominance is explicit and incomplete ratings cannot win',()=>{
 const input={state:state(facts),situations,choiceSets,evaluations:[rating('dragon/secure',values('high')),rating('dragon/wait',values('low'))]};
 const out=reviewSituationPriority(input).groups[0];
 assert.deepEqual(out.frontier,['dragon/secure']);
 assert.equal(out.decision,'single_nondominated_declared_option');
 const partial=reviewSituationPriority({...input,evaluations:input.evaluations.slice(0,1)}).groups[0];
 assert.equal(partial.coverage,'incomplete');
 assert.deepEqual(partial.unresolved,['dragon/wait']);
 assert.notEqual(partial.decision,'single_nondominated_declared_option');
});
test('tradeoffs stay unresolved and future evidence is rejected',()=>{
 const input={state:state(facts),situations,choiceSets,evaluations:[rating('dragon/secure',{...values('medium'),urgency:'high'}),rating('dragon/wait',{...values('medium'),lossControl:'high'})]};
 const g=reviewSituationPriority(input).groups[0];
 assert.equal(g.comparisons[0].result,'tradeoff');
 assert.equal(g.frontier.length,2);
 assert.throws(()=>reviewSituationPriority({...input,evaluations:[{...input.evaluations[0],knownAt:601}]}));
});
test('blocked and unresolved options are not ranked as feasible',()=>{
 const out=reviewSituationPriority({state:state({...facts,'dragon:secure_method':false}),situations,choiceSets,evaluations:[rating('dragon/secure',values('high')),rating('dragon/wait',values('low'))]}).groups[0];
 assert.equal(out.members[0].status,'blocked');
 assert.deepEqual(out.frontier,['dragon/wait']);
});
test('counterfactual branches drop stale facts and disclose missing response coverage',()=>{
 const input={state:state(facts),situations,branches:[{id:'b',actionId:'dragon/secure',response:'reinforce',explanation:'enemy reinforcement hypothetically arrives',assumptions:{'dragon:enemy_contest_unmanageable':true},followupIds:['dragon/secure','dragon/wait']}]};
 const out=reviewSituationResponses(input);
 assert.equal(out.branches[0].parentStatus,'reviewable');
 assert.equal(out.branches[0].followups[0].status,'stop');
 assert.equal(out.branches[0].followups[1].status,'unresolved');
 assert.equal(out.branches[0].probability,null);
 assert.ok(out.coverage.find(r=>r.actionId==='dragon/secure').unmodeled.includes('concede'));
 const next=reviewSituationResponses({...input,branches:[{...input.branches[0],assumptions:{'dragon:wait_safe':true,'dragon:urgent_loss':false}}]});
 assert.equal(next.branches[0].followups[1].status,'conditional_reviewable');
 assert.throws(()=>reviewSituationResponses({...input,branches:[{...input.branches[0],assumptions:{'other:wait_safe':true}}]}));
});
