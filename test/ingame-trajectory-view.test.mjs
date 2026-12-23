import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateMatch,draftState} from '../src/draft.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const summary=read('data/pro/ingame-trajectory-summary.json');
test('verified trajectory snapshot reconciles every cohort and coverage denominator',()=>{
 assert.equal(summary.status,'descriptive_resource_trajectory_only');
 assert.equal(summary.scope,'all_leagues_log_summary');
 assert.equal(summary.workflowRun,51293620653);
 assert.equal(summary.allLeagueCohorts.length,6);
 for(const [window,c] of Object.entries(summary.coverage)){
  assert.equal(c.inputGames,summary.uniqueGames);
  assert.equal(Object.entries(c).filter(([k])=>k!=='inputGames').reduce((n,[,v])=>n+v,0),c.inputGames);
  const rows=summary.allLeagueCohorts.filter(r=>r.window===window);
  assert.deepEqual(rows.map(r=>r.threshold),[0,1000,2000]);
  for(const r of rows){
   assert.equal(r.eligibleGames,c.eligibleGames);
   assert.equal(r.eligibleGames,r.initialLeaders+r.noInitialLeadAtThreshold);
   assert.equal(r.initialLeaders,Object.values(r.categories).reduce((n,x)=>n+x.games,0));
   assert.equal(r.leaderWins,Object.values(r.categories).reduce((n,x)=>n+x.leaderWins,0));
   assert.ok(Object.values(r.categories).every(x=>Number.isSafeInteger(x.games)&&x.games>=0&&x.leaderWins>=0&&x.leaderWins<=x.games));
  }
 }
});
test('all review candidates refer to existing validated draft replay records',()=>{
 const index=new Map(read('data/pro/replays.json').map(r=>[r.id,r]));
 for(const c of summary.reviewQueue){
  const m=index.get(c.id);assert.ok(m,c.id);validateMatch(m);
  assert.equal(m.league,c.league);assert.equal(m.date.slice(0,10),c.day);
 }
});
test('Pro Lab markup includes every trajectory control',()=>{
 const html=readFileSync(new URL('../public/pro.html',import.meta.url),'utf8');
 for(const id of ['trajectoryLoad','trajectoryWindow','trajectoryThreshold','trajectoryStatus','trajectoryRows','trajectoryCases'])assert.equal(html.split('id="'+id+'"').length,2);
});

test('external case links match exact game, all team picks and final result; never mark VOD reviewed',()=>{
 const evidence=summary.externalCaseEvidence;
 assert.equal(evidence.status,'matched_public_event_records_not_vod_review');
 assert.equal(evidence.cases.length,4);
 const matches=new Map(read('data/pro/replays.json').map(r=>[r.id,r]));
 for(const c of evidence.cases){
  const m=matches.get(c.id);assert.ok(m);assert.equal(m.winner,c.winner);
  const picks=draftState(m).picks;
  for(const s of ['B','R'])assert.deepEqual([...picks[s]].sort(),[...c.picks[s]].sort());
  assert.equal(c.blueRoleGold15.reduce((a,b)=>a+b,0),c.blueGold15);
  assert.ok(summary.reviewQueue.some(q=>q.id===c.id));
  assert.ok(c.observations.every((e,i)=>Number.isSafeInteger(e.at)&&e.at>=0&&['B','R'].includes(e.side)&&(!i||c.observations[i-1].at<=e.at)));
  const hosts={stats:'gol.gg',match:'gol.gg',timeline:'gol.gg',vod:'www.youtube.com',archive:'game.naver.com'};
  assert.equal(new URL(c.sources.stats).hostname,hosts.stats);
  for(const k of Object.keys(hosts))if(c.sources[k])assert.equal(new URL(c.sources[k]).hostname,hosts[k]);
  if(c.observations.length)assert.ok(c.sources.timeline);
  if(c.finalObjectives)for(const s of ['B','R'])for(const k of ['towers','dragons','barons'])assert.ok(Number.isSafeInteger(c.finalObjectives[s][k])&&c.finalObjectives[s][k]>=0);
 }
});
