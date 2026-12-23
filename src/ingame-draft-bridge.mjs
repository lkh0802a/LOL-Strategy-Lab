import {generateSituationActions} from './ingame-situations.mjs';
import {ROLES} from './tiers.mjs';

// Function-to-action associations are qualitative hypotheses, not sufficient
// conditions for execution. Match the actual stage provider to the actors.
const associations=Object.freeze({
 lane_pressure:['lane/fast_push','lane/freeze','lane/dive'],
 lane_stability:['lane/freeze','lane/reset'],
 jungle_access:['jungle/invade'],
 gank_setup:['jungle/gank','jungle/countergank','lane/dive'],
 scaling:['jungle/safe_farm','lane/reset','objective/delay'],
 damage_delivery:['fight/engage','fight/counter','objective/secure'],
 engage:['fight/engage','objective/turn'],
 counter_engage:['fight/counter','jungle/countergank'],
 pick:['side/isolate','jungle/gank'],
 poke:['objective/pressure','objective/delay'],
 displacement:['fight/engage','fight/counter','objective/turn'],
 airborne:['fight/engage','fight/counter'],
 protection:['fight/peel','fight/exit'],
 space_control:['objective/pressure','objective/secure'],
 disengage:['fight/exit','objective/delay'],
 reengage:['fight/counter','objective/turn'],
 waveclear:['lane/fast_push'],
 side_pressure:['side/pressure'],
 mobility:['side/group','jungle/gank'],
 vision_control:['jungle/invade','objective/pressure'],
 objective_control:['objective/secure','objective/pressure']
});
const str=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const directions=['ahead','behind','balanced','unknown'];
const planRoles=['primary','support','defense','opportunity','fallback'];
const lineupKey=x=>JSON.stringify(ROLES.map(r=>x?.[r]??null));

function directionGuide(now,future){
 if(now==='unknown'||future==='unknown')return {mode:'uncertain',call:'전력과 시간 조건 확인, 되돌릴 수 있는 행동부터 검토'};
 if(now==='ahead'&&future==='ahead')return {mode:'expand',call:'우위 확대, 자원 확보와 위험 통제'};
 if(now==='ahead'&&future==='behind')return {mode:'convert',call:'현재 우위를 구조물·오브젝트·종료 조건으로 전환'};
 if(now==='behind'&&future==='ahead')return {mode:'recover',call:'손실 차단, 성장과 정비 시간 확보'};
 if(now==='behind'&&future==='behind')return {mode:'change',call:'국지 우위, 교환, 경쟁 구도 변경 검토'};
 if(now==='ahead')return {mode:'consolidate',call:'확실한 우위 전환 및 다음 턴 확보'};
 if(now==='behind')return {mode:'contain',call:'추가 손실 차단 및 국지적 기회 검토'};
 if(future==='ahead')return {mode:'prepare',call:'성장 조건과 핵심 자원 보존'};
 if(future==='behind')return {mode:'accelerate',call:'전력 타이밍이 지나기 전 기회 창출'};
 return {mode:'balanced',call:'선행동·정보·턴 우위 확보'};
}

/**
 * Connect a reviewed pregame portfolio to current function paths and situation
 * candidates. The envelope explicitly declares patch, side and provenance;
 * the older portfolio interface itself does not certify those attributes.
 */
