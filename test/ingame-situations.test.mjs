import test from 'node:test';
import assert from 'node:assert/strict';
import {generateSituationActions,SITUATION_AREAS} from '../src/ingame-situations.mjs';
const make=(facts={},side='B')=>({status:'decision_state_only',side,regime:'behind_ahead',growth:{current:{roleDifferences:[{blue:'1',red:'6'},{blue:'2',red:'7'}]}},facts,paths:[]});
const situation=(id,area='objective',actors=['1','2'])=>({id,area,actors});
const row=(r,id)=>r.rows.find(x=>x.id===id);
test('every area creates conditional candidates and explicit waiting, never a win probability',()=>{
 const out=generateSituationActions({state:make(),situations:SITUATION_AREAS.map(a=>situation(a,a))});
 assert.equal(out.rows.length,25);
 assert.equal(out.rows.filter(r=>r.kind==='wait').length,5);
 assert.ok(out.rows.every(r=>r.status==='unresolved'));
 assert.equal(out.winProbability,null);
});
test('local opportunity is not blocked by overall disadvantage; unknown stop remains unresolved',()=>{
 const prefix='dragon:';
 const facts=Object.fromEntries(['objective_available','secure_method','access_safe','team_ready'].map(k=>[prefix+k,true]));
 const s=[situation('dragon')];
 assert.equal(row(generateSituationActions({state:make(facts),situations:s}),'dragon/secure').status,'unresolved');
 facts[prefix+'enemy_contest_unmanageable']=false;
 facts[prefix+'health_critical']=false;
 assert.equal(row(generateSituationActions({state:make(facts),situations:s}),'dragon/secure').status,'reviewable');
 facts[prefix+'health_critical']=true;
 assert.equal(row(generateSituationActions({state:make(facts),situations:s}),'dragon/secure').status,'stop');
});
test('scoped facts never validate a different objective',()=>{
 const facts={'dragon:objective_available':false,'baron:objective_available':true};
 const out=generateSituationActions({state:make(facts),situations:[situation('dragon'),situation('baron')]});
 assert.equal(row(out,'dragon/secure').status,'blocked');
 assert.equal(row(out,'baron/secure').status,'unresolved');
});
test('rejects duplicate situations, unknown areas and opposing actors',()=>{
 for(const situations of [[situation('x'),situation('x')],[situation('x','other')],[situation('x','fight',['6'])]])assert.throws(()=>generateSituationActions({state:make(),situations}));
 assert.doesNotThrow(()=>generateSituationActions({state:make({},'R'),situations:[situation('x','fight',['6'])]}));
});
