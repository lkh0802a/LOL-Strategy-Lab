import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewTeamAllocation} from '../src/ingame-allocation.mjs';
const state={status:'decision_state_only',side:'B',asOf:600,regime:'ahead_behind',growth:{current:{roleDifferences:[{blue:'1',red:'6'},{blue:'2',red:'7'}]}},facts:{'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false,'top:wait_safe':true,'top:urgent_loss':false,'other:wait_safe':true,'other:urgent_loss':false},paths:[]};
const situations=[{id:'dragon',area:'objective',actors:['1']},{id:'top',area:'side',actors:['2']},{id:'other',area:'fight',actors:['1','2']}];
const task=(id,actionId,actors,location,extra={})=>({id,actionId,actors,location,role:'main',start:600,end:610,spend:{},spendCoverage:'complete',...extra});
const evidence={source:'declared scenario',knownAt:600};
const base={state,situations,initialLocations:[{actor:'1',location:'dragon',...evidence},{actor:'2',location:'top',...evidence}]};
const check=(tasks,extra={},plan={})=>reviewTeamAllocation({...base,...extra,plans:[{id:'plan',end:610,coverage:'complete',tasks,...plan}]}).plans[0];
test('parallel tasks can coexist; waiting occupies its assigned actor',()=>{
 const a=task('a','dragon/secure',['1'],'dragon'),b=task('b','top/wait',['2'],'top');
 assert.equal(check([a,b]).status,'reviewable');
 const c=task('c','other/wait',['1'],'dragon');
 assert.ok(check([a,b,c]).issues.some(x=>x.kind==='actor_overlap'));
 assert.equal(check([a,b,c]).status,'blocked');
 assert.throws(()=>check([task('a','dragon/secure',['1','2'],'dragon')]));
});
test('shared nonrenewable pool conflicts across independent actors',()=>{
 const a=task('a','dragon/secure',['1'],'dragon',{spend:{pool:1}}),b=task('b','top/wait',['2'],'top',{spend:{pool:1}});
 assert.equal(check([a,b],{capacities:[{id:'pool',amount:1,...evidence}]}).status,'blocked');
 assert.ok(check([a,b]).issues.some(x=>x.kind==='capacity_unknown'));
 assert.equal(check([a,b],{capacities:[{id:'pool',amount:2,...evidence}]}).status,'reviewable');
});
test('sequential actions require time for movement and future facts are not reused',()=>{
 const a=task('a','dragon/secure',['1'],'dragon',{end:605}),b=task('b','other/wait',['1'],'mid',{start:605}),c=task('c','top/wait',['2'],'top');
 const out=check([a,b,c],{travel:[{actor:'1',from:'dragon',to:'mid',duration:2,...evidence}]});
 assert.ok(out.issues.some(x=>x.kind==='travel_time_conflict'));
 assert.ok(out.issues.some(x=>x.kind==='future_action_recheck'));
 assert.ok(!out.issues.some(x=>x.kind==='actor_overlap'));
 const withGap=check([a,{...b,start:607},c],{travel:[{actor:'1',from:'dragon',to:'mid',duration:2,...evidence}]});
 assert.equal(withGap.status,'unresolved');
 assert.ok(withGap.issues.some(x=>x.kind==='unassigned_time'));
 assert.ok(!withGap.issues.some(x=>x.kind==='travel_time_conflict'));
});
test('unassigned actor, missing location and partial coverage remain unresolved',()=>{
 const a=task('a','dragon/secure',['1'],'dragon');
 const out=check([a],{initialLocations:[]},{coverage:'partial'});
 assert.equal(out.status,'unresolved');
 for(const kind of ['unassigned_time','initial_location_unknown','partial_plan'])assert.ok(out.issues.some(i=>i.kind===kind));
 assert.throws(()=>check([a],{capacities:[{id:'x',amount:1,...evidence,knownAt:601}]}));
});
