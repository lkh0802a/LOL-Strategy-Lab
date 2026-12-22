import {validateCatalog} from './catalog.mjs';
import {profileFromDetail} from './champion-profile.mjs';
import {assessPaths,FUNCTIONS} from './strategy.mjs';
import {ROLES} from './tiers.mjs';
const axes={lane_pressure:'초반 구도',lane_stability:'초반 구도',jungle_access:'초반 구도',gank_setup:'초반 구도',scaling:'성장 구도',damage_delivery:'교전 구도',engage:'교전 구도',counter_engage:'교전 구도',pick:'교전 구도',poke:'교전 구도',displacement:'교전 구도',airborne:'교전 구도',protection:'교전 구도',space_control:'교전 구도',disengage:'교전 구도',reengage:'교전 구도',waveclear:'운영 구도',side_pressure:'운영 구도',mobility:'운영 구도',vision_control:'운영 구도',objective_control:'운영 구도'};

// Only one-stage mechanical paths are generated here. Multi-stage synergy,
// resource budgets and player execution are separate evidence requirements.
export function reviewLineupFunctions({officialCatalog,assignments,readDetail,conditions={}}={}){
 const catalog=validateCatalog(officialCatalog);
 if(typeof readDetail!=='function'||!assignments||Object.keys(assignments).length!==5||!ROLES.every(r=>Object.hasOwn(assignments,r))||new Set(Object.values(assignments)).size!==5)throw Error('Complete distinct role assignments required');
 const byName=new Map(catalog.champions.map(c=>[c.name,c]));
 const lineup=ROLES.map(role=>{
  const c=byName.get(assignments[role]);
  if(!c)throw Error('Unknown champion assignment');
  return {...c,role};
 });
 const details=lineup.map(c=>{
  const p=profileFromDetail(readDetail(catalog.patch,c.key),catalog.patch,c.key);
  if(p.name!==c.name||p.riotId!==c.id)throw Error('Champion identity mismatch');
  return p;
 });
 const profiles=details.map(p=>p.reviewedProfile).filter(Boolean);
 const inventory=Object.entries(FUNCTIONS).map(([fn,label])=>{
  const providers=lineup.flatMap(c=>{
   const cap=profiles.find(p=>p.champion===c.key)?.capabilities.find(x=>x.function===fn&&x.state==='supported');
   return cap?[{champion:c.key,name:c.name,role:c.role,slot:cap.slot,conditions:cap.conditions,sources:cap.sources,explanation:cap.explanation}]:[];
  });
  return {function:fn,label,providers,unknown:lineup.filter(c=>!providers.some(p=>p.champion===c.key)).map(c=>c.name),status:providers.length?'reviewed_provider_available':'unreviewed'};
 });
 const paths=inventory.filter(x=>x.providers.length).map(x=>({id:'function:'+x.function,goal:x.label,axis:axes[x.function],stages:[{id:'provide',function:x.function,dependsOn:[],distinctFrom:[],conditions:[],allowedProviders:x.providers.map(p=>p.champion)}]}));
 const assessment=assessPaths({version:catalog.patch,lineup:lineup.map(c=>c.key),profiles,paths,conditions});
 return {status:'reviewed_function_candidates',version:catalog.patch,lineup,profiles,inventory,paths,assessment,
 coverage:{champions:lineup.length,reviewedChampions:profiles.length,functions:inventory.filter(x=>x.providers.length).length,totalFunctions:Object.keys(FUNCTIONS).length},winProbability:null,
 notes:['Only patch-reviewed positive function evidence generates paths; missing providers remain unknown.','Single-stage paths are candidate mechanical actions, not complete strategies or independent strength ratings.','Player readiness, specific targets, follow-up, investment, opponent responses and outcome evidence are separate requirements.']};
}
