import test from 'node:test';
import assert from 'node:assert/strict';
import {generateStrategyPortfolios,reviewJointCommitments,reviewPortfolioRecovery} from '../src/win-portfolio.mjs';
import {exampleScenario} from '../src/scenario-example.mjs';
function fixture(){
 const assessment=exampleScenario();
 const config={signals:[{id:'a',objective:'A',status:'supported',source:'synthetic'},{id:'g',objective:'G',status:'supported',source:'synthetic'},{id:'b',objective:'B',status:'supported',source:'synthetic'}],
 bindings:[{id:'main',template:'strength',signalIds:['a'],requiredPaths:['fight'],resourcePlans:['fight'],dependencies:['carry']},
 {id:'side',template:'self_sustain',signalIds:['a','g'],requiredPaths:['macro'],resourcePlans:['macro'],dependencies:['side']},
 {id:'early',template:'repair',signalIds:['b'],requiredPaths:['early'],resourcePlans:['early'],dependencies:['lane']}]};
 return {cases:[{id:'normal',assessment}],strategies:{B:config,R:config},
 links:{B:[{primary:'main',strategy:'side',role:'support',basis:'declared synergy'},{primary:'main',strategy:'early',role:'defense',basis:'declared protection'},{primary:'main',strategy:'side',role:'fallback',basis:'declared alternative'},{primary:'main',strategy:'side',role:'opportunity',basis:'declared option'}]}};
}
test('individually feasible strategies can exceed a shared budget',()=>{
 const strategy=exampleScenario().teams.B.strategy;
 const q=reviewJointCommitments({strategy,planIds:['fight','macro']});
 assert.equal(q.status,'blocked');
 assert.equal(q.resources[0].required,12);
 assert.equal(q.resources[0].shortfall,2);
 assert(q.issues.some(x=>x.kind==='shared_pool_shortfall'));
});
test('overlapping commitments of the same champion block the fixed schedule',()=>{
 const strategy=exampleScenario().teams.B.strategy;
 strategy.plans.push({...strategy.plans.find(p=>p.id==='fight'),id:'duplicate',investments:[]});
 const q=reviewJointCommitments({strategy,planIds:['fight','duplicate']});
 assert(q.issues.some(x=>x.kind==='overlapping_provider_windows'));
 strategy.plans.at(-1).notBefore=10;
 const r=reviewJointCommitments({strategy,planIds:['fight','duplicate']});
 assert.equal(r.status,'declared_commitments_compatible');
 assert.equal(r.transitionStatus,'unassessed');
});
test('unknown spending cannot produce a remaining budget',()=>{
 const strategy=exampleScenario().teams.B.strategy;
 strategy.plans.find(p=>p.id==='early').investments=null;
 const q=reviewJointCommitments({strategy,planIds:['fight','early']});
 assert.equal(q.status,'unresolved');
 assert.equal(q.resources[0].remaining,null);
});
test('enumerates roles and keeps fallback outside committed budget',()=>{
 const q=generateStrategyPortfolios(fixture());
 const rows=q.strategyPortfolios.B.rows.filter(p=>p.primary==='main');
 assert.equal(rows.length,4);
 const primary=rows.find(p=>p.active.length===1);
 assert.equal(primary.status,'declared_commitments_compatible');
 assert.equal(primary.scenarioReviews[0].committed.resources[0].required,7);
 assert(primary.alternatives.some(a=>a.role==='fallback'));
 assert.equal(primary.scenarioReviews[0].opportunities[0].status,'blocked');
 const withSupport=rows.find(p=>p.active.some(a=>a.role==='support'));
 assert.equal(withSupport.status,'blocked_in_declared_schedule');
 assert(!withSupport.alternatives.some(a=>a.id==='side'));
 const defense=rows.find(p=>p.active.length===2&&p.active.some(a=>a.role==='defense'));
 assert.equal(defense.status,'declared_commitments_compatible');
});
test('shared resource plan is reserved once and limit is reported',()=>{
 const x=fixture();
 x.strategies.B={...x.strategies.B,bindings:x.strategies.B.bindings.map(b=>b.id==='early'?{...b,requiredPaths:['fight'],resourcePlans:['fight']}:b)};
 const q=generateStrategyPortfolios(x);
 const r=q.strategyPortfolios.B.rows.find(p=>p.primary==='main'&&p.active.length===2&&p.active.some(a=>a.role==='defense'));
 assert.deepEqual(r.scenarioReviews[0].sharedPlans,['fight']);
 assert.equal(r.scenarioReviews[0].committed.resources[0].required,7);
 const limited=generateStrategyPortfolios({...x,maxPortfolios:1});
 assert.equal(limited.strategyPortfolios.B.rows.length,1);
 assert(limited.strategyPortfolios.B.coverage.some(c=>c.truncated));
});

