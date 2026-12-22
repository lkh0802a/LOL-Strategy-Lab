import {assessPaths} from './strategy.mjs';
import {ROLES} from './tiers.mjs';
const statuses=['possible','conditional','unassessed','blocked','pending_picks'];
const key=x=>JSON.stringify(ROLES.map(r=>x[r]??null));
const same=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
// Explicit role-dependent conditions, never inferred from champion identity alone.
export function evaluateSwapStrategy({grid,version,profiles,paths,scenarios,roleConditions=[]}){
 if(grid?.interpretation!=='declared_readiness_scenarios_not_probabilities'||!Array.isArray(scenarios)||!scenarios.length||scenarios.length>20||!Array.isArray(roleConditions))throw Error('invalid strategic swap input');
 if(grid.currentStatus!=='ready')return {status:'baseline_not_confirmed',rows:[]};
 const names=Object.values(grid.current);
 const candidates=[...grid.ready.map(x=>({...x,readiness:'ready'})),...grid.conditional.map(x=>({...x,readiness:'conditional'}))];
 if(new Set(candidates.map(x=>key(x.lineup))).size!==candidates.length||candidates.some(x=>!same(Object.values(x.lineup),names)))throw Error('invalid candidate grid');
 const opponents=grid.opponentGroups.flatMap(g=>[...g.ready.map(lineup=>({lineup,readiness:'ready'})),...g.conditional.map(lineup=>({lineup,readiness:'conditional'}))]);
 if(!opponents.length)return {status:'no_opponent_scenarios',rows:[]};
 if(candidates.length*opponents.length*scenarios.length>2000)throw Error('strategic scenario budget exceeded');
 if(new Set(scenarios.map(s=>s.id)).size!==scenarios.length||scenarios.some(s=>typeof s.id!=='string'||!s.id||!s.conditions||typeof s.conditions!=='object'||Array.isArray(s.conditions)))throw Error('invalid scenarios');
 if(new Set(roleConditions.map(r=>r.condition)).size!==roleConditions.length)throw Error('duplicate role condition');
 for(const r of roleConditions){
  if(typeof r.condition!=='string'||!r.condition||!['own','opponent'].includes(r.side)||!ROLES.includes(r.role)||typeof r.champion!=='string')throw Error('invalid role condition');
  if(scenarios.some(s=>Object.hasOwn(s.conditions,r.condition)))throw Error('role condition override');
 }
 function evaluate(lineup,opponent,scenario){
  const conditions={...scenario.conditions};
  for(const r of roleConditions){
   const map=r.side==='own'?lineup:opponent;
   conditions[r.condition]=Object.hasOwn(map,r.role)?map[r.role]===r.champion:Object.values(map).includes(r.champion)?false:null;
  }
  return assessPaths({version,lineup:Object.values(lineup),profiles,paths,conditions}).paths;
 }
 const baseline=opponents.flatMap(o=>scenarios.map(s=>({opponent:o,scenario:s,paths:evaluate(grid.current,o.lineup,s)})));
 const rows=candidates.map(c=>{
  const cases=baseline.map(b=>{
   const after=evaluate(c.lineup,b.opponent.lineup,b.scenario);
   return {opponent:b.opponent.lineup,opponentReadiness:b.opponent.readiness,scenario:b.scenario.id,paths:after.map((p,i)=>{
    const before=b.paths[i].status;
    const change=before==='possible'&&p.status==='blocked'?'lost':before==='blocked'&&p.status==='possible'?'gained':before==='possible'&&p.status==='possible'?'preserved':before==='blocked'&&p.status==='blocked'?'both_blocked':'uncertain';
    return {id:p.id,before,after:p.status,change};
   })};
  });
  const summarize=scope=>paths.map(p=>{
   const selected=cases.filter(c=>scope==='possible'||c.opponentReadiness==='ready').map(c=>c.paths.find(x=>x.id===p.id));
   return {id:p.id,cases:selected.length,counts:Object.fromEntries(['lost','gained','preserved','both_blocked','uncertain'].map(k=>[k,selected.filter(x=>x.change===k).length])),
    after:Object.fromEntries(statuses.map(k=>[k,selected.filter(x=>x.after===k).length]))};
  });
  return {lineup:c.lineup,readiness:c.readiness,cases,confirmed:summarize('confirmed'),possible:summarize('possible')};
 });
 return {status:'declared_scenario_only',rows,winProbability:null,notes:['Role conditions are explicit assumptions. Unknown paths are not losses or gains.','No probability or strategic score is inferred from scenario counts.']};
}
