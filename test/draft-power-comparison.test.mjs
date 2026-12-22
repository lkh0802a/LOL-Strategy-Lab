import test from 'node:test';
import assert from 'node:assert/strict';
import {compareMatchedPower} from '../src/draft-power-comparison.mjs';
import {generateDraftScenarios} from '../src/draft-scenarios.mjs';
import {draftState} from '../src/draft.mjs';
const roles=['top','jng','mid','bot','sup'];
const ids=Array.from({length:30},(_,i)=>'c'+i);
const draft={version:'16.4.1',catalog:ids.map(id=>({id})),catalogComplete:true,actions:ids.slice(0,17)};
const final=draftState({...draft,actions:ids.slice(0,20)});
const lineup=cards=>Object.fromEntries(roles.map((r,i)=>[r,cards[i]]));
const B=lineup(final.picks.B),R=lineup(final.picks.R);
test('fixed opponent scenario search preserves lineup and refuses candidate conflicts',()=>{
 const q=generateDraftScenarios({draft,candidates:['c17','c19','c21'],opponentLineup:R,perCandidate:1,nodeBudget:100,branchLimit:8});
 assert(q.scenarios.some(s=>s.candidate==='c17'));
 assert(q.scenarios.some(s=>s.candidate==='c21'));
 assert(!q.scenarios.some(s=>s.candidate==='c19'));
 for(const s of q.scenarios){
  assert.deepEqual(s.R,R);
  assert.equal(draftState({...draft,actions:[...draft.actions,s.candidate,...s.continuation]}).next,null);
 }
});
function scenario(id,own,enemy,n,readiness='ready',unsupported=false){
 return {id,B:own,R:enemy,readiness:{B:readiness,R:'ready'},roles:Object.fromEntries(roles.map(r=>[r,Object.fromEntries(['gold','xp','cs'].map(m=>[m,{ownMinusEnemy:n,extrapolation:unsupported&&r==='top'}]))]))};
}
const A={...B,sup:'c17'},C={...A,sup:'c21'};
const row=(id,...scenarios)=>({id,power:{scenarios}});
test('matched response compares complete team resource ranges and single-card substitutions',()=>{
 const q=compareMatchedPower({actor:'B',rows:[row('c17',scenario('a',A,R,10)),row('c21',scenario('b',C,R,5))]});
 assert.equal(q.coverage.matchedGroups,1);
 const x=q.matched[0].comparisons[0];
 assert.deepEqual(x.teamResourceDeltaRange.gold,[25,25]);
 assert.equal(x.substitutions[0].role,'sup');
 assert.equal(x.substitutions[0].delta.gold,25);
 assert.equal(q.ranking,null);
});
test('different opponent assignment or readiness cannot produce matched comparison',()=>{
 const swapped={...R,top:R.jng,jng:R.top};
 const q=compareMatchedPower({actor:'B',rows:[row('c17',scenario('a',A,R,10)),row('c21',scenario('b',C,swapped,5),scenario('c',C,R,5,'conditional'))]});
 assert.equal(q.matched.length,0);
 assert.equal(q.unmatched.length,3);
});
test('unsupported role prevents full resource aggregate',()=>{
 const q=compareMatchedPower({actor:'B',rows:[row('c17',scenario('a',A,R,10,'ready',true)),row('c21',scenario('b',C,R,5))]});
 assert.equal(q.matched[0].comparisons[0].teamResourceDeltaRange.gold,null);
 assert.equal(q.matched[0].comparisons[0].substitutions[0].delta.gold,null);
});
