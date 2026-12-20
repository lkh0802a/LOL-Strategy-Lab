import test from 'node:test';
import assert from 'node:assert/strict';
import {seriesState,analyzeSeries} from '../src/series.mjs';
const roles=['top','jng','mid','bot','sup'];
const catalog=Array.from({length:5},(_,i)=>roles.map((r,j)=>({id:'c'+(i*5+j),roles:[r]}))).flat();
const series={teams:['A','Z'],bestOf:5,format:'hard',games:[],currentSides:{B:'A',R:'Z'}};
const game={sides:{B:'Z',R:'A'},picks:{B:['c0','c1','c2','c3','c4'],R:['c5','c6','c7','c8','c9']},winner:'A'};
test('stable team identities, side swap and series outcome branches',()=>{
 const r=seriesState({...series,games:[game]});
 assert.deepEqual(r.history[0].B,game.picks.R);
 assert.deepEqual(r.score,{A:1,Z:0});
 assert.deepEqual(r.remaining,{min:2,max:4});
 assert.deepEqual(r.ifCurrentWinner.find(x=>x.winner==='A').remaining,{min:1,max:3});
 const soft=seriesState({...series,format:'soft',games:[game]});
 assert.deepEqual(soft.used.A,game.picks.R);
});
test('repeat picks and games after series clinch are rejected',()=>{
 assert.throws(()=>seriesState({...series,games:[game,game]}));
 assert.throws(()=>seriesState({...series,bestOf:1,format:'normal',games:[game,game]}));
 const r=seriesState({...series,bestOf:1,games:[game]});
 assert.equal(r.finished,true);assert.equal(r.nextGame,null);
});
test('hard uses shared distinct champions across games rather than independent role depth',()=>{
 const r=analyzeSeries({series,catalog,catalogComplete:true});
 assert.deepEqual(r.initial.depth.map(x=>x.status),['confirmed','confirmed','blocked','blocked','blocked']);
 const soft=analyzeSeries({series:{...series,format:'soft'},catalog,catalogComplete:true});
 assert.ok(soft.initial.depth.every(x=>x.status==='confirmed'));
 const normal=analyzeSeries({series:{...series,format:'normal'},catalog,catalogComplete:true});
 assert.ok(normal.initial.depth.every(x=>x.status==='confirmed'));
});
test('current bans do not consume future cards; picks consume for both hard teams',()=>{
 const actions=['c0','c1','c2','c3','c4','c5'];
 const p={id:'package',team:'Z',cards:['c6','c7']};
 const r=analyzeSeries({series,catalog,catalogComplete:true,actions,packages:[p],candidates:['c6']});
 assert.deepEqual(r.current.perTeam.A.removed,[]);
 assert.deepEqual(r.candidates[0].newlyRemoved,{A:['c6'],Z:['c6']});
 assert.deepEqual(r.candidates[0].lostPackages,['package']);
 const b=analyzeSeries({series,catalog,catalogComplete:true,actions:[],candidates:['c6']});
 assert.deepEqual(b.candidates[0].newlyRemoved,{A:[],Z:[]});
 const soft=analyzeSeries({series:{...series,format:'soft'},catalog,catalogComplete:true,actions,candidates:['c6']});
 assert.deepEqual(soft.candidates[0].newlyRemoved,{A:['c6'],Z:[]});
});
test('unknown or incomplete roster does not create false hard impossibility',()=>{
 const r=analyzeSeries({series,catalog:[{id:'x'}]});
 assert.ok(r.initial.depth.every(x=>x.status==='unknown'));
 const q=analyzeSeries({series,catalog:[{id:'x'}],catalogComplete:true});
 assert.ok(q.initial.depth.every(x=>x.status==='blocked'));
});
test('joint same-game uniqueness and team-specific role constraints matter',()=>{
 const single=roles.map((r,i)=>({id:'x'+i,roles:[r]}));
 assert.equal(analyzeSeries({series:{...series,format:'soft'},catalog:single,catalogComplete:true}).initial.depth[0].status,'blocked');
 const restricted=catalog.map(c=>({...c,byTeam:{Z:[]}}));
 assert.equal(analyzeSeries({series,catalog:restricted,catalogComplete:true}).initial.depth[0].status,'blocked');
});
