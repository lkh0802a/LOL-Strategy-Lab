import {ROLES} from './tiers.mjs';
const key=x=>JSON.stringify(ROLES.map(r=>x[r]??null));
export function compareSwapEvidence({resource,strategy,essentialPaths=[]}){
 if(resource?.status!=='research_only'||strategy?.status!=='declared_scenario_only'||!Array.isArray(essentialPaths)||new Set(essentialPaths).size!==essentialPaths.length)throw Error('invalid evidence');
 const index=new Map(strategy.rows.map(r=>[key(r.lineup),r]));
 if(index.size!==strategy.rows.length||resource.rows.length!==index.size||new Set(resource.rows.map(r=>key(r.lineup))).size!==resource.rows.length)throw Error('mismatched candidate sets');
 const rows=resource.rows.map(r=>{
  const s=index.get(key(r.lineup));
  if(!s||s.readiness!==r.readiness)throw Error('mismatched readiness');
  const essential=essentialPaths.map(id=>{
   const p=s.possible.find(x=>x.id===id);
   if(!p)throw Error('unknown essential path');
   return p;
  });
  const losses=essential.filter(p=>p.counts.lost>0).map(p=>p.id);
  const uncertain=essential.filter(p=>!p.cases||p.counts.uncertain>0).map(p=>p.id);
  const unavailable=essential.filter(p=>p.after.blocked>0).map(p=>p.id);
  const status=r.readiness!=='ready'?'conditional_readiness':losses.length?'essential_path_lost':unavailable.length?'essential_path_blocked':!essential.length||uncertain.length?'strategy_unresolved':'eligible_for_review';
  return {lineup:r.lineup,readiness:r.readiness,status,losses,uncertain,unavailable,resourceFront:r.resourceFront,teamResourceFront:r.teamResourceFront,
   resource:r.scenarios,teamResource:r.teamScenarios,strategy:s.possible};
 });
 return {rows,status:'decision_support_only',winProbability:null,notes:['Essential paths are user-declared, not learned weights. Resource fronts are not recomputed after strategic screening. No automatic recommendation.']};
}
