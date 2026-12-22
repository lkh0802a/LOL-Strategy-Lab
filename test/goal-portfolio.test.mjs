import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendDraft,searchGoalPortfolio} from '../src/recommend.mjs';
import {evaluateDraft} from '../src/draft-evaluator.mjs';

const catalog=Array.from({length:24},(_,i)=>({id:'c'+i}));
const draft={version:'16.4.1',catalog,catalogComplete:true,actions:catalog.slice(0,17).map(c=>c.id)};
const goal=(id,card,deadlineStep=19)=>({id,kind:'secure',cards:[card],deadlineStep,required:true});
const a=goal('a','c18'),b=goal('b','c19');

test('individually successful goals can be mutually exclusive in one continuation',()=>{
 for(const g of [a,b])assert.equal(recommendDraft({draft,goal:g,candidates:['c17']}).rows[0].status,'success');
 const r=searchGoalPortfolio({draft,goals:[a,b],candidates:['c17','c18']});
 assert.equal(r.rows[0].status,'failure');
 assert.equal(r.rows[1].status,'success');
 assert.equal(r.rows[1].line[0].champion,'c19');
});

test('optional goals do not change required joint feasibility',()=>{
 const r=searchGoalPortfolio({draft,goals:[a,{...b,required:false}],candidates:['c17']});
 assert.equal(r.rows[0].status,'success');
 assert.deepEqual(r.required,['a']);
 assert.equal(searchGoalPortfolio({draft,goals:[{...a,required:false}],candidates:['c17']}).rows[0].status,'not_requested');
});

test('deadlines prevent later picks from rescuing a failed goal',()=>{
 const r=searchGoalPortfolio({draft,goals:[goal('early','c18',18),b],candidates:['c17']});
 assert.equal(r.rows[0].status,'failure');
 assert.equal(r.rows[0].outcomes.find(x=>x.id==='early').status,'failure');
});

test('deny means break at least one member of the target bundle',()=>{
 const r=searchGoalPortfolio({draft,goals:[{id:'deny',kind:'deny',cards:['c17','c18'],deadlineStep:20,required:true},b],candidates:['c17']});
 assert.equal(r.rows[0].status,'success');
});

test('bounded and incomplete search cannot claim universal success',()=>{
 const input={draft,goals:[a],candidates:['c17']};
 assert.equal(searchGoalPortfolio({...input,maxDepth:0}).rows[0].status,'unknown');
 assert.equal(searchGoalPortfolio({...input,draft:{...draft,catalogComplete:false}}).rows[0].status,'unknown');
 assert.equal(searchGoalPortfolio({...input,draft:{...draft,catalogComplete:false}}).rows[0].scopedStatus,'success');
});

test('integrated evaluation preserves separate and joint outcomes',()=>{
 const r=evaluateDraft({draft,goals:[a,b],candidates:['c17'],guardBudget:100});
 assert(r.rows[0].objectives.every(x=>x.status==='success'));
 assert.equal(r.rows[0].jointObjectives.status,'failure');
 assert.equal(r.rows[0].strategicTier,null);
});
