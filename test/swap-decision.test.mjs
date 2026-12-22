import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSwapEvidence} from '../src/swap-decision.mjs';
const lineup={top:'1',mid:'2'};
const resource={status:'research_only',rows:[{lineup,readiness:'ready',resourceFront:true,teamResourceFront:true}]};
const strategy={status:'declared_scenario_only',rows:[{lineup,readiness:'ready',possible:[{id:'engage',cases:2,counts:{lost:1,uncertain:0},after:{blocked:1}}]}]};
test('resource superiority does not erase essential strategic loss',()=>{
 const out=compareSwapEvidence({resource,strategy,essentialPaths:['engage']});
 assert.equal(out.rows[0].status,'essential_path_lost');
 assert.equal(out.rows[0].teamResourceFront,true);
 assert.equal(out.winProbability,null);
});
test('no essential path declaration is unresolved',()=>{
 assert.equal(compareSwapEvidence({resource,strategy}).rows[0].status,'strategy_unresolved');
 assert.throws(()=>compareSwapEvidence({resource,strategy,essentialPaths:['missing']}));
 assert.throws(()=>compareSwapEvidence({resource,strategy:{...strategy,rows:[]}}));
});
