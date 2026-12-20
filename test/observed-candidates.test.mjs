import test from 'node:test';
import assert from 'node:assert/strict';
import {observedCandidates} from '../src/observed-candidates.mjs';
const report={catalogVersion:'1.2.3',leaguePatchCounts:[{league:'LCK',patch:'1.2',games:5}],observations:[{champion:'1',league:'LCK',patch:'1.2',role:'mid',games:3,wins:2}]};
const catalog={patch:'1.2.3',champions:[{key:'1',name:'A'},{key:'2',name:'B'}]};
test('historical observations retain unobserved legal cards and respect current bans',()=>{
 const r=observedCandidates({report,catalog,league:'LCK',patch:'1.2',role:'mid'});
 assert.equal(r.rows[0].pickRate,.6);assert.equal(r.rows[1].state,'not_observed');
 assert.deepEqual(observedCandidates({report,catalog,league:'LCK',patch:'1.2',actions:['A']}).rows.map(x=>x.id),['B']);
 assert.throws(()=>observedCandidates({report,catalog,league:'LCK',patch:'1.3'}));
});
