import test from 'node:test';
import assert from 'node:assert/strict';
import {draftState,draftOrder,validateMatch} from '../src/draft.mjs';
import {dynamicTiers} from '../src/tiers.mjs';
import {recommendDraft} from '../src/recommend.mjs';
import {compareDecisionContext} from '../src/decision-context.mjs';
import {analyzeSeries} from '../src/series.mjs';

const actions=Array.from({length:20},(_,i)=>'c'+i);
const catalog=Array.from({length:30},(_,i)=>({id:'c'+i}));
test('map side and selection order are independent',()=>{
 const a=draftState({actions:actions.slice(0,7),firstSide:'R'});
 assert.deepEqual(a.picks,{B:[],R:['c6']});
 assert.deepEqual(a.next,{side:'B',kind:'pick'});
 assert.equal(draftOrder('B')[6].side,'B');
 assert.throws(()=>draftState({firstSide:'X'}));
 const m=validateMatch({id:'1',patch:'26.01',blue:'A',red:'Z',winner:'B',actions,firstSide:'R'});
 assert.equal(draftState(m).picks.R.length,5);
});
test('candidate, decision and tactical engines honor red-first',()=>{
 const d={catalog,actions:actions.slice(0,6),firstSide:'R'};
 assert.equal(dynamicTiers(d).next.side,'R');
 const x=compareDecisionContext({...d,catalog:catalog.map(c=>c.id),candidates:['c6']});
 assert.equal(x.actor,'R');
 assert.equal(x.nextOwnPick,10);
 const rec=recommendDraft({draft:d,goal:{kind:'secure',cards:['c6'],deadlineStep:7},candidates:['c6']});
 assert.equal(rec.actor,'R');
 assert.equal(rec.initialOutcome,null);
 assert.equal(rec.rows[0].status,'success');
});
test('series preview attributes first pick to the correct team',()=>{
 const x=analyzeSeries({series:{teams:['A','Z'],currentSides:{B:'A',R:'Z'},format:'hard',bestOf:3,games:[]},
  catalog,actions:actions.slice(0,6),firstSide:'R',candidates:['c6']});
 assert.equal(x.candidates[0].side,'R');
 assert.deepEqual(x.candidates[0].newlyRemoved.Z,['c6']);
});
