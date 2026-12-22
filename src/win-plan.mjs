import {assessComposition} from './assessment.mjs';
import {generateStrategyCandidates} from './strategy-candidates.mjs';
import {draftState} from './draft.mjs';
import {teamInput} from './draft-evaluator.mjs';
import {ROLES} from './tiers.mjs';
import {swapOptions} from './swap-options.mjs';

const SIDES=['B','R'];
const text=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const same=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
function planStatus(statuses){
 // Individual resource feasibility does not establish joint funding or timing.
 return statuses.includes('blocked')?'blocked':statuses.length===1&&statuses[0]==='possible'?'possible':'unresolved';
}
function shared(a,b,field){return a[field].filter(x=>b[field].includes(x));}

// All scenarios refer to one completed composition. Each declares conditions,
// resource budgets, timing and opposing responses; no generated success rates.
export function generateWinPlans({cases,strategies}={}){
 if(!Array.isArray(cases)||!cases.length||cases.length>8||!unique(cases.map(c=>c?.id))||cases.some(c=>!text(c?.id)||!c.assessment))throw Error('1–8 distinct composition scenarios required');
 if(!strategies||!SIDES.every(s=>strategies[s]))throw Error('Both teams require strategy bindings');
 const base=cases[0].assessment.teams;
 if(!base||!SIDES.every(s=>base[s]?.strategy?.lineup?.length===5))throw Error('Complete composition required');
 for(const c of cases){
  for(const s of SIDES){
   const a=c.assessment.teams?.[s]?.strategy,b=base[s].strategy;
   if(!a||a.version!==b.version||!Array.isArray(a.lineup)||!same(a.lineup,b.lineup))throw Error('Scenarios must share composition and patch');
  }
 }
 const reports=cases.map(c=>({id:c.id,label:c.label??c.id,report:assessComposition(c.assessment)}));
 const teams={};
 for(const side of SIDES){
  const config=strategies[side];
  if(!Array.isArray(config.bindings)||config.bindings.length>12)throw Error('At most 12 strategies per team');
  const candidates=generateStrategyCandidates(config).rows;
  const bindings=new Map(config.bindings.map(b=>[b.id,b]));
  const plans=candidates.map(c=>{
   const ids=bindings.get(c.id).resourcePlans;
   if(!unique(ids)||!ids.length||ids.some(x=>!text(x))||!c.dependencies.every(text))throw Error('Explicit resource plan bindings required');
   // Exact mapping to declared path IDs prevents substituting a different plan.
   for(const x of reports){
    const selected=ids.map(id=>x.report.teams[side].plans.find(p=>p.id===id));
    if(selected.some(p=>!p)||!same([...new Set(selected.map(p=>p.pathId))],c.requiredPaths))throw Error('Strategy resource/path mismatch');
   }
   return {...c,resourcePlans:ids};
  });
  const eligible=plans.filter(p=>p.status!=='contradicted');
  const planCases=reports.map(x=>{
   const own=x.report.teams[side];
   return {id:x.id,label:x.label,plans:eligible.map(p=>{
    const selected=p.resourcePlans.map(id=>own.plans.find(a=>a.id===id));
    return {id:p.id,status:planStatus(selected.map(a=>a.status)),steps:selected.map(a=>({id:a.id,axis:a.axis,status:a.status,providers:a.providers,requirements:a.requirements,time:a.time,conditions:a.conditions,missing:a.missing,failed:a.failed})),
     responses: selected.flatMap(a=>(a.responses??[]).map(r=>({threat:a.id,...r})))};
   })};
  });
  const portfolios=eligible.map(primary=>{
   const alternatives=eligible.filter(p=>p.id!==primary.id);
   const reviewed=planCases.map(c=>{
    const main=c.plans.find(p=>p.id===primary.id);
    const fallback=alternatives.map(p=>{
     const a=c.plans.find(q=>q.id===p.id);
     return {id:p.id,status:a.status,intent:p.status};
    });
    // A response is assessed only where its stated effect is actually
    // deliverable and blocks one required resource plan in the primary.
    const responseCases=main.responses.map(r=>{
     const map=new Map([[r.threat,r.threatIfDelivered],...(r.alternativesIfDelivered??[]).map(a=>[a.id,a.ifResponseDelivered])]);
     const alternativesAfter=alternatives.map(p=>({id:p.id,status:planStatus(p.resourcePlans.map(id=>map.get(id))),intent:p.status}));
     return {threat:r.threat,response:r.id,impact:r.impact,responseStatus:r.responseStatus,assumedEffects:r.assumedEffects,
      fallbackIfDelivered:alternativesAfter};
    });
    return {id:c.id,primary:main.status,fallback,responseCases};
   });
   const failureCases=reviewed.flatMap(c=>[
    ...(c.primary==='blocked'?[{id:c.id,kind:'baseline_block',alternatives:c.fallback}]:[]),
    ...c.responseCases.filter(r=>c.primary==='possible'&&r.impact==='scenario_block'&&r.responseStatus==='possible').map(r=>({id:c.id,kind:'declared_response_block',threat:r.threat,response:r.response,alternatives:r.fallbackIfDelivered}))
   ]);
   const fallbackCandidates=alternatives.map(p=>{
    const sharedDependencies=shared(primary,p,'dependencies'),sharedPaths=shared(primary,p,'requiredPaths');
    const recovered=failureCases.filter(c=>c.alternatives.some(a=>a.id===p.id&&a.status==='possible'&&a.intent==='candidate_for_review')).map(c=>({id:c.id,kind:c.kind,threat:c.threat??null,response:c.response??null}));
    return {id:p.id,sharedDependencies,sharedPaths,risk:sharedDependencies.length||sharedPaths.length?'shared_risk':'no_declared_overlap_not_verified',recovered,
     unresolved:failureCases.filter(c=>c.alternatives.some(a=>a.id===p.id&&a.status!=='blocked'&&(a.status==='unresolved'||a.intent!=='candidate_for_review'))).length};
   });
   const coverage={cases:reviewed.length,possible:reviewed.filter(c=>c.primary==='possible').length,blocked:reviewed.filter(c=>c.primary==='blocked').length,unresolved:reviewed.filter(c=>c.primary==='unresolved').length,
    failureCases:failureCases.length,coveredByAnyFallback:failureCases.filter(c=>c.alternatives.some(a=>a.status==='possible'&&a.intent==='candidate_for_review')).length};
   const status=primary.status!=='candidate_for_review'?'objective_unresolved':coverage.possible===0?'no_supported_primary_case':coverage.failureCases?'primary_vulnerable':coverage.unresolved?'scenario_unresolved':'candidate_for_review';
   return {primary:primary.id,status,coverage,scenarios:reviewed,fallbackCandidates,winProbability:null};
  });
  teams[side]={plans,scenarioPlans:planCases,portfolios};
 }
 return {status:'conditional_win_plan_options',version:base.B.strategy.version,lineups:Object.fromEntries(SIDES.map(s=>[s,base[s].strategy.lineup])),teams,
  pairedComparisons:reports.map(c=>({id:c.id,summary:c.report.summary})),winProbability:null,
  notes:['Primary candidates are enumerated, not ranked. Objective evidence and each required resource plan must be reviewed separately.','Multiple required resource plans remain unresolved even if individually feasible, until joint funding and scheduling are established.','Fallback coverage means alternative feasibility under a declared blocked condition or single response, before spending or transition costs; it does not establish recovery after failed execution.','Shared dependencies and path overlap are explicit risks. No declared overlap is not verified independence.','Scenario coverage is not a probability; no automatic composition superiority or victory guarantee.']};
}

