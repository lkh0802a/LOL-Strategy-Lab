import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendDraft} from '../src/recommend.mjs';
const roles=['top','jng','mid','bot','sup'];
const ids=Array.from({length:24},(_,i)=>'c'+i);
const catalog=ids.map(id=>({id,roles}));
const base={catalog,catalogComplete:true,actions:ids.slice(0,7)};
test('consecutive red picks can secure an explicitly paired package',()=>{
 const r=recommendDraft({draft:base,goal:{kind:'secure',cards:['c7','c8'],deadlineStep:9},candidates:['c7','c9'],maxDepth:1,nodeLimit:40});
 assert.equal(r.actor,'R');assert.equal(r.rows[0].status,'success');assert.equal(r.rows[0].line[0].champion,'c8');
 assert.equal(r.rows[1].status,'failure');assert.deepEqual(r.shortlist,['c7']);
});
test('blue first pick cannot guarantee a pair before red response',()=>{
 const r=recommendDraft({draft:{...base,actions:ids.slice(0,6)},goal:{kind:'secure',cards:['c6','c7'],deadlineStep:10},candidates:['c6'],maxDepth:3,nodeLimit:400});
 assert.equal(r.rows[0].status,'failure');assert.equal(r.rows[0].line[0].champion,'c7');
});
test('second phase ban denies a declared opponent package immediately',()=>{
 const r=recommendDraft({draft:{...base,actions:ids.slice(0,12)},goal:{kind:'deny',cards:['c12','c13'],deadlineStep:20},candidates:['c12'],maxDepth:0});
 assert.equal(r.phase,'2페이즈 밴');assert.equal(r.rows[0].status,'success');
});
test('depth cutoff and incomplete catalog are not treated as recommendations',()=>{
 const a=recommendDraft({draft:base,goal:{kind:'secure',cards:['c7','c8'],deadlineStep:9},candidates:['c7'],maxDepth:0});
 assert.equal(a.rows[0].status,'unknown');
 const b=recommendDraft({draft:{...base,catalogComplete:false},goal:{kind:'secure',cards:['c7','c8'],deadlineStep:9},candidates:['c7'],maxDepth:1});
 assert.deepEqual(b.shortlist,[]);
});
test('fearless unavailable cards and illegal candidates are handled',()=>{
 const history=[{B:ids.slice(14,19),R:ids.slice(19,24)}];
 const d={...base,format:'hard',history};
 assert.throws(()=>recommendDraft({draft:d,goal:{kind:'secure',cards:['c19'],deadlineStep:9},candidates:['c19']}));
 const r=recommendDraft({draft:d,goal:{kind:'secure',cards:['c19'],deadlineStep:9},candidates:['c7']});
 assert.equal(r.rows[0].status,'failure');
});
test('early ban classes are declared inputs, not automatic classifications',()=>{
 const r=recommendDraft({draft:{...base,actions:[]},goal:{kind:'deny',cards:['c0'],deadlineStep:9},candidates:['c0'],banPriorities:[{id:'c0',class:'확보·제거 대상',basis:'fixture'}]});
 assert.equal(r.rows[0].banClass.class,'확보·제거 대상');
 assert.equal(r.rows[0].status,'success');
});

test('an already decided objective does not recommend irrelevant actions',()=>{
 const r=recommendDraft({draft:base,goal:{kind:'deny',cards:['c0'],deadlineStep:20},candidates:['c7']});
 assert.equal(r.initialOutcome,'denied');assert.deepEqual(r.shortlist,[]);
});
