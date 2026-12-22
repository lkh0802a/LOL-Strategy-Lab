import {$,el,table} from './ui.mjs';
import {ROLES} from '../src/tiers.mjs';
import {loadProcessBundle} from '../src/process-evidence.mjs';
const labels={top:'탑',jng:'정글',mid:'미드',bot:'바텀',sup:'서포터'};
const metrics=[['gold10','10분 골드'],['gold15','15분 골드'],['xp15','15분 경험치'],['cs15','15분 CS'],['goldDelta','10~15분 골드 격차 변화']];
let bundle=null;
const fmt=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(0):'—';
export function initProcessPanel(refresh){
 $('processFile').onchange=async()=>{
  bundle=null;$('processPatch').replaceChildren();$('processResult').replaceChildren();
  const file=$('processFile').files[0];if(!file){refresh();return;}
  try{
   if(file.size>50*1024*1024)throw Error('50MB 이하 모델만 지원합니다');
   const loaded=loadProcessBundle(JSON.parse(await file.text()));
   // Ignore stale reads if the user selected another file during loading.
   if($('processFile').files[0]!==file)return;
   bundle=loaded;
   const blank=el('option','자료 패치 직접 선택');blank.value='';$('processPatch').append(blank);
   for(const p of [...bundle.patches].reverse()){const o=el('option',p);o.value=p;$('processPatch').append(o);}
   $('processStatus').textContent='연구 모델 확인 · 자료 종료 '+bundle.sourceThrough+' · 평가 기준 '+bundle.asOf+' · 계수 학습 종료 '+bundle.trainedThrough;
   refresh();
  }catch(e){if($('processFile').files[0]===file)$('processStatus').textContent=e.message;}
 };
 $('processPatch').onchange=refresh;
}
export function renderProcessEvidence({side,state,current,ready=[]}){
 const out=$('processResult');out.replaceChildren();
 if(!bundle)return;
 const selected=$('processPatch').value;
 if(!selected){out.append(el('p','대회 자료의 패치 표기를 직접 선택하세요. 게임 버전과의 자동 대응은 하지 않습니다.','note'));return;}
 const [patchYear,patch]=selected.split(':');
 const other=side==='B'?'R':'B',sign=side==='B'?1:-1;
 const enemy=current[other]??{};
 const own=current[side]??{};
 function evalRole(role,lineup){
  const c=lineup[role],a=enemy[role];
  if(!state.picks[side].includes(c)||!state.picks[other].includes(a)||!bundle.champions.includes(c)||!bundle.champions.includes(a))return null;
  return bundle.estimate({role,blue:side==='B'?c:a,red:side==='B'?a:c,patchYear,patch});
 }
 try{
  const base=Object.fromEntries(ROLES.map(r=>[r,evalRole(r,own)]));
  const baseline=ROLES.flatMap(r=>base[r]?metrics.map(([m,label])=>{const z=base[r][m];return [labels[r],own[r]+' / '+enemy[r],label,fmt(sign*z.blueMinusRed),z.testMAE==null?'—':z.testMAE.toFixed(0),z.roleSupport.map(n=>n.toFixed(1)).join(' / '),z.patchSupport.map(n=>n.toFixed(1)).join(' / '),z.matchupSupport.toFixed(1)];}):[]);
  if(!baseline.length){out.append(el('p','양 팀의 같은 포지션 배치를 먼저 입력하세요. 확인되지 않은 상대 배치는 추정하지 않습니다.','note'));return;}
  out.append(el('h3','현재 배치 · 우리 팀 기준 예상 격차'),table(['라인','아군 / 상대','지표','참고 추정','기존 테스트 MAE','역할 근거 B/R','패치 근거 B/R','상성 근거'],baseline));
  const alternatives=ready.filter(x=>!x.isCurrent).slice(0,10);
  const rows=[];
  for(const a of alternatives)for(const role of ROLES){
   if(!base[role]||a.lineup[role]===own[role])continue;
   const n=evalRole(role,a.lineup);if(!n)continue;
   rows.push([Object.entries(a.lineup).map(([r,c])=>labels[r]+' '+c).join(' / '),labels[role],own[role]+' → '+a.lineup[role],...metrics.map(([m])=>fmt(sign*(n[m].blueMinusRed-base[role][m].blueMinusRed))),n.gold15.roleSupport.some(v=>v===0)?'미관측 역할 있음':'관측 근거 있음']);
  }
  if(rows.length)out.append(el('h3','숙련도 확인된 재배치 · 현재 대비 변화'),table(['대안','라인','변경',...metrics.map(x=>x[1]),'근거'],rows));
  out.append(el('p','중립 조건(팀·선수·숙련도 효과 0)에서의 역사적 연관 추정입니다. 실제 선수의 기대 성능 또는 인과적 스왑 이득이 아니며, 기존 테스트 MAE는 개별 추정의 신뢰구간이 아닙니다. 근거는 시간감쇠된 경기 수입니다. 과거 패치를 선택하더라도 자료 기준일의 누적 근거를 사용하며 당시 시점의 메타를 재현하는 기능은 아닙니다. 최대 10개 대안을 입력 순서로 표시하며 전략 순위가 아닙니다.','note'));
 }catch(e){out.append(el('p',e.message,'error'));}
}
