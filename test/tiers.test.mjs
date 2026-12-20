import test from 'node:test';
import assert from 'node:assert/strict';
import {dynamicTiers,ROLES} from '../src/tiers.mjs';
const catalog=ROLES.flatMap((r,i)=>[{id:'B'+i,roles:[r],teams:{R:{roles:[]}}},{id:'R'+i,roles:[r],teams:{B:{roles:[]}}}]);
const config={version:'1.2.3',catalog,catalogComplete:true};
test('initial bans distinguish loss of own completion and denial of opponent completion',()=>{
 const r=dynamicTiers(config);
 assert.equal(r.phase,'1페이즈 밴');
 assert.equal(r.baseline.B.status,'confirmed');assert.equal(r.baseline.R.status,'confirmed');
 assert.equal(r.rows.find(c=>c.id==='B0').group,'own_blocked');
 assert.equal(r.rows.find(c=>c.id==='R0').group,'opponent_restricted');
 assert.ok(r.rows.every(c=>c.strategicTier===null));
});
test('flex picks and second-phase availability recompute constraints',()=>{
 const filler=Array.from({length:10},(_,i)=>({id:'ban'+i,roles:[]}));
 const flex={id:'flex',roles:['top','jng'],teams:{R:{roles:[]}}};
 const full=[...catalog,...filler,flex];
 const x=dynamicTiers({...config,catalog:full,actions:filler.slice(0,6).map(c=>c.id)});
 assert.equal(x.phase,'1페이즈 픽');
 assert.equal(x.rows.find(c=>c.id==='flex').after.B.status,'confirmed');
 assert.equal(x.rows.find(c=>c.id==='R0').after.B.status,'blocked');
 const actions=[...filler.slice(0,6).map(c=>c.id),'flex','R0','R1','B2','B3','R2'];
 const y=dynamicTiers({...config,catalog:full,actions});
 assert.equal(y.phase,'2페이즈 밴');assert.equal(y.next.side,'R');
 assert.ok(!y.rows.some(c=>c.id==='flex'));
 assert.equal(y.rows.find(c=>c.id==='B4').group,'opponent_restricted');
});
test('unknown roles are not absent; incomplete catalog cannot establish blocked future slots',()=>{
 const a=dynamicTiers({catalog:[{id:'X'}]});
 assert.equal(a.baseline.B.status,'unknown');
 assert.equal(a.rows[0].group,'unknown');
 const b=dynamicTiers({catalog:[{id:'X'}],catalogComplete:true});
 assert.equal(b.baseline.B.status,'blocked');
});
test('fearless restrictions and past picks use the side-specific rule',()=>{
 const history=[{B:['B0','B1','B2','B3','B4'],R:['R0','R1','R2','R3','R4']}];
 const hard=dynamicTiers({...config,format:'hard',history});
 assert.equal(hard.rows.length,0);
 const soft=dynamicTiers({...config,format:'soft',history});
 assert.equal(soft.rows.length,10);
 assert.equal(soft.rows.find(x=>x.id==='B0').opportunity.ownCouldPick,false);
 assert.equal(soft.rows.find(x=>x.id==='R0').opportunity.enemyCouldPick,false);
});
test('declared tiers retain source and do not turn into invented ranks',()=>{
 const c=[{id:'X',meta:{tier:1,version:'1.2.3',basis:'fixture'},teams:{B:{rating:{tier:2,version:'1.2.3',basis:'fixture'}}}}];
 const r=dynamicTiers({version:'1.2.3',catalog:c});
 assert.equal(r.rows[0].meta.tier,1);assert.equal(r.rows[0].team.tier,2);assert.equal(r.rows[0].strategicTier,null);
 assert.throws(()=>dynamicTiers({version:'1.2.4',catalog:c}));
});

test('declared pick layers preserve tradeoffs and missing evaluation',()=>{
 const filler=Array.from({length:6},(_,i)=>({id:'ban'+i,roles:[]}));
 const rating=tier=>({tier,version:'1.2.3',basis:'fixture'});
 const options=[['A',1,3],['C',2,2],['D',3,4],['E',1,null]].map(([id,m,t])=>({id,roles:['top'],meta:rating(m),teams:{B:{rating:t===null?null:rating(t)}}}));
 const r=dynamicTiers({...config,catalog:[...catalog,...filler,...options],actions:filler.map(x=>x.id)});
 const row=id=>r.rows.find(x=>x.id===id);
 assert.equal(row('A').declaredLayer,1);assert.equal(row('C').declaredLayer,1);
 assert.equal(row('D').declaredLayer,2);assert.equal(row('E').declaredLayer,null);
 assert.equal(row('A').strategicTier,null);
});
test('declared ban comparison includes the cost of giving up own higher-rated card',()=>{
 const rating=tier=>({tier,version:'1.2.3',basis:'fixture'});
 const options=[['A',1,3],['C',1,1]].map(([id,enemy,own])=>({id,roles:['top'],meta:rating(1),teams:{B:{rating:rating(own)},R:{rating:rating(enemy)}}}));
 const r=dynamicTiers({...config,catalog:[...catalog,...options]});
 assert.equal(r.rows.find(x=>x.id==='A').declaredLayer,1);
 assert.equal(r.rows.find(x=>x.id==='C').declaredLayer,2);
});
