// Synthetic IDs and assumptions: this is NOT a real champion composition.
export function exampleScenario(){
 const version='1.2.3';
 const specs=[['early','초반 구도','lane_pressure'],['growth','성장 구도','scaling'],['fight','교전 구도','engage'],['macro','운영 구도','side_pressure']];
 function team(side,offset){
  const lineup=Array.from({length:5},(_,i)=>String(offset+i+1));
  const paths=specs.map(([id,axis,fn])=>({id,axis,goal:'가상 '+axis+' 목표',stages:[{id:'s',function:fn,dependsOn:[],distinctFrom:[],conditions:['$provider.ready']}]}));
  const profiles=specs.map(([, ,fn],i)=>({champion:lineup[i],version,scope:'patch_reviewed',reviewedBy:'synthetic fixture',reviewedAt:'2026-01-01',capabilities:[{function:fn,state:'supported',conditions:[],sources:['https://example.com/fixture'],explanation:'가상 기능'}]}));
  const plans=specs.map(([id],i)=>({id,pathId:id,providers:{s:lineup[i]},duration:10,investments:id==='fight'?[{pool:'gold',recipient:lineup[i],amount:7}]:id==='macro'?[{pool:'gold',recipient:lineup[i],amount:5}]:[]}));
  const conditions=Object.fromEntries(lineup.map(c=>[c+'.ready',true]));
  if(side==='R')conditions[lineup[0]+'.ready']=false;
  if(side==='B')conditions[lineup[1]+'.ready']=null;
  conditions.vision=true;
  const failureConditions={...conditions,[lineup[2]+'.ready']:false};
  return {strategy:{version,lineup,profiles,paths,plans,pools:[{id:'gold',owner:'team',unit:'gold',available:10}],conditions,primary:'fight',now:0,deadline:60},
   failures:[{id:'failed-fight',description:'가상의 교전 실패',acceptablePathIds:['fight','macro'],failure:{elapsed:10,spent:[{pool:'gold',recipient:lineup[2],amount:side==='B'?4:7}],poolChanges:{},conditions:failureConditions}}],
   execution:[{planId:'fight',context:'가상 동일 교전 과업',coverage:'complete',basis:'synthetic fixture',tasks:[{id:'execute',actors:[lineup[2]],information:['vision'],reactionWindowMs:side==='B'?200:100,positionToleranceUnits:side==='B'?50:30,simultaneousActors:1}]}]};
 }
 return {teams:{B:team('B',900000),R:team('R',900005)},comparisons:[
 ...specs.map(([id,dimension])=>({id,dimension,context:'가상 동일 구도 목표',B:id,R:id})),
 {id:'recovery',dimension:'코인',context:'가상 교전 실패 후 대안',B:'failed-fight',R:'failed-fight'},
 {id:'execution',dimension:'난이도',context:'가상 동일 교전 과업',B:'fight',R:'fight'}]};
}
