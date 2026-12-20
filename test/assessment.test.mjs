import test from 'node:test';
import assert from 'node:assert/strict';
import {assessComposition} from '../src/assessment.mjs';
import {exampleScenario} from '../src/scenario-example.mjs';
test('integrates 4+2 comparisons without converting scenarios to grades',()=>{
 const r=assessComposition(exampleScenario());
 assert.deepEqual(r.summary.map(x=>x.dimension),['초반 구도','성장 구도','교전 구도','운영 구도','코인','난이도']);
 assert.deepEqual(r.summary.map(x=>x.direction),['B','incomplete','same_declared_status','same_declared_status','B','B']);
 assert.ok(r.summary.every(x=>x.grade==='미평가'));
 assert.equal(r.winProbability,null);
 assert.equal(r.teams.B.plans.find(p=>p.id==='fight').responses,null);
 assert.equal(r.teams.B.realization.coin.cases[0].switch,'possible');
});
test('swapping sides reverses directional findings',()=>{
 const x=exampleScenario();
 [x.teams.B,x.teams.R]=[x.teams.R,x.teams.B];
 for(const c of x.comparisons)[c.B,c.R]=[c.R,c.B];
 assert.deepEqual(assessComposition(x).summary.map(x=>x.direction),['R','incomplete','same_declared_status','same_declared_status','R','R']);
});
test('opponent response scenarios remain separate from baseline availability',()=>{
 const x=exampleScenario();
 x.teams.B.responses=[{id:'fight-response',threatId:'fight',rules:[{id:'deny',responsePlanId:'fight',latestImpactAt:10,effects:{'900003.ready':false},explanation:'synthetic'}]}];
 const r=assessComposition(x);
 const fight=r.summary.find(x=>x.dimension==='교전 구도');
 assert.equal(fight.cases[0].B.responses[0].impact,'scenario_block');
 assert.equal(fight.direction,'same_declared_status');
 assert.equal(r.teams.B.realization.difficulty.opponentResponses[0].impact,'scenario_block');
});
test('rejects incompatible lineups, contexts without axis alignment, and mismatched growth state',()=>{
 let x=exampleScenario();x.teams.R.strategy.now=1;assert.throws(()=>assessComposition(x));
 x=exampleScenario();x.comparisons[0].B='fight';assert.throws(()=>assessComposition(x));
 x=exampleScenario();x.growth={current:{version:'1.2.4'}};assert.throws(()=>assessComposition(x));
});
test('no comparisons stays unassessed, no evidence is not equality',()=>{
 const x=exampleScenario();x.comparisons=[];
 assert.ok(assessComposition(x).summary.every(r=>r.direction==='unassessed'));
});
