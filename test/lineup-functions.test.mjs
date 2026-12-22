import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedProfile} from '../src/mechanics.mjs';
import {reviewLineupFunctions} from '../src/lineup-functions.mjs';
const catalog=JSON.parse(readFileSync(new URL('../data/champions/catalog.json',import.meta.url),'utf8'));
const read=(version,id)=>JSON.parse(readFileSync(new URL('../data/champions/details/'+version+'/'+id+'.json',import.meta.url),'utf8'));
test('reviewed registry matches actual official stored source digests',()=>{
 const profiles=catalog.champions.map(c=>reviewedProfile(read(catalog.patch,c.key))).filter(Boolean);
 assert.equal(profiles.length,23);
 assert.equal(profiles.reduce((sum,p)=>sum+p.capabilities.length,0),48);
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
