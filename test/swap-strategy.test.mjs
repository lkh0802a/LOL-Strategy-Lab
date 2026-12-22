import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSwapStrategy} from '../src/swap-strategy.mjs';
const current={top:'1',mid:'2',jng:'3',bot:'4',sup:'5'};
const swapped={...current,top:'2',mid:'1'};
const grid={interpretation:'declared_readiness_scenarios_not_probabilities',current,currentStatus:'ready',ready:[{lineup:current},{lineup:swapped}],conditional:[],opponentGroups:[{ready:[{top:'6'}],conditional:[{mid:'6'}]}]};
const version='16.1.1';
const profiles=[{champion:'1',version,scope:'patch_reviewed',reviewedBy:'test',reviewedAt:'test',capabilities:[{function:'engage',state:'supported',conditions:[],sources:['https://example.com'],explanation:'fixture'}]}];
const paths=[{id:'engage',goal:'engage',axis:'교전 구도',stages:[{id:'a',function:'engage',dependsOn:[],distinctFrom:[],conditions:['topProvider'],allowedProviders:['1']}]}];
const input={grid,version,profiles,paths,scenarios:[{id:'fight',conditions:{}}],roleConditions:[{condition:'topProvider',side:'own',role:'top',champion:'1'}]};
test('strategic route can be lost despite unchanged champion picks',()=>{
 const out=evaluateSwapStrategy(input);
 assert.equal(out.rows[0].possible[0].counts.preserved,2);
 assert.equal(out.rows[1].possible[0].counts.lost,2);
 assert.equal(out.rows[1].confirmed[0].counts.lost,1);
 assert.equal(out.winProbability,null);
});
test('unknown conditions stay uncertain and overrides are rejected',()=>{
 const out=evaluateSwapStrategy({...input,roleConditions:[]});
 assert.equal(out.rows[1].possible[0].counts.uncertain,2);
 assert.throws(()=>evaluateSwapStrategy({...input,scenarios:[{id:'fight',conditions:{topProvider:true}}]}));
 assert.equal(evaluateSwapStrategy({...input,grid:{...grid,currentStatus:'conditional'}}).status,'baseline_not_confirmed');
});
