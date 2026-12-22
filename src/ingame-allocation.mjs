import {generateSituationActions} from './ingame-situations.mjs';

export const TACTICAL_ROLES=Object.freeze(['main','support','zone','pin','trade','reserve','recover']);
const str=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const list=a=>unique(a)&&a.every(str);
const within=(s,x)=>str(x.source)&&int(x.knownAt)&&x.knownAt<=s.asOf;
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const key=(...parts)=>JSON.stringify(parts);

/**
 * Review a declared bundle, not an allocation optimizer. Intervals are
 * half-open and use the state clock. All assigned actors are occupied for
 * the entire interval, including wait/reserve. No automatic replenishment.
 */
export function reviewTeamAllocation({state,situations,plans,capacities=[],travel=[],initialLocations=[]}){
 if(!int(state?.asOf)||!Array.isArray(plans)||!plans.length||plans.length>30||!unique(plans.map(p=>p?.id)))throw Error('invalid allocation input');
 const review=generateSituationActions({state,situations});
 const rows=new Map(review.rows.map(r=>[r.id,r]));
 const groups=new Map(situations.map(s=>[s.id,s]));
 const own=new Set(state.growth.current.roleDifferences.map(r=>state.side==='B'?r.blue:r.red));
 if(!Array.isArray(capacities)||!unique(capacities.map(c=>c?.id))||!Array.isArray(travel)||!unique(travel.map(t=>key(t?.actor,t?.from,t?.to)))||!Array.isArray(initialLocations)||!unique(initialLocations.map(l=>l?.actor)))throw Error('invalid allocation evidence');
 const caps=new Map();
 for(const c of capacities){
  if(!str(c.id)||!(c.amount===null||int(c.amount))||!within(state,c))throw Error('invalid capacity');
  caps.set(c.id,c.amount);
 }
 const routes=new Map();
 for(const t of travel){
  if(!own.has(t.actor)||!str(t.from)||!str(t.to)||t.from===t.to||!int(t.duration)||!within(state,t))throw Error('invalid travel evidence');
  routes.set(key(t.actor,t.from,t.to),t.duration);
 }
 const locations=new Map();
 for(const l of initialLocations){
  if(!own.has(l.actor)||!str(l.location)||!within(state,l))throw Error('invalid initial location');
  locations.set(l.actor,l.location);
 }
 const results=plans.map(p=>{
  if(!str(p.id)||!int(p.end)||p.end<=state.asOf||!Array.isArray(p.tasks)||!p.tasks.length||p.tasks.length>100||!unique(p.tasks.map(t=>t?.id))||!['complete','partial'].includes(p.coverage))throw Error('invalid team plan');
  const issues=[];
  const issue=(severity,kind,details)=>issues.push({severity,kind,...details});
  const tasks=p.tasks.map(t=>{
   const row=rows.get(t.actionId);
   if(!str(t.id)||!row||!TACTICAL_ROLES.includes(t.role)||!str(t.location)||!int(t.start)||!int(t.end)||t.start<state.asOf||t.end<=t.start||t.end>p.end||!list(t.actors)||!t.actors.length||!obj(t.spend)||Object.entries(t.spend).some(([k,v])=>!str(k)||!int(v))||!['complete','partial'].includes(t.spendCoverage))throw Error('invalid allocation task');
   const expected=row.kind==='wait'?groups.get(row.situationId).actors:row.actors;
   // A non-wait task must preserve the exact actor set evaluated by the generator.
   if(t.actors.some(a=>!expected.includes(a))||(row.kind!=='wait'&&t.actors.length!==expected.length))throw Error('task actor mismatch');
   if(t.start===state.asOf){
    if(['blocked','stop'].includes(row.status))issue('blocked','current_action_unavailable',{task:t.id,status:row.status});
    else if(row.status!=='reviewable')issue('unresolved','current_action_unresolved',{task:t.id});
   }else issue('unresolved','future_action_recheck',{task:t.id,currentStatus:row.status});
   if(t.spendCoverage==='partial')issue('unresolved','partial_spending',{task:t.id});
   return {...t,kind:row.kind,currentStatus:row.status};
  });
  for(let i=0;i<tasks.length;i++)for(let j=i+1;j<tasks.length;j++){
   const a=tasks[i],b=tasks[j];
   if(!overlap(a,b))continue;
   const shared=a.actors.filter(x=>b.actors.includes(x));
   if(shared.length)issue('blocked','actor_overlap',{tasks:[a.id,b.id],actors:shared});
   if(a.actionId===b.actionId&&a.kind!=='wait')issue('blocked','duplicate_action_overlap',{tasks:[a.id,b.id]});
  }
  const schedules=[];
  for(const actor of own){
   const assigned=tasks.filter(t=>t.actors.includes(actor)).sort((a,b)=>a.start-b.start||a.end-b.end);
   const gaps=[];
   let covered=state.asOf;
   for(const t of assigned){if(t.start>covered)gaps.push({start:covered,end:t.start});covered=Math.max(covered,t.end);}
   if(covered<p.end)gaps.push({start:covered,end:p.end});
   if(gaps.length)issue('unresolved','unassigned_time',{actor,gaps});
   let prev=null;
   for(const t of assigned){
    const from=prev?.location??locations.get(actor);
    const depart=prev?.end??state.asOf;
    if(!from)issue('unresolved','initial_location_unknown',{actor,task:t.id});
    else if(depart<=t.start&&from!==t.location){
     const duration=routes.get(key(actor,from,t.location));
     if(duration===undefined)issue('unresolved','travel_unknown',{actor,from,to:t.location,task:t.id});
     else if(t.start-depart<duration)issue('blocked','travel_time_conflict',{actor,from,to:t.location,task:t.id,available:t.start-depart,required:duration});
    }
    if(!prev||t.end>=prev.end)prev=t;
   }
   schedules.push({actor,tasks:assigned.map(t=>t.id),gaps});
  }
  const spending=new Map();
  for(const t of tasks)for(const [id,amount] of Object.entries(t.spend)){
   const total=(spending.get(id)??0)+amount;
   if(!Number.isSafeInteger(total))throw Error('resource sum overflow');
   spending.set(id,total);
  }
  const resources=[];
  for(const [id,used] of spending){
   const capacity=caps.get(id)??null;
   resources.push({id,used,capacity,remaining:capacity===null?null:capacity-used});
   if(used>0&&capacity===null)issue('unresolved','capacity_unknown',{resource:id,used});
   else if(capacity!==null&&used>capacity)issue('blocked','capacity_exceeded',{resource:id,used,capacity});
  }
  if(p.coverage==='partial')issue('unresolved','partial_plan',{});
  const status=issues.some(i=>i.severity==='blocked')?'blocked':issues.length?'unresolved':'reviewable';
  return {id:p.id,status,tasks,schedules,resources,issues};
 });
 return {status:'declared_team_allocation_review',regime:state.regime,plans:results,winProbability:null,notes:[
 'Reviewable means no conflict detected under declared conditions, not optimality or actual success.',
 'Task time gaps are unresolved, even when used for movement; explicit transit tasks and future-state validation are not implemented.',
 'Spending pools are non-replenishing within the plan. Use globally scoped pool IDs; no cooldown refresh or inferred inventory.',
 'Tactical roles are annotations; individual capabilities, opponent responses and joint tactical feasibility are not inferred.'
 ]};
}
