import test from 'node:test';
import assert from 'node:assert/strict';
import {guardDraft} from '../src/roster-draft-guard.mjs';
const catalog=Array.from({length:24},(_,i)=>'c'+i);
const roles=['top','jng','mid','bot','sup'];
const roster=Object.fromEntries(roles.map(r=>[r,r]));
const readiness=[6,9,10,17,18].map((i,j)=>({player:roles[j],role:roles[j],champion:'c'+i,status:'ready'}));
const input={catalog,catalogComplete:true,roster,readiness,own:'B'};
test('opponent can deny before two consecutive picks, but not once own turn arrives',()=>{
 assert.equal(guardDraft({...input,actions:catalog.slice(0,16)}).status,'deniable');
 assert.equal(guardDraft({...input,actions:catalog.slice(0,17)}).status,'guaranteed');
});
test('unknown or budget limited is not represented as a guarantee',()=>{
 assert.equal(guardDraft({...input,catalogComplete:false,actions:catalog.slice(0,17)}).status,'unknown');
 assert.equal(guardDraft({...input,actions:catalog.slice(0,17),nodeBudget:1}).status,'unknown');
});
test('unconfirmed role does not count even with enough cards',()=>{
 assert.equal(guardDraft({...input,readiness:readiness.slice(0,4),actions:catalog.slice(0,17)}).status,'deniable');
});
