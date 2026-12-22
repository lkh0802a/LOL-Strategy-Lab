import test from 'node:test';
import assert from 'node:assert/strict';
import {generateWinPlans,generateDraftWinPlans} from '../src/win-plan.mjs';
import {draftState} from '../src/draft.mjs';
import {exampleScenario} from '../src/scenario-example.mjs';

function input(){
 const assessment=exampleScenario();
 const second=exampleScenario();
 second.teams.B.strategy.conditions['900003.ready']=false;
 const config={signals:[{id:'a',objective:'A',status:'supported',source:'synthetic'},{id:'g',objective:'G',status:'supported',source:'synthetic'}],
  bindings:[{id:'fight',template:'strength',signalIds:['a'],requiredPaths:['fight'],resourcePlans:['fight'],dependencies:['carry']},
  {id:'macro',template:'self_sustain',signalIds:['a','g'],requiredPaths:['macro'],resourcePlans:['macro'],dependencies:['side']}]};
 return {cases:[{id:'normal',assessment},{id:'blocked',assessment:second}],strategies:{B:config,R:config}};
}
test('enumerates primary options and fallback coverage in identical composition scenarios',()=>{
 const q=generateWinPlans(input());
 const f=q.teams.B.portfolios.find(p=>p.primary==='fight');
 assert.equal(f.status,'primary_vulnerable');
 assert.equal(f.coverage.possible,1);
 assert.equal(f.coverage.blocked,1);
 assert.equal(f.coverage.coveredByAnyFallback,1);
 assert.equal(f.fallbackCandidates[0].recovered[0].id,'blocked');
 assert.equal(f.fallbackCandidates[0].risk,'no_declared_overlap_not_verified');
 assert.equal(q.winProbability,null);
});
test('declared response blocks primary and alternative is checked under same effects',()=>{
 const x=input();x.cases=x.cases.slice(0,1);
 x.cases[0].assessment.teams.B.responses=[{id:'fight-response',threatId:'fight',rules:[{id:'deny',responsePlanId:'fight',latestImpactAt:10,effects:{'900003.ready':false},explanation:'synthetic'}]}];
 const f=generateWinPlans(x).teams.B.portfolios.find(p=>p.primary==='fight');
 assert.equal(f.coverage.failureCases,1);
 assert.equal(f.coverage.coveredByAnyFallback,1);
 assert.equal(f.fallbackCandidates[0].recovered[0].kind,'declared_response_block');
});
test('missing objective evidence prevents fallback coverage claims',()=>{
 const x=input();x.strategies.B={...x.strategies.B,signals:[{id:'a',objective:'A',status:'supported',source:'synthetic'},{id:'g',objective:'G',status:'unknown',source:'synthetic'}]};
 const f=generateWinPlans(x).teams.B.portfolios.find(p=>p.primary==='fight');
 assert.equal(f.coverage.coveredByAnyFallback,0);
 assert.equal(f.fallbackCandidates[0].unresolved,1);
});
test('shared dependencies remain visible and contradicted strategies excluded from portfolios',()=>{
 const x=input();x.strategies.B={...x.strategies.B,bindings:x.strategies.B.bindings.map(b=>({...b,dependencies:['carry']}))};
 assert.equal(generateWinPlans(x).teams.B.portfolios[0].fallbackCandidates[0].risk,'shared_risk');
 x.strategies.B.signals=x.strategies.B.signals.map(s=>s.id==='g'?{...s,status:'contradicted'}:s);
 assert.deepEqual(generateWinPlans(x).teams.B.portfolios.map(p=>p.primary),['fight']);
});
test('reject mismatched patch or resource binding',()=>{
 const x=input();x.cases[1].assessment.teams.B.strategy.version='1.2.4';
 assert.throws(()=>generateWinPlans(x),/share composition and patch/);
 const y=input();y.strategies.B={...y.strategies.B,bindings:y.strategies.B.bindings.map(b=>({...b,resourcePlans:['growth']}))};
 assert.throws(()=>generateWinPlans(y),/resource\/path mismatch/);
});

test('individually possible plans cannot be treated as jointly funded',()=>{
 const x=input();x.cases=x.cases.slice(0,1);
 x.strategies.B={...x.strategies.B,bindings:[{...x.strategies.B.bindings[0],requiredPaths:['fight','macro'],resourcePlans:['fight','macro']}]};
 const q=generateWinPlans(x).teams.B;
 assert.equal(q.scenarioPlans[0].plans[0].status,'unresolved');
 assert.equal(q.portfolios[0].coverage.possible,0);
});

function draftFixture(){
 const x=input(),version='1.2.3',ids=Array.from({length:25},(_,i)=>'c'+i);
 const draft={version,catalogComplete:true,catalog:ids.map(id=>({id})),actions:ids.slice(0,20)};
 const st=draftState(draft),roles=['top','jng','mid','bot','sup'];
 const mapping=new Map();
 const assignments=Object.fromEntries(['B','R'].map(s=>[s,Object.fromEntries(roles.map((r,i)=>{
  const name=st.picks[s][i];mapping.set(name,x.cases[0].assessment.teams[s].strategy.lineup[i]);return [r,name];
 }))]));
 const officialCatalog={patch:version,complete:true,champions:ids.map((name,i)=>({name,key:mapping.get(name)??String(i+1)}))};
 const teams=Object.fromEntries(['B','R'].map(s=>[s,{version,roster:Object.fromEntries(roles.map(r=>[r,s+r])),readiness:roles.map(r=>({player:s+r,role:r,champion:assignments[s][r],status:'ready'}))}]));
 return {...x,draft,officialCatalog,assignments,teams};
}
test('finalized draft maps to canonical IDs and verifies readiness',()=>{
 const x=draftFixture();
 assert.equal(generateDraftWinPlans(x).status,'confirmed_lineup_plan_review');
 assert.equal(generateDraftWinPlans({...x,teams:{}}).status,'conditional_lineup_plan_review');
 const y=draftFixture();
 y.teams.B.readiness[0].status='unavailable';
 assert.equal(generateDraftWinPlans(y).status,'lineup_blocked');
 assert.throws(()=>generateDraftWinPlans({...x,draft:{...x.draft,actions:x.draft.actions.slice(0,19)}}),/Completed draft/);
});
test('reject mismatched actual lineup and strategy scenario',()=>{
 const x=draftFixture();
 x.cases[0].assessment.teams.B.strategy.lineup[0]='999999';
 assert.throws(()=>generateDraftWinPlans(x),/match finalized/);
});
