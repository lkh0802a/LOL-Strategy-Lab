import test from 'node:test';
import assert from 'node:assert/strict';
import {guardDraft,readinessGuard} from '../src/roster-draft-guard.mjs';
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

test('candidate comparison identifies opposing removal and safe own picks',()=>{
 const a=guardDraft({...input,actions:catalog.slice(0,16),compare:true});
 assert.equal(a.actor,'R');assert.equal(a.kind,'pick');
 assert.equal(a.candidates.find(x=>x.champion==='c17').status,'deniable');
 assert.equal(a.candidates.find(x=>x.champion==='c16').status,'guaranteed');
 assert.equal(a.comparisonComplete,true);
 const b=guardDraft({...input,actions:catalog.slice(0,17),compare:true});
 assert.equal(b.candidates.find(x=>x.champion==='c17').status,'guaranteed');
 assert.equal(b.candidates.find(x=>x.champion==='c19').status,'deniable');
 assert.equal(b.candidates.length,7);
});
test('candidate statuses agree with individually advanced states and limited search stays unresolved',()=>{
 const actions=catalog.slice(0,15);
 const q=guardDraft({...input,actions,compare:true});
 for(const c of q.candidates)assert.equal(c.status,guardDraft({...input,actions:[...actions,c.champion]}).status);
 const b=guardDraft({...input,actions:catalog.slice(0,17),compare:true,nodeBudget:1});
 assert.equal(b.comparisonComplete,false);
 assert(b.candidates.some(x=>x.status==='unknown'));
});

test('optimistic readiness separates missing evidence from a structural block',()=>{
 const allowed=Object.fromEntries(catalog.map(c=>[c,[]]));
 for(const e of readiness)allowed[e.champion]=[e.role];
 const actions=catalog.slice(0,17),partial=readiness.slice(0,4);
 const q=readinessGuard({...input,actions,allowed,readiness:partial,compare:true});
 assert.equal(q.status,'conditional');
 assert.equal(q.candidates.find(x=>x.champion==='c17').status,'conditional');
 assert.equal(q.candidates.find(x=>x.champion==='c19').status,'blocked_even_optimistic');
 const blocked=readinessGuard({...input,actions,allowed,readiness:[...partial,{...readiness[4],status:'unavailable'}]});
 assert.equal(blocked.status,'blocked_even_optimistic');
});
