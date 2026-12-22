import test from 'node:test';
import assert from 'node:assert/strict';
import {rosterCompletion} from '../src/roster-completion.mjs';
const roles=['top','jng','mid','bot','sup'];
const roster=Object.fromEntries(roles.map(r=>[r,r]));
const e=(role,champion,status='ready')=>({player:role,role,champion,status});
test('locally ready flex can prevent completion while another assignment preserves it',()=>{
 const q=rosterCompletion({picks:['A'],pool:['B','C','D','E'],roster,poolComplete:true,
 allowed:{A:['top','mid'],B:['top'],C:['jng'],D:['bot'],E:['sup']},
 readiness:[e('top','A'),e('mid','A'),e('top','B'),e('jng','C'),e('bot','D'),e('sup','E')]});
 assert.equal(q.status,'confirmed');
 assert.equal(q.rows.find(x=>x.lineup.top==='A').status,'blocked');
 assert.equal(q.rows.find(x=>x.lineup.mid==='A').status,'confirmed');
 assert.equal(q.critical.length,4);
});
test('single champion cannot fill two roles; incomplete pool is only conditional',()=>{
 const input={pool:['A','B','C','D'],roster,readiness:roles.map(r=>e(r,'A'))};
 assert.equal(rosterCompletion({...input,poolComplete:true}).status,'blocked');
 assert.equal(rosterCompletion({...input,poolComplete:false}).status,'conditional');
});
test('unknown readiness never confirms and explicit unavailability blocks',()=>{
 const q=rosterCompletion({picks:['A'],pool:['B','C','D','E'],roster,poolComplete:true,
 allowed:{A:['top'],B:['jng'],C:['mid'],D:['bot'],E:['sup']},
 readiness:[e('top','A','unavailable')]});
 assert.equal(q.status,'blocked');
 assert.equal(q.lockedExcluded,1);
});
test('completed roster has empty future witness',()=>{
 const picks=['A','B','C','D','E'];
 const q=rosterCompletion({picks,pool:[],roster,poolComplete:true,
 allowed:Object.fromEntries(picks.map((c,i)=>[c,[roles[i]]])),
 readiness:picks.map((c,i)=>e(roles[i],c))});
 assert.equal(q.status,'confirmed');
 assert.deepEqual(q.examples.confirmed.completion,[]);
});

test('exact minimum removal detects shared-role bottleneck without single critical cards',()=>{
 const q=rosterCompletion({picks:['C','D','E'],pool:['A','B','F'],roster,poolComplete:true,
 allowed:{A:['top','mid'],B:['top','mid'],F:['top','mid'],C:['jng'],D:['bot'],E:['sup']},
 readiness:[e('jng','C'),e('bot','D'),e('sup','E'),...['A','B','F'].flatMap(c=>[e('top',c),e('mid',c)])]});
 assert.equal(q.critical.length,0);
 assert.equal(q.removal.minimumRemovals,2);
 assert.deepEqual(q.removal.roles,['top','mid']);
});
test('Hall deletion bound agrees with exhaustive small-pool removal',()=>{
 const picks=['A'],pool=['B','C','D','E','F','G'],allowed={A:['top','mid'],B:['top'],C:['mid'],D:['jng'],E:['jng','bot'],F:['bot','sup'],G:['sup']};
 const readiness=Object.entries(allowed).flatMap(([c,rs])=>rs.map(r=>e(r,c)));
 const input={picks,pool,allowed,roster,readiness,poolComplete:true};
 const q=rosterCompletion(input);
 let min=Infinity;
 for(let mask=1;mask<1<<pool.length;mask++){
  const remaining=pool.filter((_,i)=>!(mask&(1<<i)));
  if(rosterCompletion({...input,pool:remaining,stress:false}).status!=='confirmed')min=Math.min(min,pool.length-remaining.length);
 }
 assert.equal(q.removal.minimumRemovals,min);
 assert.notEqual(rosterCompletion({...input,pool:pool.filter(c=>!q.removal.witness.includes(c)),stress:false}).status,'confirmed');
});
