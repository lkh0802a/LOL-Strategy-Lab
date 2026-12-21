import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {validateCatalog} from '../src/catalog.mjs';
import {profileFromDetail,detailPath} from '../src/champion-profile.mjs';
import {validateMatch,draftState} from '../src/draft.mjs';
import {buildPairIndex,analyzeDraftEvidence} from '../src/draft-evidence.mjs';
import {buildAtlas} from '../src/atlas.mjs';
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
  for(const path of ['/draft','/pro','/inhouse','/src/observed-candidates.mjs','/src/draft-evidence.mjs','/assets/evidence-view.mjs','/src/decision-context.mjs','/assets/decision-view.mjs','/src/meta-evolution.mjs','/assets/meta-view.mjs','/api/champions','/api/champion-detail?patch=16.24.1&key=54','/api/pro-observations','/api/pro-replays','/api/pro-vods','/api/pro-perspectives','/api/pro-research-discovery','/api/competitive-backtest','/src/research-discovery.mjs','/src/perspectives.mjs','/api/champion-atlas?patch=16.24.1']){
   const r=await fetch(origin+path);assert.equal(r.status,200,path);await r.arrayBuffer();
  }
  assert.equal((await fetch(origin+'/api/session')).status,401);
 }finally{child.kill();}
});

test('pair accounting over actual saved records and current reviewed link',()=>{
 const rows=read('data/pro/replays.json'),catalog=read('data/champions/catalog.json');
 const index=buildPairIndex(rows);
 assert.equal(index.sample,rows.length);
 assert.equal([...index.ally.values()].reduce((n,x)=>n+x.games,0),20*index.sample);
 assert.equal([...index.enemy.values()].reduce((n,x)=>n+x.games,0),50*index.sample);
 const first=rows[0],p=draftState(first).picks;
 const r=analyzeDraftEvidence({actions:first.actions,index});
 const expected=rows.filter(m=>{const s=draftState(m);return ['B','R'].some(t=>p.B.slice(0,2).every(c=>s.picks[t].includes(c)));}).length;
 assert.equal(r.teams.B.allies[0].games,expected);
 const past=buildPairIndex(rows,{league:first.league,patch:first.patch,beforeDay:first.date.slice(0,10)});
 assert.ok(past.last===null||past.last<first.date.slice(0,10));
 const atlas=buildAtlas(catalog,(v,k)=>read(detailPath(v,k)));
 assert.equal(atlas.count,catalog.count);
 assert.ok(atlas.links.some(l=>l.rule==='airborne_activation'&&l.members[0]==='말파이트'&&l.members[1]==='야스오'));
 const names=catalog.champions.map(c=>c.name),bans=names.filter(n=>!['말파이트','야스오','오리아나'].includes(n)).slice(0,6);
 const q=analyzeDraftEvidence({actions:[...bans,'말파이트',names.find(n=>!bans.includes(n)&&!['말파이트','야스오','오리아나'].includes(n))],index,atlas,version:catalog.patch,catalog:names});
 assert.equal(q.next.side,'R');
 const others=names.filter(n=>!bans.includes(n)&&!['말파이트','야스오','오리아나'].includes(n)).slice(0,2);
 const v=analyzeDraftEvidence({actions:[...bans,'말파이트',...others],index,atlas,version:catalog.patch,catalog:names});
 assert.ok(v.candidates.find(c=>c.name==='야스오').links.some(l=>l.rule==='airborne_activation'&&l.members[0]==='말파이트'&&l.members[1]==='야스오'));
});

test('VOD index preserves only verified metadata and no invented observations',()=>{
 const v=read('data/pro/vod-index.json');
 assert.equal(new Set(v.videos.map(x=>x.id)).size,v.videos.length);
 for(const x of v.videos){
  assert.equal(new URL(x.url).origin,'https://www.youtube.com');
  assert.equal(new URL(x.url).searchParams.get('v'),x.id);
  assert.equal(x.verification,'metadata_only');
  assert.deepEqual(x.observations,[]);
  assert.equal(x.matchId,null);
 }
});

test('competitive evaluation is research-only and has reconciled sample counts',()=>{
 const r=read('data/pro/competitive-backtest-report.json');
 assert.equal(r.status,'research_only');
 let n=0;
 for(const x of Object.values(r.tiers)){
  n+=Object.values(x.counts).reduce((a,b)=>a+b,0)+x.boundaryGamesExcluded;
  if(x.results){
   assert.equal(x.productionRecommendation,false);
   for(const m of Object.values(x.results)){
    assert.equal(m.validation.games,x.counts.validation);
    assert.equal(m.test.games,x.counts.test);
    assert.ok(Number.isFinite(m.test.logLoss));
   }
  }
 }
 assert.equal(n,r.games);
});
