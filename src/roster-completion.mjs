import {ROLES} from './tiers.mjs';
import {swapOptions} from './swap-options.mjs';
const ALL=31;
const bit=r=>1<<ROLES.indexOf(r);
const uniq=a=>new Set(a).size===a.length;
const name=x=>typeof x==='string'&&x.trim().length>0;

export function rosterCompletion({picks=[],pool=[],roster={},readiness=[],allowed={},current={},poolComplete=false,stress=true}={}){
 if(!Array.isArray(pool)||pool.length>250||!uniq(pool)||!pool.every(name)||pool.some(c=>picks.includes(c))||typeof poolComplete!=='boolean')throw Error('남은 챔피언 목록 오류');
 // Validate locked assignments and all readiness records once.
 const locked=swapOptions({picks,roster,readiness,allowed,current});
 const evidence=new Map(readiness.map(e=>[JSON.stringify([e.player.trim(),e.role,e.champion]),e.status]));
 const status=(c,r)=>{
  if(allowed[c]!=null){
   if(!Array.isArray(allowed[c])||allowed[c].some(x=>!ROLES.includes(x)))throw Error('포지션 제약 오류');
   if(!allowed[c].includes(r))return 'unavailable';
  }
  const p=roster[r];
  return name(p)?evidence.get(JSON.stringify([p.trim(),r,c]))??'unknown':'unknown';
 };
 const known=pool.map(c=>({c,ready:ROLES.filter(r=>status(c,r)==='ready').reduce((m,r)=>m|bit(r),0),possible:ROLES.filter(r=>status(c,r)!=='unavailable').reduce((m,r)=>m|bit(r),0)}));
 const assignments=picks.length?[...locked.ready,...locked.conditional]:[{lineup:{},checks:[],isCurrent:true,moves:[]}];
 function fill(initial,optimistic,removed=null){
  if(initial===ALL)return [];
  let states=new Map([[initial,[]]]);
  // Each card is processed once; a card cannot fill two slots.
  const candidates=known.filter(x=>x.c!==removed);
  if(optimistic&&!poolComplete)for(let i=0;i<5;i++)candidates.push({c:null,possible:ALL});
  for(const card of candidates){
   const next=new Map(states),mask=optimistic?card.possible:card.ready;
   for(const [m,path] of states)for(const role of ROLES){
    const b=bit(role);
    if((m&b)||!(mask&b))continue;
    const nm=m|b;
    if(!next.has(nm))next.set(nm,[...path,{role,champion:card.c}]);
   }
   states=next;
   if(states.has(ALL))return states.get(ALL);
  }
  return null;
 }
 function evaluate(removed=null,details=false){
  const counts={confirmed:0,conditional:0,blocked:0},examples={confirmed:null,conditional:null};
  const rows=[];
  for(const a of assignments){
   const mask=Object.keys(a.lineup).reduce((m,r)=>m|bit(r),0);
   const ready=a.checks.every(x=>x.status==='ready');
   const exact=ready?fill(mask,false,removed):null;
   const possible=exact??fill(mask,true,removed);
   const status=exact!==null?'confirmed':possible!==null?'conditional':'blocked';
   counts[status]++;
   const row={lineup:a.lineup,status,completion:possible,lockedReadiness:ready?'ready':'conditional'};
   if(details)rows.push(row);
   if(status!=='blocked'&&!examples[status])examples[status]=row;
  }
  return {status:counts.confirmed?'confirmed':counts.conditional?'conditional':'blocked',counts,examples,rows};
 }
 const base=evaluate(null,true);
 // A removal stress test is only useful for cards with confirmed readiness.
 // It measures vulnerability to ONE additional removal, not an adversarial draft.
 const critical=[];
 if(stress&&base.status==='confirmed'&&picks.length<5){
  for(const x of known.filter(x=>x.ready)){
   const after=evaluate(x.c);
   if(after.status!=='confirmed')critical.push({champion:x.c,after:after.status});
  }
 }
 // Hall's theorem: a full matching exists iff each role subset has at
 // least as many distinct neighboring cards. Locked cards are mandatory;
 // a matchable locked set extends to a full matching (transversal matroid).
 // Only future cards may be removed. Exact minimum static deletion witness.
 function removalBound(fixed=null){
  if(base.status!=='confirmed')return null;
  const lockedMasks=picks.map(c=>({c,mask:ROLES.filter(r=>
    fixed?fixed[r]===c:status(c,r)==='ready').reduce((m,r)=>m|bit(r),0)}));
  let best=null;
  for(let mask=1;mask<=ALL;mask++){
   const roles=ROLES.filter(r=>mask&bit(r));
   const held=lockedMasks.filter(x=>x.mask&mask).length;
   if(held>=roles.length)continue;
   const neighbors=known.filter(x=>x.ready&mask).map(x=>x.c);
   const need=held+neighbors.length-roles.length+1;
   if(need<1)return {minimumRemovals:0,roles,witness:[]};
   if(need<=neighbors.length&&(!best||need<best.minimumRemovals))
    best={minimumRemovals:need,roles,witness:neighbors.slice(0,need)};
  }
  return best??{minimumRemovals:null,roles:[],witness:[]};
 }
 const removal=stress?removalBound():null;
 if(stress)for(const row of base.rows)if(row.status==='confirmed')row.removal=removalBound(row.lineup);
 const rolePool=Object.fromEntries(ROLES.map(r=>[r,{confirmed:known.filter(c=>c.ready&bit(r)).length,possible:known.filter(c=>c.possible&bit(r)).length}]));
 return {...base,critical,removal,rolePool,poolComplete,lockedExcluded:locked.excluded.length,
  assumptions:'Future picks can be selected from the remaining pool; no assumed opponent cooperation beyond availability. Unknown roles and readiness never establish confirmed completion. Partial catalog permits hypothetical unknown future cards.'};
}
