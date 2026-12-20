import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {validateCatalog} from '../src/catalog.mjs';
import {profileFromDetail,detailPath} from '../src/champion-profile.mjs';
import {validateMatch} from '../src/draft.mjs';
const root=new URL('../',import.meta.url);
const read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
test('registered roster and all stored champion details agree',()=>{
 const catalog=validateCatalog(read('data/champions/catalog.json'));
 const index=read('data/champions/details/'+catalog.patch+'/index.json');
 assert.equal(index.count,catalog.count);
 for(const c of catalog.champions){
  const p=profileFromDetail(read(detailPath(catalog.patch,c.key)),catalog.patch,c.key);
  assert.equal(p.name,c.name);assert.equal(p.abilities.length,5);
  assert.equal(p.functionalReview.capabilities.length,21);
 }
});
test('real report and all replays satisfy shared identities',()=>{
 const r=read('data/pro/observations.json'),catalog=read('data/champions/catalog.json');
 assert.equal(r.catalogVersion,catalog.patch);assert.equal(r.roleObservations.length,catalog.count);
 assert.equal(r.leaguePatchCounts.reduce((n,x)=>n+x.games,0),r.games);
 assert.equal(r.observations.reduce((n,x)=>n+x.games,0),10*r.games);
 const names=new Set(catalog.champions.map(c=>c.name)),rows=read('data/pro/replays.json');
 assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);
 for(const row of rows){validateMatch(row);assert.ok(row.actions.every(c=>names.has(c)));assert.ok(row.orderAssumption);}
});
test('three routes and offline catalog, detail and pro API smoke',async()=>{
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
 try{
  const origin=await new Promise((resolve,reject)=>{
   let buf='';const timer=setTimeout(()=>reject(Error('server start timeout')),8000);
   child.stdout.on('data',x=>{buf+=x;const m=buf.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});
   child.on('error',e=>{clearTimeout(timer);reject(e);});
   child.on('exit',()=>{clearTimeout(timer);reject(Error('server exited'));});
  });
  for(const path of ['/draft','/pro','/inhouse','/src/observed-candidates.mjs','/api/champions','/api/champion-detail?patch=16.24.1&key=54','/api/pro-observations','/api/pro-replays','/api/champion-atlas?patch=16.24.1']){
   const r=await fetch(origin+path);assert.equal(r.status,200,path);await r.arrayBuffer();
  }
  assert.equal((await fetch(origin+'/api/session')).status,401);
 }finally{child.kill();}
});
