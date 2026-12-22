// Strategy objectives describe intent, not additive strength scores.
export const OBJECTIVES=Object.freeze({A:'우리 강점 강화',B:'우리 약점 보완',C:'상대 강점 억제',D:'상대 약점 공략',E:'유리한 경쟁 유도',F:'불리한 경쟁 회피',G:'우리 선택권 확보',H:'상대 선택권 제한',I:'상대 정보 확보',J:'우리 정보 통제',K:'위험 억제',L:'위험 감수'});
const roles=['primary','support','defense','opportunity','fallback'];
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
export function evaluatePregamePortfolio({portfolio,swapEvidence}){
 if(!Array.isArray(portfolio)||!portfolio.length||portfolio.length>24||swapEvidence?.status!=='decision_support_only')throw Error('invalid portfolio evidence');
 if(!unique(portfolio.map(p=>p.id))||portfolio.filter(p=>p.role==='primary').length!==1)throw Error('one primary and unique IDs required');
 for(const p of portfolio){
  if(!p.id||!roles.includes(p.role)||!unique(p.objectives)||!p.objectives.length||p.objectives.some(o=>!Object.hasOwn(OBJECTIVES,o))||!unique(p.requiredPaths)||!p.requiredPaths.length||!unique(p.dependencies)||p.dependencies.some(d=>typeof d!=='string'||!d))throw Error('invalid plan');
 }
 const primary=portfolio.find(p=>p.role==='primary');
 const rows=swapEvidence.rows.map(row=>{
  const plans=portfolio.map(p=>{
   const paths=p.requiredPaths.map(id=>row.strategy.find(x=>x.id===id));
   const status=paths.some(x=>x?.after?.blocked>0)?'blocked_in_some_scenario':paths.every(x=>x?.cases>0&&x.after.possible===x.cases)?'supported_all_declared_scenarios':'unresolved';
   const shared=p.role==='fallback'?p.dependencies.filter(d=>primary.dependencies.includes(d)):[];
   const sharedPaths=p.role==='fallback'?p.requiredPaths.filter(d=>primary.requiredPaths.includes(d)):[];
   return {id:p.id,role:p.role,objectives:p.objectives,status,sharedDependencies:shared,sharedPaths,independence:p.role!=='fallback'?null:shared.length||sharedPaths.length?'shared_risk':'no_declared_overlap_not_verified'};
  });
  const main=plans.find(p=>p.role==='primary');
  return {lineup:row.lineup,readiness:row.readiness,resourceFront:row.resourceFront,teamResourceFront:row.teamResourceFront,resource:row.resource,teamResource:row.teamResource,plans,
   status:row.readiness!=='ready'?'conditional_readiness':main.status==='blocked_in_some_scenario'?'primary_vulnerable':main.status==='unresolved'?'unresolved':'reviewable',
   independentFallbackCandidates:plans.filter(p=>p.role==='fallback'&&p.status==='supported_all_declared_scenarios'&&p.independence==='no_declared_overlap_not_verified').map(p=>p.id)};
 });
 return {status:'portfolio_review_only',rows,winProbability:null,notes:['Declared objectives and dependencies are not learned effects. No overlap does not prove independence. Scenario counts are not probabilities. Resource fronts are preserved, not combined into a score.']};
}
