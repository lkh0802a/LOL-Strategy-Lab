import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {draftState} from './draft.mjs';
import {ROLES} from './tiers.mjs';
import {swapOptions} from './swap-options.mjs';
import {evaluateDraft,teamInput} from './draft-evaluator.mjs';
import {generateDraftScenarios} from './draft-scenarios.mjs';
import {compareMatchedPower} from './draft-power-comparison.mjs';
import {buildStrategicTiers} from './draft-policy.mjs';
const sides=['B','R'],metrics=['gold','xp','cs'];
const text=x=>typeof x==='string'&&x.trim().length>0;
const same=(a,b)=>a.length===b.length&&[...a].sort().every((v,i)=>v===[...b].sort()[i]);
const script=fileURLToPath(new URL('../pipeline/role_power_infer.py',import.meta.url));

export function runPowerInference({bundlePath,request,python='python3',timeoutMs=20000}){
 if(!text(bundlePath))throw Error('Local role power bundle required');
 return new Promise((resolve,reject)=>{
  const child=spawn(python,[script,bundlePath],{stdio:['pipe','pipe','pipe']});
  let output='',size=0,finished=false;
  const timer=setTimeout(()=>{child.kill();finish(Error('Power inference timed out'));},timeoutMs);
  function finish(error,value){if(finished)return;finished=true;clearTimeout(timer);error?reject(error):resolve(value);}
  child.on('error',e=>finish(e));
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',c=>{size+=Buffer.byteLength(c,'utf8');if(size>8_000_000){child.kill();finish(Error('Power output limit'));}else output+=c;});
  child.stderr.resume();
  child.stdin.on('error',e=>finish(e));
  child.on('close',code=>{if(code!==0)return finish(Error('Local power inference failed'));try{finish(null,JSON.parse(output));}catch(e){finish(e);}});
  child.stdin.end(JSON.stringify(request));
 });
}

// Scenario inputs are hypotheses, not automatic predictions of future picks.
// Only completed legal continuations are scored by the full-lineup model.
export async function evaluateDraftPower({input,officialCatalog,context,scenarios,bundlePath,infer=runPowerInference}){
 const result=evaluateDraft(input);
 if(result.status==='complete')return result;
 const {draft,teams={}}=input;
 if(!Array.isArray(scenarios)||!scenarios.length||scenarios.length>48||new Set(scenarios.map(s=>s?.id)).size!==scenarios.length)throw Error('1–48 unique scenarios required');
 if(officialCatalog?.patch!==draft.version||!officialCatalog.complete||!Array.isArray(officialCatalog.champions))throw Error('Matching official catalog required');
 const names=officialCatalog.champions.map(c=>c.name);
 const ids=draft.catalog.map(c=>c.id);
 if(!draft.catalogComplete||!same(ids,names))throw Error('Full official Korean champion catalog required');
 if(!context||!text(context.day)||!text(context.patch)||!text(context.patchMappingBasis)||!text(context.identityBasis)||!text(context.region)||!text(context.blue)||!text(context.red))throw Error('Explicit source context and patch mapping evidence required');
 const state=draftState(draft);
 const candidates=new Set(result.rows.map(r=>r.id));
 const team=Object.fromEntries(sides.map(s=>[s,teamInput(draft,teams,s)]));
 const prepared=scenarios.map(s=>{
  if(!s||!text(s.id)||!candidates.has(s.candidate)||!Array.isArray(s.continuation)||s.continuation.length!==19-draft.actions.length)throw Error('Full continuation required for evaluated candidate');
  const seq=[...draft.actions,s.candidate,...s.continuation];
  if(seq.some(c=>!ids.includes(c)))throw Error('Unknown champion in scenario');
  const after=draftState({...draft,actions:seq});
  const readiness={};
  for(const side of sides){
   const lineup=s[side];
   if(!lineup||Object.keys(lineup).length!==5||!ROLES.every(r=>Object.hasOwn(lineup,r))||!same(Object.values(lineup),after.picks[side]))throw Error('Lineup must match legal completed picks');
   const q=swapOptions({...team[side],picks:after.picks[side],current:lineup});
   readiness[side]=['ready','conditional','excluded'].find(k=>q[k].some(r=>r.isCurrent))??'blocked';
  }
  const blocked=sides.some(t=>['excluded','blocked'].includes(readiness[t]));
  return {id:s.id,candidate:s.candidate,B:s.B,R:s.R,readiness,blocked};
 });
 const valid=prepared.filter(s=>!s.blocked);
 const response=valid.length?await infer({bundlePath,request:{context,scenarios:valid.map(({id,B,R})=>({id,B,R}))}}):null;
 if(response&&(response.status!=='research_only'||!Array.isArray(response.rows)||!same(response.rows.map(r=>r.id),valid.map(s=>s.id))))throw Error('Power response coverage mismatch');
 const estimates=new Map((response?.rows??[]).map(r=>[r.id,r.estimate]));
 const sign=state.next.side==='B'?1:-1;
 const byCandidate=new Map(result.rows.map(r=>[r.id,[]]));
 for(const s of prepared){
  const estimate=estimates.get(s.id);
  if(!s.blocked&&estimate?.status!=='research_only')throw Error('Missing estimate');
  const roles=estimate?Object.fromEntries(ROLES.map(role=>{
   const r=estimate.roles?.[role];
   if(r?.status!=='estimated'||r.blue!==s.B[role]||r.red!==s.R[role])throw Error('Mismatched model role assignment');
   return [role,Object.fromEntries(metrics.map(m=>{
    const x=r.metrics?.[m];
    if(!x||!Number.isFinite(x.blueMinusRed)||!Array.isArray(x.observedResidualRange80)||x.observedResidualRange80.length!==2||!x.observedResidualRange80.every(Number.isFinite)||x.observedResidualRange80[0]>x.observedResidualRange80[1])throw Error('Invalid model metric');
    return [m,{ownMinusEnemy:sign*x.blueMinusRed,observedResidualRange80:x.observedResidualRange80.map(v=>v*sign).sort((a,b)=>a-b),extrapolation:x.extrapolation!==false,evidence:x.evidence,mode:x.mode}];
   }))];
  })):null;
  byCandidate.get(s.candidate).push({...s,status:s.blocked?'excluded':sides.every(t=>s.readiness[t]==='ready')?'confirmed_lineup_scenario':'conditional_lineup_scenario',roles});
 }
 const evaluated={...result,rows:result.rows.map(r=>({...r,power:{status:byCandidate.get(r.id).length?'declared_full_lineup_scenarios':'unassessed',scenarios:byCandidate.get(r.id)}})),
  powerModel:response?{status:'research_only',bundleSha256:response.bundleSha256,sourceAgeDays:response.sourceAgeDays,calibrationAgeDays:response.calibrationAgeDays,context}:null,
  notes:[...result.notes.filter(n=>!n.startsWith('No model power')),'Power scenarios are explicit legal completions, not predicted draft paths. Conditional readiness does not establish proficiency.','No cross-candidate rank: declared scenarios need not have comparable opponent responses or completion coverage. Resource estimates are not total power or win probabilities.']};
 const matched={...evaluated,matchedPower:compareMatchedPower(evaluated)};
 return {...matched,strategicTiers:buildStrategicTiers(matched,input.policy)};
}

