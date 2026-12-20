// Conditional function registry and path feasibility. No strategic scoring.
// Numeric Riot IDs are canonical; unknown capability is not absence.
export const FUNCTIONS=Object.freeze({
 lane_pressure:'라인 압박',lane_stability:'라인 안정성',jungle_access:'정글 접근',
 gank_setup:'갱킹 연계',scaling:'성장 전력',damage_delivery:'피해 전달',
 engage:'교전 개시',counter_engage:'받아치기',pick:'잘라먹기',poke:'포킹',
 displacement:'위치 강제',airborne:'공중에 띄우기',protection:'아군 보호',
 space_control:'공간 통제',disengage:'교전 이탈',reengage:'재교전',
 waveclear:'웨이브 처리',side_pressure:'사이드 압박',mobility:'기동',
 vision_control:'시야 통제',objective_control:'오브젝트 통제'
});
const str=x=>typeof x==='string'&&x.trim().length>0;
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const ver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const uniq=a=>new Set(a).size===a.length;
const own=(o,k)=>Object.hasOwn(o,k);
const names=a=>Array.isArray(a)&&a.every(str)&&uniq(a);
const functionId=x=>typeof x==='string'&&own(FUNCTIONS,x);
function validateProfiles(profiles,version){
 if(!Array.isArray(profiles)||!uniq(profiles.map(p=>p?.champion)))throw Error('duplicate/invalid champion profile');
 const map=new Map();
 for(const p of profiles){
  if(!id(p.champion)||!ver(p.version)||!Array.isArray(p.capabilities)||!uniq(p.capabilities.map(c=>c?.function)))throw Error('invalid champion profile');
  if(!['reference_only','patch_reviewed'].includes(p.scope))throw Error('invalid profile scope');
  if(p.scope==='patch_reviewed'&&(!str(p.reviewedBy)||!str(p.reviewedAt)))throw Error('review required');
  for(const c of p.capabilities){
   if(!functionId(c.function)||!['supported','absent','unknown'].includes(c.state)||!names(c.conditions)||!Array.isArray(c.sources)||!c.sources.length||c.sources.some(s=>!str(s)||!s.startsWith('https://')))throw Error('invalid capability');
   if(c.state!=='supported'&&c.conditions.length)throw Error('conditions only for supported function');
   if(!str(c.explanation))throw Error('mechanical explanation required');
  }
  if(p.scope==='patch_reviewed'&&p.version===version)map.set(p.champion,new Map(p.capabilities.map(c=>[c.function,c])));
 }
 return map;
}
function validatePath(path){
 if(!path||!str(path.id)||!str(path.goal)||!['초반 구도','성장 구도','교전 구도','운영 구도'].includes(path.axis)||!Array.isArray(path.stages)||!path.stages.length||path.stages.length>6)throw Error('invalid strategic path');
 const previous=new Set();
 for(const s of path.stages){
  if(!str(s.id)||previous.has(s.id)||!functionId(s.function)||!names(s.dependsOn)||!names(s.distinctFrom)||!names(s.conditions)||[...s.dependsOn,...s.distinctFrom].some(k=>!previous.has(k)))throw Error('invalid path dependency');
  if(s.allowedProviders!==undefined&&(!Array.isArray(s.allowedProviders)||!s.allowedProviders.length||!s.allowedProviders.every(id)||!uniq(s.allowedProviders)))throw Error('invalid allowed providers');
  previous.add(s.id);
 }
 return path;
}
const statusRank={possible:0,conditional:1,unassessed:2,blocked:3};
function combine(a,b){return statusRank[a]>=statusRank[b]?a:b;}
function conditionState(keys,conditions,provider){
 const missing=[],failed=[],required=[];
 for(const k of keys){
  const scoped=k.replaceAll('$provider',provider);
  required.push(scoped);
  if(!own(conditions,scoped)||conditions[scoped]===null)missing.push(scoped);
  else if(conditions[scoped]===false)failed.push(scoped);
 }
 return {status:failed.length?'blocked':missing.length?'conditional':'possible',missing,failed,required:[...new Set(required)]};
}
export function assessPaths({version,lineup,profiles=[],paths=[],conditions={}}){
 if(!ver(version)||!Array.isArray(lineup)||lineup.length>5||!lineup.every(id)||!uniq(lineup))throw Error('invalid lineup/version');
 if(!conditions||typeof conditions!=='object'||Array.isArray(conditions)||Object.values(conditions).some(x=>x!==true&&x!==false&&x!==null))throw Error('invalid scenario state');
 if(!Array.isArray(paths)||!uniq(paths.map(p=>p?.id)))throw Error('duplicate path');
 const registry=validateProfiles(profiles,version);
 const results=[];
 for(const path of paths.map(validatePath)){
  const counts={possible:0,conditional:0,unassessed:0,blocked:0},best=[];
  // Exhaustive over at most five providers per stage and six stages.
  function walk(i,chosen,pathStatus){
   if(i===path.stages.length){
    counts[pathStatus]++;
    const item={status:pathStatus,stages:[...chosen.values()]};
    best.push(item);best.sort((a,b)=>statusRank[a.status]-statusRank[b.status]);if(best.length>3)best.pop();
    return;
   }
   const stage=path.stages[i];
   for(const champion of lineup){
    if(stage.allowedProviders&&!stage.allowedProviders.includes(champion))continue;
    if(stage.distinctFrom.some(k=>chosen.get(k).champion===champion))continue;
    const cap=registry.get(champion)?.get(stage.function);
    let ownStatus=!cap||cap.state==='unknown'?'unassessed':cap.state==='absent'?'blocked':'possible';
    const cond=conditionState([...(cap?.state==='supported'?cap.conditions:[]),...stage.conditions],conditions,champion);
    ownStatus=combine(ownStatus,cond.status);
    // Dependencies describe required prerequisites, not assumed in-game success.
    for(const k of stage.dependsOn)ownStatus=combine(ownStatus,chosen.get(k).status);
    chosen.set(stage.id,{id:stage.id,champion,function:stage.function,status:ownStatus,requiredConditions:cond.required,missingConditions:cond.missing,failedConditions:cond.failed,capability:cap?.state??'unknown'});
    walk(i+1,chosen,combine(pathStatus,ownStatus));chosen.delete(stage.id);
   }
  }
  walk(0,new Map(),'possible');
  let status=best[0]?.status??'blocked';
  if((status==='blocked'||status==='unassessed')&&lineup.length<5)status='pending_picks';
  results.push({id:path.id,goal:path.goal,axis:path.axis,status,assignments:counts,examples:best,
    note:'지정된 경로의 조건부 가능성. 실제 승리 또는 성공 확률이 아님.'});
 }
 return {version,lineup,reviewedProfiles:lineup.filter(c=>registry.has(c)),paths:results,
  axes:{'초반 구도':'미평가','성장 구도':'미평가','교전 구도':'미평가','운영 구도':'미평가'},
  coins:'미평가',difficulty:'미평가',winProbability:null};
}
