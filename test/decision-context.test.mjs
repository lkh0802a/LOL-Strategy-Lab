import test from 'node:test';
import assert from 'node:assert/strict';
import {compareDecisionContext} from '../src/decision-context.mjs';
import {interfaces,deriveLinks,deriveOpposingLinks} from '../src/link-interfaces.mjs';
import {readFileSync} from 'node:fs';
const cards=Array.from({length:20},(_,i)=>'c'+i);
const catalog=[...cards,'A','B','C','D'];
const atlas={version:'1.2.3',links:[{id:'ab',rule:'example',members:['A','B'],description:'AB',status:'conditional',conditions:[]},{id:'ac',rule:'example',members:['A','C'],description:'AC',status:'candidate_only',conditions:[]}],opposingLinks:[]};
const compare=x=>compareDecisionContext({catalog,atlas,version:'1.2.3',...x});
test('ban removes both sides options, not intrinsic points; unreviewed excluded',()=>{
 const r=compare({candidates:['A']});
 assert.equal(r.kind,'ban');
 assert.deepEqual(r.rows[0].lostOwn.map(x=>x.id),['ab']);
 assert.deepEqual(r.rows[0].lostEnemy.map(x=>x.id),['ab']);
 assert.equal(r.rows[0].grade,null);
});
test('picking an unclaimed card denies enemy link and preserves own followup',()=>{
 const r=compare({actions:cards.slice(0,6),candidates:['A']});
 assert.equal(r.kind,'pick');assert.equal(r.actor,'B');
 assert.deepEqual(r.rows[0].lostEnemy.map(x=>x.id),['ab']);
 assert.equal(r.rows[0].follow[0].partner,'B');
 assert.equal(r.rows[0].follow[0].exposure.opponentPickBeforeNextOwn,true);
 assert.equal(r.rows[0].follow[0].exposure.opponentBanBeforeNextOwn,false);
});
test('paired consecutive pick, confirmed link, and phase2 exposure',()=>{
 const r=compare({actions:[...cards.slice(0,6),'A',cards[7],cards[8]],candidates:['B']});
 assert.equal(r.rows[0].ready[0].id,'ab');
 const q=compare({actions:cards.slice(0,11),candidates:['A']});
 assert.equal(q.actor,'R');assert.equal(q.rows[0].follow[0].exposure.opponentBanBeforeNextOwn,true);
});
test('patch mismatch and soft fearless asymmetric availability',()=>{
 assert.deepEqual(compare({version:'other',candidates:['A']}).rows[0].lostOwn,[]);
 const history=[{B:['A',...cards.slice(0,4)],R:cards.slice(4,9)}];
 const r=compare({format:'soft',history,candidates:['A']});
 assert.equal(r.rows[0].lostOwn.length,0);
 assert.equal(r.rows[0].lostEnemy.length,1);
});
test('actual official descriptions support Kalista Renata and Vi Vex candidates, anti dash is not guaranteed',()=>{
 const root=new URL('../data/champions/details/16.24.1/',import.meta.url);
 const rows=['429','888','711','78','254','62','497','268'].map(key=>{const d=JSON.parse(readFileSync(new URL(key+'.json',root),'utf8'));return {key,name:d.name,interfaces:interfaces(d)};});
 const links=deriveLinks(rows);
 assert.ok(links.some(l=>l.rule==='death_delay_finisher'&&l.members.join('/')==='레나타 글라스크/칼리스타'&&l.status==='conditional'));
 assert.ok(links.some(l=>l.rule==='control_followup_entry'&&l.members.join('/')==='바이/벡스'&&l.status==='conditional'));
 const counters=deriveOpposingLinks(rows);
 assert.ok(counters.some(l=>l.rule==='dash_response'&&l.members.join('/')==='뽀삐/칼리스타'&&l.status==='candidate_only'));
 assert.ok(counters.some(l=>l.rule==='dash_response'&&l.members.join('/')==='벡스/라칸'));
});
