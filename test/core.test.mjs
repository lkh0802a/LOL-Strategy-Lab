import test from 'node:test';
import assert from 'node:assert/strict';
import {ORDER,draftState,frequencies,validateMatch} from '../src/draft.mjs';
import {optimize,viewSession} from '../src/inhouse.mjs';
test('tournament draft sequence and duplicate exclusion',()=>{
 assert.equal(ORDER.length,20);
 assert.deepEqual(ORDER.slice(12,16).map(x=>x.side),['R','B','R','B']);
 assert.deepEqual(draftState({actions:['a','b','c','d','e','f']}).next,{side:'B',kind:'pick'});
 assert.throws(()=>draftState({actions:['a','a']}));
 const state=draftState({actions:Array.from({length:20},(_,i)=>'c'+i)});
 assert.equal(state.next,null);assert.equal(state.picks.B.length,5);assert.equal(state.bans.R.length,5);
});
test('fearless soft/hard and undo by replay',()=>{
 const history=[{B:['a','b','c','d','e'],R:['f','g','h','i','j']}];
 const bans=['k','l','m','n','o','p'];
 assert.equal(draftState({format:'soft',history,actions:bans}).allowed('a'),false);
 assert.equal(draftState({format:'soft',history,actions:bans}).allowed('f'),true);
 assert.equal(draftState({format:'hard',history}).allowed('f'),false);
 assert.equal(draftState({history}).allowed('a'),true);
});
const roster=()=>Array.from({length:10},(_,i)=>({id:String(i),name:'P'+i,ratings:Array.from({length:5},(_,j)=>j===i%5?70:30),preferences:Array.from({length:5},(_,j)=>j===i%5?4:0)}));
test('optimal assignment uses each person once and honors denial',()=>{
 const p=roster();const r=optimize(p);
 assert.equal(r.feasibleSplits,16);assert.equal(r.candidates[0].maxGap,0);
 assert.equal(new Set([...r.candidates[0].blue,...r.candidates[0].red].map(x=>x.id)).size,10);
});
test('impossible constraints and missing ratings',()=>{
 const p=roster();p[0].together=['5'];assert.equal(optimize(p).candidates.length,0);
 p[0].ratings[0]=null;assert.throws(()=>optimize(p));
});
test('participant cannot inspect other preferences or draft candidate',()=>{
 const p=roster();p[1].want=['2'];p[1].token='secret';
 const s={players:p,type:'일반형',candidates:[1]};
 const v=viewSession(s,'0');assert.equal(v.players[1].want,undefined);assert.equal(v.players[1].token,undefined);assert.equal(v.candidates,undefined);
 assert.deepEqual(viewSession(s,'admin').players[1].want,['2']);assert.throws(()=>viewSession(s,'outsider'));
});
test('observed selection counts and filters',()=>{
 const m=validateMatch({id:'1',patch:'1',blue:'A',red:'B',actions:Array.from({length:20},(_,i)=>'c'+i)});
 const f=frequencies([m],{team:'A'});assert.equal(f.sample,1);assert.equal(f.rows.length,10);
 assert.equal(frequencies([m],{patch:'2'}).sample,0);
});
