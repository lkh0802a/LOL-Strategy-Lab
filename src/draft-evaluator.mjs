import {draftState} from './draft.mjs';
import {dynamicTiers,ROLES} from './tiers.mjs';
import {rosterCompletion} from './roster-completion.mjs';
import {readinessGuard} from './roster-draft-guard.mjs';
import {compareDecisionContext} from './decision-context.mjs';
import {recommendDraft,searchGoalPortfolio} from './recommend.mjs';
import {assessDraftOpportunity} from './draft-opportunity.mjs';
import {buildStrategicTiers} from './draft-policy.mjs';

const sides=['B','R'];
const other=s=>s==='B'?'R':'B';
const nonempty=x=>typeof x==='string'&&x.trim().length>0;

// The team contract binds explicitly declared readiness to the current patch.
// Missing readiness is unknown, not unavailable. Never infer competence from roles.
export function teamInput(draft,teams,side){
 const input=teams[side]??{};
 if(input.version!==undefined&&input.version!==draft.version)throw Error('Readiness patch mismatch: '+side);
 if(input.readiness?.length&&(!nonempty(draft.version)||input.version!==draft.version))throw Error('Readiness requires current patch');
 const allowed=Object.create(null);
 for(const c of draft.catalog){
  const lists=[c.roles,c.teams?.[side]?.roles,input.allowed?.[c.id]].filter(x=>x!=null);
  if(lists.some(x=>!Array.isArray(x)||x.some(r=>!ROLES.includes(r))))throw Error('Invalid role constraints');
  if(lists.length)allowed[c.id]=ROLES.filter(r=>lists.every(x=>x.includes(r)));
 }
 return {roster:input.roster??{},readiness:input.readiness??[],allowed};
}
function poolFor(state,ids,side,format){
 return ids.filter(c=>!state.used.includes(c)&&!(format==='soft'&&state.excluded[side].includes(c))&&!(format==='hard'&&sides.some(t=>state.excluded[t].includes(c))));
}
function staticTeam(state,ids,side,format,complete,input){
 const q=rosterCompletion({...input,picks:state.picks[side],pool:poolFor(state,ids,side,format),poolComplete:complete,stress:false});
 return {status:q.status,assignments:q.counts,example:q.examples.confirmed??q.examples.conditional,rolePool:q.rolePool};
}
export function evaluateDraft({draft,teams={},candidates=null,atlas=null,goals=[],watchCards=[],policy={},guardBudget=25000,goalDepth=3,goalBudget=400}={}){
 if(!draft||!Array.isArray(draft.catalog)||!Array.isArray(draft.actions))throw Error('Draft required');
 if(!teams||typeof teams!=='object'||Array.isArray(teams)||Object.keys(teams).some(s=>!sides.includes(s)))throw Error('Invalid teams');
 if(!Number.isSafeInteger(guardBudget)||guardBudget<1||guardBudget>200000)throw Error('Invalid guard budget');
 if(!Array.isArray(goals)||goals.length>4||new Set(goals.map(g=>g?.id)).size!==goals.length||goals.some(g=>!g||!nonempty(g.id)))throw Error('Up to four distinct goal IDs required');
 const {format='normal',history=[],actions,firstSide='B',catalogComplete=false,version=null}=draft;
 const tiers=dynamicTiers(draft);
 const state=draftState({format,history,actions,firstSide});
 if(!state.next)return {status:'complete',rows:[],winProbability:null};
 const actor=state.next.side,enemy=other(actor),ids=draft.catalog.map(c=>c.id);
 const legal=tiers.rows.map(r=>r.id);
 if(candidates!==null&&(!Array.isArray(candidates)||!candidates.length||candidates.length>12||new Set(candidates).size!==candidates.length||candidates.some(c=>!legal.includes(c))))throw Error('Select 1–12 distinct legal candidates');
 // No implicit top-N cutoff by name or unvalidated rating. All legal candidates
 // get constraint context; expensive portfolio goal search requires explicit scope.
 if(goals.length&&candidates===null)throw Error('Explicit candidate list required for tactical goal search');
 const selected=candidates??legal;
 const team=Object.fromEntries(sides.map(s=>[s,teamInput(draft,teams,s)]));
 const baseline=Object.fromEntries(sides.map(s=>[s,staticTeam(state,ids,s,format,catalogComplete,team[s])]));
 const guards=Object.fromEntries(sides.map(s=>[s,readinessGuard({catalog:ids,catalogComplete,format,history,actions,firstSide,own:s,...team[s],nodeBudget:guardBudget,compare:true})]));
 const guardMaps=Object.fromEntries(sides.map(s=>[s,new Map(guards[s].candidates.map(c=>[c.champion,c]))]));
 const context=compareDecisionContext({format,history,actions,firstSide,catalog:ids,atlas,version,candidates:selected});
 const contextMap=new Map(context.rows.map(r=>[r.card,r]));
 const tierMap=new Map(tiers.rows.map(r=>[r.id,r]));
 const tactical=goals.map(g=>({id:g.id,required:g.required===true,result:recommendDraft({draft,goal:g,candidates:selected,maxDepth:goalDepth,nodeLimit:goalBudget})}));
 const joint=goals.length?searchGoalPortfolio({draft,goals,candidates:selected,maxDepth:goalDepth,nodeLimit:goalBudget}):null;
 const jointMap=new Map((joint?.rows??[]).map(r=>[r.id,r]));
 const executable=goals.some(g=>g.required===true)?Object.fromEntries(['confirmed','possible'].map(mode=>[mode,searchGoalPortfolio({draft,goals,candidates:selected,maxDepth:goalDepth,nodeLimit:goalBudget,rosterConstraint:{...team[actor],mode}})])):null;
 const executableMaps=Object.fromEntries(['confirmed','possible'].map(mode=>[mode,new Map((executable?.[mode].rows??[]).map(r=>[r.id,r]))]));
 function execution(id){
  if(!executable)return null;
  const confirmed=executableMaps.confirmed.get(id),possible=executableMaps.possible.get(id);
  if(confirmed.status==='success'&&possible.status==='failure')throw Error('Readiness monotonicity violation');
  return {confirmed,possible,status:confirmed.status==='success'?'confirmed':possible.status==='failure'?'deniable_even_optimistic':confirmed.status==='failure'&&possible.status==='success'?'conditional':'unknown'};
 }
 const rows=selected.map(id=>{
  const t=tierMap.get(id);
  const after=draftState({format,history,actions:[...actions,id],firstSide});
  const completion=Object.fromEntries(sides.map(s=>[s,staticTeam(after,ids,s,format,catalogComplete,team[s])]));
  const defense=Object.fromEntries(sides.map(s=>{
   const r=guardMaps[s].get(id);
   // "deniable" means no guaranteed completion against arbitrary legal opposition,
   // not that this pick itself is impossible.
   return [s,r?{confirmed:r.confirmed,possible:r.possible,status:r.status==='blocked_even_optimistic'?'deniable_even_optimistic':r.status}:{confirmed:'unknown',possible:'unknown',status:'unknown'}];
  }));
  const objectives=tactical.map(g=>{
   const r=g.result.rows.find(r=>r.id===id);
   return {id:g.id,required:g.required,status:r?.status??'unknown',initialOutcome:g.result.initialOutcome,coverage:catalogComplete?'full_catalog_bounded_search':'limited_catalog',line:r?.line??[],cutoff:r?.cutoff??false};
  });
  const status=t.group==='own_blocked'||completion[actor].status==='blocked'?'excluded':
   // Explicit patch-scoped readiness supplies stronger evidence than an unknown generic role label.
   completion[actor].status!=='confirmed'?'readiness_unresolved':
   defense[actor].confirmed==='deniable'?'completion_vulnerable':
   defense[actor].confirmed!=='guaranteed'?'response_unresolved':'constraint_reviewable';
  return {id,status,constraints:{group:t.group,reasons:t.reasons,declaredLayer:t.declaredLayer},
   completion,defense,mechanics:contextMap.get(id),objectives,jointObjectives:jointMap.get(id)??null,executableObjectives:execution(id),
   power:null,strategicTier:null,winProbability:null};
 });
 const baselineDefense=Object.fromEntries(sides.map(s=>[s,{confirmed:guards[s].confirmed.status,possible:guards[s].possible.status}]));
 const opportunity=assessDraftOpportunity({draft,rows,baseline,baselineDefense,goals,watchCards});
 const evaluated={status:'integrated_constraint_review',actor,enemy,kind:state.next.kind,phase:tiers.phase,version,baseline,baselineDefense,opportunity,
  coverage:{legal:legal.length,compared:rows.length,catalogComplete,explicit:candidates!==null},
  guardCoverage:Object.fromEntries(sides.map(s=>[s,{confirmed:{nodes:guards[s].confirmed.nodes,limited:guards[s].confirmed.limited??false},possible:{nodes:guards[s].possible.nodes,limited:guards[s].possible.limited??false}}])),
  rows,winProbability:null,notes:['Static completion is independent for each side; no joint lineup guarantee.','Defense is adversarial completion only, not expected response or tactical superiority.','Individual goal searches are independent; jointObjectives separately tests all required goals together. executableObjectives tests required goals and own roster completion in the same adversarial continuation; optimistic readiness is not verified competence.','No model power or winner estimate is attached. Policy-scoped tiers are not an overall strategic ranking.']};
 return {...evaluated,strategicTiers:buildStrategicTiers(evaluated,policy)};
}
