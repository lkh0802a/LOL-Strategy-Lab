import test from 'node:test';
import assert from 'node:assert/strict';
import {detailPath,profileFromDetail} from '../src/champion-profile.mjs';
const d={id:'A',key:'1',stats:{hp:600},passive:{name:'P'},spells:['Q','W','E','R'].map(name=>({name,id:name,description:'fixture',cooldown:[5]}))};
const record={version:'1.2.3',champion:'1',riotId:'A',name:'가',languages:Object.fromEntries(['ko_KR','en_US'].map(l=>[l,{data:d,source:'https://example.com',sha256:'fixture'}]))};
test('champion identity and raw abilities remain separate from functions',()=>{
 const p=profileFromDetail(record,'1.2.3','1');
 assert.equal(p.abilities.length,5);
 assert.deepEqual(p.abilities[1].cooldown,[5]);
 assert.equal(p.functionalReview.capabilities.length,21);
 assert.ok(p.functionalReview.capabilities.every(c=>c.state==='unknown'));
 assert.throws(()=>profileFromDetail(record,'1.2.4','1'));
});
test('path validation forbids traversal',()=>{
 assert.equal(detailPath('1.2.3','1'),'data/champions/details/1.2.3/1.json');
 assert.throws(()=>detailPath('../','1'));assert.throws(()=>detailPath('1.2.3','../1'));
});