// Bind planning to the actual finalized draft. The general review engine uses
// numeric Riot IDs; the existing coach-facing draft uses Korean display names.
export function generateDraftWinPlans({draft,officialCatalog,teams={},assignments,cases,strategies}={}){
 if(!draft?.catalogComplete||!Array.isArray(draft.catalog)||!Array.isArray(draft.actions)||draft.actions.length!==20)throw Error('Completed draft required');
 if(officialCatalog?.patch!==draft.version||officialCatalog.complete!==true||!Array.isArray(officialCatalog.champions))throw Error('Matching official catalog required');
 const catalog=new Map(officialCatalog.champions.map(c=>[c.name,c.key]));
 if(catalog.size!==officialCatalog.champions.length||new Set(catalog.values()).size!==catalog.size||[...catalog.values()].some(k=>typeof k!=='string'||! /^[1-9]\d*$/.test(k))||!same(draft.catalog.map(c=>c.id),[...catalog.keys()])||!unique(draft.catalog.map(c=>c.id)))throw Error('Invalid official champion mapping');
 const st=draftState(draft);
 if([...st.used,...st.excluded.B,...st.excluded.R].some(c=>!catalog.has(c)))throw Error('Unknown draft champion');
 const numeric={},readiness={};
 for(const side of SIDES){
  const lineup=assignments?.[side];
  if(!lineup||Object.keys(lineup).length!==5||!ROLES.every(r=>Object.hasOwn(lineup,r))||!unique(Object.values(lineup))||!same(Object.values(lineup),st.picks[side]))throw Error('Assignment must match finalized picks');
  const q=swapOptions({...teamInput(draft,teams,side),picks:st.picks[side],current:lineup});
  readiness[side]=['ready','conditional','excluded'].find(k=>q[k].some(r=>r.isCurrent))??'blocked';
  numeric[side]=ROLES.map(r=>catalog.get(lineup[r]));
 }
 if(SIDES.some(s=>['excluded','blocked'].includes(readiness[s])))return {status:'lineup_blocked',readiness,teams:null,winProbability:null};
 if(!Array.isArray(cases)||cases.some(c=>!SIDES.every(s=>c?.assessment?.teams?.[s]?.strategy?.version===draft.version&&Array.isArray(c.assessment.teams[s].strategy.lineup)&&same(c.assessment.teams[s].strategy.lineup,numeric[s]))))throw Error('Strategy scenario must match finalized draft and patch');
 const report=generateWinPlans({cases,strategies});
 return {...report,assignments,readiness,status:SIDES.every(s=>readiness[s]==='ready')?'confirmed_lineup_plan_review':'conditional_lineup_plan_review',notes:[...report.notes,'Conditional lineup readiness is not confirmed player proficiency. Plan feasibility is conditional on the declared lineup and scenario.']};
}
