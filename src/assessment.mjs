import {dimensions,grades} from './draft.mjs';
import {analyzeGrowth} from './growth.mjs';
import {assessResources} from './resources.mjs';
import {assessRealization,compareExecution} from './realization.mjs';
import {analyzeResponses} from './responses.mjs';

const sides=['B','R'];
const axes=dimensions.slice(0,4);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>new Set(a).size===a.length;
const sameSet=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&unique(a)&&a.every(x=>b.includes(x));
const opp=s=>s==='B'?'R':'B';
const usable=['possible','blocked'];
// These are directions of declared tests, not the seven-point strategic grades.
function direction(b,r,negative='blocked'){
 if(b==='possible'&&r===negative)return 'B';
 if(r==='possible'&&b===negative)return 'R';
 if(b==='possible'&&r==='possible')return 'both_possible';
 if(b===negative&&r===negative)return 'both_blocked';
 return 'unassessed';
}
function summarize(cases){
 if(!cases.length)return 'unassessed';
 const ds=cases.map(c=>c.direction);
 if(ds.includes('B')&&ds.includes('R'))return 'mixed';
 if(ds.includes('unassessed'))return 'incomplete';
 if(ds.every(d=>d==='B'||d==='both_possible'||d==='both_blocked'||d==='equal')&&ds.includes('B'))return 'B';
 if(ds.every(d=>d==='R'||d==='both_possible'||d==='both_blocked'||d==='equal')&&ds.includes('R'))return 'R';
 if(ds.every(d=>d==='both_possible'||d==='equal'))return 'same_declared_status';
 if(ds.every(d=>d==='both_blocked'))return 'both_blocked';
 return 'mixed';
}
function index(rows,label,max){
 if(!Array.isArray(rows)||rows.length>max||rows.some(r=>!obj(r)||!str(r.id))||!unique(rows.map(r=>r.id)))throw Error('invalid '+label);
 return new Map(rows.map(r=>[r.id,r]));
}
function lookup(map,id,label){const x=map.get(id);if(!x)throw Error('unknown '+label+': '+id);return x;}
function assessSide(strategy,other,config,otherConfig){
 const resources=assessResources({...strategy,failure:null});
 const threats=index(config.responses??[],'response groups',20);
 const plans=new Map(resources.plans.map(p=>[p.id,p]));
 const responseReports=[];
 for(const group of threats.values()){
  lookup(plans,group.threatId,'threat plan');
  if(!Array.isArray(group.rules)||group.rules.length>20)throw Error('invalid response rule list');
  responseReports.push({id:group.id,threatId:group.threatId,...analyzeResponses({attacker:strategy,defender:other,threatId:group.threatId,rules:group.rules})});
 }
 if(!unique(responseReports.map(r=>r.threatId)))throw Error('one response group per threat');
 const primaryGroup=[...threats.values()].find(g=>g.threatId===strategy.primary);
 const realization=assessRealization({strategy,failures:config.failures??[],execution:config.execution??[],
  opponent:other,responseRules:primaryGroup?.rules??[],opponentExecution:otherConfig.execution??[]});
 const rows=resources.plans.map(p=>({id:p.id,pathId:p.pathId,goal:p.goal,axis:p.mechanics.axis,status:p.status,
  providers:p.providers,requirements:p.budget.requirements,time:p.time,
  conditions:[...new Set((p.mechanics.examples[0]?.stages??[]).flatMap(s=>s.requiredConditions))],
  missing:[...new Set((p.mechanics.examples[0]?.stages??[]).flatMap(s=>s.missingConditions))],
  failed:[...new Set((p.mechanics.examples[0]?.stages??[]).flatMap(s=>s.failedConditions))],
  responses:responseReports.find(r=>r.threatId===p.id)?.responses??null}));
 return {primary:strategy.primary,plans:rows,realization,opportunityCosts:resources.crowdingOut};
}
export function assessComposition({teams,comparisons=[],growth=null}){
 if(!obj(teams)||!sides.every(s=>obj(teams[s])&&obj(teams[s].strategy)))throw Error('two team strategies required');
 const strategies=Object.fromEntries(sides.map(s=>[s,teams[s].strategy]));
 const B=strategies.B,R=strategies.R;
 if(B.version!==R.version||B.now!==R.now||B.deadline!==R.deadline||
    !Array.isArray(B.lineup)||!Array.isArray(R.lineup)||B.lineup.some(c=>R.lineup.includes(c)))throw Error('same patch, time horizon and distinct lineups required');
 for(const side of sides){
  const t=teams[side],s=t.strategy;
  index(s.paths,'paths',20);index(s.plans,'plans',20);
  index(t.failures??[],'failure cases',12);
  if(!Array.isArray(t.execution??[])||(t.execution??[]).length>20)throw Error('execution records limit');
 }
 let growthReport=null;
 if(growth!==null){
  if(!obj(growth)||growth.current?.version!==B.version||growth.current?.at!==B.now||
      !sides.every(s=>sameSet(growth.current?.teams?.[s]?.players?.map(p=>p.champion),strategies[s].lineup)))throw Error('growth state must match analysis lineup/version/time');
  growthReport=analyzeGrowth({previous:growth.previous??null,current:growth.current,rules:growth.rules??[]});
  const derived=Object.fromEntries((growth.rules??[]).map(r=>[r.condition,growthReport.current.conditions[r.condition]??null]));
  for(const side of sides){
   const s=strategies[side];
   for(const k of Object.keys(s.conditions??{}))if(Object.hasOwn(derived,k))throw Error('growth condition override');
   strategies[side]={...s,conditions:{...s.conditions,...derived}};
  }
 }
 const reports=Object.fromEntries(sides.map(s=>[s,assessSide(strategies[s],strategies[opp(s)],teams[s],teams[opp(s)])]));
 const rows=Object.fromEntries(dimensions.map(d=>[d,{dimension:d,grade:'미평가',cases:[]}]));
 for(const c of index(comparisons,'paired comparisons',60).values()){
  if(!dimensions.includes(c.dimension)||!str(c.context)||!str(c.B)||!str(c.R))throw Error('invalid comparison');
  let b,r,d;
  if(axes.includes(c.dimension)){
   b=lookup(new Map(reports.B.plans.map(p=>[p.id,p])),c.B,'blue plan');
   r=lookup(new Map(reports.R.plans.map(p=>[p.id,p])),c.R,'red plan');
   if(b.axis!==c.dimension||r.axis!==c.dimension)throw Error('plan axis does not match comparison');
   d=direction(b.status,r.status);
   rows[c.dimension].cases.push({id:c.id,context:c.context,B:{id:b.id,status:b.status,responses:b.responses?.map(x=>({id:x.id,impact:x.impact}))??null},
     R:{id:r.id,status:r.status,responses:r.responses?.map(x=>({id:x.id,impact:x.impact}))??null},direction:d});
  }else if(c.dimension==='코인'){
   b=lookup(new Map(reports.B.realization.coin.cases.map(p=>[p.id,p])),c.B,'blue failure');
   r=lookup(new Map(reports.R.realization.coin.cases.map(p=>[p.id,p])),c.R,'red failure');
   d=direction(b.status,r.status,'no_declared_recovery');
   rows[c.dimension].cases.push({id:c.id,context:c.context,B:{id:b.id,status:b.status,retry:b.retry,switch:b.switch},
     R:{id:r.id,status:r.status,retry:r.retry,switch:r.switch},direction:d});
  }else{
   b=lookup(new Map(reports.B.realization.difficulty.own.map(p=>[p.planId,p])),c.B,'blue execution');
   r=lookup(new Map(reports.R.realization.difficulty.own.map(p=>[p.planId,p])),c.R,'red execution');
   const comparison=compareExecution(b,r);
   d=({A_no_more_demand:'B',B_no_more_demand:'R',equal_declared_metrics:'equal',tradeoff:'mixed'})[comparison.status]??'unassessed';
   rows[c.dimension].cases.push({id:c.id,context:c.context,B:{id:b.planId,status:b.status},R:{id:r.planId,status:r.status},comparison,direction:d});
  }
 }
 const summary=dimensions.map(d=>({...rows[d],direction:summarize(rows[d].cases)}));
 const notes=['선언된 비교 사례의 방향만 표시한다. 실제 조합 우위, 동등함 또는 승률이 아니다.',
  '조건부·미평가 사례는 확정 우위로 바꾸지 않는다. 비교 맥락과 실패의 동등성은 입력자의 가정이다.',
  '상대 대응 결과는 별도로 표시하며 자동 승패·등급으로 합산하지 않는다.',
  '7단계 등급은 객관적 검증과 기준 보정 전까지 미평가로 유지한다.'];
 return {version:B.version,at:B.now,deadline:B.deadline,summary,teams:reports,growth:growthReport,
  gradeScale:grades,winProbability:null,assessment:'declared_scenario_only',notes};
}
