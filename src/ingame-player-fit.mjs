import {reviewTeamAllocation} from './ingame-allocation.mjs';
import {swapOptions} from './swap-options.mjs';
import {ROLES} from './tiers.mjs';

export const EXECUTION_DIMENSIONS=Object.freeze(['mechanics','judgment','macro','coordination','adaptation']);
const levels=['low','medium','high'];
const states=['ready','conditional','unknown','unavailable'];
const str=x=>typeof x==='string'&&x.trim().length>0&&x===x.trim();
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const key=(...x)=>JSON.stringify(x);
const groupKey=a=>key(...a.slice().sort());
const known=(s,x)=>str(x.source)&&int(x.knownAt)&&x.knownAt<=s.asOf;
const validValues=x=>obj(x)&&Object.keys(x).every(k=>EXECUTION_DIMENSIONS.includes(k))&&Object.values(x).every(v=>v===null||levels.includes(v));

/** Offline execution fit. No conversion from rank, win rate or champion usage. */
export function reviewPlayerFit({state,situations,plans,capacities=[],travel=[],initialLocations=[],roster,readiness=[],abilities=[],coordination=[],requirements=[]}){
 if(!int(state?.asOf)||!str(state.version)||!['B','R'].includes(state.side)||!obj(roster)||
    Object.keys(roster).some(r=>!ROLES.includes(r))||Object.values(roster).some(p=>!str(p))||
    !unique(Object.values(roster))||![readiness,abilities,coordination,requirements].every(Array.isArray))throw Error('invalid player fit input');
 const differences=state.growth?.current?.roleDifferences;
 if(!Array.isArray(differences)||differences.length!==5||!unique(differences.map(r=>r.role))||differences.some(r=>!ROLES.includes(r.role)))throw Error('five role identities required');
 const current=Object.fromEntries(differences.map(r=>[r.role,state.side==='B'?r.blue:r.red]));
 const actors=new Map(Object.entries(current).map(([role,champion])=>[champion,{role,player:roster[role]??null,champion}]));
 if(actors.size!==5||[...actors.keys()].some(c=>!str(c)))throw Error('invalid lineup');
 const applicable=new Map(),stale=[];
 for(const e of readiness){
  if(!str(e.player)||!ROLES.includes(e.role)||!str(e.champion)||!states.includes(e.status)||!str(e.version)||!known(state,e))throw Error('invalid readiness evidence');
  const k=key(e.player,e.role,e.champion,e.version);
  if(applicable.has(k))throw Error('duplicate readiness evidence');
  applicable.set(k,e);
  if(e.version!==state.version)stale.push({type:'readiness',player:e.player,champion:e.champion,version:e.version});
 }
 const swap=swapOptions({picks:Object.values(current),roster,current,readiness:[...applicable.values()].filter(e=>e.version===state.version)});
 const fixed=['ready','conditional','excluded'].flatMap(c=>swap[c].map(r=>({...r,category:c}))).find(r=>r.isCurrent);
 if(!fixed)throw Error('current lineup not found');
 const readinessByActor=new Map(fixed.checks.map(c=>[c.champion,c.status]));
 const individual=new Map(),teams=new Map();
 for(const e of abilities){
  if(!str(e.player)||!str(e.champion)||!ROLES.includes(e.role)||!str(e.context)||!str(e.version)||!known(state,e)||!validValues(e.values))throw Error('invalid ability evidence');
  const k=key(e.player,e.role,e.champion,e.context,e.version);
  if(individual.has(k))throw Error('duplicate ability evidence');
  individual.set(k,e);
  if(e.version!==state.version)stale.push({type:'ability',player:e.player,champion:e.champion,version:e.version});
 }
 for(const e of coordination){
  if(!Array.isArray(e.players)||e.players.length<2||e.players.length>5||!unique(e.players)||e.players.some(p=>!str(p))||
     !str(e.context)||!str(e.version)||!known(state,e)||!(e.level===null||levels.includes(e.level)))throw Error('invalid team evidence');
  const k=key(groupKey(e.players),e.context,e.version);
  if(teams.has(k))throw Error('duplicate team evidence');
  teams.set(k,e);
  if(e.version!==state.version)stale.push({type:'coordination',players:e.players,version:e.version});
 }
 const allocation=reviewTeamAllocation({state,situations,plans,capacities,travel,initialLocations});
 const taskIndex=new Map(allocation.plans.flatMap(p=>p.tasks.map(t=>[key(p.id,t.id),t])));
 const reqs=new Map();
 for(const r of requirements){
  const k=key(r.planId,r.taskId),t=taskIndex.get(k);
  if(!t||reqs.has(k)||!str(r.context)||!known(state,r)||!['complete','partial'].includes(r.coverage)||
     !Array.isArray(r.individual)||!unique(r.individual.map(d=>d?.actor))||r.individual.some(d=>!t.actors.includes(d.actor)||!validValues(d.minimum))||
     !(r.teamMinimum===null||levels.includes(r.teamMinimum))||
     (r.teamMinimum!==null&&t.actors.length<2))throw Error('invalid task requirements');
  reqs.set(k,r);
 }
 const results=allocation.plans.map(p=>{
  const tasks=p.tasks.map(t=>{
   const r=reqs.get(key(p.id,t.id)),issues=[],checks=[];
   for(const a of t.actors){
    const identity=actors.get(a),ready=readinessByActor.get(a)??'unknown';
    // Waiting is still an assignment; do not demand combat proficiency unless declared.
    if(t.kind!=='wait'&&ready!=='ready')issues.push({kind:'champion_readiness',actor:a,status:ready==='unavailable'?'blocked':'unresolved',readiness:ready});
    const demand=r?.individual.find(d=>d.actor===a);
    if(!demand)issues.push({kind:'missing_individual_requirement',actor:a,status:'unresolved'});
    const profile=identity.player&&r?individual.get(key(identity.player,identity.role,a,r.context,state.version)):null;
    for(const [dimension,minimum] of Object.entries(demand?.minimum??{})){
     const observed=profile?.values[dimension]??null;
     const status=minimum===null||observed===null?'unresolved':levels.indexOf(observed)<levels.indexOf(minimum)?'gap':'met';
     checks.push({actor:a,player:identity.player,role:identity.role,dimension,minimum,observed,status,source:profile?.source??null});
     if(status!=='met')issues.push({kind:'individual_'+status,actor:a,dimension,status:status==='gap'?'mismatch':'unresolved'});
    }
   }
   let teamCheck=null;
   if(t.actors.length>1){
    const players=t.actors.map(a=>actors.get(a).player);
    const profile=players.every(Boolean)&&r?teams.get(key(groupKey(players),r.context,state.version)):null;
    const minimum=r?.teamMinimum??null,observed=profile?.level??null;
    const status=minimum===null||observed===null?'unresolved':levels.indexOf(observed)<levels.indexOf(minimum)?'gap':'met';
    teamCheck={players,minimum,observed,status,source:profile?.source??null};
    if(status!=='met')issues.push({kind:'team_'+status,status:status==='gap'?'mismatch':'unresolved'});
   }
   if(!r||r.coverage!=='complete')issues.push({kind:'incomplete_requirements',status:'unresolved'});
   return {id:t.id,actionId:t.actionId,context:r?.context??null,checks,teamCheck,issues};
  });
  const issues=tasks.flatMap(t=>t.issues);
  const fit=issues.some(i=>i.status==='blocked')?'blocked':issues.some(i=>i.status==='mismatch')?'mismatch':issues.length?'unresolved':'matched';
  const status=p.status==='blocked'||fit==='blocked'?'blocked':fit==='mismatch'?'declared_skill_gap':p.status!=='reviewable'||fit!=='matched'?'unresolved':'reviewable_with_declared_fit';
  return {id:p.id,status,fit,allocationStatus:p.status,tasks,allocation:p};
 });
 return {status:'declared_player_fit_review',version:state.version,lineup:fixed.checks,plans:results,staleEvidence:stale,winProbability:null,notes:[
 'Readiness matches the actual player, champion, role and patch via swapOptions. No automatic role reassignment.',
 'Ordinal requirements and capabilities are analyst declarations, not calibrated ability scores. A gap is not proof of impossibility.',
 'Team evidence must match the exact player group, context and patch; individual ratings do not establish coordination.',
 'Unknown or stale evidence cannot establish fit. Tactical suitability and success remain unverified.'
 ]};
}
