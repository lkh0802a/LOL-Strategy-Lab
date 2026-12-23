import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewIngameStrategies,STRATEGY_AXES} from '../src/ingame-strategy-review.mjs';
const roles=['top','jng','mid','bot','sup'];
const state={status:'decision_state_only',version:'16.4.1',side:'B',asOf:600,regime:'behind_ahead',growth:{current:{roleDifferences:roles.map((role,i)=>({role,blue:String(i+1),red:String(i+6)}))}},facts:{'dragon:objective_available':true,'dragon:secure_method':true,'dragon:access_safe':true,'dragon:team_ready':true,'dragon:enemy_contest_unmanageable':false,'dragon:health_critical':false,'dragon:wait_safe':true,'dragon:urgent_loss':false,'side:wait_safe':true,'side:urgent_loss':false},paths:[]};
const roster=Object.fromEntries(roles.map((r,i)=>[r,'p'+(i+1)]));
const ev={source:'declared test scenario',knownAt:600,version:state.version};
const situations=[{id:'dragon',area:'objective',actors:['1','2']},{id:'side',area:'side',actors:['3','4','5']}];
const t=(id,actionId,actors,location)=>({id,actionId,actors,location,role:'main',start:600,end:610,spend:{},spendCoverage:'complete'});
const groups=[{id:'river',options:[{id:'take',tasks:[t('task','dragon/secure',['1','2'],'river')]},{id:'hold',tasks:[t('task','dragon/wait',['1','2'],'river')]},{id:'skip',tasks:[]}]},{id:'side',options:[{id:'keep',tasks:[t('task','side/wait',['3','4','5'],'side')]}]}];
const readiness=roles.map((role,i)=>({player:roster[role],role,champion:String(i+1),status:'ready',...ev}));
const requirements=['combination-1','combination-2'].flatMap(planId=>[['g0/task',['1','2']],['g1/task',['3','4','5']]].map(([taskId,actors])=>({planId,taskId,context:'plan',coverage:'complete',individual:actors.map(actor=>({actor,minimum:{judgment:'medium'}})),teamMinimum:'medium',...ev})));
const abilities=roles.map((role,i)=>({player:roster[role],role,champion:String(i+1),context:'plan',values:{judgment:'high'},...ev}));
const coordination=[{players:['p1','p2'],context:'plan',level:'high',...ev},{players:['p3','p4','p5'],context:'plan',level:'high',...ev}];
const comparison={id:'same-decision',goalDescription:'keep a viable path',horizon:620,acceptableGoals:['preserve'],scenarios:[{id:'concede',description:'opponent concedes'},{id:'contest',description:'opponent contests'}]};
const terminal=(id,goal='preserve')=>({id,outcome:'success',mode:null,explanation:'hypothetical',next:null,goal,spent:{},costCoverage:'complete',facts:null,locations:null});
const sequences=['combination-1','combination-2'].map(planId=>({planId,branches:[terminal('concede'),terminal('contest')],nodes:[]}));
const val=x=>Object.fromEntries(STRATEGY_AXES.map(k=>[k,x]));
const ratings=[{planId:'combination-1',context:comparison.id,values:val('high'),...ev},{planId:'combination-2',context:comparison.id,values:val('medium'),...ev}];
const base={state,situations,end:610,groups,roster,readiness,requirements,abilities,coordination,comparison,ratings,sequences,initialLocations:roles.map((_,i)=>({actor:String(i+1),location:i<2?'river':'side',...ev}))};
test('search, fit, sequence and common ordinal comparison are integrated',()=>{
 const out=reviewIngameStrategies(base);
 assert.equal(out.combinationCount,3);
 assert.deepEqual(out.ordinalFrontier,['combination-1']);
 assert.equal(out.rows[0].status,'comparable');
 assert.equal(out.rows[0].sequence.nodes[0].allocation.tasks[0].actionId,'dragon/secure');
 assert.equal(out.rows[1].sequence.nodes[0].allocation.tasks[0].actionId,'dragon/wait');
 assert.equal(out.rows[0].scenarioReviews[0].status,'conditional_acceptable_path');
 assert.deepEqual(out.unresolved,['combination-3']);
 assert.equal(out.decision,'tradeoff_or_incomplete');
 assert.equal(out.winProbability,null);
});
test('missing scenario, rating or player evidence cannot enter frontier',()=>{
 const out=reviewIngameStrategies({...base,sequences:[{...sequences[0],branches:[terminal('concede')]},sequences[1]]});
 assert.equal(out.rows[0].status,'unresolved');
 assert.deepEqual(out.rows[0].missingScenarios,['contest']);
 assert.deepEqual(out.ordinalFrontier,['combination-2']);
 const weak=reviewIngameStrategies({...base,abilities:[]});
 assert.equal(weak.ordinalFrontier.length,0);
});
test('opposing tradeoffs and scenario failure remain explicit',()=>{
 const out=reviewIngameStrategies({...base,ratings:[{...ratings[0],values:{...val('medium'),efficiency:'high'}},{...ratings[1],values:{...val('medium'),lossControl:'high'}}],sequences:[{...sequences[0],branches:[terminal('concede'),terminal('contest','lost')]},sequences[1]]});
 assert.equal(out.rows[0].scenarioReviews[1].status,'no_declared_acceptable_path');
 assert.deepEqual(out.ordinalFrontier,['combination-1','combination-2']);
});
test('reject different rating context, future evidence and unknown scenario',()=>{
 assert.throws(()=>reviewIngameStrategies({...base,ratings:[{...ratings[0],context:'other'}]}));
 assert.throws(()=>reviewIngameStrategies({...base,ratings:[{...ratings[0],knownAt:601}]}));
 assert.throws(()=>reviewIngameStrategies({...base,sequences:[{...sequences[0],branches:[terminal('unknown')]}]}));
});
test('a blocked allocation cannot be rescued by high ratings',()=>{
 const out=reviewIngameStrategies({...base,initialLocations:base.initialLocations.map((l,i)=>i?l:{...l,location:'base'}),travel:[{actor:'1',from:'base',to:'river',duration:10,...ev}]});
 assert.equal(out.rows[0].status,'blocked');
 assert.equal(out.ordinalFrontier.length,0);
});
