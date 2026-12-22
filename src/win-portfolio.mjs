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

// Review an explicit failure branch after all initial commitments have ended.
export function reviewPortfolioRecovery({strategy,planIds,alternatives,failure}={}){
 const initial=reviewJointCommitments({strategy,planIds});
 if(!failure||!integer(failure.elapsed)||!['complete','partial'].includes(failure.costCoverage)||
    failure.releaseAll!==true||!text(failure.basis)||!Array.isArray(failure.spent)||failure.spent.length>100||
    !failure.conditions||typeof failure.conditions!=='object'||Array.isArray(failure.conditions)||
    Object.values(failure.conditions).some(v=>![true,false,null].includes(v)))throw Error('Explicit failure state and released commitments required');
 if(!Array.isArray(alternatives)||!unique(alternatives.map(a=>a?.id))||alternatives.length>12||alternatives.some(a=>!text(a.id)||!['retry','fallback'].includes(a.mode)||!['candidate_for_review','unresolved'].includes(a.intent)||!unique(a.planIds)||!a.planIds.length||a.planIds.some(id=>!strategy.plans.some(p=>p.id===id))))throw Error('Invalid recovery alternatives');
 const at=strategy.now+failure.elapsed;
 if(!integer(at))throw Error('Invalid recovery time');
 const bank=new Map(strategy.pools.map(p=>[p.id,p])),spent=new Map(),byPlan=new Map();
 const spendKey=(plan,pool,recipient)=>JSON.stringify([plan,pool,recipient]);
 const limits=new Map();
 for(const id of planIds){
  const p=strategy.plans.find(p=>p.id===id);
  for(const x of p.investments??[]){
   const k=spendKey(id,x.pool,x.recipient),sum=(limits.get(k)??0)+x.amount;
   if(!integer(sum))throw Error('Resource arithmetic overflow');
   limits.set(k,sum);
  }
 }
 for(const x of failure.spent){
  const p=strategy.plans.find(p=>p.id===x?.planId),pool=bank.get(x?.pool);
  if(!p||!planIds.includes(p.id)||!pool||!strategy.lineup.includes(x.recipient)||pool.owner!=='team'&&pool.owner!==x.recipient||!integer(x.amount)||x.amount===0)throw Error('Invalid failure spending');
  const start=initial.schedule.find(q=>q.id===p.id).start;
  if(at<start)throw Error('Spending before plan start');
  const k=spendKey(p.id,x.pool,x.recipient),sum=(byPlan.get(k)??0)+x.amount,total=(spent.get(x.pool)??0)+x.amount;
  if(!integer(sum)||!integer(total))throw Error('Resource arithmetic overflow');
  if(p.investments!==null&&sum>(limits.get(k)??0))throw Error('Failure spending exceeds declared plan');
  byPlan.set(k,sum);spent.set(x.pool,total);
 }
 const remaining=strategy.pools.map(p=>{
  const amount=spent.get(p.id)??0;
  if(p.available!==null&&amount>p.available)throw Error('Failure spending exceeds available pool');
  return {...p,available:p.available===null||failure.costCoverage==='partial'?null:p.available-amount};
 });
 const rows=alternatives.map(a=>{
  if(initial.status==='blocked')return {id:a.id,mode:a.mode,status:'initial_commitments_blocked',commitments:null};
  if(at>strategy.deadline)return {id:a.id,mode:a.mode,status:'deadline_elapsed',commitments:null};
  const commitments=reviewJointCommitments({strategy:{...strategy,now:at,pools:remaining,conditions:{...failure.conditions}},planIds:a.planIds});
  const status=commitments.status==='blocked'?'blocked':initial.status!=='declared_commitments_compatible'||failure.costCoverage!=='complete'||a.intent!=='candidate_for_review'||commitments.status!=='declared_commitments_compatible'?'unresolved':'conditional_recovery';
  return {id:a.id,mode:a.mode,status,commitments};
 });
 return {status:'declared_post_failure_review',at,initialStatus:initial.status,costCoverage:failure.costCoverage,remaining,rows,
  coverage:{conditional:rows.filter(r=>r.status==='conditional_recovery').map(r=>r.id),unresolved:rows.filter(r=>r.status==='unresolved').map(r=>r.id),blocked:rows.filter(r=>['blocked','deadline_elapsed','initial_commitments_blocked'].includes(r.status)).map(r=>r.id)},winProbability:null,
  notes:['All initial commitments are assumed released; remaining obligations require a different branch.','Spending is attributed to each committed plan and deducted once; complete spending assumes omitted costs are zero. Partial spending makes remaining capacity unknown.','No old condition is carried forward. Recovery starts at the declared failure time, with no automatic replenishment, travel or state transition. Conditional recovery is not verified execution.']};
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
function build(report,cases,links,maxPortfolios,recoveryCases={}){
 if(!integer(maxPortfolios)||maxPortfolios<1||maxPortfolios>96)throw Error('Invalid portfolio limit');
 if(!links||typeof links!=='object'||Array.isArray(links)||Object.keys(links).some(s=>!SIDES.includes(s)))throw Error('Invalid portfolio links');
 if(!recoveryCases||typeof recoveryCases!=='object'||Array.isArray(recoveryCases)||Object.keys(recoveryCases).some(s=>!SIDES.includes(s)))throw Error('Invalid recovery cases');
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
  const failures=recoveryCases[side]??[];
  if(!Array.isArray(failures)||failures.length>16||!unique(failures.map(f=>f?.id))||failures.some(f=>!text(f.id)||!plans.has(f.primary)||!contexts.some(c=>c.id===f.caseId)||!unique(f.activePlanIds)||!f.activePlanIds.length||!f.activePlanIds.every(text)))throw Error('Invalid portfolio failure cases');
  const matchedFailures=new Set();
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
     const recovery=failures.filter(f=>f.caseId===c.id&&f.primary===primary.id&&f.activePlanIds.length===planIds.length&&f.activePlanIds.every(id=>planIds.includes(id))).map(f=>{
      matchedFailures.add(f.id);
      const choices=[{id:primary.id,mode:'retry',intent:primary.status,planIds:primary.resourcePlans},...alternatives.filter(a=>a.role==='fallback').map(a=>({id:a.id,mode:'fallback',intent:a.intent,planIds:plans.get(a.id).resourcePlans}))];
      return {id:f.id,...reviewPortfolioRecovery({strategy:c.strategies[side],planIds,alternatives:choices,failure:f})};
     });
     return {id:c.id,committed,sharedPlans,opportunities,recovery};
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
  result[side]={rows,coverage,unmatchedRecoveryCases:failures.filter(f=>!matchedFailures.has(f.id)).map(f=>f.id)};
 }
 return {...report,strategyPortfolios:result,notes:[...report.notes,'Role links are declared strategy relationships, not inferred causal benefits. Enumerates at most one support and one defense for each primary.','Opportunity plans are tested as additional commitments, not counted as free gains. Fallbacks are not funded in advance; explicit failure branches separately review recovery after declared spending.','Compatible means static shared resource and fixed-window checks pass, not verified temporal execution. No automatic optimal portfolio or rank.']};
}
export function generateStrategyPortfolios({cases,strategies,links={},maxPortfolios=48,recoveryCases={}}={}){
 return build(generateWinPlans({cases,strategies}),cases,links,maxPortfolios,recoveryCases);
}
export function generateDraftStrategyPortfolios({links={},maxPortfolios=48,recoveryCases={},...input}={}){
 const report=generateDraftWinPlans(input);
 return report.status==='lineup_blocked'?report:build(report,input.cases,links,maxPortfolios,recoveryCases);
}
