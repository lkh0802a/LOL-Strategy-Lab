import {assessPaths} from './strategy.mjs';
// State observations and reviewed threshold conditions; never a gold-to-power conversion.
const ROLES=['top','jng','mid','bot','sup'];
const FIELDS=['level','experience','earnedGold','unspentGold'];
const SKILLS=['Q','W','E','R'];
const own=(o,k)=>Object.hasOwn(o,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const num=x=>typeof x==='number'&&Number.isFinite(x);
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const ver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const value=(p,k)=>p[k]??null;
const cmp=(a,b)=>a===null||b===null?null:a-b;
function sum(values){if(values.some(x=>x===null))return null;const n=values.reduce((a,b)=>a+b,0);if(!Number.isSafeInteger(n))throw Error('state total overflow');return n;}
function validateSnapshot(s){
 if(!obj(s)||!ver(s.version)||!int(s.at)||!obj(s.teams))throw Error('invalid snapshot');
 const all=new Set(),sides={};
 for(const side of ['B','R']){
  const team=s.teams[side];
  if(!obj(team)||!Array.isArray(team.players)||team.players.length!==5)throw Error('five players per side required');
  if(!(team.totalGold===null||team.totalGold===undefined||int(team.totalGold)))throw Error('invalid team gold');
  const roles=new Map();
  for(const p of team.players){
   if(!obj(p)||!id(p.champion)||all.has(p.champion)||!ROLES.includes(p.role)||roles.has(p.role))throw Error('invalid or duplicate player');
   all.add(p.champion);roles.set(p.role,p);
   for(const k of FIELDS)if(value(p,k)!==null&&(!int(p[k])||(k==='level'&&(p[k]<1||p[k]>18))))throw Error('invalid '+k);
   if(value(p,'earnedGold')!==null&&value(p,'unspentGold')!==null&&p.unspentGold>p.earnedGold)throw Error('unspent gold exceeds earned gold');
   if(value(p,'items')!==null&&(!obj(p.items)||Object.entries(p.items).some(([k,v])=>!id(k)||!int(v)||v===0)))throw Error('invalid item inventory');
   if(value(p,'skills')!==null&&(!obj(p.skills)||Object.entries(p.skills).some(([k,v])=>!SKILLS.includes(k)||!obj(v)||!(v.rank===null||v.rank===undefined||int(v.rank)&&v.rank<=18)||!(v.ready===null||v.ready===undefined||typeof v.ready==='boolean')||(v.rank===0&&v.ready===true))))throw Error('invalid skills');
  }
  sides[side]={players:ROLES.map(r=>roles.get(r)),totalGold:team.totalGold??null};
 }
 return {version:s.version,at:s.at,teams:sides};
}
function validateRule(r){
 if(!obj(r)||!id(r.champion)||!ver(r.version)||!text(r.condition)||!['reference_only','patch_reviewed'].includes(r.scope)||
  !Array.isArray(r.sources)||!r.sources.length||r.sources.some(x=>!text(x)||!x.startsWith('https://'))||!text(r.explanation))throw Error('invalid growth rule');
 if(!r.condition.startsWith(r.champion+'.'))throw Error('condition must be champion scoped');
 if(r.scope==='patch_reviewed'&&(!text(r.reviewedBy)||!text(r.reviewedAt)))throw Error('patch review required');
 if(!Array.isArray(r.requires)||!r.requires.length)throw Error('missing threshold predicates');
 for(const q of r.requires){
  if(!obj(q)||!['minimum','item','skill_rank','skill_ready','relative_minimum'].includes(q.kind))throw Error('invalid predicate');
  if(q.kind==='minimum'&&(!FIELDS.includes(q.field)||!int(q.amount)))throw Error('invalid threshold');
  if(q.kind==='item'&&(!id(q.item)||!int(q.amount)||!q.amount))throw Error('invalid item requirement');
  if(q.kind==='skill_rank'&&(!SKILLS.includes(q.skill)||!int(q.amount)||q.amount>18))throw Error('invalid rank requirement');
  if(q.kind==='skill_ready'&&!SKILLS.includes(q.skill))throw Error('invalid readiness requirement');
  if(q.kind==='relative_minimum'&&(!FIELDS.includes(q.field)||!Number.isSafeInteger(q.amount)))throw Error('invalid relative threshold');
 }
 return r;
}
function predicate(p,enemy,q){
 let observed=null,needed=q.amount??true;
 if(q.kind==='minimum')observed=value(p,q.field);
 if(q.kind==='relative_minimum')observed=cmp(value(p,q.field),value(enemy,q.field));
 if(q.kind==='item')observed=value(p,'items')===null?null:(p.items[q.item]??0);
 if(q.kind==='skill_rank')observed=p.skills?.[q.skill]?.rank??null;
 if(q.kind==='skill_ready')observed=p.skills?.[q.skill]?.ready??null;
 return {...q,observed,met:observed===null?null:q.kind==='skill_ready'?observed===true:observed>=needed};
}
function stateFor(s,rules){
 const conditions=Object.create(null),milestones=[];
 const activeRules=rules.filter(r=>r.version===s.version);
 for(const side of ['B','R']){
  const other=side==='B'?'R':'B';
  for(const [i,p] of s.teams[side].players.entries()){
   for(const r of activeRules.filter(r=>r.champion===p.champion)){
    const results=r.requires.map(q=>predicate(p,s.teams[other].players[i],q));
    const met=r.scope!=='patch_reviewed'?null:results.some(x=>x.met===false)?false:results.some(x=>x.met===null)?null:true;
    conditions[r.condition]=met;
    milestones.push({side,role:p.role,champion:p.champion,condition:r.condition,met,
      status:r.scope!=='patch_reviewed'?'unverified':met===null?'unknown':met?'met':'not_met',predicates:results,sources:r.sources});
   }
  }
 }
 const totals={};
 for(const side of ['B','R']){
  const t=s.teams[side],p=t.players;
  totals[side]={teamGold:t.totalGold,playerEarnedGold:sum(p.map(x=>value(x,'earnedGold'))),experience:sum(p.map(x=>value(x,'experience'))),unspentGold:sum(p.map(x=>value(x,'unspentGold')))};
 }
 const differences=Object.fromEntries(Object.keys(totals.B).map(k=>[k,cmp(totals.B[k],totals.R[k])]));
 const roleDifferences=ROLES.map((role,i)=>({role,blue:s.teams.B.players[i].champion,red:s.teams.R.players[i].champion,...Object.fromEntries(FIELDS.map(k=>[k,cmp(value(s.teams.B.players[i],k),value(s.teams.R.players[i],k))]))}));
 return {at:s.at,totals,differences,roleDifferences,conditions,milestones};
}
export function analyzeGrowth({previous=null,current,rules=[],profiles=[],paths={B:[],R:[]},scenario={B:{},R:{}}}){
 const now=validateSnapshot(current),before=previous===null?null:validateSnapshot(previous);
 if(before&&(before.version!==now.version||before.at>=now.at||['B','R'].some(s=>before.teams[s].players.some((p,i)=>p.champion!==now.teams[s].players[i].champion))))throw Error('snapshots must be same lineup/version and increasing time');
 if(!Array.isArray(rules))throw Error('invalid growth rules');
 const checked=rules.map(validateRule),seen=new Set();
 for(const r of checked){const key=r.version+'|'+r.condition;if(seen.has(key))throw Error('duplicate growth condition');seen.add(key);}
 const currentState=stateFor(now,checked),previousState=before&&stateFor(before,checked);
 function evaluate(s,state){
  const output={};
  for(const side of ['B','R']){
   const input=scenario[side]??{};
   if(!obj(input)||Object.values(input).some(v=>v!==true&&v!==false&&v!==null))throw Error('invalid scenario conditions');
   // Derived facts cannot be overridden by manually asserted scenario conditions.
   for(const k of Object.keys(input))if(checked.some(r=>r.condition===k))throw Error('scenario cannot override a registered growth condition');
   const derived=Object.fromEntries(checked.map(r=>[r.condition,own(state.conditions,r.condition)?state.conditions[r.condition]:null]));
   output[side]=assessPaths({version:s.version,lineup:s.teams[side].players.map(p=>p.champion),profiles,paths:paths[side]??[],conditions:{...input,...derived}}).paths;
  }
  return output;
 }
 const currentPaths=evaluate(now,currentState);
 // Previous transient conditions cannot be copied backward from current scenario.
 const changes=previousState?{
  differences:Object.fromEntries(Object.keys(currentState.differences).map(k=>[k,cmp(currentState.differences[k],previousState.differences[k])])),
  milestones:currentState.milestones.map(m=>({condition:m.condition,side:m.side,before:previousState.conditions[m.condition]??null,after:m.met})).filter(x=>x.before!==x.after)
 }:null;
 return {version:now.version,current:currentState,previous:previousState,changes,paths:currentPaths,
  growthAdvantage:'미평가',winProbability:null,
  note:'자원 격차와 검토된 기능 조건의 변화를 구분한다. 상대적 전력 등급과 실제 승률은 추정하지 않는다.'};
}
