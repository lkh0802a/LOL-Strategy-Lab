import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePregamePortfolio} from '../src/pregame-strategy.mjs';
test('portfolio preserves resource evidence and distinguishes shared failure risks',()=>{
 const portfolio=[
 {id:'main',role:'primary',objectives:['A','E'],requiredPaths:['fight'],dependencies:['carry']},
 {id:'shared',role:'fallback',objectives:['G'],requiredPaths:['objective'],dependencies:['carry']},
 {id:'side',role:'fallback',objectives:['G','K'],requiredPaths:['side'],dependencies:['split']},
 {id:'unknown',role:'fallback',objectives:['G'],requiredPaths:['missing'],dependencies:[]}];
 const path=(id,possible,blocked)=>({id,cases:2,after:{possible,blocked}});
 const swapEvidence={status:'decision_support_only',rows:[{lineup:{top:'1'},readiness:'ready',resourceFront:true,teamResourceFront:null,strategy:[path('fight',1,1),path('objective',2,0),path('side',2,0)]}]};
 const result=evaluatePregamePortfolio({portfolio,swapEvidence});
 const r=result.rows[0];
 assert.equal(r.status,'primary_vulnerable');
 assert.equal(r.resourceFront,true);
 assert.equal(r.plans[1].independence,'shared_risk');
 assert.deepEqual(r.independentFallbackCandidates,['side']);
 assert.equal(r.plans[3].status,'unresolved');
 assert.equal(result.winProbability,null);
 assert.throws(()=>evaluatePregamePortfolio({portfolio:[{...portfolio[0],objectives:['Z']}],swapEvidence}));
});

test('fallback recovery is evaluated only where primary fails, with unknown kept separate',()=>{
 const lineup={top:'1'},portfolio=[
 {id:'main',role:'primary',objectives:['A'],requiredPaths:['fight'],dependencies:['carry']},
 {id:'side',role:'fallback',objectives:['G'],requiredPaths:['side'],dependencies:['split']}];
 const swapEvidence={status:'decision_support_only',rows:[{lineup,readiness:'ready',strategy:[{id:'fight',cases:4,after:{blocked:3,possible:1}},{id:'side',cases:4,after:{blocked:1,possible:2}}]}]};
 const c=(scenario,opponentReadiness,fight,side)=>({scenario,opponent:{top:'2'},opponentReadiness,paths:[{id:'fight',after:fight},{id:'side',after:side}]});
 const strategyEvidence={status:'declared_scenario_only',rows:[{lineup,readiness:'ready',cases:[c('a','ready','blocked','possible'),c('b','ready','blocked','blocked'),c('c','conditional','blocked','conditional'),c('d','ready','possible','possible')]}]};
 const r=evaluatePregamePortfolio({portfolio,swapEvidence,strategyEvidence}).rows[0];
 assert.equal(r.recovery.confirmed.primaryBlocked,2);
 assert.equal(r.recovery.confirmed.recovered,1);
 assert.equal(r.recovery.possible.primaryBlocked,3);
 assert.equal(r.recovery.possible.uncovered,1);
 assert.equal(r.recovery.possible.unresolvedRecovery,1);
 assert.equal(r.recovery.possible.byFallback.side,1);
 assert.throws(()=>evaluatePregamePortfolio({portfolio,swapEvidence,strategyEvidence:{...strategyEvidence,rows:[]}}));
});
