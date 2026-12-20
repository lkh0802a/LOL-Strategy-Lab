import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeLinks} from '../src/composition.mjs';
const reference=JSON.parse(readFileSync(new URL('../data/reference/mechanics_link_examples.json',import.meta.url)));
const rule={...reference[0],id:'synthetic-reviewed',scope:'patch_reviewed',patch:'test.1',reviewedBy:'fixture only',reviewedAt:'2026-12-20'};
const input={patch:'test.1',lineup:['Malphite','Yasuo'],rules:[rule]};
test('unversioned mechanics examples cannot be activated as patch evidence',()=>{
 const x=analyzeLinks({...input,rules:reference});
 assert.equal(x.links[0].status,'unverified_patch');
 assert.equal(x.winProbability,null);assert.equal(x.axes['교전 구도'],'미평가');
});
test('unknown conditions remain conditional; failed setup blocks follow-up',()=>{
 assert.equal(analyzeLinks(input).links[0].status,'conditional');
 const x=analyzeLinks({...input,conditions:{'Malphite.R.ready':false}});
 assert.equal(x.links[0].steps[0].status,'blocked');
 assert.equal(x.links[0].steps[1].status,'blocked');
 const conditions=Object.fromEntries(rule.steps.flatMap(s=>s.conditions.map(c=>[c,true])));
 assert.equal(analyzeLinks({...input,conditions}).links[0].status,'possible');
 assert.equal(analyzeLinks({...input,conditions,patch:'test.2'}).links[0].status,'unverified_patch');
});
test('partial composition does not confuse missing picks with impossible composition',()=>{
 assert.equal(analyzeLinks({...input,lineup:['Yasuo']}).links[0].status,'pending_picks');
 assert.equal(analyzeLinks({...input,lineup:['Yasuo','A','B','C','D']}).links[0].status,'not_present');
 assert.equal(analyzeLinks({...input,lineup:['A','B']}).links.length,0);
});
test('dependency direction and patch review must be explicit',()=>{
 assert.throws(()=>analyzeLinks({...input,rules:[{...rule,reviewedBy:null}]}));
 assert.throws(()=>analyzeLinks({...input,rules:[{...rule,steps:[...rule.steps].reverse()}]}));
 assert.throws(()=>analyzeLinks({...input,conditions:{x:1}}));
});