export function buildDraftIngamePlaybook({state,pregame,situations}){
 if(state?.status!=='decision_state_only'||!str(state.version)||!['B','R'].includes(state.side)||
    !Number.isSafeInteger(state.asOf)||state.asOf<0||pregame?.version!==state.version||pregame.side!==state.side||
    !str(pregame.source)||!Number.isSafeInteger(pregame.knownAt)||pregame.knownAt<0||pregame.knownAt>state.asOf||
    pregame.review?.status!=='portfolio_review_only'||!Array.isArray(pregame.review.rows))throw Error('invalid pregame context');
 const roles=state.growth?.current?.roleDifferences;
 if(!Array.isArray(roles)||roles.length!==5||!unique(roles.map(r=>r.role))||roles.some(r=>!ROLES.includes(r.role)))throw Error('complete lineup required');
 const lineup=Object.fromEntries(roles.map(r=>[r.role,state.side==='B'?r.blue:r.red]));
 if(Object.values(lineup).some(c=>!str(c))||!unique(Object.values(lineup)))throw Error('invalid lineup');
 const matched=pregame.review.rows.filter(r=>lineupKey(r.lineup)===lineupKey(lineup)&&Object.keys(r.lineup??{}).length===5);
 if(matched.length!==1)throw Error('exact pregame lineup required');
 const row=matched[0];
 if(!Array.isArray(row.plans)||!unique(row.plans.map(p=>p.id))||row.plans.filter(p=>p.role==='primary').length!==1||
    row.plans.some(p=>!str(p.id)||!planRoles.includes(p.role)||!unique(p.objectives)||!p.objectives.length)||
    !Array.isArray(state.paths)||!unique(state.paths.map(p=>p.id)))throw Error('invalid portfolio paths');
 // evaluatePregamePortfolio historically did not return requiredPaths for
 // each plan; use the original candidate/portfolio bindings explicitly.
 if(!Array.isArray(pregame.bindings)||!unique(pregame.bindings.map(b=>b.planId))||
    pregame.bindings.length!==row.plans.length||pregame.bindings.some(b=>!row.plans.some(p=>p.id===b.planId)||!unique(b.requiredPaths)||!b.requiredPaths.length||b.requiredPaths.some(x=>!str(x))))throw Error('missing original portfolio bindings');
 const paths=new Map(state.paths.map(p=>[p.id,p]));
 const actionReview=generateSituationActions({state,situations});
 const actionRows=actionReview.rows;
 const now=state.assessments?.overall?.direction??'unknown',future=state.assessments?.future?.direction??'unknown',local=state.assessments?.local?.direction??'unknown';
 if([now,future,local].some(x=>!directions.includes(x)))throw Error('invalid direction');
 const plans=row.plans.map(p=>{
  const binding=pregame.bindings.find(b=>b.planId===p.id);
  const pathReviews=binding.requiredPaths.map(id=>{
   const path=paths.get(id);
   const links=[];
   // Only explicit example providers are matched. The examples are capped
   // in assessPaths, so absence of a match is not absence of a provider.
   for(const [exampleIndex,example] of (path?.examples??[]).entries()){
    for(const stage of example.stages??[]){
     for(const a of actionRows){
      const type=a.area+'/'+a.id.split('/').at(-1);
      if(!(associations[stage.function]??[]).includes(type)||!a.actors.includes(stage.champion))continue;
      links.push({actionId:a.id,actor:stage.champion,stageId:stage.id,function:stage.function,exampleIndex,
       stageStatus:stage.status,pathStatus:path.status,actionStatus:a.status,
       status:path.status==='blocked'||stage.status==='blocked'||['blocked','stop'].includes(a.status)?'blocked':
        path.status==='possible'&&stage.status==='possible'&&example.status==='possible'&&a.status==='reviewable'?'conditional_link':'unresolved'});
     }
    }
   }
   return {id,goal:path?.goal??null,status:path?.status??'unassessed',links};
  });
  const blocked=pathReviews.some(p=>p.status==='blocked');
  const allPossible=pathReviews.every(p=>p.status==='possible');
  const matchedActions=pathReviews.every(p=>p.links.some(l=>l.status==='conditional_link'));
  const historicalObjective=row.objectiveEvidence?.find(x=>x.id===p.id)?.status??'unassessed';
  const status=blocked?'current_path_blocked':row.readiness!=='ready'||historicalObjective==='contradicted'?'pregame_not_confirmed':
   !allPossible||!matchedActions||historicalObjective!=='candidate_for_review'?'unresolved':'conditional_playbook';
  return {id:p.id,role:p.role,objectives:p.objectives,pregameStatus:p.status,objectiveEvidence:historicalObjective,status,
   sharedDependencies:p.sharedDependencies??[],sharedPaths:p.sharedPaths??[],paths:pathReviews};
 });
 const primary=plans.find(p=>p.role==='primary');
 return {status:'draft_ingame_playbook_only',version:state.version,asOf:state.asOf,side:state.side,lineup,
  regime:directionGuide(now,future),local,
  plans,primaryId:primary.id,alternativeIds:plans.filter(p=>p.role==='fallback'&&p.status==='conditional_playbook').map(p=>p.id),
  actionCandidates:actionRows,unlinkedActionIds:actionRows.filter(a=>!plans.some(p=>p.paths.some(path=>path.links.some(l=>l.actionId===a.id)))).map(a=>a.id),
  winProbability:null,notes:[
   'Exact role lineup, declared patch, side and pre-decision provenance required. Pregame scenario status is historical, not a current action fact.',
   'Function-action links are hypotheses. Matching one stage is not a full execution path or a team allocation. Examples are capped, so missing links are inconclusive.',
   'Current path and action conditions remain separate. Local opportunities are not blocked by overall disadvantage. No automatic role, time or resource assignment.',
   'Original plan bindings and objective evidence must be supplied; a missing objective does not establish a strategy.',
   'No live assistance, automatic optimal strategy, predicted power spike or empirically validated benefit.'
  ]};
}
export function describeOperatingRegimes(){
 return directions.flatMap(now=>directions.map(future=>({now,future,...directionGuide(now,future)})));
}
