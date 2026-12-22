import {$,el,table} from './ui.mjs';
import {loadChoiceBundle} from '../src/choice-evidence.mjs';
import {readinessGuard} from '../src/roster-draft-guard.mjs';
import {ROLES} from '../src/tiers.mjs';
import {readinessSnapshot} from './swap-view.mjs';
let model=null,last=null;
function options(id,values,blank){const target=$(id),old=target.value;target.replaceChildren();if(blank){const o=el('option',blank);o.value='';target.append(o);}for(const v of values){const o=el('option',v);o.value=v;target.append(o);}if([...target.options].some(o=>o.value===old))target.value=old;}
export function initChoicePanel(){
 $('choiceFile').onchange=async()=>{
  model=null;$('choiceResult').replaceChildren();$('choiceStatus').textContent='';
  const file=$('choiceFile').files[0];if(!file)return;
  try{
   if(file.size>50*1024*1024)throw Error('50MB 이하 모델만 지원합니다');
   const parsed=loadChoiceBundle(JSON.parse(await file.text()));
   if($('choiceFile').files[0]!==file)return;
   model=parsed;
   options('choicePatch',[...model.patches].reverse(),'자료 패치 선택');
   options('choiceTier',model.tiers,'대회 수준 선택');
   options('choiceTeam',model.teams,'팀 정보 없음');
   $('choiceStatus').textContent='검산 통과 · 원자료 종료 '+model.sourceThrough;
   if(last)renderChoice(last);
  }catch(e){if($('choiceFile').files[0]===file)$('choiceStatus').textContent=e.message;}
 };
 for(const id of ['choicePatch','choiceTier','choiceTeam'])$(id).onchange=()=>{if(last)renderChoice(last);};
}
export function renderChoice(context){
 if(last&&last.state.next?.side!==context.state.next?.side)$('choiceTeam').value='';
 last=context;const {state,officialCatalog,catalog,history,actions,firstSide,format,catalogComplete,version,tierData=[]}=context;
 const out=$('choiceResult');out.replaceChildren();if(!model)return;
 if(history.length){out.append(el('p','첫 세트 자료로만 검증한 모델입니다. 후속 세트는 평가하지 않습니다.','note'));return;}
 if(!state.next)return;
 if(!officialCatalog?.champions){out.append(el('p','공식 챔피언 ID 목록이 필요합니다.','note'));return;}
 const patch=$('choicePatch').value,tier=$('choiceTier').value,team=$('choiceTeam').value;
 if(!patch||!tier){out.append(el('p','연구 자료 패치와 대회 수준을 지정하세요.','note'));return;}
 const map=new Map(officialCatalog.champions.map(c=>[c.name,String(c.key)]));
 const names=new Map([...map].map(([a,b])=>[b,a]));
 const {side,kind}=state.next,other=side==='B'?'R':'B';
 const legal=catalog.filter(c=>state.allowed(c)),unmapped=legal.filter(c=>!map.has(c));
 try{
  if([...state.picks.B,...state.picks.R].some(c=>!map.has(c)))throw Error('공식 ID가 없는 확정 픽');
  const [year,p]=patch.split(':');
  const q=model.estimate({step:actions.length,side,kind,year,patch:p,tier,team,own:state.picks[side].map(c=>map.get(c)),opp:state.picks[other].map(c=>map.get(c)),legal:legal.filter(c=>map.has(c)).map(c=>map.get(c))});
  const rows=q.rows.slice(0,15);
  out.append(el('h3',side+' 이번 '+(kind==='pick'?'픽':'밴')+' 관측 성향'),table(['챔피언','관측 기반 조건부 확률'],rows.map(x=>[names.get(x.champion)??x.champion,(100*x.probability).toFixed(2)+'%'])));
  out.append(el('p','평가 가능 '+q.rows.length+'개 / 현재 합법 후보 '+legal.length+'개 · 미관측 또는 ID 누락 '+(q.uncovered.length+unmapped.length)+'개 · 상위 15개 합 '+(100*rows.reduce((s,x)=>s+x.probability,0)).toFixed(1)+'%','note'));
  const ownSide=$('swapSide').value;
  if(side!==ownSide){
   const button=el('button','상대 후보별 아군 구성 방어 비교','secondary'),defense=el('div');
   button.onclick=()=>{
    defense.replaceChildren();
    try{
     const snapshot=readinessSnapshot(version,catalog),extra=new Map(tierData.map(x=>[x.id,x]));
     const allowed=Object.fromEntries(catalog.map(c=>{const x=extra.get(c);const lists=[x?.roles,x?.teams?.[ownSide]?.roles].filter(Array.isArray);return [c,lists.length?ROLES.filter(r=>lists.every(a=>a.includes(r))):null];}));
     const g=readinessGuard({catalog,catalogComplete,format,history,actions,firstSide,own:ownSide,roster:snapshot.rosters[ownSide],readiness:snapshot.readiness[ownSide],allowed,compare:true});
     const by=new Map(g.candidates.map(c=>[c.champion,c.status]));
     const labels={confirmed:'확인된 방어',conditional:'조건부',blocked_even_optimistic:'낙관적 조건도 보장 불가',unknown:'미확정'};
     defense.append(table(['상대 카드','관측 성향','아군 구성 방어'],rows.map(x=>[names.get(x.champion)??x.champion,(100*x.probability).toFixed(2)+'%',labels[by.get(names.get(x.champion))??'unknown']])));
     const risk=g.candidates.filter(c=>c.status==='blocked_even_optimistic');
     if(risk.length)defense.append(el('p','낙관적 조건에서도 방어 보장 불가인 전체 카드: '+risk.map(c=>c.champion).join(', '),'note'));
     defense.append(el('p','상대 성향 상위 15개와 별도의 최악 대응 결과를 나란히 표시합니다. 확률은 구성 실패 확률이 아니며, 낮은 성향의 위험 카드도 제외하지 않습니다.','note'));
    }catch(e){defense.append(el('p',e.message,'error'));}
   };
   out.append(button,defense);
  }
  out.append(el('p','기준 '+q.asOf+' · 반감기 '+q.halfLife+'일. 선택한 팀은 이번 행동 팀으로 가정합니다. 선택한 패치 당시를 재현하는 기능이 아니며, 자료 종료 이후의 메타는 반영되지 않습니다. 관측된 카드 집합에 조건부로 정규화한 확률이며 승률이나 전략 순위가 아닙니다.','note'));
 }catch(e){out.append(el('p',e.message,'error'));}
}
