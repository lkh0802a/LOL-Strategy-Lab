import {reviewTeamAllocation} from './ingame-allocation.mjs';
import {generateSituationActions} from './ingame-situations.mjs';

export const OUTCOMES=Object.freeze(['success','partial','failure','interrupted']);
export const RECOVERY_MODES=Object.freeze(['retry','substitute','scale_down','switch','delay','withdraw','redesign']);
const str=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const evidence=(state,x)=>str(x.source)&&int(x.knownAt)&&x.knownAt<=state.asOf;
const mergeStatus=(a,b)=>a==='blocked'||b==='blocked'?'blocked':a==='unresolved'||b==='unresolved'?'unresolved':'conditional';
/**
 * Review a bounded tree of explicitly described stage plans and possible outcomes.
 * Future facts and positions are branch assumptions, never observed snapshots.
 * Nonrenewable budgets are debited by declared outcome costs, not replenished.
 */
export function reviewIngameSequence({state,situations,rootId,nodes,acceptableGoals,capacities=[],travel=[],initialLocations=[]}){
 if(state?.status!=='decision_state_only'||!int(state.asOf)||!str(rootId)||
    !Array.isArray(nodes)||!nodes.length||nodes.length>100||!unique(nodes.map(n=>n?.id))||
    !unique(acceptableGoals)||!acceptableGoals.length||!acceptableGoals.every(str)||
    !Array.isArray(capacities)||!unique(capacities.map(c=>c?.id))||
    !Array.isArray(travel)||!Array.isArray(initialLocations))throw Error('invalid sequence input');
 const index=new Map(nodes.map(n=>[n.id,n]));
 if(!index.has(rootId))throw Error('missing root');
 const own=new Set(state.growth.current.roleDifferences.map(r=>state.side==='B'?r.blue:r.red));
 const blank=generateSituationActions({state:{...state,facts:{}},situations});
 const factKeys=new Set(blank.rows.flatMap(r=>[...r.requires,...r.unknownStops]));
 const caps=new Map();
 for(const c of capacities){
  if(!str(c.id)||!(c.amount===null||int(c.amount))||!evidence(state,c))throw Error('invalid capacity');
  caps.set(c.id,c.amount);
 }
 const incoming=new Map(nodes.map(n=>[n.id,0]));
 const edgeIds=new Set();
 for(const n of nodes){
  if(!str(n.id)||!int(n.at)||n.at<state.asOf||!obj(n.plan)||!int(n.plan.end)||n.plan.end<=n.at||
     !Array.isArray(n.branches)||!n.branches.length||n.branches.length>30)throw Error('invalid sequence node');
  for(const e of n.branches){
   if(!str(e.id)||edgeIds.has(e.id)||!OUTCOMES.includes(e.outcome)||!str(e.explanation)||
      !obj(e.spent)||Object.entries(e.spent).some(([k,v])=>!str(k)||!(v===null||int(v)))||
      !['complete','partial'].includes(e.costCoverage)||
      (e.mode!==null&&!RECOVERY_MODES.includes(e.mode)))throw Error('invalid outcome');
   edgeIds.add(e.id);
   if(e.next!==null){
    const next=index.get(e.next);
    if(!next||next.at!==n.plan.end||e.goal!==null||
       !obj(e.facts)||Object.entries(e.facts).some(([k,v])=>!factKeys.has(k)||![true,false,null].includes(v))||
       !obj(e.locations)||Object.entries(e.locations).some(([k,v])=>!own.has(k)||!(v===null||str(v))))throw Error('invalid successor');
    incoming.set(e.next,incoming.get(e.next)+1);
   }else if(!(e.goal===null||str(e.goal))||e.facts!==null||e.locations!==null)throw Error('invalid terminal outcome');
  }
 }
 if(index.get(rootId).at!==state.asOf||incoming.get(rootId)!==0||
    nodes.some(n=>n.id!==rootId&&incoming.get(n.id)!==1))throw Error('sequence must be a rooted tree');
 const reports=[],leaves=[],seen=new Set();
 // Only the root uses actual decision facts and evidence. Later stage context
 // contains roster identity and assumed facts; stale observed power/paths are excluded.
 const walk=(id,context,budget,loc,prior,history,failed)=>{
  const n=index.get(id);
  if(seen.has(id))throw Error('repeated sequence node');
  seen.add(id);
  const root=id===rootId;
  const report=reviewTeamAllocation({state:context,situations,plans:[n.plan],
   capacities:[...budget].map(([id,amount])=>({id,amount,source:root?'declared initial budget':'conditional remaining budget',knownAt:n.at})),
   travel:root?travel:[],initialLocations:loc}).plans[0];
  const status=mergeStatus(prior,report.status);
  const row={id,at:n.at,end:n.plan.end,context:root?'decision_snapshot':'counterfactual',status,allocation:report,
   missingOutcomes:OUTCOMES.filter(o=>!n.branches.some(e=>e.outcome===o)),branches:[]};
  reports.push(row);
  for(const e of n.branches){
   const after=new Map(budget),issues=[];
   const used=new Map(report.resources.map(r=>[r.id,r.used]));
   const completePlanSpending=report.tasks.every(t=>t.spendCoverage==='complete');
   for(const k of new Set([...budget.keys(),...used.keys(),...Object.keys(e.spent)])){
    const before=budget.get(k)??null;
    // Complete branch costs may omit a pool only if the plan declared no use.
    const spent=Object.hasOwn(e.spent,k)?e.spent[k]:e.costCoverage==='complete'&&!used.get(k)&&completePlanSpending?0:null;
    if(spent===null){after.set(k,null);issues.push({severity:'unresolved',kind:'unknown_outcome_cost',resource:k});continue;}
    if(completePlanSpending&&spent>(used.get(k)??0))issues.push({severity:'blocked',kind:'outcome_exceeds_declared_spend',resource:k});
    if(before===null&&spent>0)issues.push({severity:'unresolved',kind:'unknown_budget',resource:k});
    if(before!==null&&spent>before)issues.push({severity:'blocked',kind:'outcome_exceeds_budget',resource:k});
    after.set(k,before===null||spent>before?null:before-spent);
   }
   if(e.costCoverage==='partial')issues.push({severity:'unresolved',kind:'partial_outcome_cost'});
   const branchStatus=mergeStatus(status,issues.some(i=>i.severity==='blocked')?'blocked':issues.length?'unresolved':'conditional');
   const path=[...history,e.id],experiencedFailure=failed||e.outcome==='failure'||e.outcome==='interrupted';
   const branch={id:e.id,outcome:e.outcome,mode:e.mode,next:e.next,goal:e.goal,status:branchStatus,issues,remaining:Object.fromEntries(after),probability:null};
   row.branches.push(branch);
   if(e.next===null){
    leaves.push({path,goal:e.goal,acceptable:acceptableGoals.includes(e.goal),experiencedFailure,status:branchStatus});
   }else{
    const next=index.get(e.next);
    const nextState={status:'decision_state_only',side:state.side,asOf:next.at,regime:'uncertain',growth:{current:{roleDifferences:state.growth.current.roleDifferences}},facts:{...e.facts},paths:[],factEvidence:[]};
    const nextLoc=Object.entries(e.locations).filter(([,location])=>location!==null).map(([actor,location])=>({actor,location,source:'counterfactual position',knownAt:next.at}));
    walk(e.next,nextState,after,nextLoc,branchStatus,path,experiencedFailure);
   }
  }
 };
 // Initial capacity and location provenance must not be relabeled before validation.
 for(const l of initialLocations)if(!evidence(state,l))throw Error('invalid initial location evidence');
 walk(rootId,state,caps,initialLocations,'conditional',[],false);
 if(seen.size!==nodes.length)throw Error('unreachable node');
 const recovery=leaves.filter(l=>l.experiencedFailure&&l.acceptable);
 return {status:'declared_temporal_sequence_review',nodes:reports,leaves,
  recovery:{conditional:recovery.filter(l=>l.status==='conditional'),unresolved:recovery.filter(l=>l.status==='unresolved'),blocked:recovery.filter(l=>l.status==='blocked')},
  winProbability:null,notes:[
   'All outcomes, goals, successor facts and positions are declared assumptions; no predicted game state or probability.',
   'Conditional paths satisfy declared checks, not verified success or optimality. Missing outcomes are not impossible.',
   'Only the initial decision uses observed context. Later conditions, positions and costs must be redeclared. Travel evidence is not reused in future stages.',
   'Budgets are nonrenewable. Outcome spending cannot exceed completely declared stage spending. No cooldown refresh, inferred gold, or simulation of combat.',
   'Recovery paths are declared, not automatically discovered; counts are not robustness scores.'
  ]};
}
