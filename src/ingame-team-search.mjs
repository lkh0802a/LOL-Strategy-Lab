import {reviewTeamAllocation} from './ingame-allocation.mjs';

const str=x=>typeof x==='string'&&x.trim().length>0;
const list=x=>Array.isArray(x)&&x.every(str)&&new Set(x).size===x.length;
const int=x=>Number.isSafeInteger(x)&&x>=0;
export const MAX_TEAM_COMBINATIONS=1000;

/**
 * Exhaustively enumerate a bounded, explicitly declared choice space.
 * Each group selects exactly one option; an empty tasks option is explicit
 * non-selection, not a safe wait or a claim that idle actors are covered.
 */
export function exploreTeamPlans({state,situations,end,groups,capacities=[],travel=[],initialLocations=[],maxCombinations=MAX_TEAM_COMBINATIONS}){
 if(!int(state?.asOf)||!int(end)||end<=state.asOf||!int(maxCombinations)||maxCombinations<1||maxCombinations>MAX_TEAM_COMBINATIONS||
    !Array.isArray(groups)||!groups.length||groups.length>20||!list(groups.map(g=>g?.id)))throw Error('invalid team search');
 const all=new Map();
 let count=1;
 for(const g of groups){
  if(!Array.isArray(g.options)||!g.options.length||g.options.length>100||!list(g.options.map(o=>o?.id)))throw Error('invalid choice group');
  count*=g.options.length;
  if(count>maxCombinations)throw Error('declared combination space exceeds limit');
  for(const o of g.options){
   if(all.has(o.id)||!Array.isArray(o.tasks)||o.tasks.length>100||!list(o.tasks.map(t=>t?.id))||
      !list(o.requires??[])||!list(o.excludes??[]))throw Error('invalid team option');
   all.set(o.id,{...o,group:g.id});
  }
 }
 for(const o of all.values()){
  const required=o.requires??[],excluded=o.excludes??[];
  if([...required,...excluded].some(id=>!all.has(id)||id===o.id)||required.some(id=>excluded.includes(id)))throw Error('invalid option dependency');
 }
 const allocationInput={state,situations,capacities,travel,initialLocations};
 // Validate each nonempty declared option, even if its dependencies never
 // permit selection. The reviewer reports feasibility; it throws on malformed tasks.
 const validation=[...all.values()].filter(o=>o.tasks.length).map((o,i)=>({id:'validate-'+i,end,coverage:'partial',tasks:o.tasks}));
 if(!validation.length)throw Error('at least one declared task is required');
 for(let i=0;i<validation.length;i+=30)reviewTeamAllocation({...allocationInput,plans:validation.slice(i,i+30)});
 const outcomes=[],pending=[];
 const visit=(depth,chosen)=>{
  if(depth<groups.length){
   for(const o of groups[depth].options)visit(depth+1,[...chosen,all.get(o.id)]);
   return;
  }
  const id='combination-'+(outcomes.length+1);
  const optionIds=chosen.map(o=>o.id),selected=new Set(optionIds);
  const issues=chosen.flatMap(o=>[
   ...(o.requires??[]).filter(x=>!selected.has(x)).map(x=>({severity:'blocked',kind:'required_option_missing',option:o.id,required:x})),
   ...(o.excludes??[]).filter(x=>selected.has(x)).map(x=>({severity:'blocked',kind:'excluded_option_selected',option:o.id,excluded:x}))
  ]);
  const tasks=chosen.flatMap((o,i)=>o.tasks.map(t=>({...t,id:'g'+i+'/'+t.id,optionId:o.id})));
  if(tasks.length>100)throw Error('combined task count exceeds review limit');
  if(issues.length){outcomes.push({id,optionIds,status:'blocked',issues,allocation:null});return;}
  if(!tasks.length){outcomes.push({id,optionIds,status:'unresolved',issues:[{severity:'unresolved',kind:'no_declared_tasks'}],allocation:null});return;}
  const entry={id,optionIds,status:null,issues:[],allocation:null};
  outcomes.push(entry);
  pending.push({entry,plan:{id,end,coverage:'complete',tasks}});
 };
 visit(0,[]);
 for(let i=0;i<pending.length;i+=30){
  const batch=pending.slice(i,i+30);
  const report=reviewTeamAllocation({...allocationInput,plans:batch.map(x=>x.plan)});
  for(let j=0;j<batch.length;j++){
   const p=report.plans[j];
   Object.assign(batch[j].entry,{status:p.status,issues:p.issues,allocation:p});
  }
 }
 const counts=Object.fromEntries(['reviewable','unresolved','blocked'].map(s=>[s,outcomes.filter(o=>o.status===s).length]));
 return {status:'declared_team_plan_search',coverage:'exhaustive_declared_combinations_only',combinationCount:count,counts,outcomes,
  reviewableIds:outcomes.filter(o=>o.status==='reviewable').map(o=>o.id),winProbability:null,notes:[
   'One option per group; groups, actors, tasks, timing, spending and dependencies are declared by the analyst.',
   'No option is silently pruned on unobserved facts. Unresolved plans remain distinct from blocked plans.',
   'Reviewable means conflict checks passed under the declarations, not tactical superiority or actual success.',
   'No inferred minimum sufficient force, payoff, global optimum or live recommendation.'
  ]};
}
