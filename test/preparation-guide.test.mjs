import test from 'node:test';
import assert from 'node:assert/strict';
import {draftState} from '../src/draft.mjs';
import {preparationGuide} from '../src/preparation-guide.mjs';
const actions=Array.from({length:20},(_,i)=>'C'+i);
test('guide follows actual draft phase and selected team',()=>{
 for(const [n,phase] of [[0,'1차 밴'],[6,'1차 픽'],[12,'2차 밴'],[16,'2차 픽'],[20,'완료']]){
  const state=draftState({actions:actions.slice(0,n),firstSide:'R'});
  const g=preparationGuide({state,ownSide:'R',readiness:'conditional',notes:{}});
  assert.equal(g.phase,phase);assert.deepEqual(g.ownPicks,state.picks.R);assert.deepEqual(g.enemyPicks,state.picks.B);
  assert.match(g.readiness,/미확인/);assert.equal(g.filled,0);
 }
});
test('manual notes are counted without inventing readiness or strategy',()=>{
 const state=draftState({actions});
 const g=preparationGuide({state,ownSide:'B',readiness:'excluded',notes:{bluePath:'한타',redPath:' ',planAhead:'용'}});
 assert.equal(g.filled,2);assert.equal(g.total,5);assert.match(g.readiness,/수행 불가/);
 assert.equal('winProbability' in g,false);
});
