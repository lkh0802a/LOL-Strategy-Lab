import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {interfaces,deriveLinks} from '../src/link-interfaces.mjs';
const root=new URL('../data/champions/details/16.24.1/',import.meta.url);
const read=k=>JSON.parse(readFileSync(new URL(k+'.json',root),'utf8'));
test('user examples derive from spell interfaces, with actual evidence and conditions',()=>{
 const rows=['62','497','1','103','254','163','54','157','61','111','89','59','526'].map(key=>{const r=read(key);return {key,name:r.name,interfaces:interfaces(r)};});
 const links=deriveLinks(rows);
 for(const [a,b,rule] of [['오공','라칸','aoe_control_chain'],['오공','애니','aoe_control_chain'],['바이','아리','aimed_followup'],['바이','탈리야','aimed_followup'],['바이','탈리야','displacement_minefield'],['말파이트','야스오','airborne_activation'],['말파이트','오리아나','entry_carrier']]){
  assert.ok(links.some(l=>l.members[0]===a&&l.members[1]===b&&l.rule===rule&&l.status==='conditional'),a+' '+b+' '+rule);
 }
 assert.ok(links.every(l=>l.members[0]!==l.members[1]&&l.conditions.length&&l.sources.length));
});
test('mere theme or same damage type produces no link; generic evidence stays provisional',()=>{
 assert.deepEqual(deriveLinks([{key:'1',name:'A',interfaces:[]},{key:'2',name:'B',interfaces:[]}]),[]);
 const x={kind:'airborne',slots:['R'],status:'candidate_only',conditions:[],source:'fixture',evidence:'fixture'};
 const y={...x,kind:'airborne_requirement',status:'reviewed'};
 assert.equal(deriveLinks([{key:'1',name:'A',interfaces:[x]},{key:'2',name:'B',interfaces:[y]}])[0].status,'candidate_only');
});
