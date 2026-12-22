import {generateWinPlans,generateDraftWinPlans} from './win-plan.mjs';
import {assessResources} from './resources.mjs';
import {analyzeGrowth} from './growth.mjs';

const SIDES=['B','R'],ROLES=['support','defense','opportunity','fallback'];
const text=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const intersects=(a,b)=>a.filter(x=>b.includes(x));

// Fixed-window, nonrenewable accounting. We do not shift schedules or assume
// that conditions remain true after a prior action changes game state.
export function reviewJointCommitments({strategy,planIds}={}){
 if(!unique(planIds)||!planIds.length||planIds.length>20||!planIds.every(text))throw Error('Distinct committed resource plans required');
 const report=assessResources({...strategy,failure:null});
 const selected=planIds.map(id=>report.plans.find(p=>p.id===id));
 if(selected.some(p=>!p))throw Error('Unknown committed resource plan');
 const used=new Map(),issues=[];
 for(const p of selected){
  if(p.status==='blocked')issues.push({kind:'individual_plan_blocked',plan:p.id,severity:'blocked'});
  else if(p.status!=='possible')issues.push({kind:'individual_plan_unresolved',plan:p.id,severity:'unresolved'});
  if(p.investments===null)issues.push({kind:'unknown_spending',plan:p.id,severity:'unresolved'});
  for(const r of p.budget.requirements){
   const total=(used.get(r.pool)??0)+r.required;
   if(!integer(total))throw Error('Resource arithmetic overflow');
   used.set(r.pool,total);
  }
 }
 const resources=strategy.pools.map(p=>{
  const required=used.get(p.id)??0,shortfall=p.available===null?null:Math.max(0,required-p.available);
  if(shortfall>0)issues.push({kind:'shared_pool_shortfall',pool:p.id,severity:'blocked'});
  else if(required>0&&p.available===null)issues.push({kind:'unknown_pool_capacity',pool:p.id,severity:'unresolved'});
  return {id:p.id,unit:p.unit,available:p.available,required,shortfall,remaining:p.available===null||shortfall>0||selected.some(x=>x.investments===null)?null:p.available-required};
 });
 const schedule=selected.map(p=>({id:p.id,start:p.time.start,finish:p.time.finish,providers:[...new Set(Object.values(p.providers))]}));
 for(let i=0;i<schedule.length;i++)for(let j=i+1;j<schedule.length;j++){
  const a=schedule[i],b=schedule[j],shared=intersects(a.providers,b.providers);
  if(!shared.length)continue;
  if(a.finish===null||b.finish===null)issues.push({kind:'unknown_provider_window',plans:[a.id,b.id],providers:shared,severity:'unresolved'});
  else if(a.start<b.finish&&b.start<a.finish)issues.push({kind:'overlapping_provider_windows',plans:[a.id,b.id],providers:shared,severity:'blocked'});
 }
 const status=issues.some(x=>x.severity==='blocked')?'blocked':issues.length?'unresolved':'declared_commitments_compatible';
 return {status,planIds,resources,schedule,issues,transitionStatus:selected.length>1?'unassessed':'not_required',winProbability:null,
  notes:['All committed plans use their declared earliest start and duration. A collision blocks this schedule, not every possible schedule.','Whole plan windows reserve listed providers conservatively. Resource pools are nonrenewable; unknown costs prevent a remaining-budget claim.','No automatic rescheduling, travel, state evolution or proof of successful joint execution.']};
}

