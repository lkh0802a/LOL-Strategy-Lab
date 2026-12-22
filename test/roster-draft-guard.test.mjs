import test from 'node:test';
import assert from 'node:assert/strict';
import {guardDraft,readinessGuard} from '../src/roster-draft-guard.mjs';
import {draftState} from '../src/draft.mjs';
import {swapOptions} from '../src/swap-options.mjs';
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

test('grouped defense equals independent full champion search in normal and Fearless late drafts',()=>{
 let seed=703;
 const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
 const all=Array.from({length:30},(_,i)=>'v'+i);
 for(const format of ['normal','soft','hard'])for(const firstSide of ['B','R'])for(const own of ['B','R'])for(let trial=0;trial<2;trial++){
  const history=format==='normal'?[]:[{B:all.slice(0,5),R:all.slice(5,10)}];
  const actions=[];
  for(let i=0;i<17;i++){
   const d=draftState({format,history,firstSide,actions});
   const legal=all.filter(c=>d.allowed(c));actions.push(legal[Math.floor(rand()*legal.length)]);
  }
  const readiness=all.flatMap(champion=>roles.filter(()=>rand()<.32).map(role=>({player:role,role,champion,status:'ready'})));
  const args={catalog:all,catalogComplete:true,format,history,firstSide,own,roster,readiness,actions};
  function brute(a){
   const d=draftState({...args,actions:a});
   if(d.picks[own].length===5)return swapOptions({picks:d.picks[own],roster,readiness}).ready.length>0?'guaranteed':'deniable';
   const legal=all.filter(c=>d.allowed(c));
   if(!legal.length)return 'unknown';
   const ownTurn=d.next.side===own;
   let unresolved=false;
   for(const c of legal){
    const v=brute([...a,c]);
    if(ownTurn&&v==='guaranteed'||!ownTurn&&v==='deniable')return v;
    if(v==='unknown')unresolved=true;
   }
   return unresolved?'unknown':ownTurn?'deniable':'guaranteed';
  }
  const grouped=guardDraft({...args,compare:true,nodeBudget:200000});
  assert.equal(grouped.status,brute(actions),format+' '+firstSide+' '+own);
  for(const c of grouped.candidates)assert.equal(c.status,brute([...actions,c.champion]));
 }
});

test('concrete reply witnesses remain legal and preserve branch classification',()=>{
 const actions=catalog.slice(0,16);
 const q=guardDraft({...input,actions,compare:true});
 const c=q.candidates.find(x=>x.champion==='c16');
 assert.equal(c.exampleReply.side,'B');
 assert.equal(c.exampleReply.champion==='c17'||c.exampleReply.champion==='c18',true);
 for(const row of q.candidates.filter(x=>x.exampleReply)){
  const a=[...actions,row.champion];
  assert(draftState({...input,actions:a}).allowed(row.exampleReply.champion));
  assert.equal(guardDraft({...input,actions:[...a,row.exampleReply.champion]}).status,row.status);
 }
});
