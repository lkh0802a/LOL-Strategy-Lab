import {ROLES} from './tiers.mjs';
const states=['ready','conditional','unknown','unavailable'];
const validText=s=>typeof s==='string'&&s.trim().length>0;
export function swapOptions({picks,roster={},readiness=[],allowed={},current={}}){
 if(!Array.isArray(picks)||picks.length>5||!picks.every(validText)||new Set(picks).size!==picks.length)throw Error('확정 픽 오류');
 if(Object.keys(roster).some(r=>!ROLES.includes(r)))throw Error('선수 포지션 오류');
 const ids=Object.values(roster).filter(validText).map(x=>x.trim());
 if(new Set(ids).size!==ids.length)throw Error('같은 선수를 여러 포지션에 등록할 수 없습니다');
 if(Object.keys(current).some(r=>!ROLES.includes(r))||Object.values(current).some(c=>!picks.includes(c))||new Set(Object.values(current)).size!==Object.keys(current).length)throw Error('현재 배치 오류');
 for(const c of picks)if(allowed[c]!=null&&(!Array.isArray(allowed[c])||allowed[c].some(r=>!ROLES.includes(r))))throw Error('포지션 제약 오류');
 const evidence=new Map();
 for(const e of readiness){
  if(!e||!validText(e.player)||!ROLES.includes(e.role)||!validText(e.champion)||!states.includes(e.status))throw Error('숙련도 입력 오류');
  const key=JSON.stringify([e.player.trim(),e.role,e.champion]);
  if(evidence.has(key))throw Error('숙련도 입력 중복');
  evidence.set(key,e.status);
 }
 const out={ready:[],conditional:[],excluded:[],mechanicallyBlocked:0,currentComplete:Object.keys(current).length===picks.length,remainingSlots:5-picks.length,flexibility:{}};
 if(!picks.length)return out;
 function visit(i,lineup,checks){
  if(i===picks.length){
   const category=checks.some(x=>x.status==='unavailable')?'excluded':checks.every(x=>x.status==='ready')?'ready':'conditional';
   const moves=Object.entries(lineup).filter(([role,c])=>current[role]!==c).map(([role,c])=>({champion:c,from:Object.keys(current).find(k=>current[k]===c)??null,to:role}));
   out[category].push({lineup:{...lineup},checks:[...checks],moves,isCurrent:out.currentComplete&&moves.length===0});
   return;
  }
  const c=picks[i];
  for(const role of ROLES){
   if(Object.hasOwn(lineup,role))continue;
   if(allowed[c]!=null&&!allowed[c].includes(role)){out.mechanicallyBlocked++;continue;}
   const player=validText(roster[role])?roster[role].trim():null;
   const status=player?evidence.get(JSON.stringify([player,role,c]))??'unknown':'unknown';
   visit(i+1,{...lineup,[role]:c},[...checks,{champion:c,role,player,status}]);
  }
 }
 visit(0,{},[]);
 for(const champion of picks){
  const roles=rows=>ROLES.filter(role=>rows.some(row=>row.lineup[role]===champion));
  const confirmed=roles(out.ready),possible=roles([...out.ready,...out.conditional]);
  out.flexibility[champion]={confirmedRoles:confirmed,possibleRoles:possible,confirmedFlex:confirmed.length>1,conditionalFlex:possible.length>1&&confirmed.length<2};
 }
 return out;
}

export function candidateReadiness({picks,roster,readiness,allowed,current,candidates}){
 if(!Array.isArray(candidates)||candidates.length>20||new Set(candidates).size!==candidates.length||candidates.some(c=>!validText(c)||picks.includes(c))||picks.length>=5)throw Error('미선택 후보 오류');
 return candidates.map(champion=>{
  const q=swapOptions({picks:[...picks,champion],roster,readiness,allowed,current});
  return {champion,ready:q.ready.length,conditional:q.conditional.length,excluded:q.excluded.length,
   status:q.ready.length?'ready':q.conditional.length?'conditional':'blocked',
   remainingSlots:q.remainingSlots};
 });
}

 // Build a portable scenario grid for role-power research. No assumed probabilities.
export function swapScenarioGrid({own,opponent}){
 const a=swapOptions(own),b=swapOptions(opponent);
 if(!a.currentComplete||!own.picks.length||!opponent.picks.length||own.picks.some(c=>opponent.picks.includes(c)))throw Error('스왑 비교 기준 오류');
 const sameRoles=row=>Object.keys(row.lineup).length===Object.keys(own.current).length&&Object.keys(own.current).every(r=>Object.hasOwn(row.lineup,r));
 const ownRows=category=>a[category].filter(sameRoles).map(row=>({lineup:row.lineup,checks:row.checks,moves:row.moves}));
 const currentStatus=['ready','conditional','excluded'].find(k=>a[k].some(row=>row.isCurrent))??'blocked';
 const groups=new Map();
 for(const category of ['ready','conditional'])for(const row of b[category]){
  const roles=ROLES.filter(r=>Object.hasOwn(row.lineup,r)),key=roles.join(',');
  if(!groups.has(key))groups.set(key,{roles,ready:[],conditional:[]});
  groups.get(key)[category].push(row.lineup);
 }
 return {current:own.current,currentStatus,ready:ownRows('ready'),conditional:ownRows('conditional'),
  opponentGroups:[...groups.values()],excludedOwn:a.excluded.length,excludedOpponent:b.excluded.length,
  interpretation:'declared_readiness_scenarios_not_probabilities'};
}