function validateLinks(links,plans){
 if(!Array.isArray(links)||links.length>60)throw Error('At most 60 role links per team');
 const ids=new Set(plans.map(p=>p.id)),keys=new Set();
 for(const l of links){
  if(!l||!ids.has(l.primary)||!ids.has(l.strategy)||l.primary===l.strategy||!ROLES.includes(l.role)||!text(l.basis))throw Error('Invalid portfolio role link');
  const k=JSON.stringify([l.primary,l.strategy,l.role]);
  if(keys.has(k))throw Error('Duplicate portfolio role link');
  keys.add(k);
 }
}
function build(report,cases,links,maxPortfolios){
 if(!integer(maxPortfolios)||maxPortfolios<1||maxPortfolios>96)throw Error('Invalid portfolio limit');
 if(!links||typeof links!=='object'||Array.isArray(links)||Object.keys(links).some(s=>!SIDES.includes(s)))throw Error('Invalid portfolio links');
 const result={};
 // Mirror the validated growth-derived conditions in assessComposition.
 const contexts=cases.map(c=>{
  const growth=c.assessment.growth;
  const derived=growth?analyzeGrowth({previous:growth.previous??null,current:growth.current,rules:growth.rules??[]}):null;
  const conditions=derived?Object.fromEntries((growth.rules??[]).map(r=>[r.condition,derived.current.conditions[r.condition]??null])):{};
  return {id:c.id,strategies:Object.fromEntries(SIDES.map(s=>[s,{...c.assessment.teams[s].strategy,conditions:{...c.assessment.teams[s].strategy.conditions,...conditions}}]))};
 });
 for(const side of SIDES){
  const team=report.teams[side],relations=links[side]??[];
  validateLinks(relations,team.plans);
  const plans=new Map(team.plans.map(p=>[p.id,p]));
  const rows=[],coverage=[],cache=new Map();
  function commitments(c,ids){
   const key=JSON.stringify([c.id,[...ids].sort()]);
   if(!cache.has(key))cache.set(key,reviewJointCommitments({strategy:c.strategies[side],planIds:[...ids].sort()}));
   return cache.get(key);
  }
  // One support and one defense at most. Opportunities/fallbacks are options,
  // not simultaneously committed resources. No implicit assignment of roles.
  for(const base of team.portfolios){
   const primary=plans.get(base.primary);
   const applicable=relations.filter(l=>l.primary===primary.id&&plans.get(l.strategy).status!=='contradicted');
   const choices=role=>[null,...applicable.filter(l=>l.role===role)];
   let total=0,compared=0;
   for(const support of choices('support'))for(const defense of choices('defense')){
    if(support&&defense&&support.strategy===defense.strategy)continue;
    total++;
    if(rows.length>=maxPortfolios)continue;
    const active=[{id:primary.id,role:'primary'},...[support,defense].filter(Boolean).map(l=>({id:l.strategy,role:l.role,basis:l.basis}))];
    const selected=active.map(a=>plans.get(a.id));
    const planIds=[...new Set(selected.flatMap(p=>p.resourcePlans))];
    const optional=applicable.filter(l=>['opportunity','fallback'].includes(l.role)&&!active.some(a=>a.id===l.strategy));
    const alternatives=optional.map(l=>{
     const p=plans.get(l.strategy);
     return {id:p.id,role:l.role,basis:l.basis,intent:p.status,sharedDependencies:[...new Set(selected.flatMap(a=>intersects(a.dependencies,p.dependencies)))],sharedPaths:[...new Set(selected.flatMap(a=>intersects(a.requiredPaths,p.requiredPaths)))],
      preExecutionFallback:l.role==='fallback'?base.fallbackCandidates.find(f=>f.id===p.id)??null:null};
    });
    const scenarioReviews=contexts.map(c=>{
     const committed=commitments(c,planIds);
     // Reusing the exact same resource plan across strategy labels is allowed
     // only as shared work, not independent gains or two executions.
     const sharedPlans=planIds.filter(id=>selected.filter(p=>p.resourcePlans.includes(id)).length>1);
     const opportunities=alternatives.filter(a=>a.role==='opportunity').map(a=>{
      const p=plans.get(a.id);
      const additional=commitments(c,[...new Set([...planIds,...p.resourcePlans])]);
      return {id:a.id,status:p.status==='candidate_for_review'?additional.status:'objective_unresolved',commitments:additional};
     });
     return {id:c.id,committed,sharedPlans,opportunities};
    });
    const intent=selected.every(p=>p.status==='candidate_for_review');
    const status=scenarioReviews.some(c=>c.committed.status==='blocked')?'blocked_in_declared_schedule':!intent?'objective_unresolved':scenarioReviews.some(c=>c.committed.status==='unresolved')?'unresolved':'declared_commitments_compatible';
    rows.push({id:'portfolio-'+(rows.length+1),primary:primary.id,active,alternatives,status,scenarioReviews,
      coverage:{compatible:scenarioReviews.filter(c=>c.committed.status==='declared_commitments_compatible').length,blocked:scenarioReviews.filter(c=>c.committed.status==='blocked').length,unresolved:scenarioReviews.filter(c=>c.committed.status==='unresolved').length},
      rank:null,winProbability:null});
    compared++;
   }
   coverage.push({primary:primary.id,alternatives:total,compared,truncated:compared<total});
  }
  result[side]={rows,coverage};
 }
 return {...report,strategyPortfolios:result,notes:[...report.notes,'Role links are declared strategy relationships, not inferred causal benefits. Enumerates at most one support and one defense for each primary.','Opportunity plans are tested as additional commitments, not counted as free gains. Fallbacks are not funded in advance; pre-execution coverage does not prove post-spending recovery.','Compatible means static shared resource and fixed-window checks pass, not verified temporal execution. No automatic optimal portfolio or rank.']};
}
export function generateStrategyPortfolios({cases,strategies,links={},maxPortfolios=48}={}){
 return build(generateWinPlans({cases,strategies}),cases,links,maxPortfolios);
}
export function generateDraftStrategyPortfolios({links={},maxPortfolios=48,...input}={}){
 const report=generateDraftWinPlans(input);
 return report.status==='lineup_blocked'?report:build(report,input.cases,links,maxPortfolios);
}
