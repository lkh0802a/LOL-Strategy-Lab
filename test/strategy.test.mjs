import test from 'node:test';
import assert from 'node:assert/strict';
import {assessPaths} from '../src/strategy.mjs';
const V='1.2.3';
const cap=(fn,state='supported',conditions=[])=>({function:fn,state,conditions,sources:['https://example.com/fixture'],explanation:'합성 검증용'});
const profile=(champion,capabilities)=>({champion,version:V,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities});
const path={id:'fight',goal:'교전 후 피해 전달',axis:'교전 구도',stages:[
 {id:'start',function:'engage',dependsOn:[],distinctFrom:[],conditions:['enemy.accessible']},
 {id:'damage',function:'damage_delivery',dependsOn:['start'],distinctFrom:['start'],conditions:[]}
]};
const profiles=[profile('1',[cap('engage','supported',['$provider.ready']),cap('damage_delivery','absent')]),profile('2',[cap('engage','absent'),cap('damage_delivery')])];
const input={version:V,lineup:['1','2'],profiles,paths:[path]};
test('provider allocation uses conditions and explicit distinctness',()=>{
 const r=assessPaths(input).paths[0];assert.equal(r.status,'conditional');
 const ok=assessPaths({...input,conditions:{'1.ready':true,'enemy.accessible':true}}).paths[0];
 assert.equal(ok.status,'possible');assert.equal(ok.examples[0].stages[0].champion,'1');assert.equal(ok.examples[0].stages[1].champion,'2');
 assert.equal(ok.assignments.possible,1);
});
test('missing mechanics stay unknown and cannot produce a strength rating',()=>{
 const r=assessPaths({...input,lineup:['1','2','3','4','5'],profiles:[],conditions:{'enemy.accessible':true}});
 assert.equal(r.paths[0].status,'unassessed');assert.equal(r.winProbability,null);assert.equal(r.coins,'미평가');
 assert.equal(assessPaths({...input,version:'1.2.4'}).paths[0].status,'pending_picks');
});
test('explicitly absent functions and failed prerequisites block a complete lineup',()=>{
 const more=['3','4','5'].map(c=>profile(c,[cap('engage','absent'),cap('damage_delivery','absent')]));
 const r=assessPaths({...input,lineup:['1','2','3','4','5'],profiles:[...profiles,...more],conditions:{'enemy.accessible':false,'1.ready':true}});
 assert.equal(r.paths[0].status,'blocked');
 assert.equal(r.paths[0].examples[0].stages[1].status,'blocked');
});
test('profile review, invalid IDs and forward references are rejected',()=>{
 assert.throws(()=>assessPaths({...input,lineup:['Malphite']}));
 assert.throws(()=>assessPaths({...input,profiles:[{...profiles[0],reviewedBy:null}]}));
 assert.throws(()=>assessPaths({...input,paths:[{...path,stages:[...path.stages].reverse()}]}));
});
