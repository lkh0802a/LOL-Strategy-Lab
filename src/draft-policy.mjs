const METRICS=['gold','xp','cs'];
const text=x=>typeof x==='string'&&x.trim().length>0;
const list=(v,max)=>Array.isArray(v)&&v.length<=max&&v.every(text)&&new Set(v).size===v.length;
const gateOrder=['reviewable','required_goal_unresolved','completion_vulnerable','response_unresolved','readiness_unresolved','required_goal_deniable','required_goal_lost','excluded'];
const timingRank={secured:3,no_intervening_enemy_removal:2,exposed_before_next_pick:1,removed:0,fearless_excluded:0,no_pick_remaining:0};
const scalar=v=>Number.isFinite(v)?[v,v]:null;
const direction={success:1,failure:0};
const defense={guaranteed:1,deniable:0};
const range=x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)&&x[0]<=x[1]?x:null;

// All policy axes are declared preferences. None is a fitted utility weight.
export function normalizeDraftPolicy(policy={},watched=[]){
 if(!policy||typeof policy!=='object'||Array.isArray(policy)||Object.keys(policy).some(k=>!['optionalGoals','opponentDefense','preserveCards','denyCards','resourceMetrics'].includes(k)))throw Error('Invalid draft policy');
 const p={optionalGoals:policy.optionalGoals??true,opponentDefense:policy.opponentDefense??false,preserveCards:policy.preserveCards??[],denyCards:policy.denyCards??[],resourceMetrics:policy.resourceMetrics??[]};
 if(typeof p.optionalGoals!=='boolean'||typeof p.opponentDefense!=='boolean'||!list(p.preserveCards,20)||!list(p.denyCards,20)||!list(p.resourceMetrics,3)||p.resourceMetrics.some(m=>!METRICS.includes(m)))throw Error('Invalid policy preferences');
 if([...p.preserveCards,...p.denyCards].some(c=>!watched.includes(c)))throw Error('Policy cards must be watched');
 return p;
}
function classify(row,opp){
 if(row.status==='excluded')return 'excluded';
 if(opp?.goalChanges.some(g=>g.required&&g.after.status==='lost'))return 'required_goal_lost';
 const execution=row.executableObjectives?.status;
 if(execution==='deniable_even_optimistic')return 'required_goal_deniable';
 if(row.status==='readiness_unresolved')return 'readiness_unresolved';
 if(row.status==='completion_vulnerable')return 'completion_vulnerable';
 if(execution&&execution!=='confirmed')return 'required_goal_unresolved';
 if(row.status==='response_unresolved')return 'response_unresolved';
 return row.status==='constraint_reviewable'?'reviewable':'response_unresolved';
}
function dominance(a,b,axes){
 let strict=false;
 for(const axis of axes){
  const x=a.evidence[axis.id],y=b.evidence[axis.id];
  if(!x||!y||x[0]<y[1])return false;
  if(x[0]>y[1]||x[1]>y[1])strict=true;
 }
 return strict;
}
function responseKey(group){
 return JSON.stringify([['top','jng','mid','bot','sup'].map(r=>group.opponent?.[r]),group.ownReadiness,group.opponentReadiness]);
}
export function buildStrategicTiers(result,policy={}){
 if(!result||!['B','R'].includes(result.actor)||!Array.isArray(result.rows)||!result.opportunity)throw Error('Integrated draft evaluation required');
 const p=normalizeDraftPolicy(policy,result.opportunity.watched);
 const actor=result.actor,enemy=result.enemy;
 const opp=new Map(result.opportunity.rows.map(r=>[r.id,r]));
 const optionalIds=[...new Set(result.rows.flatMap(r=>(r.objectives??[]).filter(g=>!g.required).map(g=>g.id)))];
 const axes=[];
 const add=(id,kind,extra={})=>axes.push({id,kind,...extra});
 if(p.optionalGoals)for(const id of optionalIds)add('goal:'+id,'optional_goal',{goal:id});
 if(p.opponentDefense)add('enemyDefense','opponent_confirmed_defense');
 for(const card of p.preserveCards)add('preserve:'+card,'preserve_own_option',{card});
 for(const card of p.denyCards)add('deny:'+card,'deny_enemy_option',{card});
 // Only confirmed own lineups; conditional enemy scenarios remain distinct groups.
 // A candidate must cover every selected group, including groups sampled for
 // only one candidate. Missing evidence blocks ranking on the chosen axes.
 const groups=[...(result.matchedPower?.matched??[]),...(result.matchedPower?.unmatched??[])].filter(g=>g.ownReadiness==='ready');
 for(const metric of p.resourceMetrics){
  if(!groups.length)add('resource:'+metric+':missing','resource_unavailable',{metric});
  else for(const g of groups)add('resource:'+metric+':'+responseKey(g),'matched_resource',{metric,response:responseKey(g),opponent:g.opponent,opponentReadiness:g.opponentReadiness});
 }
 // Explicitly requested opponent assignments with no confirmed own sample
 // must not vanish from the resource coverage denominator.
 if(result.scenarioGeneration?.status==='matched_opponent_sample'){
  for(const [i,g] of result.scenarioGeneration.coverage.entries()){
   if(!groups.some(x=>['top','jng','mid','bot','sup'].every(r=>x.opponent?.[r]===g.opponent?.[r])))
    for(const metric of p.resourceMetrics)add('resource:'+metric+':unsampled:'+i,'resource_unavailable',{metric,opponent:g.opponent});
  }
 }
 const rows=result.rows.map(r=>{
  const o=opp.get(r.id),gate=classify(r,o),evidence={};
  for(const a of axes){
   let value=null;
   if(a.kind==='optional_goal'){
    const g=r.objectives?.find(g=>g.id===a.goal);
    const immediate=o?.goalChanges.find(g=>g.id===a.goal)?.after.status;
    value=immediate==='fulfilled'?[1,1]:immediate==='lost'?[0,0]:result.coverage.catalogComplete?scalar(direction[g?.status]):null;
   }
   if(a.kind==='opponent_confirmed_defense'){
    const v=defense[r.defense?.[enemy]?.confirmed];
    value=Number.isFinite(v)?scalar(1-v):null;
   }
   if(a.kind==='preserve_own_option'||a.kind==='deny_enemy_option'){
    const own=a.kind==='preserve_own_option',v=timingRank[o?.cards.find(c=>c.card===a.card)?.teams[own?actor:enemy]?.after.status];
    value=Number.isFinite(v)?scalar(own?v:3-v):null;
   }
   if(a.kind==='matched_resource'){
    const g=groups.find(g=>responseKey(g)===a.response),t=g?.candidates.find(c=>c.id===r.id)?.metrics?.[a.metric]?.team;
    if(t?.total>0&&t.supported===t.total)value=range(t.range);
   }
   evidence[a.id]=value;
  }
  return {id:r.id,gate,evidence,missingAxes:axes.filter(a=>!evidence[a.id]).map(a=>a.id),layer:null,dominatedBy:[]};
 });
 // No global rank across gates. In particular, unverified readiness is not
 // proof of inability and a deniable goal is not impossible on all paths.
 for(const gate of gateOrder){
  let rest=rows.filter(r=>r.gate===gate&&gate==='reviewable'&&axes.length&&!r.missingAxes.length);
  for(const r of rest)r.dominatedBy=rest.filter(q=>q!==r&&dominance(q,r,axes)).map(q=>q.id);
  let layer=1;
  while(rest.length){
   const front=rest.filter(r=>!rest.some(q=>q!==r&&dominance(q,r,axes)));
   if(!front.length)throw Error('Non-acyclic preference relation');
   for(const r of front)r.layer=layer;
   const removed=new Set(front);rest=rest.filter(r=>!removed.has(r));layer++;
  }
 }
 return {status:'policy_scoped_tiers',policy:p,axes,rows,groups:gateOrder.map(gate=>({gate,candidates:rows.filter(r=>r.gate===gate).map(r=>r.id)})).filter(g=>g.candidates.length),
  coverage:{evaluated:rows.length,layered:rows.filter(r=>r.layer!==null).length,legal:result.coverage.legal,completeCatalog:result.coverage.catalogComplete},
  notes:['Gates describe constraint evidence, not absolute strength. Only reviewable candidates with complete declared preference evidence receive Pareto layers.','Unknown values are not zero. No axes means no strategic layer. No comparisons across readiness gates.','Resource dominance requires every sampled range to be no worse than the other range under the same opponent assignment; this is descriptive, not statistical certainty.','Option timing is rule-level exposure, not expected utility. No numeric weights or win probability.']};
}
