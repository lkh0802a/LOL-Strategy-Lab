import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateDiscovery,searchDiscovery} from '../src/research-discovery.mjs';
import {validatePerspectives,selectPerspectives} from '../src/perspectives.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../data/pro/'+p,import.meta.url),'utf8'));
const d=read('research-discovery.json'),p=read('analyst-perspectives.json');
test('unique sources, no invented review, filters keep patch hints separate',()=>{
 validateDiscovery(d);validatePerspectives(p);
 assert.equal(new Set(d.entries.map(x=>x.url)).size,d.entries.length);
 const r=searchDiscovery(d,{language:'ko',review:'text_reviewed'});
 assert.ok(r.rows.length>0);assert.ok(r.rows.every(x=>x.language==='ko'&&x.review==='text_reviewed'));
 const a=searchDiscovery(d,{patchHint:'26.24'});
 assert.ok(a.rows.every(x=>x.patchHint==='26.24'));
 assert.deepEqual(searchDiscovery(d,{language:'xx'}).rows,[]);
});
test('reviewed discovery links mapped to attributed hypotheses; unreviewed not promoted',()=>{
 for(const x of d.entries){
  const s=p.sources.find(s=>s.id===x.id);
  if(x.review==='text_reviewed'){assert.equal(s.review,'text_reviewed');assert.ok(p.claims.some(c=>c.sourceId===x.id));}
  else assert.equal(s,undefined);
 }
 const r=selectPerspectives(p,{patch:'26.24',asOf:'2026-12-21'});
 assert.equal(r.current.length,0);
 const q=selectPerspectives(p,{patch:'26.20',asOf:'2026-12-21'});
 assert.ok(q.current.some(c=>c.id==='community-mania-scale')&&q.current.some(c=>c.id==='community-mania-priority'));
});
test('duplicate URLs and unverified reviewed dates rejected',()=>{
 const x=structuredClone(d);x.entries.push({...x.entries[0],id:'new'});assert.throws(()=>validateDiscovery(x));
 const y=structuredClone(d);y.entries[0].publishedDay=null;assert.throws(()=>validateDiscovery(y));
});
