import test from 'node:test';
import assert from 'node:assert/strict';
import {loadChoiceBundle} from '../src/choice-evidence.mjs';
const query={step:0,side:'B',kind:'ban',year:'2026',patch:'16.14',tier:'top',team:'',own:[],opp:[],legal:['1','2','3']};
function fixture(){
 const parity={...query,expected:{team:[1/3,1/3,1/3],role_full:[1/3,1/3,1/3]}};
 return {schema:1,status:'research_only',sourceThrough:'2026-08-31',champions:['1','2','3'],patches:['2026:16.14'],teams:[],tiers:['top'],
 selected:{ban:{halfLife:30,mode:'team'},pick:{halfLife:30,mode:'role_full'}},
 snapshots:{'30.0':{halfLife:30,asOf:'2026-09-03',seen:[0,1,2],
 entries:[[['role',0],[[0,100],[1,100]]],[['role',1],[[2,100]]]],parity:[parity]}}};
}
test('role weights respond to disclosed picks and unavailable cards receive no probability',()=>{
 const model=loadChoiceBundle(fixture());
 const q=model.estimate({...query,step:7,kind:'pick',side:'R',own:['1'],legal:['2','3','9']});
 assert.equal(q.rows[0].champion,'3');
 assert.equal(q.rows.length,2);
 assert.deepEqual(q.uncovered,['9']);
 assert.ok(Math.abs(q.rows.reduce((a,b)=>a+b.probability,0)-1)<1e-12);
 assert.throws(()=>model.estimate({...query,patch:'16.24'}));
});
test('parity and malformed counts reject imported bundle',()=>{
 const f=fixture();f.snapshots['30.0'].parity[0].expected.team=[1,0,0];
 assert.throws(()=>loadChoiceBundle(f),/불일치/);
 const x=fixture();x.snapshots['30.0'].entries[0][1].push([0,1]);
 assert.throws(()=>loadChoiceBundle(x),/이력 값/);
});
