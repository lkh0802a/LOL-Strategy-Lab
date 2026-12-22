import {draftState} from './draft.mjs';
import {ROLES} from './tiers.mjs';
const text=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const unique=a=>new Set(a).size===a.length;
const sides=['B','R'];
const formatOK=x=>['normal','soft','hard'].includes(x);
function checkSides(teams,mapping){
 if(!obj(mapping)||!teams.every(t=>sides.some(s=>mapping[s]===t))||mapping.B===mapping.R)throw Error('진영별 팀 지정 오류');
}
function checkCards(a){return Array.isArray(a)&&a.length===5&&a.every(text)&&unique(a);}
export function seriesState({teams,bestOf=3,format='hard',games=[],currentSides}){
 if(!Array.isArray(teams)||teams.length!==2||!teams.every(text)||!unique(teams)||![1,3,5].includes(bestOf)||!formatOK(format)||!Array.isArray(games)||games.length>bestOf)throw Error('시리즈 설정 오류');
 checkSides(teams,currentSides);
 const wins=new Map(teams.map(t=>[t,0])),used=new Map(teams.map(t=>[t,new Set()])),target=(bestOf+1)/2;
 const history=[];
 for(const g of games){
  if([...wins.values()].some(n=>n===target))throw Error('종료된 시리즈 이후 경기 기록');
  if(!obj(g)||!teams.includes(g.winner))throw Error('승리 팀 ID 필요');
  checkSides(teams,g.sides);
  if(!obj(g.picks)||!sides.every(s=>checkCards(g.picks[s]))||!unique([...g.picks.B,...g.picks.R]))throw Error('세트별 중복 없는 10픽 필요');
  const all=new Set([...used.values()].flatMap(x=>[...x]));
  for(const s of sides)for(const c of g.picks[s]){
   if((format==='hard'&&all.has(c))||(format==='soft'&&used.get(g.sides[s]).has(c)))throw Error('피어리스 사용 기록 위반: '+c);
  }
  for(const s of sides)for(const c of g.picks[s])used.get(g.sides[s]).add(c);
  wins.set(g.winner,wins.get(g.winner)+1);
  history.push(Object.fromEntries(sides.map(s=>[s,[...g.picks[g.sides.B===currentSides[s]?'B':'R']]])));
 }
 const finished=[...wins.values()].some(n=>n===target);
 function bounds(score){
  const needs=teams.map(t=>target-score.get(t));
  return needs.some(n=>n===0)?{min:0,max:0}:{min:Math.min(...needs),max:needs[0]+needs[1]-1};
 }
 return {teams,bestOf,format,currentSides,history,score:Object.fromEntries(wins),used:Object.fromEntries(teams.map(t=>[t,[...used.get(t)]])),
  finished,nextGame:finished?null:games.length+1,remaining:bounds(wins),
  ifCurrentWinner:finished?[]:teams.map(t=>{const next=new Map(wins);next.set(t,next.get(t)+1);return {winner:t,score:Object.fromEntries(next),remaining:bounds(next)};})};
}
function roles(v){
 if(v===null||v===undefined)return null;
 if(!Array.isArray(v)||!unique(v)||v.some(r=>!ROLES.includes(r)))throw Error('포지션 목록 오류');
 return v;
}
function cardsIndex(catalog,teams){
 if(!Array.isArray(catalog)||catalog.length>250||catalog.some(c=>!obj(c)||!text(c.id))||!unique(catalog.map(c=>c.id)))throw Error('챔피언 목록 오류');
 return catalog.map(c=>{
  if(c.mechanisms!=null&&(!Array.isArray(c.mechanisms)||!unique(c.mechanisms)||!c.mechanisms.every(text)))throw Error('메커니즘 증거 목록 오류');
  return {id:c.id,roles:roles(c.roles),mechanisms:c.mechanisms??null,byTeam:new Map(teams.map(t=>[t,roles(c.byTeam?.[t])]))};
 });
}
function eligible(c,t,r,optimistic){
 const known=[c.roles,c.byTeam.get(t)].filter(x=>x!==null);
 return known.length?known.every(x=>x.includes(r)):optimistic;
}
function available(c,t,used,teams,format){
 return format==='normal'||(format==='soft'?!used[t].has(c):teams.every(x=>!used[x].has(c)));
}
// Max flow with integer capacities. Source -> champion -> team-champion ->
// team-role -> sink. A champion is assigned once globally (hard), or once
// per team and at most k times globally (soft, k games). The resulting
// bipartite multigraph of champions and team-role vertices has max degree k,
// so it admits k matchings (one lineup per game) by bipartite edge coloring.
function feasible({cards,teams,used,format,k,optimistic,complete}){
 if(k===0)return true;
 const games=format==='normal'?1:k;
 const pool=[...cards];
 if(optimistic&&!complete)for(let i=0;i<10*games;i++)pool.push({id:Symbol(i),roles:null,byTeam:new Map(teams.map(t=>[t,null]))});
 const graph=[];
 function node(){graph.push([]);return graph.length-1;}
 function edge(a,b,cap){const x={to:b,cap,rev:graph[b].length},y={to:a,cap:0,rev:graph[a].length};graph[a].push(x);graph[b].push(y);}
 const source=node(),sink=node();
 const slots=new Map(teams.map(t=>[t,new Map(ROLES.map(r=>{const n=node();edge(n,sink,games);return [r,n];}))]));
 for(const c of pool){
  const n=node();edge(source,n,format==='soft'?games:1);
  for(const t of teams){
   if(!available(c.id,t,used,teams,format))continue;
   const supported=ROLES.filter(r=>eligible(c,t,r,optimistic));
   if(!supported.length)continue;
   const tc=node();edge(n,tc,1);
   for(const r of supported)edge(tc,slots.get(t).get(r),1);
  }
 }
 let flow=0,need=10*games;
 while(flow<need){
  const prev=Array(graph.length).fill(null),queue=[source];prev[source]=[-1,-1];
  for(let i=0;i<queue.length&&prev[sink]===null;i++){
   const a=queue[i];
   for(const [j,e] of graph[a].entries())if(e.cap>0&&prev[e.to]===null){prev[e.to]=[a,j];queue.push(e.to);}
  }
  if(prev[sink]===null)break;
  let b=sink;
  while(b!==source){const [a,j]=prev[b],e=graph[a][j];e.cap--;graph[b][e.rev].cap++;b=a;}
  flow++;
 }
 return flow===need;
}
export function analyzeSeries({series,catalog=[],catalogComplete=false,actions=[],packages=[],candidates=[],firstSide='B'}){
 const state=seriesState(series),{teams,format,currentSides}=state;
 if(typeof catalogComplete!=='boolean'||!Array.isArray(actions)||!Array.isArray(candidates)||candidates.length>12||!candidates.every(text)||!unique(candidates))throw Error('시리즈 분석 입력 오류');
 if(state.finished&&actions.length)throw Error('종료된 시리즈에 신규 픽밴 불가');
 const cards=cardsIndex(catalog,teams),ids=new Set(cards.map(c=>c.id));
 if(!Array.isArray(packages)||packages.length>30||packages.some(p=>!obj(p)||!text(p.id)||!teams.includes(p.team)||!Array.isArray(p.cards)||!p.cards.length||p.cards.length>5||!unique(p.cards)||p.cards.some(c=>!text(c)||!ids.has(c)))||!unique(packages.map(p=>p.id)))throw Error('카드 묶음 입력 오류');
 if(catalogComplete&&[...Object.values(state.used).flat(),...actions].some(c=>!ids.has(c)))throw Error('완전 목록에 사용 카드 누락');
 const base=Object.fromEntries(teams.map(t=>[t,new Set(state.used[t])]));
 function evaluate(used,horizon){
  const perTeam=Object.fromEntries(teams.map(t=>{
   const pool=cards.filter(c=>available(c.id,t,used,teams,format));
   return [t,{mechanismEvidenceCount:pool.filter(c=>c.mechanisms!==null).length,mechanismCandidates:Object.fromEntries([...new Set(cards.flatMap(c=>c.mechanisms??[]))].sort().map(m=>[m,pool.filter(c=>c.mechanisms?.includes(m)).map(c=>c.id)])),availableKnown:pool.length,removed:cards.filter(c=>!available(c.id,t,used,teams,format)).map(c=>c.id),
    roles:Object.fromEntries(ROLES.map(r=>[r,{known:pool.filter(c=>eligible(c,t,r,false)).length,possible:catalogComplete?pool.filter(c=>eligible(c,t,r,true)).length:null}]))}];
  }));
  const depth=Array.from({length:horizon},(_,i)=>{
   const k=i+1,confirmed=feasible({cards,teams,used,format,k,optimistic:false,complete:catalogComplete});
   const possible=confirmed||feasible({cards,teams,used,format,k,optimistic:true,complete:catalogComplete});
   return {games:k,status:confirmed?'confirmed':possible?'unknown':'blocked'};
  });
  return {perTeam,depth,packages:packages.map(p=>({id:p.id,team:p.team,remaining:p.cards.filter(c=>available(c,p.team,used,teams,format)),
    unavailable:p.cards.filter(c=>!available(c,p.team,used,teams,format))}))};
 }
 const initial=evaluate(base,state.remaining.max);
 if(state.finished)return {state,initial,current:null,candidates:[],seriesWinProbability:null};
 const current=draftState({format,history:state.history,firstSide,actions});
 const maxAfter=Math.max(...state.ifCurrentWinner.map(x=>x.remaining.max));
 function after(d){
  const used=Object.fromEntries(teams.map(t=>[t,new Set(base[t])]));
  for(const s of sides)for(const c of d.picks[s])used[currentSides[s]].add(c);
  return {...evaluate(used,maxAfter),completeCurrent:!d.next,assumption:'현재까지 확정된 픽만 소모. 미선택 픽과 향후 밴은 반영하지 않음.'};
 }
 const preview=after(current);
 const comparisons=candidates.map(id=>{
  if(!ids.has(id)||!current.allowed(id))throw Error('현재 선택 불가: '+id);
  const next=after(draftState({format,history:state.history,firstSide,actions:[...actions,id]}));
  return {id,kind:current.next.kind,side:current.next.side,
   newlyRemoved:Object.fromEntries(teams.map(t=>[t,next.perTeam[t].removed.filter(c=>!preview.perTeam[t].removed.includes(c))])),
   lostPackages:next.packages.filter(p=>p.unavailable.length&&preview.packages.find(q=>q.id===p.id).unavailable.length===0).map(p=>p.id),
   depth:next.depth,preview:next};
 });
 return {state,initial,current:preview,candidates:comparisons,seriesWinProbability:null,
  notes:['공동 포지션 배치는 선언된 역할 제약 및 피어리스 규칙하에서 향후 밴 없이 가능한지 검사합니다.',
   '현재 미완성 세트의 나머지 픽은 아직 차감하지 않아 향후 가용성의 상한 시나리오입니다.',
   '현재 밴은 다음 세트로 이월되지 않습니다. 카드 묶음은 가용성만 확인하며 실제 조합 가치가 아닙니다.']};
}
