import test from 'node:test';
import assert from 'node:assert/strict';
import {compareMeta} from '../src/meta-evolution.mjs';
import {compareChampionDetails} from '../src/version-diff.mjs';
import {readFileSync} from 'node:fs';
const cards=Array.from({length:20},(_,i)=>'C'+i);
const match=(id,date,patch='1.2',league='LCK',actions=cards)=>({id,date,patch,league,actions,blue:'A',red:'B',winner:'B'});
test('equal disjoint same-patch windows exclude future and other league',()=>{
 const newCards=cards.map((c,i)=>i===6?'New':c);
 const matches=[match('1','2026-05-01'),match('2','2026-05-08','1.2','LCK',newCards),match('3','2026-05-15'),match('4','2026-05-08','1.3'),match('5','2026-05-08','1.2','LPL')];
 const r=compareMeta({matches,patch:'1.2',league:'LCK',asOf:'2026-05-14',days:7,catalog:['Never']});
 assert.deepEqual([r.early.games,r.recent.games],[1,1]);
 const x=r.rows.find(x=>x.name==='New');
 assert.equal(x.picks.change,1);assert.equal(x.picks.state,'newly_observed');
 assert.equal(r.rows.find(x=>x.name==='Never').picks.state,'unobserved');
 assert.equal(r.rows.find(x=>x.name==='C6').picks.change,-1);
 assert.equal(r.pairs.reduce((s,x)=>s+x.recent,0),20);
});
test('missing period never becomes zero rate comparison',()=>{
 const r=compareMeta({matches:[match('1','2026-05-08')],patch:'1.2',asOf:'2026-05-14',days:7});
 assert.equal(r.status,'insufficient');
 assert.ok(r.rows.every(x=>x.presenceChange===null));
 assert.throws(()=>compareMeta({matches:[],patch:'1.2',asOf:'2026-02-30'}));
});
test('version diff only compares supplied fields and invalidates previous review',()=>{
 const d=JSON.parse(readFileSync(new URL('../data/champions/details/16.24.1/54.json',import.meta.url),'utf8'));
 const next=structuredClone(d);next.version='16.24.2';next.languages.en_US.data.stats.hp+=1;
 assert.equal(compareChampionDetails(d,next).stats[0].field,'hp');
 assert.equal(compareChampionDetails(d,next).functionalReview,'revalidation_required');
 next.languages.en_US.data.stats.hp-=1;
 assert.equal(compareChampionDetails(d,next).state,'no_detected_change');
});
test('actual saved replays: totals, no future and no other patch',()=>{
 const rows=JSON.parse(readFileSync(new URL('../data/pro/replays.json',import.meta.url),'utf8'));
 const r=compareMeta({matches:rows,patch:rows[0].patch,asOf:rows[0].date.slice(0,10),days:7});
 assert.ok(r.recent.games>0);
 assert.equal(r.rows.reduce((n,x)=>n+x.recent.picks,0),10*r.recent.games);
 assert.equal(r.rows.reduce((n,x)=>n+x.recent.bans,0),10*r.recent.games);
 assert.equal(r.pairs.reduce((n,x)=>n+x.recent,0),20*r.recent.games);
});
