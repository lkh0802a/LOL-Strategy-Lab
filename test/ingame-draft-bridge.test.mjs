import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDraftIngamePlaybook,describeOperatingRegimes} from '../src/ingame-draft-bridge.mjs';
const roles=['top','jng','mid','bot','sup'];
const lineup=Object.fromEntries(roles.map((r,i)=>[r,String(i+1)]));
const stage=(id,champion,fn,status='possible')=>({id,champion,function:fn,status});
const path=(id,st,status='possible')=>({id,goal:id,status,examples:[{status,stages:[st]}]});
const state={status:'decision_state_only',version:'16.4.1',side:'B',asOf:600,assessments:{overall:{direction:'behind'},future:{direction:'ahead'},local:{direction:'ahead'}},growth:{current:{roleDifferences:roles.map((role,i)=>({role,blue:String(i+1),red:String(i+6)}))}},facts:{'fight:local_power_ahead':true,'fight:ally_followup':true,'fight:target_access':true,'fight:key_spell_failed':false,'fight:enemy_reinforcement':false,'side:credible_threat':true,'side:side_safe':true,'side:team_can_hold':true,'side:enemy_collapse':false,'side:team_cannot_hold':false},paths:[path('main-path',stage('init','2','engage')),path('side-path',stage('push','1','side_pressure'))]};
const situations=[{id:'fight',area:'fight',actors:['2','3','4','5']},{id:'side',area:'side',actors:['1']}];
const row={lineup,readiness:'ready',plans:[{id:'main',role:'primary',objectives:['A'],status:'supported_all_declared_scenarios'},{id:'backup',role:'fallback',objectives:['G'],status:'unresolved'}],objectiveEvidence:[{id:'main',status:'candidate_for_review'},{id:'backup',status:'candidate_for_review'}]};
const pregame={version:state.version,side:'B',source:'declared coach review',knownAt:0,review:{status:'portfolio_review_only',rows:[row]},bindings:[{planId:'main',requiredPaths:['main-path']},{planId:'backup',requiredPaths:['side-path']}]};
const base={state,situations,pregame};
test('exact draft portfolio connects current function providers to action candidates',()=>{
 const out=buildDraftIngamePlaybook(base);
 assert.equal(out.regime.mode,'recover');
 assert.equal(out.local,'ahead');
 assert.equal(out.plans[0].status,'conditional_playbook');
 assert.equal(out.plans[0].paths[0].links[0].actor,'2');
 assert.ok(out.plans[0].paths[0].links.some(l=>l.actionId==='fight/engage'&&l.status==='conditional_link'));
 assert.deepEqual(out.alternativeIds,['backup']);
 assert.equal(out.winProbability,null);
});
test('current path blocks override favorable pregame review; wrong provider is not matched',()=>{
 const blocked=buildDraftIngamePlaybook({...base,state:{...state,paths:[{...state.paths[0],status:'blocked'},state.paths[1]]}});
 assert.equal(blocked.plans[0].status,'current_path_blocked');
 const wrong=buildDraftIngamePlaybook({...base,state:{...state,paths:[path('main-path',stage('init','1','engage')),state.paths[1]]}});
 assert.equal(wrong.plans[0].status,'unresolved');
});
test('unknown objective or action cannot establish a conditional playbook',()=>{
 const out=buildDraftIngamePlaybook({...base,pregame:{...pregame,review:{...pregame.review,rows:[{...row,objectiveEvidence:[]}]}}});
 assert.equal(out.plans[0].status,'unresolved');
 const unknown=buildDraftIngamePlaybook({...base,state:{...state,facts:{}}});
 assert.equal(unknown.plans[0].status,'unresolved');
});
test('reject role swaps, patch mismatch, future provenance and missing bindings',()=>{
 const swapped={...lineup,top:'2',jng:'1'};
 assert.throws(()=>buildDraftIngamePlaybook({...base,pregame:{...pregame,review:{...pregame.review,rows:[{...row,lineup:swapped}]}}}));
 assert.throws(()=>buildDraftIngamePlaybook({...base,pregame:{...pregame,version:'16.3.1'}}));
 assert.throws(()=>buildDraftIngamePlaybook({...base,pregame:{...pregame,knownAt:601}}));
 assert.throws(()=>buildDraftIngamePlaybook({...base,pregame:{...pregame,bindings:[]}}));
});
test('all 16 direction pairs including balance and uncertainty are distinct entries',()=>{
 const x=describeOperatingRegimes();
 assert.equal(x.length,16);
 assert.equal(x.find(r=>r.now==='ahead'&&r.future==='behind').mode,'convert');
 assert.equal(x.find(r=>r.now==='balanced'&&r.future==='balanced').mode,'balanced');
 assert.equal(x.find(r=>r.now==='unknown'&&r.future==='ahead').mode,'uncertain');
});
