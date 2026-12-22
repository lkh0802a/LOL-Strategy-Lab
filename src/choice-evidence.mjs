const modes=['slot','patch','team','prefix','role_half','role_full'];
const sum=a=>a.reduce((s,x)=>s+x,0);
function normalize(p,legal){
 const a=p.map((x,i)=>legal[i]?x:0),s=sum(a);
 if(!(s>0)||!Number.isFinite(s))throw Error('선택 가능 모델 카드 없음');
 return a.map(x=>x/s);
}
function openRoles(picks,roles){
 let states=new Map([[0,1]]);
 for(const c of picks){
  const next=new Map();
  for(const [mask,w] of states)for(let r=0;r<5;r++)if(!(mask&(1<<r))){
   const k=mask|(1<<r);next.set(k,(next.get(k)??0)+w*roles[c][r]);
  }
  states=next;
 }
 const z=sum([...states.values()]);
 if(!(z>0))throw Error('역할 배치 오류');
 return Array.from({length:5},(_,r)=>sum([...states].filter(([m])=>!(m&(1<<r))).map(([,w])=>w))/z);
}
export function loadChoiceBundle(data){
 if(data?.schema!==1||data.status!=='research_only'||!Array.isArray(data.champions)||!data.champions.length||data.champions.length>250||new Set(data.champions).size!==data.champions.length||!data.champions.every(c=>typeof c==='string')||!Array.isArray(data.patches)||!Array.isArray(data.teams)||!Array.isArray(data.tiers))throw Error('선택 성향 모델 형식 오류');
 const ids=data.champions,n=ids.length,index=new Map(ids.map((c,i)=>[c,i])),snapshots=new Map();
 for(const [k,s] of Object.entries(data.snapshots??{})){
  if(!Number.isFinite(s.halfLife)||s.halfLife<=0||!Array.isArray(s.entries)||!Array.isArray(s.seen)||s.seen.some(i=>!Number.isInteger(i)||i<0||i>=n))throw Error('성향 이력 오류');
  const entries=new Map(),zero=Array(n).fill(0);
  for(const [key,values] of s.entries){
   const id=JSON.stringify(key);
   if(!Array.isArray(key)||!Array.isArray(values)||entries.has(id))throw Error('성향 이력 중복');
   const a=Array(n).fill(0),seen=new Set();
   for(const [i,v] of values){
    if(!Number.isInteger(i)||i<0||i>=n||!Number.isFinite(v)||v<=0||seen.has(i))throw Error('성향 이력 값 오류');
    a[i]=v;seen.add(i);
   }
   entries.set(id,a);
  }
  const get=k=>entries.get(JSON.stringify(k))??zero;
  const roles=ids.map((_,i)=>{const a=Array.from({length:5},(_,r)=>get(['role',r])[i]+.5),z=sum(a);return a.map(x=>x/z);});
  snapshots.set(k,{get,roles,seen:new Set(s.seen),asOf:s.asOf,parity:s.parity});
 }
 function snapshot(half){const s=snapshots.get(Number(half).toFixed(1));if(!s)throw Error('반감기 이력 누락');return s;}
 function probabilities(q,half,mode){
  const s=snapshot(half);
  if(!modes.includes(mode)||!['B','R'].includes(q.side)||!['ban','pick'].includes(q.kind)||!Number.isInteger(q.step)||q.step<0||q.step>19||!data.patches.includes(q.year+':'+q.patch)||!data.tiers.includes(q.tier)||!Array.isArray(q.legal)||!Array.isArray(q.own)||!Array.isArray(q.opp))throw Error('선택 성향 평가 조건 오류');
  const used=[...q.own,...q.opp];
  if(q.own.length>5||q.opp.length>5||q.kind==='pick'&&q.own.length>=5||new Set(used).size!==used.length||used.some(c=>!index.has(c)))throw Error('관측되지 않은 픽 또는 잘못된 배치');
  const own=q.own.map(c=>index.get(c)),opp=q.opp.map(c=>index.get(c)),set=new Set(q.legal);
  const legal=ids.map((c,i)=>s.seen.has(i)&&set.has(c)&&!used.includes(c));
  const uniform=normalize(Array(n).fill(1),legal);
  const b=(base,key,alpha)=>{const a=s.get(key),z=sum(a)+alpha;return normalize(a.map((v,i)=>(v+alpha*base[i])/z),legal);};
  let p=b(uniform,['slot',q.step],20);
  p=b(p,['map',q.step,q.side],80);if(mode==='slot')return p;
  p=b(p,['patch',q.year,q.patch,q.step],80);if(mode==='patch')return p;
  p=b(p,['tier',q.tier,q.step],80);
  p=b(p,['team',q.team??'',q.step],80);if(mode==='team')return p;
  const a=b(p,['own_last',q.step,own.at(-1)??-1],q.kind==='pick'?20:80);
  const c=b(p,['opp_last',q.step,opp.at(-1)??-1],q.kind==='pick'?20:80);
  p=a.map((v,i)=>(v+c[i])/2);if(mode==='prefix'||q.kind==='ban')return p;
  const open=openRoles(own,s.roles);
  return normalize(p.map((v,i)=>v*Math.pow(sum(s.roles[i].map((x,j)=>x*open[j])),mode==='role_half'?.5:1)),legal);
 }
 for(const kind of ['ban','pick']){
  const choice=data.selected?.[kind];if(!choice||!modes.includes(choice.mode))throw Error('선택 모델 누락');
  const s=snapshot(choice.halfLife);
  if(!Array.isArray(s.parity)||!s.parity.length)throw Error('검산 자료 누락');
  for(const q of s.parity){
   const p=probabilities(q,choice.halfLife,choice.mode),expected=q.expected?.[choice.mode];
   if(!Array.isArray(expected)||expected.length!==n||p.some((v,i)=>!Number.isFinite(expected[i])||Math.abs(v-expected[i])>1e-9))throw Error('학습·브라우저 성향 계산 불일치');
  }
 }
 return {sourceThrough:data.sourceThrough,patches:[...data.patches],teams:[...data.teams],tiers:[...data.tiers],
  estimate(q){
   const choice=data.selected[q.kind];if(!choice)throw Error('선택 유형 오류');
   const p=probabilities(q,choice.halfLife,choice.mode);
   return {rows:ids.map((champion,i)=>({champion,probability:p[i]})).filter(x=>x.probability>0).sort((a,b)=>b.probability-a.probability),
    uncovered:q.legal.filter(c=>!snapshot(choice.halfLife).seen.has(index.get(c))),asOf:snapshot(choice.halfLife).asOf,mode:choice.mode,halfLife:choice.halfLife};
  }};
}
