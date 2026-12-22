import test from 'node:test';
import assert from 'node:assert/strict';
import {generateDraftScenarios} from '../src/draft-scenarios.mjs';
import {evaluateGeneratedDraftPower} from '../src/power-adapter.mjs';
import {draftState} from '../src/draft.mjs';
import {swapOptions} from '../src/swap-options.mjs';
const roles=['top','jng','mid','bot','sup'];
const ids=Array.from({length:30},(_,i)=>'c'+i);
const version='16.4.1';
const draft={version,catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,17)};
const roster=Object.fromEntries(roles.map(r=>[r,r]));
function team(cards,extras=[]){
 const readiness=cards.map((champion,i)=>({player:roles[i],role:roles[i],champion,status:'ready'}));
 const allowed=Object.fromEntries(ids.map(c=>[c,[]]));
 for(const r of [...readiness,...extras])allowed[r.champion]=[r.role];
 return {version,roster,readiness:[...readiness,...extras],allowed};
}
const teams={B:team(['c6','c9','c10','c17','c18'],[{player:'sup',role:'sup',champion:'c21',status:'unknown'}]),R:team(['c7','c8','c11','c16','c19'])};
const args={draft,teams,candidates:['c17','c21','c20'],nodeBudget:100,branchLimit:12};
test('automatic scenarios satisfy legal completed picks and both teams readiness',()=>{
 const q=generateDraftScenarios(args);
 assert(q.scenarios.some(s=>s.candidate==='c17'));
 assert(q.scenarios.some(s=>s.candidate==='c21'));
 assert(!q.scenarios.some(s=>s.candidate==='c20'));
 for(const s of q.scenarios){
  const st=draftState({...draft,actions:[...draft.actions,s.candidate,...s.continuation]});
  assert.equal(st.next,null);
  for(const side of ['B','R']){
   assert.deepEqual(new Set(Object.values(s[side])),new Set(st.picks[side]));
   const x=swapOptions({...teams[side],picks:st.picks[side],current:s[side]});
   assert([...x.ready,...x.conditional].some(r=>r.isCurrent));
  }
 }
 assert(q.coverage.every(c=>c.nodes<=100&&c.scenarios<=4));
 assert.deepEqual(q,generateDraftScenarios(args));
});
test('limited search is not evidence of impossibility',()=>{
 const q=generateDraftScenarios({...args,nodeBudget:1,perCandidate:1});
 assert.equal(q.scenarios.length,0);
 assert(q.coverage.filter(c=>c.candidate!=='c20').every(c=>c.status==='unresolved'));
});
test('fearless history excludes previous cards according to the rule',()=>{
 const history=[{B:['c0','c1','c2','c3','c4'],R:['c5','c6','c7','c8','c9']}];
 for(const format of ['soft','hard']){
  const d={...draft,format,history,actions:ids.slice(10,17)};
  const q=generateDraftScenarios({draft:d,candidates:['c17'],perCandidate:1,nodeBudget:100,branchLimit:5});
  assert(q.scenarios.length===1);
  const s=q.scenarios[0];
  assert.equal(draftState({...d,actions:[...d.actions,s.candidate,...s.continuation]}).next,null);
 }
});
test('empty search returns evaluation without calling inference',async()=>{
 const q=await evaluateGeneratedDraftPower({input:{draft,teams,candidates:['c20']},generation:{nodeBudget:50},infer:()=>{throw Error('must not infer')}});
 assert.equal(q.scenarioGeneration.scenarios.length,0);
 assert.equal(q.rows[0].power,null);
});
test('incomplete catalog and illegal candidate rejected',()=>{
 assert.throws(()=>generateDraftScenarios({...args,draft:{...draft,catalogComplete:false}}),/Complete draft catalog/);
 assert.throws(()=>generateDraftScenarios({...args,candidates:['c0']}),/legal candidates/);
});
