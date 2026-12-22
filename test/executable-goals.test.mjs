import test from 'node:test';
import assert from 'node:assert/strict';
import {searchGoalPortfolio} from '../src/recommend.mjs';
import {evaluateDraft} from '../src/draft-evaluator.mjs';
const roles=['top','jng','mid','bot','sup'];
const catalog=Array.from({length:24},(_,i)=>({id:'c'+i}));
const version='16.4.1';
const draft={version,catalog,catalogComplete:true,actions:catalog.slice(0,17).map(c=>c.id)};
const roster=Object.fromEntries(roles.map(r=>[r,r]));
const readiness=[6,9,10,17,18].map((i,j)=>({player:roles[j],role:roles[j],champion:'c'+i,status:'ready'}));
const allowed=Object.fromEntries(catalog.map(c=>[c.id,[]]));
for(const r of readiness)allowed[r.champion]=[r.role];
allowed.c19=['sup'];
const team={version,roster,readiness,allowed};
const goal=c=>({id:'secure',kind:'secure',cards:[c],deadlineStep:19,required:true});
test('individual guaranteed goals and roster can conflict in shared continuation',()=>{
 const q=evaluateDraft({draft,teams:{B:team},goals:[goal('c19')],candidates:['c17']}).rows[0];
 assert.equal(q.defense.B.confirmed,'guaranteed');
 assert.equal(q.jointObjectives.status,'success');
 assert.equal(q.executableObjectives.confirmed.status,'failure');
 assert.equal(q.executableObjectives.possible.status,'success');
 assert.equal(q.executableObjectives.status,'conditional');
});
test('confirmed joint success requires a shared executable continuation',()=>{
 const q=evaluateDraft({draft,teams:{B:team},goals:[goal('c18')],candidates:['c17']}).rows[0];
 assert.equal(q.executableObjectives.status,'confirmed');
});
test('explicit unavailability blocks optimistic joint success',()=>{
 const q=evaluateDraft({draft,teams:{B:{...team,readiness:[...readiness,{player:'sup',role:'sup',champion:'c19',status:'unavailable'}]}},goals:[goal('c19')],candidates:['c17']}).rows[0];
 assert.equal(q.executableObjectives.status,'deniable_even_optimistic');
});
test('early goal resolution invokes remaining grouped defense within budget',()=>{
 const q=searchGoalPortfolio({draft,goals:[goal('c17')],candidates:['c17'],maxDepth:0,nodeLimit:400,rosterConstraint:{...team,mode:'confirmed'}}).rows[0];
 assert.equal(q.status,'success');
 assert.equal(q.completion,'guaranteed');
 assert(q.nodes<=400);
});
test('incomplete catalog does not prove executable joint success',()=>{
 const q=searchGoalPortfolio({draft:{...draft,catalogComplete:false},goals:[goal('c17')],candidates:['c17'],rosterConstraint:{...team,mode:'confirmed'}}).rows[0];
 assert.equal(q.status,'unknown');
});
