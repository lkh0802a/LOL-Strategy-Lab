import {ROLES} from './tiers.mjs';
const metrics=['gold10','gold15','xp15','cs15','goldDelta'];
const families=['side','shared','role','patch','matchup','team','player','familiarity'];
const key=a=>JSON.stringify(a);
export function loadProcessBundle(data){
 if(data?.schema!==1||data.status!=='research_only'||data.scope!=='neutral_context'||!Array.isArray(data.patches)||!Array.isArray(data.champions)||!data.metrics)throw Error('지원하지 않는 연구 모델 형식');
 const models=new Map();
 for(const metric of metrics){
  const m=data.metrics[metric];
  if(!m||!Number.isFinite(m.intercept)||!Array.isArray(m.fields)||m.fields.some(k=>!families.includes(k))||!Array.isArray(m.entries)||!m.coefficients||Object.values(m.coefficients).some(v=>!Number.isFinite(v))||ROLES.some(r=>!(m.scale?.[r]>0)||!Number.isFinite(m.scale[r])))throw Error('모델 구성 오류: '+metric);
  const entries=new Map();
  for(const [k,v,n] of m.entries){
   if(!Array.isArray(k)||!['side','shared','role','patch','matchup'].includes(k[0])||!Number.isFinite(v)||!Number.isFinite(n)||n<0||entries.has(key(k)))throw Error('관측 근거 형식 오류');
   entries.set(key(k),{value:v,support:n});
  }
  models.set(metric,{...m,entries});
 }
 function estimate({role,blue,red,patchYear,patch}){
  if(!ROLES.includes(role)||blue===red||![blue,red].every(c=>data.champions.includes(c)))throw Error('미관측 챔피언 또는 잘못된 배치');
  if(!data.patches.includes(patchYear+':'+patch))throw Error('자료에서 확인되지 않은 패치');
  // Python lexical ordering of Unicode code points; Korean champion names are BMP.
  const lo=blue<red?blue:red,hi=blue<red?red:blue;
  const out={};
  for(const [metric,m] of models){
   const get=k=>m.entries.get(key(k))??{value:0,support:0};
   const diff=(a,b)=>get(a).value-get(b).value;
   const f={side:get(['side',role]).value,team:0,player:0,familiarity:0,
    shared:diff(['shared',blue],['shared',red]),role:diff(['role',role,blue],['role',role,red]),
    patch:diff(['patch',patchYear,patch,role,blue],['patch',patchYear,patch,role,red]),
    matchup:(blue===lo?1:-1)*get(['matchup',role,lo,hi]).value};
   let z=m.intercept+(m.coefficients['role:'+role]??0);
   for(const k of m.fields)z+=f[k]*((m.coefficients[k]??0)+(m.coefficients[role+':'+k]??0));
   out[metric]={blueMinusRed:z*m.scale[role],testMAE:m.testMAE?.[role]??null,
    roleSupport:[blue,red].map(c=>get(['role',role,c]).support),
    patchSupport:[blue,red].map(c=>get(['patch',patchYear,patch,role,c]).support),
    matchupSupport:get(['matchup',role,lo,hi]).support};
  }
  return out;
 }
 for(const metric of metrics){
  const examples=models.get(metric).parity;
  if(!Array.isArray(examples)||!examples.length)throw Error('검산 예시 누락');
  for(const e of examples){
   const actual=estimate(e)[metric].blueMinusRed;
   if(!Number.isFinite(e.expected)||Math.abs(actual-e.expected)>1e-6*Math.max(1,Math.abs(e.expected)))throw Error('학습 모델과 브라우저 계산 불일치');
  }
 }
 return {estimate,asOf:data.asOf,sourceThrough:data.sourceThrough,trainedThrough:data.trainedThrough,patches:[...data.patches],champions:[...data.champions],status:'research_only'};
}
