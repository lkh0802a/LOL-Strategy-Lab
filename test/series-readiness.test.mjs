import test from 'node:test';
import assert from 'node:assert/strict';
import {seriesReadiness} from '../src/series-readiness.mjs';
const roles=['top','jng','mid','bot','sup'];
const sides=['B','R'];
const series={teams:['A','Z'],currentSides:{B:'A',R:'Z'},format:'hard',bestOf:3,games:[]};
const rosters=Object.fromEntries(sides.map(s=>[s,Object.fromEntries(roles.map(r=>[r,s+r]))]));
const catalog=sides.flatMap(s=>roles.flatMap(r=>[1,2,3].map(i=>({id:s+r+i,roles:[r],byTeam:{[series.currentSides[s==='B'?'R':'B']]:[]}}))));
const readiness=Object.fromEntries(sides.map(s=>[s,roles.flatMap(r=>[1,2,3].map(i=>({player:s+r,role:r,champion:s+r+i,status:'ready'})))]));
test('hard Fearless three-game depth requires distinct confirmed champions for both rosters',()=>{
 const q=seriesReadiness({series,catalog,catalogComplete:true,rosters,readiness});
 assert.deepEqual(q.initial.map(x=>x.status),['confirmed','confirmed','confirmed']);
 const r=structuredClone(readiness);r.B.find(x=>x.champion==='Btop3').status='unknown';
 const y=seriesReadiness({series,catalog,catalogComplete:true,rosters,readiness:r});
 assert.deepEqual(y.initial.map(x=>x.status),['confirmed','confirmed','conditional']);
 r.B.find(x=>x.champion==='Btop3').status='unavailable';
 assert.equal(seriesReadiness({series,catalog,catalogComplete:true,rosters,readiness:r}).initial[2].status,'blocked');
});
test('a declared role without player readiness does not establish confirmed depth',()=>{
 const q=seriesReadiness({series,catalog,catalogComplete:true,rosters});
 assert(q.initial.every(x=>x.status==='conditional'));
});

test('own team depth stays confirmed when opponent readiness is unknown',()=>{
 const q=seriesReadiness({series,catalog,catalogComplete:true,rosters,readiness:{B:readiness.B}});
 assert.deepEqual(q.ownInitial.A.map(x=>x.status),['confirmed','confirmed','confirmed']);
 assert.deepEqual(q.ownInitial.Z.map(x=>x.status),['conditional','conditional','conditional']);
 assert(q.initial.every(x=>x.status==='conditional'));
});
