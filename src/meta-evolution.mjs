import {draftState,validateMatch} from './draft.mjs';
const pair=(a,b)=>JSON.stringify([a,b].sort());
const dayOf=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(x)?x.slice(0,10):null;
function validDay(x){return dayOf(x)===x&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;}
const shift=(x,n)=>new Date(Date.parse(x+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const newCounts=()=>({games:0,pick:new Map(),ban:new Map(),pair:new Map(),wins:new Map(),decided:new Map(),teams:new Map()});
function add(m,k){m.set(k,(m.get(k)??0)+1);}
function collect(counts,m,s){
 counts.games++;
 for(const t of ['B','R']){
  const list=s.picks[t];
  for(const c of list){
   add(counts.pick,c);
   if(m.winner!=null){add(counts.decided,c);if(m.winner===t)add(counts.wins,c);}
   if(!counts.teams.has(c))counts.teams.set(c,new Set());
   counts.teams.get(c).add(t==='B'?m.blue:m.red);
  }
  for(const c of s.bans[t])add(counts.ban,c);
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)add(counts.pair,pair(list[i],list[j]));
 }
}
const rate=(n,d)=>d?n/d:null;
function item(a,b,kind,k){
 const early=a[kind].get(k)??0,recent=b[kind].get(k)??0;
 const e=rate(early,a.games),r=rate(recent,b.games);
 return {early,recent,earlyRate:e,recentRate:r,change:e===null||r===null?null:r-e,
  state:!a.games||!b.games?'insufficient':recent===0&&early===0?'unobserved':early===0&&recent>0?'newly_observed':recent===0?'no_recent_observation':'observed'};
}
// Equal-length, disjoint calendar windows. Only records available by asOf are used.
// Compare selection, never infer effectiveness or discovery from popularity.
export function compareMeta({matches,league='',patch,asOf,days=7,catalog=[]}={}){
 if(!Array.isArray(matches)||typeof patch!=='string'||!patch.trim()||!validDay(asOf)||!Number.isInteger(days)||days<1||days>60||!Array.isArray(catalog)||new Set(catalog).size!==catalog.length)throw Error('패치·기준일·비교 기간 오류');
 const split=shift(asOf,1-days),start=shift(split,-days),early=newCounts(),recent=newCounts();
 const seen=new Set();let first=null,last=null,availableLast=null;
 for(const m of matches){
  if(league&&m.league!==league)continue;
  const d=dayOf(m.date);if(!d||!validDay(d)||d>asOf)continue;
  availableLast=availableLast===null||d>availableLast?d:availableLast;
  if(m.patch!==patch||d<start)continue;
  if(seen.has(m.id))throw Error('경기 ID 중복');seen.add(m.id);
  validateMatch(m);const s=draftState(m);
  first=first===null||d<first?d:first;last=last===null||d>last?d:last;
  collect(d<split?early:recent,m,s);
 }
 const names=[...new Set([...catalog,...early.pick.keys(),...recent.pick.keys(),...early.ban.keys(),...recent.ban.keys()])];
 const rows=names.map(name=>{
  const picks=item(early,recent,'pick',name),bans=item(early,recent,'ban',name);
  const summary=x=>({picks:x.pick.get(name)??0,bans:x.ban.get(name)??0,decided:x.decided.get(name)??0,wins:x.wins.get(name)??0,teams:x.teams.get(name)?.size??0});
  const a=summary(early),b=summary(recent);
  return {name,picks,bans,presenceChange:early.games&&recent.games?(b.picks+b.bans)/recent.games-(a.picks+a.bans)/early.games:null,early:a,recent:b};
 });
 const pairs=[...new Set([...early.pair.keys(),...recent.pair.keys()])].map(k=>({members:JSON.parse(k),...item(early,recent,'pair',k)}));
 return {league,patch,asOf,days,first,last,availableLast,early:{from:start,to:shift(split,-1),games:early.games},recent:{from:split,to:asOf,games:recent.games},
  status:!early.games||!recent.games?'insufficient':'descriptive_only',rows,pairs,
  interpretation:'same_patch_selection_change_not_strength_or_discovery'};
}
