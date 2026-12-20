import {assessResources} from './resources.mjs';
import {analyzeResponses} from './responses.mjs';
// Conditional robustness and execution requirements; no calibrated grade or probability.
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=x=>typeof x==='string'&&x.trim().length>0;
const nonnegative=x=>Number.isFinite(x)&&x>=0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>new Set(a).size===a.length;
const list=(a)=>Array.isArray(a)&&a.every(str)&&unique(a);
const intersection=(sets)=>sets.length?[...sets[0]].filter(k=>sets.every(s=>s.has(k))).sort():[];
const METRICS=Object.freeze({
 reactionWindowMs:'more_slack',positionToleranceUnits:'more_slack',
 simultaneousActors:'less_demand'
});
function executionIndex(records,plans,lineup){
 if(!Array.isArray(records)||!unique(records.map(r=>r?.planId)))throw Error('invalid execution records');
 const out=new Map();
 for(const r of records){
  if(!obj(r)||!plans.some(p=>p.id===r.planId)||!str(r.context)||!['complete','partial'].includes(r.coverage)||!str(r.basis)||
    !Array.isArray(r.tasks)||!r.tasks.length||!unique(r.tasks.map(t=>t?.id)))throw Error('invalid execution description');
  for(const t of r.tasks){
   if(!obj(t)||!str(t.id)||!list(t.actors)||!t.actors.length||t.actors.some(c=>!lineup.includes(c))||
      !list(t.information)||!(t.reactionWindowMs===null||nonnegative(t.reactionWindowMs))||
      !(t.positionToleranceUnits===null||nonnegative(t.positionToleranceUnits))||
      !(t.simultaneousActors===null||integer(t.simultaneousActors)&&t.simultaneousActors>=1&&t.simultaneousActors<=t.actors.length))
     throw Error('invalid execution task');
  }
  out.set(r.planId,r);
 }
 return out;
}
function profile(plan,record,conditions,deadline){
 const steps=plan.mechanics.examples[0]?.stages??[];
 const base={planId:plan.id,pathId:plan.pathId,status:plan.status,
   deadlineSlack:plan.time.finish===null?null:deadline-plan.time.finish,
   requiredConditions:[...new Set(steps.flatMap(s=>s.requiredConditions))].sort(),
   providers:[...new Set(Object.values(plan.providers))].sort(),
   missingConditions:[...new Set(steps.flatMap(s=>s.missingConditions))].sort()};
 if(!record)return {...base,coverage:'unassessed',context:null,metrics:null,tasks:[],informationUnknown:[],informationUnavailable:[]};
 const information=[...new Set(record.tasks.flatMap(t=>t.information))];
 const metrics=Object.fromEntries(Object.keys(METRICS).map(k=>{
   const values=record.tasks.map(t=>t[k]);
   return [k,record.coverage!=='complete'||values.some(v=>v===null)?null:
      METRICS[k]==='more_slack'?Math.min(...values):Math.max(...values)];
 }));
 return {...base,coverage:record.coverage,context:record.context,basis:record.basis,metrics,tasks:record.tasks,
   informationUnknown:information.filter(k=>!Object.hasOwn(conditions,k)||conditions[k]===null),
   informationUnavailable:information.filter(k=>conditions[k]===false)};
}
// Compare only declared structural demands in the same comparison context.
// No conversion to a difficulty grade or claim about player skill.
export function compareExecution(a,b){
 if(!a||!b||a.context===null||a.context!==b.context||a.coverage!=='complete'||b.coverage!=='complete'||
    !a.metrics||!b.metrics||a.status!=='possible'||b.status!=='possible'||
    a.informationUnknown.length||b.informationUnknown.length||a.informationUnavailable.length||b.informationUnavailable.length)
  return {status:'not_comparable',dimensions:{}};
 const dimensions={};
 for(const [k,direction] of Object.entries(METRICS)){
  const x=a.metrics[k],y=b.metrics[k];
  if(!nonnegative(x)||!nonnegative(y))return {status:'not_comparable',dimensions:{}};
  dimensions[k]=x===y?'equal':(direction==='more_slack'?x>y:x<y)?'A_less_demand':'B_less_demand';
 }
 const values=Object.values(dimensions),aLess=values.includes('A_less_demand'),bLess=values.includes('B_less_demand');
 return {status:aLess&&bLess?'tradeoff':aLess?'A_no_more_demand':bLess?'B_no_more_demand':'equal_declared_metrics',dimensions};
}
function recoveryKind(plans){
 if(plans.some(p=>p.status==='possible'))return 'possible';
 if(plans.some(p=>p.status==='conditional'))return 'conditional';
 if(plans.some(p=>p.status==='unassessed'))return 'unassessed';
 return 'no_declared_recovery';
}
function summarizeRecovery(recovery,accepted,primaryPath){
 const candidates=recovery.plans.filter(p=>accepted.includes(p.pathId));
 const feasible=candidates.filter(p=>p.status==='possible');
 return {status:recoveryKind(candidates),
  retry:recoveryKind(candidates.filter(p=>p.pathId===primaryPath)),
  switch:recoveryKind(candidates.filter(p=>p.pathId!==primaryPath)),
  plans:candidates.map(p=>({id:p.id,pathId:p.pathId,goal:p.goal,status:p.status,providers:p.providers,budget:p.budget,time:p.time})),
  commonProviders:intersection(feasible.map(p=>new Set(Object.values(p.providers)))),
  commonPools:intersection(feasible.map(p=>new Set(p.budget.requirements.map(r=>r.pool)))),
  remaining:recovery.remaining,at:recovery.at};
}
export function assessRealization({strategy,failures=[],execution=[],opponent=null,responseRules=[],opponentExecution=[]}){
 if(!obj(strategy)||!Array.isArray(failures)||!unique(failures.map(f=>f?.id)))throw Error('invalid realization input');
 if(!Array.isArray(responseRules)||(!opponent&&responseRules.length))throw Error('responses require opponent scenario');
 const initial=assessResources({...strategy,failure:null});
 const ownRecords=executionIndex(execution,initial.plans,strategy.lineup);
 const ownExecution=initial.plans.map(p=>profile(p,ownRecords.get(p.id),strategy.conditions??{},strategy.deadline));
 const cases=failures.map(f=>{
  if(!obj(f)||!str(f.id)||!str(f.description)||!list(f.acceptablePathIds)||!f.acceptablePathIds.length||
     f.acceptablePathIds.some(id=>!strategy.paths.some(p=>p.id===id))||!obj(f.failure))throw Error('failure case requires explicit acceptable goals and state');
  if(initial.primary.status!=='possible')return {id:f.id,description:f.description,status:'initial_plan_not_established',retry:'unassessed',switch:'unassessed'};
  const result=assessResources({...strategy,failure:f.failure});
  return {id:f.id,description:f.description,acceptablePathIds:f.acceptablePathIds,
   ...summarizeRecovery(result.recovery,f.acceptablePathIds,initial.primary.pathId)};
 });
 let opponentResponses=null;
 if(opponent){
  const report=analyzeResponses({attacker:strategy,defender:opponent,threatId:strategy.primary,rules:responseRules});
  const records=executionIndex(opponentExecution,report.defenderPlans,opponent.lineup);
  opponentResponses=report.responses.map(r=>{
   const plan=report.defenderPlans.find(p=>p.id===r.responsePlanId);
   const executionProfile=profile(plan,records.get(plan.id),opponent.conditions??{},opponent.deadline);
   return {...r,execution:{...executionProfile,status:r.responseStatus,
    impactSlack:r.timing.responseFinish===null||r.timing.threatFinish===null?null:
      Math.min(r.timing.latestImpactAt,r.timing.threatFinish)-r.timing.responseFinish}};
  });
 }
 const statuses=Object.fromEntries(['possible','conditional','unassessed','no_declared_recovery','initial_plan_not_established'].map(s=>[s,cases.filter(c=>c.status===s).length]));
 return {primary:initial.primary.id,coin:{cases,scenarioCounts:statuses,
   coverage:cases.length?'declared_failures_only':'unassessed',grade:'미평가'},
   difficulty:{own:ownExecution,opponentResponses,grade:'미평가'},
   winProbability:null,notes:['가능은 선언된 조건의 충족이지 성공 보장이 아니다.',
   '경로 수 및 사례 수는 코인 점수가 아니다. 실패 시나리오의 빈도·심각도 및 대안 경로의 실제 가치는 검증되지 않았다.',
   '수행 요구량은 선수 능력과 분리된 시나리오 가정이다. 정보·타이밍·공간·협업 요구의 합산 점수는 산출하지 않는다.']};
}
