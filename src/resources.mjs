import {assessPaths} from './strategy.mjs';
// Explicit scenario accounting, not a fitted resource-value or success model.
const own=(o,k)=>Object.hasOwn(o,k);
const str=x=>typeof x==='string'&&x.trim().length>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>new Set(a).size===a.length;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const rank={possible:0,conditional:1,unassessed:2,blocked:3};
const combine=(...states)=>states.reduce((a,b)=>rank[a]>=rank[b]?a:b,'possible');
function safeAdd(a,b){const v=a+b;if(!Number.isSafeInteger(v))throw Error('resource arithmetic overflow');return v;}
function poolsFrom(pools,lineup){
 if(!Array.isArray(pools)||!unique(pools.map(p=>p?.id)))throw Error('invalid or duplicate pools');
 const result=new Map();
 for(const p of pools){
  if(!str(p.id)||!str(p.unit)||!(p.owner==='team'||lineup.includes(p.owner))||!(p.available===null||integer(p.available)))throw Error('invalid resource pool');
  result.set(p.id,{...p});
 }
 return result;
}
function costs(investments,pools,lineup){
 if(investments===null)return null;
 if(!Array.isArray(investments))throw Error('investments must be explicit array or null');
 const totals=new Map();
 for(const i of investments){
  const p=pools.get(i?.pool);
  if(!p||!lineup.includes(i.recipient)||!integer(i.amount)||i.amount===0)throw Error('invalid investment');
  if(p.owner!=='team'&&p.owner!==i.recipient)throw Error('player-owned pool cannot fund another player');
  totals.set(p.id,safeAdd(totals.get(p.id)??0,i.amount));
 }
 return totals;
}
function budgetState(totals,pools){
 if(totals===null)return {status:'unassessed',requirements:[]};
 const requirements=[...totals].map(([pool,amount])=>{
  const p=pools.get(pool);
  return {pool,unit:p.unit,owner:p.owner,required:amount,available:p.available,
   shortfall:p.available===null?null:Math.max(0,amount-p.available)};
 });
 return {status:requirements.some(r=>r.shortfall>0)?'blocked':requirements.some(r=>r.available===null)?'unassessed':'possible',requirements};
}
function deduct(pools,totals){
 if(totals===null)throw Error('unknown spending cannot be deducted');
 const result=new Map([...pools].map(([k,p])=>[k,{...p}]));
 for(const [k,amount] of totals){
  const p=result.get(k);
  if(p.available===null)continue;
  if(p.available<amount)throw Error('spending exceeds known resource pool');
  p.available-=amount;
 }
 return result;
}
function conditionsValid(c){
 if(!object(c)||Object.values(c).some(v=>v!==true&&v!==false&&v!==null))throw Error('invalid scenario conditions');
}
function clockState(plan,now,deadline){
 const start=Math.max(now,plan.notBefore??0);
 if(start>deadline)return {status:'blocked',start,finish:null};
 if(plan.duration===null)return {status:'unassessed',start,finish:null};
 const finish=safeAdd(start,plan.duration);
 return {status:finish<=deadline?'possible':'blocked',start,finish};
}
function common(sets){
 return sets.length?[...sets[0]].filter(k=>sets.every(s=>s.has(k))).sort():[];
}
export function assessResources({version,lineup,profiles=[],paths=[],plans,pools,conditions={},now,deadline,primary,failure=null}){
 if(!Array.isArray(lineup)||lineup.length!==5||!unique(lineup))throw Error('complete lineup required for resource analysis');
 if(!integer(now)||!integer(deadline)||deadline<now)throw Error('invalid time horizon');
 conditionsValid(conditions);
 // Validate the full declared mechanics/path registry even if no plan uses some paths.
 assessPaths({version,lineup,profiles,paths,conditions});
 const bank=poolsFrom(pools,lineup);
 if(!Array.isArray(plans)||!plans.length||!unique(plans.map(p=>p?.id)))throw Error('invalid or duplicate plans');
 const byPath=new Map(paths.map(p=>[p.id,p]));
 const prepared=plans.map(p=>{
  const path=byPath.get(p.pathId);
  if(!str(p.id)||!path||!object(p.providers)||Object.keys(p.providers).length!==path.stages.length||
     !(p.duration===null||integer(p.duration))||(p.notBefore!==undefined&&!integer(p.notBefore)))throw Error('invalid resource plan');
  for(const s of path.stages){
   if(!own(p.providers,s.id)||!lineup.includes(p.providers[s.id])||
      (s.allowedProviders&&!s.allowedProviders.includes(p.providers[s.id]))||
      s.distinctFrom.some(k=>p.providers[k]===p.providers[s.id]))throw Error('invalid provider assignment');
  }
  const fixed={...path,stages:path.stages.map(s=>({...s,allowedProviders:[p.providers[s.id]]}))};
  return {...p,fixed,totals:costs(p.investments,bank,lineup)};
 });
 const selected=prepared.find(p=>p.id===primary);
 if(!selected)throw Error('unknown primary plan');
 function evaluate(p,current,at,conds){
  const path=assessPaths({version,lineup,profiles,paths:[p.fixed],conditions:conds}).paths[0];
  const budget=budgetState(p.totals,current),time=clockState(p,at,deadline);
  return {id:p.id,pathId:p.pathId,goal:path.goal,providers:p.providers,investments:p.investments,
   status:combine(path.status,budget.status,time.status),mechanics:path,budget,time};
 }
 const before=prepared.map(p=>evaluate(p,bank,now,conditions));
 const chosen=before.find(p=>p.id===primary);
 // Hold scenario/time constant: isolate the loss of alternative funding capacity.
 let crowdingOut=null;
 if(chosen.budget.status==='possible'){
  const left=deduct(bank,selected.totals);
  crowdingOut=prepared.filter(p=>p.id!==primary).map(p=>{
   const a=budgetState(p.totals,bank),b=budgetState(p.totals,left);
   return {id:p.id,before:a.status,after:b.status,lostFunding:a.status==='possible'&&b.status==='blocked',requirements:b.requirements};
  });
 }
 let recovery=null;
 if(failure!==null){
  if(!object(failure)||!integer(failure.elapsed)||!Array.isArray(failure.spent)||
    !object(failure.poolChanges)||!object(failure.conditions))throw Error('explicit failure state required');
  conditionsValid(failure.conditions);
  const remaining=deduct(bank,costs(failure.spent,bank,lineup));
  for(const [k,delta] of Object.entries(failure.poolChanges)){
   const p=remaining.get(k);
   if(!p||!(delta===null||Number.isSafeInteger(delta)))throw Error('invalid pool change');
   if(delta===null||p.available===null){p.available=null;continue;}
   const next=safeAdd(p.available,delta);
   if(next<0)throw Error('resource pool cannot become negative');
   p.available=next;
  }
  const at=safeAdd(now,failure.elapsed);
  // Old readiness, health, position, etc. do not survive failure by default.
  // All post-failure conditions must be explicitly supplied.
  const after=prepared.map(p=>evaluate(p,remaining,at,failure.conditions));
  const candidates=after.filter(p=>p.status==='possible'||p.status==='conditional');
  const active=prepared.filter(p=>candidates.some(x=>x.id===p.id));
  recovery={at,remaining:[...remaining.values()],spent:failure.spent,plans:after,
   retry:after.filter(p=>p.pathId===selected.pathId),
   switch:after.filter(p=>p.pathId!==selected.pathId),
   lost:before.filter(p=>p.status==='possible'&&after.find(a=>a.id===p.id).status==='blocked').map(p=>p.id),
   commonProviders:common(active.map(p=>new Set(Object.values(p.providers)))),
   commonPools:common(active.map(p=>new Set(p.totals?.keys()??[]))),
   note:'공통 제공자와 자원은 선언된 후보의 공유 의존성이다. 독립성 또는 실제 재시도 횟수를 뜻하지 않는다.'};
 }
 return {primary:chosen,plans:before,crowdingOut,recovery,investmentEfficiency:'미평가',
  coins:'미평가',difficulty:'미평가',winProbability:null,
  note:'자원과 시간은 시나리오 입력값이다. 골드·경험치·시간·개입을 서로 환산하지 않으며 투자 수익은 추정하지 않는다.'};
}
