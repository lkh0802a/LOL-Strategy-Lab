import {ROLES} from './tiers.mjs';

const METRICS=['gold','xp','cs'];
const signature=lineup=>JSON.stringify(ROLES.map(r=>lineup[r]));
function supported(s,role,metric){
 const x=s.roles?.[role]?.[metric];
 return x?.extrapolation===false&&Number.isFinite(x.ownMinusEnemy);
}
function range(values){return [Math.min(...values),Math.max(...values)];}
function summarize(scenarios){
 const metrics={};
 for(const m of METRICS){
  const roles=Object.fromEntries(ROLES.map(r=>{
   const valid=scenarios.filter(s=>supported(s,r,m));
   return [r,{supported:valid.length,total:scenarios.length,range:valid.length?range(valid.map(s=>s.roles[r][m].ownMinusEnemy)):null}];
  }));
  const full=scenarios.filter(s=>ROLES.every(r=>supported(s,r,m)));
  metrics[m]={roles,team:{supported:full.length,total:scenarios.length,range:full.length?range(full.map(s=>ROLES.reduce((v,r)=>v+s.roles[r][m].ownMinusEnemy,0))):null}};
 }
 return metrics;
}
export function compareMatchedPower(result){
 if(!result||!['B','R'].includes(result.actor)||!Array.isArray(result.rows))throw Error('Invalid candidate evaluation');
 const actor=result.actor,enemy=actor==='B'?'R':'B',groups=new Map();
 for(const row of result.rows){
  for(const s of row.power?.scenarios??[]){
   if(!s.roles||s.blocked||!['ready','conditional'].includes(s.readiness?.[actor])||!['ready','conditional'].includes(s.readiness?.[enemy]))continue;
   const k=JSON.stringify([signature(s[enemy]),s.readiness[actor],s.readiness[enemy]]);
   if(!groups.has(k))groups.set(k,{opponent:s[enemy],ownReadiness:s.readiness[actor],opponentReadiness:s.readiness[enemy],byCandidate:new Map()});
   const g=groups.get(k);
   if(!g.byCandidate.has(row.id))g.byCandidate.set(row.id,[]);
   g.byCandidate.get(row.id).push(s);
  }
 }
 const matched=[],unmatched=[];
 for(const g of groups.values()){
  const entries=[...g.byCandidate].map(([id,ss])=>({id,scenarioIds:ss.map(s=>s.id),metrics:summarize(ss)}));
  const base={opponent:g.opponent,ownReadiness:g.ownReadiness,opponentReadiness:g.opponentReadiness,candidates:entries,missingCandidates:result.rows.filter(r=>!g.byCandidate.has(r.id)).map(r=>r.id)};
  if(entries.length<2){unmatched.push(base);continue;}
  const comparisons=[];
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
   const a=entries[i],b=entries[j],deltas={};
   for(const metric of METRICS){
    const x=a.metrics[metric].team,y=b.metrics[metric].team;
    deltas[metric]=x.range&&y.range&&x.supported===x.total&&y.supported===y.total?[x.range[0]-y.range[1],x.range[1]-y.range[0]]:null;
   }
   // Compare single-card substitutions separately from entire future packages.
   const substitutions=[];
   for(const x of g.byCandidate.get(a.id))for(const y of g.byCandidate.get(b.id)){
    const changed=ROLES.filter(r=>x[actor][r]!==y[actor][r]);
    if(changed.length!==1||x[actor][changed[0]]!==a.id||y[actor][changed[0]]!==b.id)continue;
    const role=changed[0];
    substitutions.push({aScenario:x.id,bScenario:y.id,role,delta:Object.fromEntries(METRICS.map(m=>[m,ROLES.every(r=>supported(x,r,m)&&supported(y,r,m))?ROLES.reduce((v,r)=>v+x.roles[r][m].ownMinusEnemy-y.roles[r][m].ownMinusEnemy,0):null]))});
   }
   comparisons.push({a:a.id,b:b.id,teamResourceDeltaRange:deltas,substitutions});
  }
  matched.push({...base,comparisons});
 }
 return {status:'matched_scenario_review',matched,unmatched,coverage:{matchedGroups:matched.length,unmatchedGroups:unmatched.length,totalCandidates:result.rows.length},ranking:null,
  notes:['Ranges are extrema of declared or sampled full-lineup estimates, not confidence intervals.','Compare only identical opponent role assignments and identical own/opponent readiness categories.','Differences may reflect multiple future picks; single-card substitutions are separately identified.','No causal effect, exhaustive response robustness, total power or strategic ranking is established.']};
}
