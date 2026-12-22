import {ROLES} from './tiers.mjs';
export function extractPowerSignals({estimate,side,minimumRoleGames=1,minimumGoldGap=0}){
 if(estimate?.status!=='research_only'||!['B','R'].includes(side)||!Number.isInteger(minimumRoleGames)||minimumRoleGames<1||!Number.isFinite(minimumGoldGap)||minimumGoldGap<0)throw Error('invalid power evidence');
 const sign=side==='B'?1:-1;
 const rows=ROLES.map(role=>{
  const r=estimate.roles?.[role],m=r?.metrics?.gold;
  const range=m?.observedResidualRange80;
  const valid=r?.status==='estimated'&&m?.extrapolation===false&&Number.isFinite(m.blueMinusRed)&&Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<=range[1]&&['B','R'].every(s=>Number.isInteger(m.evidence?.[s]?.roleGames)&&m.evidence[s].roleGames>=minimumRoleGames);
  const gap=valid?sign*m.blueMinusRed:null;
  const bounds=valid?range.map(x=>sign*x).sort((a,b)=>a-b):null;
  const direction=!valid?'unknown':bounds[0]>minimumGoldGap&&gap>minimumGoldGap?'own_advantage':bounds[1]<-minimumGoldGap&&gap< -minimumGoldGap?'opponent_advantage':'unknown';
  const signals=['A','B','C','D'].map(objective=>({id:role+':'+objective,objective,role,status:direction==='unknown'?'unknown':(['A','D'].includes(objective)===(direction==='own_advantage'))?'supported':'unknown',source:'role_power_gold_descriptive',scope:'relative_lane_resource_opportunity_only'}));
  return {role,direction,gap,bounds,signals};
 });
 return {status:'descriptive_signals_only',rows,signals:rows.flatMap(r=>r.signals),trainedThrough:estimate.trainedThrough,notes:['Gold gap is relative, not intrinsic player strength. A/D indicate a potential target, not causal investment or exploitation benefit. B/C indicate relative disadvantage, not a proven opponent core strength. Residual ranges are descriptive, not confidence intervals.']};
}
