import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validatePerspectives,selectPerspectives} from '../src/perspectives.mjs';
const data=JSON.parse(readFileSync(new URL('../data/pro/analyst-perspectives.json',import.meta.url),'utf8'));
test('registered reviewed and metadata sources are valid, patch scope remains separate',()=>{
 validatePerspectives(data);
 const r=selectPerspectives(data,{patch:'26.20',asOf:'2026-12-21'});
 assert.ok(r.current.length>0&&r.forecasts.length>0&&r.context.length>0);
 assert.ok(r.current.every(c=>c.scope==='exact_patch'&&c.patches.join()==='26.20'));
 assert.ok(r.context.some(c=>c.scope==='mixed_patch'));
 assert.equal(r.grade,null);
 assert.ok(r.unreviewed.every(s=>!r.current.some(c=>c.sourceId===s.id)));
});
test('new patch never inherits old opinions as current, mixed samples not exact',()=>{
 const r=selectPerspectives(data,{patch:'26.24',asOf:'2026-12-21'});
 assert.deepEqual(r.current,[]);
 assert.deepEqual(r.forecasts,[]);
 assert.equal(r.context.length,data.claims.length);
 assert.equal(selectPerspectives(data,{patch:'26.16',asOf:'2026-12-21'}).current.length,0);
});
test('day cutoff and language selection prevent future leakage',()=>{
 const r=selectPerspectives(data,{patch:'26.20',asOf:'2026-10-23',language:'en'});
 assert.ok(r.current.every(c=>c.source.publishedDay<'2026-10-23'));
 assert.ok(!r.current.some(c=>c.sourceId==='reapered-20261023'));
 const later=selectPerspectives(data,{patch:'26.20',asOf:'2026-10-24',language:'en'});
 assert.ok(later.current.some(c=>c.id==='reapered-stage'));
 assert.ok(later.current.every(c=>c.source.language==='en'));
});
test('translations or reposts sharing an origin do not increase independent source count',()=>{
 const v=structuredClone(data),orig=v.sources.find(s=>s.id==='tom-20261109');
 const c=v.claims.find(c=>c.id==='tom-top');
 v.sources.push({...orig,id:'translation',language:'en'});
 v.claims.push({...c,id:'translation-claim',sourceId:'translation'});
 const a=selectPerspectives(data,{patch:'26.20',asOf:'2026-12-21'}).topics.find(g=>g.topic===c.topic);
 const b=selectPerspectives(v,{patch:'26.20',asOf:'2026-12-21'}).topics.find(g=>g.topic===c.topic);
 assert.equal(a.sourceFamilies,b.sourceFamilies);
 assert.equal(b.claims.length,a.claims.length+1);
});
test('unreviewed footage cannot become a claim',()=>{
 const v=structuredClone(data);
 v.claims[0].sourceId='otp-20261101';
 assert.throws(()=>validatePerspectives(v));
});
