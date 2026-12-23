import {exploreTeamPlans} from './ingame-team-search.mjs';
import {reviewPlayerFit} from './ingame-player-fit.mjs';
import {reviewIngameSequence} from './ingame-sequence.mjs';

export const STRATEGY_AXES=Object.freeze(['strategicValue','efficiency','timeFit','lossControl','executionEase']);
const levels=['low','medium','high'];
const str=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const known=(s,x)=>str(x.source)&&int(x.knownAt)&&x.knownAt<=s.asOf;
const dominates=(a,b)=>STRATEGY_AXES.every(k=>levels.indexOf(a[k])>=levels.indexOf(b[k]))&&STRATEGY_AXES.some(k=>levels.indexOf(a[k])>levels.indexOf(b[k]));
const byId=a=>new Map(a.map(x=>[x.id,x]));
const ROOT='__initial_plan__';

/**
 * Offline comparison of declared team alternatives, all from one decision
 * snapshot and search space. Ratings are ordinal hypotheses, not utilities.
 * Recovery reports conditional paths, not probabilities or guarantees.
 */
export function reviewIngameStrategies({state,situations,end,groups,capacities=[],travel=[],initialLocations=[],maxCombinations=1000,
 roster,readiness=[],abilities=[],coordination=[],requirements=[],comparison,ratings=[],sequences=[]}){
 if(!int(state?.asOf)||!obj(comparison)||!str(comparison.id)||!str(comparison.goalDescription)||
    !int(comparison.horizon)||comparison.horizon<end||!unique(comparison.acceptableGoals)||!comparison.acceptableGoals.length||!comparison.acceptableGoals.every(str)||
    !Array.isArray(comparison.scenarios)||!comparison.scenarios.length||comparison.scenarios.length>30||!unique(comparison.scenarios.map(s=>s?.id))||
    comparison.scenarios.some(s=>!str(s.id)||!str(s.description))||
    ![requirements,ratings,sequences].every(Array.isArray)||!unique(ratings.map(r=>r?.planId))||!unique(sequences.map(r=>r?.planId)))throw Error('invalid strategy comparison');
 const search=exploreTeamPlans({state,situations,end,groups,capacities,travel,initialLocations,maxCombinations});
 const candidates=byId(search.outcomes);
 const plans=search.outcomes.filter(o=>o.allocation).map(o=>({id:o.id,end,coverage:'complete',tasks:o.allocation.tasks}));
 const planMap=byId(plans);
 for(const r of requirements)if(!planMap.has(r.planId))throw Error('requirements reference unallocated combination');
 const ratingMap=new Map();
 for(const r of ratings){
  if(!candidates.has(r.planId)||r.context!==comparison.id||!known(state,r)||!obj(r.values)||
     Object.keys(r.values).some(k=>!STRATEGY_AXES.includes(k))||Object.values(r.values).some(v=>v!==null&&!levels.includes(v)))throw Error('invalid strategy rating');
  ratingMap.set(r.planId,r);
 }
 const seqMap=new Map();
 const scenarioIds=new Set(comparison.scenarios.map(s=>s.id));
 for(const s of sequences){
  if(!planMap.has(s.planId)||!Array.isArray(s.branches)||!s.branches.length||!unique(s.branches.map(b=>b?.id))||
     s.branches.some(b=>!scenarioIds.has(b.id))||!Array.isArray(s.nodes)||s.nodes.some(n=>n.id===ROOT||n.plan?.end>comparison.horizon))throw Error('invalid strategy sequence');
  seqMap.set(s.planId,s);
 }
 const fits=new Map();
 let lineup=null,staleEvidence=[];
 for(let i=0;i<plans.length;i+=30){
  const batch=plans.slice(i,i+30),ids=new Set(batch.map(p=>p.id));
  const fit=reviewPlayerFit({state,situations,plans:batch,capacities,travel,initialLocations,roster,readiness,abilities,coordination,requirements:requirements.filter(r=>ids.has(r.planId))});
  lineup=fit.lineup;staleEvidence=fit.staleEvidence;
  for(const p of fit.plans)fits.set(p.id,p);
 }
 const rows=search.outcomes.map(o=>{
  const fit=fits.get(o.id)??null,declared=seqMap.get(o.id),rating=ratingMap.get(o.id);
  // The initial stage is generated, not supplied separately: a favorable
  // recovery tree cannot be attached to a different opening allocation.
  const sequence=declared?reviewIngameSequence({state,situations,rootId:ROOT,acceptableGoals:comparison.acceptableGoals,
   nodes:[{id:ROOT,at:state.asOf,plan:planMap.get(o.id),branches:declared.branches},...declared.nodes],capacities,travel,initialLocations}):null;
  const scenarioReviews=comparison.scenarios.map(s=>{
   const present=sequence?.nodes[0].branches.some(b=>b.id===s.id)??false;
   const leaves=sequence?.leaves.filter(l=>l.path[0]===s.id)??[];
   return {id:s.id,description:s.description,status:!present?'unmodeled':leaves.some(l=>l.acceptable&&l.status==='conditional')?'conditional_acceptable_path':leaves.some(l=>l.status==='unresolved')?'unresolved':'no_declared_acceptable_path',
    unresolvedPaths:leaves.filter(l=>l.status==='unresolved').map(l=>l.path),
    acceptablePaths:leaves.filter(l=>l.acceptable&&l.status==='conditional').map(l=>l.path)};
  });
  const missingRatings=STRATEGY_AXES.filter(k=>!levels.includes(rating?.values[k]));
  const missingScenarios=scenarioReviews.filter(s=>s.status==='unmodeled'||s.status==='unresolved'||s.unresolvedPaths.length).map(s=>s.id);
  // A skill mismatch is flagged, not treated as a physical impossibility.
  const status=o.status==='blocked'||fit?.status==='blocked'?'blocked':
   fit?.status==='declared_skill_gap'?'declared_skill_gap':
   o.status!=='reviewable'||fit?.status!=='reviewable_with_declared_fit'||missingRatings.length||missingScenarios.length?'unresolved':'comparable';
  return {id:o.id,optionIds:o.optionIds,status,searchStatus:o.status,allocationIssues:o.issues,fit,
   ratings:rating?.values??null,ratingEvidence:rating?{source:rating.source,knownAt:rating.knownAt}:null,missingRatings,missingScenarios,scenarioReviews,sequence};
 });
 const comparable=rows.filter(r=>r.status==='comparable');
 const frontier=comparable.filter(a=>!comparable.some(b=>a!==b&&dominates(b.ratings,a.ratings))).map(r=>r.id);
 const unresolved=rows.filter(r=>r.status==='unresolved'||r.status==='declared_skill_gap').map(r=>r.id);
 return {status:'declared_integrated_strategy_review',comparison,version:state.version,asOf:state.asOf,side:state.side,regime:state.regime,
  combinationCount:search.combinationCount,searchCounts:search.counts,lineup,staleEvidence,rows,
  ordinalFrontier:frontier,unresolved,coverage:unresolved.length?'incomplete':'declared_space_only',
  decision:frontier.length===1&&!unresolved.length?'single_nondominated_declared_rating':frontier.length?'tradeoff_or_incomplete':'no_comparable_plan',
  winProbability:null,notes:[
   'The ordinal frontier compares declared ratings only. Scenario paths are separate diagnostics, not a robustness score or payoff.',
   'All candidates share one snapshot, horizon, goal set and named scenarios. Scenario meaning, goals, ratings and future facts are analyst assertions.',
   'Only the opening allocation has player-fit evidence checked; recovery stages are conditionally reviewed for allocation and resources, not future player fit.',
   'A conditional acceptable path is existential within the declared tree; missing outcomes and alternative continuations may change the conclusion.',
   'No global optimum, live recommendation, calibrated value or causal benefit is inferred.'
  ]};
}
