import {draftState} from './draft.mjs';
import {dynamicTiers} from './tiers.mjs';
import {guardDraft} from './roster-draft-guard.mjs';
import {swapOptions} from './swap-options.mjs';
// Tactical goal search: not a win-probability minimax.
const text=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>new Set(a).size===a.length;
const other=s=>s==='B'?'R':'B';
const validList=(a,max)=>Array.isArray(a)&&a.length<=max&&a.every(text)&&unique(a);
export const BAN_CLASSES=['확보·제거 대상','우위 유지 대상','대응 가능 대상'];
function terminal(state,actions,goal,format,history){
 const picked=new Set(state.picks[goal.target]);
 if(goal.cards.every(c=>picked.has(c)))return 'secured';
 const missing=goal.cards.filter(c=>!picked.has(c));
 const used=new Set(state.used);
 const excluded= new Set(format==='hard'?[...state.excluded.B,...state.excluded.R]:format==='soft'?state.excluded[goal.target]:[]);
 if(missing.some(c=>used.has(c)||excluded.has(c)))return 'denied';
 const remaining=state.order.slice(actions.length,goal.deadlineStep).filter(s=>s.kind==='pick'&&s.side===goal.target).length;
 if(missing.length>remaining)return 'denied';
 if(actions.length>=goal.deadlineStep)return 'denied';
 return null;
}
function resultFor(outcome,goal){
 return (outcome==='secured')===(goal.kind==='secure')?'success':'failure';
}
function search({format,history,firstSide,catalog,actions,goal,actor,maxDepth,nodeLimit,complete}){
 const cache=new Map();let nodes=0,cutoff=false;
 function walk(seq,depth){
  const state=draftState({format,history,firstSide,actions:seq});
  const end=terminal(state,seq,goal,format,history);
  if(end)return {status:resultFor(end,goal),line:[]};
  if(depth===0||nodes>=nodeLimit){cutoff=true;return {status:'unknown',line:[]};}
  // The picked/banned order up to this point is part of the state.
  const key=JSON.stringify(seq);
  if(cache.has(key))return cache.get(key);
  nodes++;
  const next=state.next;
  if(!next)return {status:'unknown',line:[]};
  const legal=catalog.filter(c=>state.allowed(c)).sort((a,b)=>Number(goal.cards.includes(b))-Number(goal.cards.includes(a))||a.localeCompare(b,'ko'));
  if(!legal.length)return {status:'unknown',line:[]};
  const maximizing=next.side===actor,wanted=maximizing?'success':'failure',opposite=maximizing?'failure':'success';
  let unknown=false,example=null;
  for(const c of legal){
   const child=walk([...seq,c],depth-1);
   const line=[{side:next.side,kind:next.kind,champion:c},...child.line];
   if(child.status===wanted){const r={status:wanted,line};cache.set(key,r);return r;}
   if(child.status==='unknown')unknown=true;
   else if(!example)example=line;
   if(nodes>=nodeLimit){unknown=true;cutoff=true;break;}
  }
  // A universal conclusion requires the entire legal action space.
  const r=unknown||!complete?{status:'unknown',line:[]}:{status:opposite,line:example??[]};
  cache.set(key,r);return r;
 }
 const value=walk(actions,maxDepth);
 return {...value,nodes,cutoff};
}
export function recommendDraft({draft,goal,candidates=[],maxDepth=3,nodeLimit=400,banPriorities=[]}={}){
 if(!draft||!Array.isArray(draft.actions)||!Array.isArray(draft.catalog))throw Error('드래프트 입력 필요');
 if(!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>5||!Number.isInteger(nodeLimit)||nodeLimit<1||nodeLimit>2000)throw Error('탐색 한도 오류');
 const {format='normal',history=[],firstSide='B',actions,catalogComplete=false}=draft;
 const state=draftState({format,history,firstSide,actions}),tier=dynamicTiers(draft);
 if(!state.next)return {status:'complete',rows:[],shortlist:[]};
 const actor=state.next.side;
 const ids=draft.catalog.map(c=>c.id);
 if(!goal||!['secure','deny'].includes(goal.kind)||!validList(goal.cards,5)||!goal.cards.length||
   !goal.cards.every(c=>ids.includes(c))||!Number.isInteger(goal.deadlineStep)||goal.deadlineStep<=actions.length||goal.deadlineStep>20)
  throw Error('목표 카드(1~5개)와 종료 선택 번호를 확인하세요');
 const target=goal.kind==='secure'?actor:other(actor);
 goal={kind:goal.kind,cards:[...goal.cards],deadlineStep:goal.deadlineStep,target};
 if(!validList(candidates,12)||candidates.some(c=>!ids.includes(c)||!state.allowed(c)))throw Error('비교할 합법 후보를 최대 12개 입력하세요');
 if(!Array.isArray(banPriorities)||banPriorities.length>250||!unique(banPriorities.map(p=>p?.id))||
   banPriorities.some(p=>!p||!ids.includes(p.id)||!BAN_CLASSES.includes(p.class)||!text(p.basis)))throw Error('초반 밴 분류 입력 오류');
 const selected=candidates.length?candidates:tier.rows.filter(r=>r.group==='opponent_restricted'||r.declaredLayer===1||goal.cards.includes(r.id)).slice(0,8).map(r=>r.id);
 const prior=new Map(banPriorities.map(p=>[p.id,p]));
 const initialOutcome=terminal(state,actions,goal,format,history);
 const rows=[];
 for(const id of selected){
  const row=tier.rows.find(r=>r.id===id);
  const result=search({format,history,firstSide,catalog:ids,actions:[...actions,id],goal,actor,maxDepth,nodeLimit,complete:catalogComplete});
  const interpretation=result.status==='unknown'?'미확인':catalogComplete?(result.status==='success'?'목표 달성 가능(대항 탐색)':'상대가 목표 저지 가능'):(result.status==='success'?'제한 목록 내 목표 경로':'제한 목록 내 저지 경로');
  rows.push({id,group:row.group,declaredLayer:row.declaredLayer,banClass:actions.length<6?prior.get(id)??null:null,
   status:result.status,interpretation,line:result.line,nodes:result.nodes,cutoff:result.cutoff,reasons:row.reasons});
 }
 // Do not elevate a role-blocked or unknown composition into a recommendation.
 const shortlist=rows.filter(r=>!initialOutcome&&catalogComplete&&r.status==='success'&&['feasible','opponent_restricted'].includes(r.group)).map(r=>r.id);
 return {status:'tactical_goal_only',actor,phase:tier.phase,goal,initialOutcome,rows,shortlist,catalogComplete,
  candidateCoverage:{compared:rows.length,legal:tier.rows.length,explicit:candidates.length>0},maxDepth,nodeLimit,
  notes:['목표 카드 묶음의 확보/저지 여부만 분석하며 승리 확률이나 조합의 전략적 우위를 산출하지 않습니다.',
   '완전 목록에서 목표 성공은 탐색된 규칙상 대항 선택을 고려한 결과입니다. 깊이 또는 노드 한도에 도달한 경우 미확인입니다.',
   '후보 목록이 불완전하면 전체 상대 대응을 보장할 수 없습니다. 예시 선택열은 하나의 경로이며 상대의 실제 의도가 아닙니다.',
   '포지션 제약은 독립적 완성 가능성 검사입니다. 후속 상대의 포지션 합리성은 가정하지 않습니다.']};
}

