import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStrategicTiers} from '../src/draft-policy.mjs';
import {evaluateDraft} from '../src/draft-evaluator.mjs';

function fixture(){
 const ids=['a','b','c','d'];
 return {actor:'B',enemy:'R',coverage:{legal:4,catalogComplete:true},rows:ids.map(id=>({id,status:'constraint_reviewable',objectives:[{id:'g',required:false,status:id==='a'||id==='b'?'success':id==='c'?'failure':'unknown'}],defense:{R:{confirmed:'guaranteed'}}})),opportunity:{watched:['x'],rows:ids.map(id=>({id,goalChanges:[],cards:[{card:'x',teams:{B:{after:{status:id==='a'?'secured':id==='b'?'exposed_before_next_pick':'removed'}},R:{after:{status:'removed'}}}}]}))}};
}
test('complete evidence produces Pareto layers; unknown is not a low score',()=>{
 const q=buildStrategicTiers(fixture(),{preserveCards:['x']});
 assert.deepEqual(q.rows.map(r=>r.layer),[1,2,3,null]);
 assert.deepEqual(q.rows[2].dominatedBy,['a','b']);
 assert.deepEqual(q.rows[3].missingAxes,['goal:g']);
});
test('tradeoffs stay on a common frontier; no arbitrary weights',()=>{
 const f=fixture();
 f.opportunity.rows[0].cards[0].teams.B.after.status='removed';
 f.opportunity.rows[2].cards[0].teams.B.after.status='secured';
 const q=buildStrategicTiers(f,{preserveCards:['x']});
 assert.equal(q.rows[1].layer,1);
 assert.equal(q.rows[2].layer,1);
 assert.equal(q.rows[0].layer,2);
});
test('required loss and readiness constraints prevent ranking',()=>{
 const f=fixture();
 f.opportunity.rows[0].goalChanges=[{id:'r',required:true,after:{status:'lost'}}];
 f.rows[1].status='readiness_unresolved';
 f.rows[2].executableObjectives={status:'deniable_even_optimistic'};
 const q=buildStrategicTiers(f);
 assert.deepEqual(q.rows.slice(0,3).map(r=>r.gate),['required_goal_lost','readiness_unresolved','required_goal_deniable']);
 assert(q.rows.every(r=>r.layer===null));
});
test('no selected axes and unknown watched cards handled explicitly',()=>{
 assert(buildStrategicTiers(fixture(),{optionalGoals:false}).rows.every(r=>r.layer===null));
 assert.throws(()=>buildStrategicTiers(fixture(),{preserveCards:['not-watched']}),/watched/);
});
test('resource comparison requires same opponent coverage and complete support',()=>{
 const f=fixture();
 const opponent={top:'e1',jng:'e2',mid:'e3',bot:'e4',sup:'e5'};
 const c=(id,range,supported=1)=>({id,metrics:{gold:{team:{range,supported,total:1}}}});
 f.matchedPower={matched:[{opponent,ownReadiness:'ready',opponentReadiness:'ready',candidates:[c('a',[200,300]),c('b',[100,200]),c('c',[0,100],0)]}],unmatched:[]};
 const q=buildStrategicTiers(f,{optionalGoals:false,resourceMetrics:['gold']});
 assert.deepEqual(q.rows.map(r=>r.layer),[1,2,null,null]);
 f.scenarioGeneration={status:'matched_opponent_sample',coverage:[{opponent},{opponent:{...opponent,top:'e6'}}]};
 const incomplete=buildStrategicTiers(f,{optionalGoals:false,resourceMetrics:['gold']});
 assert(incomplete.rows.every(r=>r.layer===null));
});
test('integrated evaluator attaches policy results without inventing win estimates',()=>{
 const ids=Array.from({length:30},(_,i)=>'c'+i);
 const draft={version:'16.4.1',catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,18)};
 const roles=['top','jng','mid','bot','sup'];
 const roster=Object.fromEntries(roles.map(r=>[r,r]));
 const readiness=[6,9,10,17,18,20].map((i,j)=>({player:roles[Math.min(j,4)],role:roles[Math.min(j,4)],champion:'c'+i,status:'ready'}));
 const q=evaluateDraft({draft,teams:{B:{version:draft.version,roster,readiness}},candidates:['c18','c20'],watchCards:['c18'],policy:{preserveCards:['c18']}});
 assert.deepEqual(q.strategicTiers.rows.map(r=>r.layer),[1,2]);
 assert.equal(q.winProbability,null);
});
