import {draftState} from './draft.mjs';
import {ROLES} from './tiers.mjs';
import {swapOptions} from './swap-options.mjs';

const ALL=31;
const bit=r=>1<<ROLES.indexOf(r);
function matchable(masks){
 let states=new Set([0]);
 for(const m of masks){
  const next=new Set();
  for(const held of states)for(let b=1;b<=16;b*=2)if((m&b)&&!(held&b))next.add(held|b);
  states=next;
  if(!states.size)return false;
 }
 return states.size>0;
}
function extendable(locked,groups,counts,own){
 if(!matchable(locked))return false;
 let states=new Set([0]);
 for(const m of locked){
  const next=new Set();
  for(const held of states)for(let b=1;b<=16;b*=2)if((m&b)&&!(held&b))next.add(held|b);
  states=next;
 }
 for(let i=0;i<groups.length;i++){
  const g=groups[i];
  if(!g.mask||!g[own])continue;
  for(let j=0;j<Math.min(counts[i],5);j++){
   const next=new Set(states);
   for(const held of states)for(let b=1;b<=16;b*=2)if((g.mask&b)&&!(held&b))next.add(held|b);
   states=next;
   if(states.has(ALL))return true;
  }
 }
 return states.has(ALL);
}

export function guardDraft({catalog,catalogComplete=false,format='normal',history=[],actions=[],firstSide='B',own='B',roster={},readiness=[],allowed={},nodeBudget=25000,compare=false,readinessMode='confirmed'}){
 if(!['confirmed','possible'].includes(readinessMode)||!['B','R'].includes(own)||!Array.isArray(catalog)||catalog.length>250||new Set(catalog).size!==catalog.length||catalog.some(c=>typeof c!=='string'||!c.trim())||!Number.isSafeInteger(nodeBudget)||nodeBudget<1||nodeBudget>200000)throw Error('탐색 입력 오류');
 if(!catalogComplete)return {status:'unknown',reason:'전체 합법 챔피언 목록 필요',nodes:0,candidates:[]};
 const state=draftState({format,history,actions,firstSide});
 if([...state.used,...state.excluded.B,...state.excluded.R].some(c=>!catalog.includes(c)))throw Error('목록에서 누락된 사용 챔피언');
 swapOptions({picks:state.picks[own],roster,readiness,allowed});
 const evidence=new Map(readiness.map(e=>[JSON.stringify([e.player.trim(),e.role,e.champion]),e.status]));
 function mask(c){
  if(allowed[c]!=null&&(!Array.isArray(allowed[c])||allowed[c].some(r=>!ROLES.includes(r))))throw Error('역할 제약 오류');
  return ROLES.reduce((m,r)=>{
   const p=roster[r];
   if(allowed[c]!=null&&!allowed[c].includes(r))return m;
   const q=typeof p==='string'&&p.trim()?evidence.get(JSON.stringify([p.trim(),r,c]))??'unknown':'unknown';
   return (readinessMode==='confirmed'?q==='ready':q!=='unavailable')?m|bit(r):m;
  },0);
 }
 const index=new Map();
 for(const c of catalog){
  if(state.used.includes(c)||format==='hard'&&(state.excluded.B.includes(c)||state.excluded.R.includes(c)))continue;
  const m=mask(c),B=format!=='soft'||!state.excluded.B.includes(c),R=format!=='soft'||!state.excluded.R.includes(c);
  const key=[m,B,R].join('|');
  if(!index.has(key))index.set(key,{mask:m,B,R,cards:[]});
  index.get(key).cards.push(c);
 }
 const groups=[...index.values()],counts=groups.map(g=>g.cards.length);
 const initial=state.picks[own].map(mask).sort((a,b)=>a-b);
 const cache=new Map();let nodes=0,limited=false;
 // 1 = guaranteed confirmed completion, -1 = opponent can deny it,
 // 0 = unresolved (budget or impossible action sequence).
 function solve(step,counts,held){
  if(held.length===5)return matchable(held)?1:-1;
  if(!extendable(held,groups,counts,own))return -1;
  if(step>=state.order.length)return -1;
  const key=step+'|'+held.join(',')+'|'+counts.join(',');
  if(cache.has(key))return cache.get(key);
  if(nodes>=nodeBudget){limited=true;return 0;}
  nodes++;
  const action=state.order[step],isOwn=action.side===own;
  let unknown=false,found=false;
  for(let i=0;i<groups.length;i++){
   const g=groups[i];
   if(!counts[i]||action.kind==='pick'&&!g[action.side])continue;
   found=true;
   if(isOwn&&action.kind==='pick'&&!g.mask)continue; // cannot produce confirmed roster
   const next=[...counts];next[i]--;
   const h=isOwn&&action.kind==='pick'?[...held,g.mask].sort((a,b)=>a-b):held;
   const v=solve(step+1,next,h);
   if(isOwn&&v===1||!isOwn&&v===-1){cache.set(key,v);return v;}
   if(v===0)unknown=true;
  }
  const v=!found||unknown?0:isOwn?-1:1;
  if(v!==0)cache.set(key,v);
  return v;
 }
 const value=solve(actions.length,counts,initial);
 const candidates=[],branches=[];
 if(compare&&state.next){
  const action=state.next;
  // Compare all legal first actions, sharing the same transposition cache and budget.
  for(let i=0;i<groups.length;i++){
   const g=groups[i];if(!counts[i]||action.kind==='pick'&&!g[action.side])continue;
   const next=[...counts];next[i]--;
   const held=action.side===own&&action.kind==='pick'?[...initial,g.mask].sort((a,b)=>a-b):initial;
   const v=action.side===own&&action.kind==='pick'&&!g.mask?-1:solve(actions.length+1,next,held);
   const rows=g.cards.map(champion=>({champion,status:v===1?'guaranteed':v===-1?'deniable':'unknown',...(readinessMode==='confirmed'?{confirmedRoles:ROLES.filter(r=>g.mask&bit(r))}:{assumedRoles:ROLES.filter(r=>g.mask&bit(r))}),exampleReply:null}));
   candidates.push(...rows);branches.push({i,next,held,v,rows});
  }
  // Only show a concrete next action when it witnesses an existential
  // result. Finish all root classifications first; witness extraction
  // cannot consume the budget before another root is evaluated.
  const replyStep=actions.length+1,reply=state.order[replyStep];
  if(reply)for(const branch of branches){
   const {i,next,held,v,rows}=branch,isOwn=reply.side===own;
   if(!v||held.length===5||isOwn&&v!==1||!isOwn&&v!==-1)continue;
   for(let j=0;j<groups.length;j++){
    const g=groups[j];
    if(!next[j]||reply.kind==='pick'&&!g[reply.side]||isOwn&&reply.kind==='pick'&&!g.mask)continue;
    const remain=[...next];remain[j]--;
    const h=isOwn&&reply.kind==='pick'?[...held,g.mask].sort((a,b)=>a-b):held;
    if(solve(replyStep+1,remain,h)!==v)continue;
    for(const row of rows){
     const champion=g.cards.find(c=>c!==row.champion);
     if(champion)row.exampleReply={champion,side:reply.side,kind:reply.kind,status:row.status};
    }
    break;
   }
  }
 }
 candidates.sort((a,b)=>a.champion.localeCompare(b.champion));
 const status=value===1?'guaranteed':value===-1?'deniable':'unknown';
 return {status,nodes,limited,readinessMode,groups:groups.length,candidates,actor:state.next?.side??null,kind:state.next?.kind??null,comparisonComplete:compare&&candidates.every(c=>c.status!=='unknown'),reason:status==='deniable'?'확인된 숙련도만으로는 상대의 모든 합법 대응에 대해 완성을 보장할 수 없음':status==='guaranteed'?'모든 합법 상대 대응에 확인된 구성으로 대응 가능':'탐색 미확정',
  assumptions:'Opponent may choose any legal card even if bad for their own composition. '+(readinessMode==='confirmed'?'Only confirmed own readiness counts. ':'Optimistic scenario treats every non-excluded role as executable; not actual readiness. ')+'Own role reassignment may occur at any later pick. Exact grouped search within node budget; not strategic superiority or predicted opponent action.'};
}

export function readinessGuard(input){
 const confirmed=guardDraft({...input,readinessMode:'confirmed'});
 const possible=guardDraft({...input,readinessMode:'possible'});
 const classify=(a,b)=>{
  if(a==='guaranteed'&&b==='deniable')throw Error('숙련도 제약 단조성 위반');
  if(a==='guaranteed')return 'confirmed';
  if(b==='deniable')return 'blocked_even_optimistic';
  if(a==='deniable'&&b==='guaranteed')return 'conditional';
  return 'unknown';
 };
 const map=new Map(possible.candidates.map(c=>[c.champion,c]));
 return {confirmed,possible,status:classify(confirmed.status,possible.status),
  candidates:confirmed.candidates.map(c=>({champion:c.champion,confirmed:c.status,possible:map.get(c.champion)?.status??'unknown',
   status:classify(c.status,map.get(c.champion)?.status??'unknown')}))};
}