// Joint tactical goals: one shared continuation must satisfy every required
// goal. Optional goals remain independent evidence; never sum guarantees.
// A deny goal means preventing the complete target bundle, not every member.
export function searchGoalPortfolio({draft,goals,candidates,maxDepth=3,nodeLimit=400,rosterConstraint=null}={}){
 if(!draft||!Array.isArray(draft.catalog)||!Array.isArray(draft.actions))throw Error('Draft required');
 if(!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>5||!Number.isInteger(nodeLimit)||nodeLimit<1||nodeLimit>2000)throw Error('Search limit');
 const {format='normal',history=[],firstSide='B',actions,catalogComplete=false}=draft;
 const ids=draft.catalog.map(c=>c.id);
 if(!validList(ids,250)||typeof catalogComplete!=='boolean')throw Error('Invalid catalog');
 const state=draftState({format,history,firstSide,actions});
 if(!state.next)return {status:'complete',rows:[]};
 if(catalogComplete&&[...state.used,...state.excluded.B,...state.excluded.R].some(c=>!ids.includes(c)))throw Error('Incomplete declared catalog');
 const actor=state.next.side;
 if(!validList(candidates,12)||!candidates.length||candidates.some(c=>!ids.includes(c)||!state.allowed(c)))throw Error('Explicit legal candidates required');
 if(!Array.isArray(goals)||!goals.length||goals.length>4||!unique(goals.map(g=>g?.id))||goals.some(g=>!g||!text(g.id)||!['secure','deny'].includes(g.kind)||!validList(g.cards,5)||!g.cards.length||g.cards.some(c=>!ids.includes(c))||!Number.isInteger(g.deadlineStep)||g.deadlineStep<=actions.length||g.deadlineStep>20))throw Error('Invalid portfolio goals');
 const required=goals.filter(g=>g.required===true).map(g=>({...g,target:g.kind==='secure'?actor:other(actor)}));
 if(!required.length)return {status:'no_required_goals',actor,rows:candidates.map(id=>({id,status:'not_requested',nodes:0,cutoff:false,line:[]}))};
 if(rosterConstraint!==null){
  if(!rosterConstraint||!['confirmed','possible'].includes(rosterConstraint.mode))throw Error('Invalid roster constraint mode');
  swapOptions({picks:state.picks[actor],roster:rosterConstraint.roster,readiness:rosterConstraint.readiness,allowed:rosterConstraint.allowed});
 }
 const relevant=new Set(required.flatMap(g=>g.cards));
 // Freeze each outcome at its own deadline. Later picks cannot retroactively
 // rescue a failed secure goal or invalidate a completed deny goal.
 function outcomes(seq,st){
  return required.map(g=>{
   const prefix=seq.length>g.deadlineStep?seq.slice(0,g.deadlineStep):seq;
   const gs=prefix===seq?st:draftState({format,history,firstSide,actions:prefix});
   const end=terminal(gs,prefix,g,format,history);
   return {id:g.id,status:end?resultFor(end,g):'pending'};
  });
 }
 const rows=candidates.map(id=>{
  let nodes=0,cutoff=false;
  const cache=new Map();
  function walk(seq,depth){
   const st=draftState({format,history,firstSide,actions:seq});
   const values=outcomes(seq,st);
   if(values.some(x=>x.status==='failure'))return {status:'failure',line:[],outcomes:values};
   if(rosterConstraint&&st.picks[actor].length===5){
    const q=swapOptions({picks:st.picks[actor],roster:rosterConstraint.roster,readiness:rosterConstraint.readiness,allowed:rosterConstraint.allowed});
    if(!q.ready.length&&(rosterConstraint.mode==='confirmed'||!q.conditional.length))return {status:'failure',line:[],outcomes:values,completion:'blocked_in_mode'};
   }
   if(values.every(x=>x.status==='success')){
    if(!rosterConstraint||st.picks[actor].length===5)return {status:'success',line:[],outcomes:values,completion:rosterConstraint?'complete':null};
    // Goals are irrevocably satisfied; reuse exact grouped readiness search
    // for the remaining draft with the same per-candidate node budget.
    if(!catalogComplete||nodes>=nodeLimit){cutoff=true;return {status:'unknown',line:[],outcomes:values,completion:'unknown'};}
    const g=guardDraft({catalog:ids,catalogComplete,format,history,actions:seq,firstSide,own:actor,roster:rosterConstraint.roster,readiness:rosterConstraint.readiness,allowed:rosterConstraint.allowed,readinessMode:rosterConstraint.mode,nodeBudget:Math.max(1,nodeLimit-nodes)});
    nodes+=Math.max(1,g.nodes);
    cutoff ||= !!g.limited;
    return {status:g.status==='guaranteed'?'success':g.status==='deniable'?'failure':'unknown',line:[],outcomes:values,completion:g.status};
   }
   if(depth===0||nodes>=nodeLimit||!st.next){cutoff=true;return {status:'unknown',line:[],outcomes:values};}
   const key=JSON.stringify(seq);
   if(cache.has(key))return cache.get(key);
   nodes++;
   const legal=ids.filter(c=>st.allowed(c)).sort((a,b)=>Number(relevant.has(b))-Number(relevant.has(a))||a.localeCompare(b));
   const wanted=st.next.side===actor?'success':'failure';
   let unknown=false,example=null;
   for(const c of legal){
    const child=walk([...seq,c],depth-1);
    const result={...child,line:[{side:st.next.side,kind:st.next.kind,champion:c},...child.line]};
    if(child.status===wanted){cache.set(key,result);return result;}
    if(child.status==='unknown')unknown=true;
    else if(!example)example=result;
    if(nodes>=nodeLimit){cutoff=true;unknown=true;break;}
   }
   if(unknown||!example||!catalogComplete)return {status:'unknown',line:[],outcomes:values};
   cache.set(key,example);return example;
  }
  const result=walk([...actions,id],maxDepth);
  // On incomplete catalogs, even an existential line may rely on unexamined
  // opposing branches. Do not label a scoped result a universal guarantee.
  return {id,...result,status:catalogComplete?result.status:'unknown',scopedStatus:result.status,nodes,cutoff};
 });
 return {status:rosterConstraint?'joint_goals_and_roster':'joint_tactical_goals_only',readinessMode:rosterConstraint?.mode??null,actor,required:required.map(g=>g.id),catalogComplete,rows,
  notes:['All required goals share a continuation. Optional goals are not included.','Success means the actor can force all required card goals within the modeled legal space; failure means opposition can prevent at least one.','Example line is a witness, not a complete policy. When roster constraint is supplied, completion is tested in the same continuation; grouped search can extend beyond the goal depth after all goals resolve. No strategic superiority is proven.']};
}
