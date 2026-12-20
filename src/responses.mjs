import {assessResources} from './resources.mjs';
// Explicit counterfactual response scenarios, not inferred counters or an equilibrium model.
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=x=>typeof x==='string'&&x.trim().length>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const states=['possible','conditional','unassessed','blocked'];
function combine(...s){return s.reduce((a,b)=>states.indexOf(a)>=states.indexOf(b)?a:b,'possible');}
function timing(response,threat,limit){
 const finish=response.time.finish;
 if(finish===null)return response.time.status==='blocked'?'blocked':'unassessed';
 // A response's impact window is explicit; never assume every counter
 // can be applied up to the final moment of the threatened plan.
 if(finish>limit)return 'blocked';
 if(threat.time.finish===null)return 'unassessed';
 return finish<=threat.time.finish?'possible':'blocked';
}
function requiredConditions(plan){
 return new Set((plan.mechanics.examples[0]?.stages??[]).flatMap(s=>s.requiredConditions));
}
export function analyzeResponses({attacker,defender,threatId,rules=[]}){
 if(!obj(attacker)||!obj(defender)||!str(threatId)||attacker.version!==defender.version||
    attacker.now!==defender.now||!Array.isArray(attacker.lineup)||!Array.isArray(defender.lineup)||
    attacker.lineup.some(c=>defender.lineup.includes(c)))throw Error('incompatible opposing scenarios');
 if(!Array.isArray(rules)||new Set(rules.map(r=>r?.id)).size!==rules.length)throw Error('duplicate response rules');
 const before=assessResources({...attacker,primary:threatId,failure:null});
 const defense=assessResources({...defender,failure:null});
 const threat=before.primary,targets=requiredConditions(threat);
 const responses=[];
 for(const r of rules){
  if(!obj(r)||!str(r.id)||!str(r.explanation)||!str(r.responsePlanId)||
     !integer(r.latestImpactAt)||r.latestImpactAt<attacker.now||
     !obj(r.effects)||!Object.keys(r.effects).length||
     Object.entries(r.effects).some(([k,v])=>!targets.has(k)||(v!==false&&v!==null)))throw Error('invalid response effects or timing');
  const candidate=defense.plans.find(p=>p.id===r.responsePlanId);
  if(!candidate)throw Error('unknown response plan');
  const window=timing(candidate,threat,r.latestImpactAt);
  const feasibility=combine(candidate.status,window);
  // Assess the asserted counterfactual separately from whether the defense
  // can actually deliver it. No implicit state transitions or spending.
  const after=assessResources({...attacker,primary:threatId,failure:null,
    conditions:{...attacker.conditions,...r.effects}});
  const impact=threat.status==='blocked'?'threat_already_blocked':
    threat.status==='unassessed'?'threat_unassessed':
    feasibility==='blocked'?'response_blocked':
    feasibility==='unassessed'?'response_unassessed':
    after.primary.status==='blocked'?
      (threat.status==='possible'&&feasibility==='possible'?'scenario_block':'conditional_block'):
    after.primary.status===threat.status?'no_status_change':'scenario_degradation';
  const spending=assessResources({...defender,primary:r.responsePlanId,failure:null});
  const alternatives=before.plans.filter(p=>p.id!==threatId).map(p=>{
   const changed=after.plans.find(a=>a.id===p.id);
   return {id:p.id,pathId:p.pathId,before:p.status,ifResponseDelivered:changed.status};
  });
  const displaced=spending.crowdingOut===null?null:spending.crowdingOut.filter(c=>c.lostFunding&&
    defense.plans.find(p=>p.id===c.id).status==='possible').map(c=>c.id);
  responses.push({id:r.id,responsePlanId:r.responsePlanId,explanation:r.explanation,
   responseStatus:feasibility,mechanicsAndBudget:candidate.status,window,
   impact,assumedEffects:r.effects,threatIfDelivered:after.primary.status,
   alternativesIfDelivered:alternatives,responseCost:candidate.budget.requirements,
   displacedDefensePlansIfFunded:displaced,
   timing:{responseFinish:candidate.time.finish,latestImpactAt:r.latestImpactAt,threatFinish:threat.time.finish}});
 }
 return {threat,defenderPlans:defense.plans,responses,
  coverage:'declared_scenarios_only',initiative:'미평가',coins:'미평가',difficulty:'미평가',winProbability:null,
  note:'대응 효과는 명시된 반사실 가정이다. 규칙이 없다는 것은 대응 수단이 없다는 뜻이 아니며 실제 성공·전략 우위·최적 대응을 추정하지 않는다.'};
}
