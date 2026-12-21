import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPairIndex,analyzeDraftEvidence} from '../src/draft-evidence.mjs';
const cards=Array.from({length:20},(_,i)=>'c'+i);
const match=(id,date,winner,patch='1.2')=>({id,date,winner,patch,league:'LCK',blue:'A',red:'Z',actions:cards});
test('pair counts distinguish allied and opposing cards, directional wins',()=>{
 const index=buildPairIndex([match('1','2025-01-01','B'),match('2','2025-01-02','R'),match('3','2025-01-03',null)]);
 const r=analyzeDraftEvidence({actions:cards.slice(0,12),index});
 assert.equal(r.sample,3);
 const a=r.teams.B.allies.find(x=>x.a==='c6'&&x.b==='c9');
 assert.deepEqual([a.games,a.wins,a.decided,a.winRate],[3,1,2,.5]);
 assert.equal(r.opponents.find(x=>x.a==='c6'&&x.b==='c7').games,3);
});
test('historical replay strictly excludes same day, later, undated and other patch',()=>{
 const index=buildPairIndex([match('1','2025-01-01','B'),match('2','2025-01-02','R'),match('3','2025-01-03','R'),match('4',null,'B'),match('5','2025-01-01','B','1.3')],{patch:'1.2',beforeDay:'2025-01-02'});
 assert.equal(index.sample,1);assert.equal(index.last,'2025-01-01');
});
test('legal pick candidates only, evidence patch guarded, unseen pairs preserved',()=>{
 const index=buildPairIndex([]);
 const atlas={version:'1.2.3',rows:[{name:'c6',mechanisms:['shield'],reviewed:[]}]};
 const x={actions:cards.slice(0,7),index,catalog:[...cards,'X'],atlas,version:'1.2.3'};
 const r=analyzeDraftEvidence(x);
 assert.deepEqual(r.teams.B.cards[0].evidence,['shield']);
 assert.equal(r.candidates.some(c=>c.name==='c6'),false);
 assert.equal(r.candidates.find(c=>c.name==='X').opponents[0].games,0);
 assert.equal(analyzeDraftEvidence({...x,version:'1.3.1'}).teams.B.cards[0].evidence,null);
 assert.equal(analyzeDraftEvidence({...x,actions:[]}).candidates.length,0);
});
