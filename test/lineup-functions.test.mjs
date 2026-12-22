import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedProfile} from '../src/mechanics.mjs';
import {broadReviewCoverage} from '../src/reviewed-mechanics-broad.mjs';
import {reviewLineupFunctions} from '../src/lineup-functions.mjs';
const catalog=JSON.parse(readFileSync(new URL('../data/champions/catalog.json',import.meta.url),'utf8'));
const read=(version,id)=>JSON.parse(readFileSync(new URL('../data/champions/details/'+version+'/'+id+'.json',import.meta.url),'utf8'));
test('reviewed registry matches actual official stored source digests',()=>{
 const profiles=catalog.champions.map(c=>reviewedProfile(read(catalog.patch,c.key))).filter(Boolean);
 assert.equal(profiles.length,catalog.count);
 const expected=broadReviewCoverage();
 assert.equal(expected.length,150);
 assert.deepEqual(expected.flatMap(e=>{const actual=profiles.find(p=>p.champion===e.champion)?.capabilities.length??0;return actual===e.expected?[]:[{champion:e.champion,expected:e.expected,actual}];}),[],'source anchor mismatches');
 assert.equal(profiles.reduce((sum,p)=>sum+p.capabilities.length,0),348);
 assert(profiles.every(p=>p.capabilities.every(c=>c.state==='supported'&&c.conditions.length&&c.sources.length)));
 const r=read(catalog.patch,'12');
 assert.equal(reviewedProfile({...r,languages:{...r.languages,en_US:{...r.languages.en_US,sha256:'changed'}}}),null);
 assert.equal(reviewedProfile({...r,version:'16.24.2'}),null);
});
const assignments={top:'오른',jng:'바이',mid:'오리아나',bot:'애쉬',sup:'브라움'};
test('real champion lineup yields only reviewed function paths with unconfirmed conditions',()=>{
 const q=reviewLineupFunctions({officialCatalog:catalog,assignments,readDetail:read});
 assert.equal(q.coverage.reviewedChampions,5);
 assert(q.paths.some(p=>p.id==='function:engage'));
 assert(q.inventory.find(p=>p.function==='airborne').providers.some(p=>p.name==='바이'));
 assert.equal(q.inventory.find(p=>p.function==='scaling').status,'unreviewed');
 assert(q.assessment.paths.every(p=>p.status==='conditional'));
 assert.equal(q.winProbability,null);
});
test('explicit verified conditions activate only corresponding mechanical path',()=>{
 const q=reviewLineupFunctions({officialCatalog:catalog,assignments,readDetail:read,conditions:{'22.E_ready':true,'22.E_scans_relevant_area':true}});
 assert.equal(q.assessment.paths.find(p=>p.id==='function:vision_control').status,'possible');
 assert.equal(q.assessment.paths.find(p=>p.id==='function:engage').status,'conditional');
});
test('unknown or duplicate assignments are rejected',()=>{
 assert.throws(()=>reviewLineupFunctions({officialCatalog:catalog,assignments:{...assignments,top:'가상'},readDetail:read}),/Unknown champion/);
 assert.throws(()=>reviewLineupFunctions({officialCatalog:catalog,assignments:{...assignments,top:'바이'},readDetail:read}),/distinct role assignments/);
});

test('changed source text invalidates its specific reviewed entry',()=>{
 const r=read(catalog.patch,'805');
 const copy=structuredClone(r);
 copy.languages.en_US.data.spells[2].description='Changed source';
 const p=reviewedProfile(copy);
 assert.equal(p.capabilities.length,1);
 assert.equal(p.capabilities[0].function,'scaling');
});
test('all catalog champions can be used in distinct five-role lineup inventory',()=>{
 const names=catalog.champions.map(c=>c.name),roles=['top','jng','mid','bot','sup'];
 const seen=new Set();
 for(let i=0;i<names.length;i+=5){
  const assignments=Object.fromEntries(roles.map((r,j)=>[r,names[(i+j)%names.length]]));
  const q=reviewLineupFunctions({officialCatalog:catalog,assignments,readDetail:read});
  assert.equal(q.coverage.reviewedChampions,5);
  for(const p of q.profiles)seen.add(p.champion);
  assert(q.assessment.paths.every(p=>p.status==='conditional'));
 }
 assert.equal(seen.size,catalog.count);
});