export async function evaluateGeneratedDraftPower({input,officialCatalog,context,generation={},bundlePath,infer=runPowerInference}){
 if(!Array.isArray(input?.candidates)||!input.candidates.length)throw Error('Explicit candidates required for automatic scenarios');
 const params={draft:input.draft,teams:input.teams,candidates:input.candidates,priorities:generation.priorities,perCandidate:generation.perCandidate,nodeBudget:generation.nodeBudget,branchLimit:generation.branchLimit};
 const responses=generation.opponentLineups;
 let generated;
 if(responses===undefined)generated=generateDraftScenarios(params);
 else{
  if(!Array.isArray(responses)||responses.length<1||responses.length>4||responses.some(r=>!r||!ROLES.every(p=>Object.hasOwn(r,p)))||new Set(responses.map(r=>JSON.stringify(ROLES.map(p=>r[p])))).size!==responses.length)throw Error('1–4 distinct opponent lineups required');
  const quota=generation.perCandidate??Math.floor(4/responses.length);
  if(!Number.isInteger(quota)||quota<1||quota*responses.length>4)throw Error('At most four scenarios per candidate across opponent lineups');
  const blocks=responses.map(opponentLineup=>generateDraftScenarios({...params,opponentLineup,perCandidate:quota}));
  generated={status:'matched_opponent_sample',actor:blocks[0].actor,scenarios:blocks.flatMap(b=>b.scenarios).map((s,i)=>({...s,id:'scenario-'+(i+1)})),coverage:blocks.map(b=>({opponent:b.fixedOpponent,candidates:b.coverage})),limits:{perCandidatePerResponse:quota,responseCount:responses.length},notes:['Same declared opponent lineups searched for every candidate; coverage can differ because of legality, readiness or budget.']};
 }
 const result=generated.scenarios.length?await evaluateDraftPower({input,officialCatalog,context,scenarios:generated.scenarios,bundlePath,infer}):evaluateDraft(input);
 const evaluated={...result,scenarioGeneration:generated,notes:[...(result.notes??[]),'Automatically generated paths are bounded samples, not a prediction or exhaustive opponent coverage. No sample does not establish impossibility.']};
 return evaluated.status==='complete'?evaluated:{...evaluated,strategicTiers:buildStrategicTiers(evaluated,input.policy)};
}