test('growth-derived conditions are preserved in joint commitments',()=>{
 const x=fixture(),a=x.cases[0].assessment,version=a.teams.B.strategy.version;
 const roles=['top','jng','mid','bot','sup'];
 const current={version,at:0,teams:Object.fromEntries(['B','R'].map(s=>[s,{totalGold:10000,players:a.teams[s].strategy.lineup.map((champion,i)=>({role:roles[i],champion,level:s==='B'&&i===2?6:5,earnedGold:2000,experience:1000,unspentGold:100,items:{},skills:{}}))}]))};
 const champion='900003';
 delete a.teams.B.strategy.conditions[champion+'.ready'];
 a.growth={current,rules:[{champion,version,condition:champion+'.ready',scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',sources:['https://example.com/fixture'],explanation:'synthetic level threshold',requires:[{kind:'minimum',field:'level',amount:6}]}]};
 const q=generateStrategyPortfolios(x);
 const r=q.strategyPortfolios.B.rows.find(p=>p.primary==='main'&&p.active.length===1);
 assert.equal(r.status,'declared_commitments_compatible');
});

function recoveryFixture(){
 const strategy=exampleScenario().teams.B.strategy;
 return {strategy,planIds:['fight'],alternatives:[{id:'main',mode:'retry',intent:'candidate_for_review',planIds:['fight']},{id:'side',mode:'fallback',intent:'candidate_for_review',planIds:['macro']}],
 failure:{elapsed:10,costCoverage:'complete',releaseAll:true,basis:'synthetic failure',spent:[{planId:'fight',pool:'gold',recipient:'900003',amount:4}],conditions:{'900003.ready':false,'900004.ready':true}}};
}
test('failure spending is deducted and retry and fallback use fresh conditions',()=>{
 const x=recoveryFixture(),q=reviewPortfolioRecovery(x);
 assert.equal(q.remaining[0].available,6);
 assert.equal(q.at,10);
 assert.deepEqual(q.coverage.conditional,['side']);
 assert.deepEqual(q.coverage.blocked,['main']);
 assert.equal(q.rows[1].commitments.schedule[0].start,10);
 x.failure.spent[0].amount=6;
 assert.equal(reviewPortfolioRecovery(x).rows[1].status,'blocked');
});
test('unknown post-failure conditions and partial spending cannot establish recovery',()=>{
 const x=recoveryFixture();
 delete x.failure.conditions['900004.ready'];
 assert.equal(reviewPortfolioRecovery(x).rows[1].status,'unresolved');
 x.failure.conditions['900004.ready']=true;
 x.failure.costCoverage='partial';
 const q=reviewPortfolioRecovery(x);
 assert.equal(q.remaining[0].available,null);
 assert.equal(q.rows[1].status,'unresolved');
});
test('reject spending above the plan allocation or from uncommitted plans',()=>{
 const x=recoveryFixture();
 x.failure.spent[0].amount=8;
 assert.throws(()=>reviewPortfolioRecovery(x),/exceeds declared plan/);
 x.failure.spent[0].amount=4;
 x.failure.spent[0].planId='macro';
 assert.throws(()=>reviewPortfolioRecovery(x),/Invalid failure spending/);
});
test('deadline and blocked initial commitments remain explicit',()=>{
 const x=recoveryFixture();
 x.failure.elapsed=61;
 assert(qAll(reviewPortfolioRecovery(x).rows,'deadline_elapsed'));
 x.failure.elapsed=10;x.planIds.push('macro');
 assert(qAll(reviewPortfolioRecovery(x).rows,'initial_commitments_blocked'));
});
function qAll(rows,status){return rows.every(r=>r.status===status);}
test('recovery branches attach only to matching active plan sets',()=>{
 const x=fixture();
 x.recoveryCases={B:[{...recoveryFixture().failure,id:'f',caseId:'normal',primary:'main',activePlanIds:['fight']},
 {...recoveryFixture().failure,id:'unmatched',caseId:'normal',primary:'main',activePlanIds:['fight','growth']}]};
 const q=generateStrategyPortfolios(x).strategyPortfolios.B;
 const main=q.rows.filter(p=>p.primary==='main');
 assert.equal(main.find(p=>p.active.length===1).scenarioReviews[0].recovery[0].rows[1].status,'conditional_recovery');
 assert(main.filter(p=>p.active.length>1).every(p=>!p.scenarioReviews[0].recovery.length));
 assert.deepEqual(q.unmatchedRecoveryCases,['unmatched']);
});
