import {$,el,table} from './ui.mjs';
import {ROLES} from '../src/tiers.mjs';
import {readinessGuard} from '../src/roster-draft-guard.mjs';
import {rosterCompletion} from '../src/roster-completion.mjs';
import {swapOptions,candidateReadiness} from '../src/swap-options.mjs';
import {renderProcessEvidence,initProcessPanel} from './process-view.mjs';
const labels={top:'탑',jng:'정글',mid:'미드',bot:'바텀',sup:'서포터'};
const statusLabels={unknown:'미확인',ready:'수행 가능',conditional:'조건부',unavailable:'수행 불가'};
const rosters={B:{},R:{}},current={B:{},R:{}},watchlists={B:[],R:[]},readiness=new Map();
const key=(version,side,player,role,champion)=>JSON.stringify([version,side,player,role,champion]);
let last=null;
export function readinessSnapshot(version,catalog){
 const result={rosters:structuredClone(rosters),readiness:{B:[],R:[]}};
 for(const side of ['B','R'])for(const role of ROLES){const player=rosters[side][role];if(!player)continue;for(const champion of catalog){const status=readiness.get(key(version,side,player,role,champion));if(status)result.readiness[side].push({player,role,champion,status});}}
 return result;
}
export function preparationSnapshot({state,version,tierData=[],catalog=[]}){
 const evidence=readinessSnapshot(version,catalog);
 const extra=new Map(tierData.map(x=>[x.id,x]));
 return Object.fromEntries(['B','R'].map(side=>{
  const picks=state.picks[side],lineup=Object.fromEntries(ROLES.filter(r=>picks.includes(current[side][r])).map(r=>[r,current[side][r]]));
  const roster=evidence.rosters[side];
  if(picks.length!==5||Object.keys(lineup).length!==5)return [side,{status:'incomplete',lineup,roster,checks:[]}];
  if(!version)return [side,{status:'conditional',lineup,roster,checks:[]}];
  const allowed=Object.fromEntries(picks.map(c=>{
   const x=extra.get(c),lists=[x?.roles,x?.teams?.[side]?.roles].filter(Array.isArray);
   return [c,lists.length?ROLES.filter(r=>lists.every(a=>a.includes(r))):null];
  }));
  try{
   const q=swapOptions({picks,roster,current:lineup,allowed,readiness:evidence.readiness[side]});
   const category=['ready','conditional','excluded'].find(k=>q[k].some(r=>r.isCurrent));
   const checks=category?q[category].find(r=>r.isCurrent).checks:[];
   return [side,{status:category??'blocked',lineup,roster,checks}];
  }catch(e){return [side,{status:'invalid',lineup,roster,checks:[],error:e.message}];}
 }));
}
export function initSwapProcess(){initProcessPanel(refreshSwapPanel);}
function select(options,value,label){
 const s=el('select');s.setAttribute('aria-label',label);
 for(const [v,name] of options){const o=el('option',name);o.value=v;s.append(o);}
 s.value=value;return s;
}
export function renderSwapPanel({state,version,tierData=[],obsReport=null,officialCatalog=null,catalog=[],catalogComplete=false,format='normal',history=[],actions=[],firstSide='B',onChange=()=>{}}){
 last={state,version,tierData,obsReport,officialCatalog,catalog,catalogComplete,format,history,actions,firstSide,onChange};
 const side=$('swapSide').value,picks=state.picks[side],roster=rosters[side];
 const target=$('swapInputs');target.replaceChildren();
 const result=$('swapResult');result.replaceChildren();$('processResult').replaceChildren();
 const extra=new Map(tierData.map(x=>[x.id,x]));
 const watched=watchlists[side].filter(c=>catalog.includes(c)&&!picks.includes(c));
 const cards=[...picks,...watched];
 const allowed=Object.fromEntries([...new Set([...catalog,...cards])].map(c=>{
  const x=extra.get(c);const lists=[x?.roles,x?.teams?.[side]?.roles].filter(Array.isArray);
  return [c,lists.length?ROLES.filter(r=>lists.every(a=>a.includes(r))):null];
 }));
 for(const r of ROLES)if(!picks.includes(current[side][r]))delete current[side][r];
 const rosterRow=el('div',null,'row');
 for(const role of ROLES){
  const label=el('label',labels[role]+' 선수'),input=el('input');
  input.value=roster[role]??'';input.placeholder='선수 ID 또는 이름';input.maxLength=80;
  input.onchange=()=>{roster[role]=input.value.trim();onChange();renderSwapPanel(last);};
  label.append(input);rosterRow.append(label);
 }
 target.append(rosterRow);
 const watchLabel=el('label','검토할 미선택 챔피언 (쉼표 구분, 최대 12개)');
 const watch=el('input');watch.value=watchlists[side].join(', ');watch.placeholder='챔피언명 입력';
 const watchApply=el('button','검토 목록 적용','secondary');
 watchApply.onclick=()=>{const next=[...new Set(watch.value.split(',').map(x=>x.trim()).filter(Boolean))];if(next.length>12||next.some(c=>!catalog.includes(c))){$('swapStatus').textContent='현재 목록의 챔피언을 최대 12개 입력하세요';return;}watchlists[side]=next;renderSwapPanel(last);};
 watchLabel.append(watch);target.append(watchLabel,watchApply);
 if(!version)target.append(el('p','숙련도 입력을 위해 패치 버전을 먼저 지정하세요.','note'));
 if(!cards.length){result.append(el('p','검토 챔피언을 등록하거나 픽을 확정하세요.','note'));return;}
 const currentRow=el('div',null,'row');
 for(const role of ROLES){
  const label=el('label',labels[role]+' 현재 배치');
  const s=select([['','미정'],...picks.map(c=>[c,c])],current[side][role]??'',labels[role]+' 현재 배치');
  s.onchange=()=>{if(s.value){for(const r of ROLES)if(current[side][r]===s.value)delete current[side][r];current[side][role]=s.value;}else delete current[side][role];onChange();renderSwapPanel(last);};
  label.append(s);currentRow.append(label);
 }
 target.append(currentRow);
 const wrap=el('div',null,'scroll'),t=el('table'),head=el('tr');
 for(const h of ['확정 챔피언',...ROLES.map(r=>labels[r])])head.append(el('th',h));
 t.append(head);
 for(const c of cards){
  const tr=el('tr');tr.append(el('th',c+(picks.includes(c)?' · 확정':' · 검토')));
  for(const role of ROLES){
   const td=el('td'),pid=roster[role],k=key(version,side,pid,role,c);
   if(allowed[c]!==null&&!allowed[c].includes(role)){td.textContent='선언된 역할 제약';tr.append(td);continue;}
   const s=select(Object.entries(statusLabels),readiness.get(k)??'unknown',c+' '+labels[role]+' 숙련도');
   s.disabled=!pid||!version;
   s.onchange=()=>{readiness.set(k,s.value);onChange();update();};
   td.append(s);
   const champKey=officialCatalog?.champions?.find(x=>x.name===c)?.key;
   const obs=champKey==null?null:obsReport?.roleObservations?.find(x=>String(x.champion)===String(champKey));
   if(obs)td.append(el('small','과거 여러 패치 관측 '+(obs.roles?.[role]??0)+'회'));
   tr.append(td);
  }
  t.append(tr);
 }
 wrap.append(t);target.append(wrap);
 function update(){
  result.replaceChildren();$('swapStatus').textContent='';
  try{
   const entries=[];
   for(const c of new Set([...catalog,...cards]))for(const role of ROLES){
    const player=roster[role];if(!player)continue;
    const status=readiness.get(key(version,side,player,role,c));if(status)entries.push({player,role,champion:c,status});
   }
   const q=swapOptions({picks,roster,allowed,readiness:entries,current:current[side]});
   $('swapStatus').textContent='확인 '+q.ready.length+' / 조건부 '+q.conditional.length+' / 수행 불가 '+q.excluded.length+' · 미선택 슬롯 '+q.remainingSlots;
   for(const [category,title] of [['ready','수행 확인된 배치'],['conditional','추가 확인 필요한 배치']]){
    result.append(el('h3',title));
    if(!q[category].length){result.append(el('p','해당 없음','muted'));continue;}
    const rows=q[category].slice().sort((a,b)=>Number(b.isCurrent)-Number(a.isCurrent)||a.moves.length-b.moves.length);
    result.append(table([...ROLES.map(r=>labels[r]),'현재 대비 변경','미확인·조건부'],rows.slice(0,20).map(x=>[
     ...ROLES.map(r=>x.lineup[r]??'미정'),x.isCurrent?'현재 배치':x.moves.map(m=>m.champion+' → '+labels[m.to]).join(' / '),
     x.checks.filter(y=>y.status!=='ready').map(y=>labels[y.role]+' '+statusLabels[y.status]).join(' / ')||'없음'
    ])));
    if(rows.length>20)result.append(el('p','전체 '+rows.length+'개 중 20개 표시. 전략 순위 아님.','note'));
   }
   const pool=catalog.filter(c=>!state.used.includes(c)&&!(format==='hard'&&(state.excluded.B.includes(c)||state.excluded.R.includes(c)))&&!(format==='soft'&&state.excluded[side].includes(c)));
   if(state.next?.kind==='pick'&&state.next.side===side&&picks.length<5){
    const legal=watched.filter(c=>state.allowed(c));
    if(legal.length){const candidates=candidateReadiness({picks,roster,allowed,readiness:entries,current:current[side],candidates:legal});
     result.append(el('h3','이번 픽 후보별 배치 가능성'),table(['챔피언','수행 확인 배치','조건부 배치','수행 불가 배치','미선택 슬롯','남은 팀 구성'],candidates.map(c=>{const future=rosterCompletion({picks:[...picks,c.champion],pool:pool.filter(x=>x!==c.champion),roster,allowed,readiness:entries,current:current[side],poolComplete:catalogComplete,stress:false});return [c.champion,c.ready,c.conditional,c.excluded,c.remainingSlots,({confirmed:'확인',conditional:'조건부',blocked:'불가'})[future.status]];})));
     result.append(el('p','즉시 배치와 현재 가용 카드로 남은 팀을 완성할 수 있는지를 비교합니다. 상대의 후속 선택 및 전략적 우위는 별도입니다.','note'));}
   }
   const completion=rosterCompletion({picks,pool,roster,allowed,readiness:entries,current:current[side],poolComplete:catalogComplete});
   const labelsCompletion={confirmed:'확인된 완성 경로',conditional:'추가 확인 필요',blocked:'현재 제약상 완성 불가'};
   result.append(el('h3','남은 픽의 팀 구성 가능성'),el('p',labelsCompletion[completion.status]+' · 현재 배치별 완성 가능 '+completion.counts.confirmed+' / 조건부 '+completion.counts.conditional+' / 불가 '+completion.counts.blocked));
   result.append(table(['라인','남은 수행 확인 카드','남은 가능 카드'],ROLES.map(r=>[labels[r],completion.rolePool[r].confirmed,completion.rolePool[r].possible])));
   if(completion.removal?.minimumRemovals!==null&&completion.removal?.minimumRemovals!==undefined){
    const v=completion.removal;
    result.append(el('p','확인된 팀 완성을 막는 최소 카드 제거 수: '+v.minimumRemovals+' · 취약 역할 '+v.roles.map(r=>labels[r]).join(', ')+' · 제거 예시 '+v.witness.join(', '),'note'));
    result.append(el('p','현재 가용 카드의 정적 제거 분석입니다. 실제 상대의 연속 밴 가능성이나 선픽으로 보호할 기회를 반영하지 않습니다.','note'));
   }
   if(completion.critical.length)result.append(el('p','한 장 제거 시 확인된 완성 경로가 사라지는 카드: '+completion.critical.map(x=>x.champion).join(', '),'note'));
   if(completion.examples.confirmed)result.append(el('p','확인된 완성 예시: '+[...Object.entries(completion.examples.confirmed.lineup).map(([r,c])=>labels[r]+' '+c),...completion.examples.confirmed.completion.map(x=>labels[x.role]+' '+x.champion)].join(' / '),'note'));
   result.append(el('p','현재 남은 카드에서 선택 가능하다는 가정입니다. 상대의 다음 픽·밴이나 조합 강도까지 보장하지 않습니다.','note'));
   const guardButton=el('button','실제 후속 밴픽 순서로 구성 방어 검사','secondary');
   const guardResult=el('p','','note');
   const guardCandidates=el('div');
   guardButton.onclick=()=>{
    try{
     guardCandidates.replaceChildren();
     const result=readinessGuard({catalog,catalogComplete,format,history,actions,firstSide,own:side,roster,readiness:entries,allowed,compare:true});
     const g=result.confirmed;
     const names={guaranteed:'확인된 구성 방어 가능',deniable:'확인된 구성 방어 보장 불가',unknown:'미확정'};
     guardResult.textContent=names[g.status]+' · '+g.reason+' · 탐색 '+g.nodes+'개'+(g.limited?' · 탐색 예산 제한':'');
     if(g.candidates.length){
      guardCandidates.append(el('h3',(g.actor===side?'아군':'상대')+' 이번 '+(g.kind==='pick'?'픽':'밴')+' 이후 구성 방어'));
      for(const status of ['guaranteed','deniable','unknown']){
       const cards=g.candidates.filter(c=>c.status===status);
       if(!cards.length)continue;
       guardCandidates.append(el('p',names[status]+' ('+cards.length+')'),el('p',cards.map(c=>c.champion).join(', '),'note'));
      }
      const examples=g.candidates.filter(c=>c.exampleReply);
      const reviewed=examples.filter(c=>watched.includes(c.champion));
      const shown=(reviewed.length?reviewed:examples).slice(0,12);
      if(shown.length)guardCandidates.append(el('h3','다음 대응 카드 예시'),table(['이번 선택','다음 진영·행동','대응 예시','이후 방어'],shown.map(c=>[c.champion,c.exampleReply.side+' '+(c.exampleReply.kind==='pick'?'픽':'밴'),c.exampleReply.champion,names[c.status]])),el('p','검토 목록 우선, 최대 12개. 확인된 대응 예시이며 전략 순위나 상대의 실제 선택 예측이 아닙니다.','note'));
      const readinessLabels={confirmed:'숙련도 확인으로 방어 가능',conditional:'추가 숙련도 확인에 따라 방어 가능성',blocked_even_optimistic:'낙관적 숙련도에서도 방어 보장 불가',unknown:'탐색 미확정'};
      guardCandidates.append(el('h3','미확인 숙련도에 따른 조건부 방어'),el('p',readinessLabels[result.status]));
      for(const status of Object.keys(readinessLabels)){
       const cards=result.candidates.filter(c=>c.status===status);
       if(cards.length)guardCandidates.append(el('p',readinessLabels[status]+' ('+cards.length+')'),el('p',cards.map(c=>c.champion).join(', '),'note'));
      }
      guardCandidates.append(el('p','조건부 검사는 미확인·조건부 숙련도를 모두 수행 가능하다고 가정한 낙관적 상한입니다. 수행 불가와 역할 제약은 유지합니다. 실제 수행 가능 확인으로 바꾸지 않습니다.','note'));
      guardCandidates.append(el('p','동일 분류 내 전략 순위는 평가하지 않습니다. 보장 불가는 실제 실패 예측이 아니며 미확인 숙련도는 반영하지 않습니다.','note'));
     }
    }catch(e){guardResult.textContent=e.message;}
   };
   result.append(guardButton,guardResult,guardCandidates,el('p','상대는 자신의 조합에 불리한 선택도 할 수 있다고 가정합니다. 이 검사는 승리 전략이나 상대의 실제 선택을 예측하지 않습니다.','note'));
   renderProcessEvidence({side,state,current,ready:q.ready});
   result.append(el('p','수행 가능은 입력한 선수·포지션·챔피언에 대한 확인이며 승리 전략의 우위를 뜻하지 않습니다. 미선택 슬롯의 완성 가능성과 상대 대응은 별도입니다.','note'));
  }catch(e){$('swapStatus').textContent=e.message;}
 }
 update();
}
export function refreshSwapPanel(){if(last)renderSwapPanel(last);}
export function clearSwapRoster(){const side=$('swapSide').value;rosters[side]={};current[side]={};watchlists[side]=[];for(const k of readiness.keys())if(JSON.parse(k)[1]===side)readiness.delete(k);last?.onChange();refreshSwapPanel();}
