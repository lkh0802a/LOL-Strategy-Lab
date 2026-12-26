import {$,el,handle,table} from './ui.mjs';
import {draftState,dimensions,grades} from '../src/draft.mjs';
import {dynamicTiers} from '../src/tiers.mjs';
import {preparationGuide} from '../src/preparation-guide.mjs';
import {recommendDraft} from '../src/recommend.mjs';
import {seriesState,analyzeSeries} from '../src/series.mjs';
import {seriesReadiness} from '../src/series-readiness.mjs';
import {observedCandidates} from '../src/observed-candidates.mjs';
import {buildPairIndex,analyzeDraftEvidence} from '../src/draft-evidence.mjs';
import {renderEvidence} from './evidence-view.mjs';
import {compareDecisionContext} from '../src/decision-context.mjs';
import {renderDecision} from './decision-view.mjs';
import {compareMeta} from '../src/meta-evolution.mjs';
import {renderMeta} from './meta-view.mjs';
import {initChoicePanel,renderChoice} from './choice-view.mjs';
import {renderSwapPanel,refreshSwapPanel,clearSwapRoster,initSwapProcess,readinessSnapshot,preparationSnapshot} from './swap-view.mjs';
let obsReport=null,officialCatalog=null,atlas=null,pairMatches=null,pairIndex=null,pairRequest=0;
let actions=[],history=[],format='normal',firstSide='B',catalog=[],catalogVersion=null,catalogComplete=false,tierData=[],appliedSeries=null;
const side=s=>s==='B'?'BLUE':'RED',kind=k=>k==='ban'?'밴':'픽';
const preparationFields=['bluePath','redPath','planAhead','planBehind','planSwitch'];
let lastPreparationContext=null,exportedPreparationContext=null;
function preparationContext(){
 const state=draftState({format,history,firstSide,actions});
 return {version:catalogVersion,format,history,firstSide,actions:[...actions],ownSide:$('swapSide').value,
  complete:!state.next,teams:preparationSnapshot({state,version:catalogVersion,tierData,catalog})};
}
function renderPreparation(){
 const context=preparationContext(),key=JSON.stringify(context),own=context.teams[context.ownSide];
 const labels={ready:'숙련도 확인',conditional:'숙련도 일부 미확인',excluded:'수행 불가 입력 포함',blocked:'선언된 역할 제약 위반',invalid:'선수·배치 입력 오류',incomplete:'픽 또는 포지션 배치 미완료'};
 const changed=lastPreparationContext!==null&&lastPreparationContext!==key;
 if(changed&&exportedPreparationContext!==null&&exportedPreparationContext!==key){
  $('output').textContent='';exportedPreparationContext=null;
 }
 const notes=preparationFields.some(id=>$(id).value.trim());
 const pending=notes&&exportedPreparationContext!==key;
 $('preparationContext').textContent=side(context.ownSide)+' 기준 · '+(context.version??'패치 미확정')+' · '+labels[own.status]+
  (own.error?' · '+own.error:'')+(pending?' · 메모는 유지됨: 현재 조합·배치를 확인 후 JSON 생성':'');
 const g=preparationGuide({state:draftState({format,history,firstSide,actions}),ownSide:context.ownSide,readiness:own.status,notes:Object.fromEntries(preparationFields.map(id=>[id,$(id).value]))});
 $('quickSide').value=context.ownSide;
 const list=el('ul');for(const prompt of g.prompts)list.append(el('li',prompt));
 $('quickGuide').replaceChildren(el('h3',g.phase+' · 지금 확인할 것'),el('p','우리 픽: '+(g.ownPicks.join(', ')||'없음')+' / 상대 픽: '+(g.enemyPicks.join(', ')||'없음')),el('p',g.readiness+' · 운영 메모 '+g.filled+'/'+g.total),list,el('p','전략 · 체급 · 승리 플랜 · 실행 난이도 · 선택지 · 리스크 · 스노우볼','muted'));
 $('copyPlan').disabled=pending||!notes;
 if(pending)$('copyPlanStatus').textContent='메모를 현재 밴픽에 맞게 검토한 뒤 JSON을 생성하면 공유할 수 있습니다.';
 else if(changed||$('copyPlanStatus').textContent.startsWith('메모를 현재'))$('copyPlanStatus').textContent='';
 if(pending||changed||!notes){$('shareText').value='';$('shareText').hidden=true;}
 lastPreparationContext=key;
 return context;
}
function renderTiers(){
 const target=$('tierSummary');target.replaceChildren();
 try{
  const extra=new Map(tierData.map(r=>[r.id,r]));
  if(extra.size!==tierData.length||tierData.some(r=>!r||typeof r.id!=='string'||!catalog.includes(r.id)))throw Error('평가 자료는 현재 챔피언 목록의 이름과 일치해야 합니다');
  const r=dynamicTiers({version:catalogVersion,catalogComplete,catalog:catalog.map(id=>({...extra.get(id),id})),format,history,firstSide,actions});
  const labels={confirmed:'완성 가능',unknown:'미확인',blocked:'완성 불가'};
  const groups={own_blocked:'아군 구성 불가',opponent_restricted:'상대 구성 제한',unknown:'정보 부족',feasible:'구성 가능'};
  $('tierStatus').textContent=r.phase+' · BLUE '+labels[r.baseline.B.status]+' / RED '+labels[r.baseline.R.status]+' · 전략 티어 미평가';
  const search=$('champion').value.toLowerCase();
  const visible=r.rows.filter(c=>c.id.toLowerCase().includes(search));
  target.append(table(['후보','제약 결과','메타','팀 평가','입력 비교층','근거'],visible.slice(0,60).map(c=>[c.id,groups[c.group],c.meta?String(c.meta.tier)+' · '+c.meta.basis:'미평가',c.team?String(c.team.tier)+' · '+c.team.basis:'미평가',c.declaredLayer===null?'미평가':String(c.declaredLayer)+'층',c.reasons.join(' / ')])));
  if(visible.length>60)target.append(el('p','60개 표시 · 챔피언명 검색으로 나머지 후보 확인','muted'));
 }catch(e){$('tierStatus').textContent=e.message;}
}
function renderChoicePanel(){renderChoice({state:draftState({format,history,firstSide,actions}),officialCatalog,catalog,history,actions,firstSide,format,catalogComplete,version:catalogVersion,tierData});}
function renderSwaps(){renderSwapPanel({state:draftState({format,history,firstSide,actions}),version:catalogVersion,tierData,obsReport,officialCatalog,catalog,catalogComplete,format,history,actions,firstSide,onChange:()=>{clearSeries();renderChoicePanel();renderPreparation();}});}
$('swapSide').onchange=()=>{refreshSwapPanel();renderChoicePanel();renderPreparation();};
$('quickSide').onchange=()=>{$('swapSide').value=$('quickSide').value;$('swapSide').onchange();};
$('copyPlan').onclick=handle(async()=>{const context=preparationContext();if(exportedPreparationContext!==JSON.stringify(context))throw Error('현재 밴픽 기준으로 메모를 확인하세요.');const own=context.ownSide,enemy=own==='B'?'R':'B';const labels=[['우리 승리 플랜',own==='B'?'bluePath':'redPath'],['상대 승리 플랜',enemy==='B'?'bluePath':'redPath'],['유리할 때','planAhead'],['불리할 때','planBehind'],['플랜 변경 조건','planSwitch']];const s=draftState({format,history,firstSide,actions});const lines=[side(own)+' · '+(catalogVersion??'패치 미확정')+' · '+(context.complete?'밴픽 완료':'밴픽 진행 중'),'우리 픽: '+s.picks[own].join(', '),'상대 픽: '+s.picks[enemy].join(', '),'팀 작성 메모 (자동 평가 아님)',...labels.map(([label,id])=>label+': '+($(id).value.trim()||'미작성'))];const value=lines.join('\n');try{await navigator.clipboard.writeText(value);$('copyPlanStatus').textContent='팀 공유용 텍스트 복사 완료';}catch{$('shareText').value=value;$('shareText').hidden=false;$('shareText').select();$('copyPlanStatus').textContent='자동 복사를 사용할 수 없습니다. 선택된 텍스트를 직접 복사하세요.';}},'copyPlanStatus');
initSwapProcess();
initChoicePanel();
$('swapClear').onclick=handle(()=>{if(confirm('현재 팀의 선수 및 숙련도 입력을 초기화할까요?'))clearSwapRoster();},'swapStatus');
function clearRecommendation(){ $('recommendSummary').replaceChildren();$('recommendOutput').textContent='';$('recommendStatus').textContent=''; }
function clearSeries(){ $('seriesSummary').replaceChildren();$('seriesOutput').textContent='';$('seriesStatus').textContent=''; }
function render(){
 clearRecommendation();clearSeries();
 const s=draftState({format,history,firstSide,actions});$('next').textContent=s.next?' '+(actions.length+1)+' / 20 · '+side(s.next.side)+' '+kind(s.next.kind):'밴픽 완료';
 $('steps').replaceChildren(...s.order.map((a,i)=>el('div',(i+1)+' '+side(a.side)+' '+kind(a.kind)+'\n'+(actions[i]??'—'),'step '+(i===actions.length?'active ': '')+(a.side==='B'?'blue':'red'))));
 const portrait=(name)=>{const c=officialCatalog?.champions.find(x=>x.name===name);if(!c||!catalogVersion)return null;const img=el('img');img.src='https://ddragon.leagueoflegends.com/cdn/'+encodeURIComponent(catalogVersion)+'/img/champion/'+encodeURIComponent(c.id??c.key)+'.png';img.alt=name;img.loading='lazy';img.onerror=()=>img.remove();return img;};
 for(const t of ['B','R']){
  $(t+'pick').closest('.draft-team').classList.toggle('active-team',s.next?.side===t);
  for(const [id,arr] of [['pick',s.picks[t]],['ban',s.bans[t]]])$(t+id).replaceChildren(...Array.from({length:5},(_,i)=>{const name=arr[i],slot=el('div',null,'slot'),img=portrait(name);slot.title=name??'빈 슬롯';if(img)slot.append(img);if(id==='pick'||!img)slot.append(el('span',name??'—'));return slot;}));
 }
 $('add').disabled=!s.next;$('undo').disabled=!actions.length;
 $('choices').replaceChildren(...catalog.filter(c=>c.toLowerCase().includes($('champion').value.toLowerCase())&&(!$('availableOnly').checked||s.allowed(c))).map(c=>{const b=el('button',null,'secondary');const img=portrait(c);if(img)b.append(img);b.append(el('span',c));b.disabled=!s.next||!s.allowed(c);b.onclick=handle(()=>{const current=draftState({format,history,firstSide,actions});if(!current.next||!current.allowed(c))return;actions.push(c);$('champion').value='';render();});return b;}));
 $('choiceCount').textContent=catalog.filter(c=>s.allowed(c)).length+' / '+catalog.length+' 선택 가능';
 $('excluded').textContent='이전 세트 BLUE: '+(s.excluded.B.join(', ')||'없음')+' / RED: '+(s.excluded.R.join(', ')||'없음');
 renderTiers();renderObserved();renderAtlas();renderCurrentEvidence();renderDecisionContext();metaFreshness();renderSwaps();renderChoicePanel();renderPreparation();
}
$('apply').onclick=handle(()=>{const f=$('format').value,h=JSON.parse($('history').value||'[]'),first=$('firstSide').value;if(actions.length&&first!==firstSide)throw Error('선픽 진영을 바꾸려면 현재 밴픽을 초기화하세요');draftState({format:f,history:h,actions,firstSide:first});format=f;history=h;firstSide=first;appliedSeries=null;render();});
$('catalogApply').onclick=handle(()=>{catalogRequest++;resetProfiles();officialCatalog=null;atlas=null;catalog=[...new Set($('catalog').value.split(/[\n,]+/).map(x=>x.trim()).filter(Boolean))];catalogVersion=$('patchVersion').value.trim()||null;catalogComplete=false;tierData=[];$('tierInput').value='[]';render();});
$('champion').oninput=render;$('availableOnly').onchange=render;
$('add').onclick=handle(()=>{const c=$('champion').value.trim();const s=draftState({format,history,firstSide,actions});if(!s.allowed(c))throw Error('이 단계에서 선택할 수 없는 챔피언');if(!catalog.includes(c))throw Error('등록된 챔피언 목록에서 선택하세요');actions.push(c);$('champion').value='';render();});
$('undo').onclick=()=>{actions.pop();render();};
$('reset').onclick=()=>{if(confirm('현재 픽·밴 기록을 초기화할까요?')){actions=[];render();}};
for(const d of dimensions){const label=el('label',d);const select=el('select');for(const g of ['미평가',...grades]){const o=el('option',g);select.append(o);}const reason=el('input');reason.placeholder='판단 근거 (직접 기록)';const row=el('div',null,'row');row.append(label,select,reason);$('analysis').append(row);}
for(const id of preparationFields)$(id).oninput=()=>{$('output').textContent='';exportedPreparationContext=null;renderPreparation();};
$('analysis').oninput=()=>{$('output').textContent='';exportedPreparationContext=null;renderPreparation();};
$('export').onclick=handle(()=>{
 const context=preparationContext(),own=context.teams[context.ownSide];
 const notes={ahead:$('planAhead').value.trim(),behind:$('planBehind').value.trim(),switchCondition:$('planSwitch').value.trim()};
 const bluePath=$('bluePath').value.trim(),redPath=$('redPath').value.trim();
 const planComplete=Boolean(bluePath&&redPath&&Object.values(notes).every(Boolean));
 const status=!context.complete||!context.version||own.status==='incomplete'?'incomplete_context':
  ['excluded','blocked','invalid'].includes(own.status)?'lineup_requires_revision':
  !planComplete?'incomplete_notes':own.status!=='ready'?'conditional_readiness':'declared_preparation_only';
 $('output').textContent=JSON.stringify({format,history,firstSide,actions,analysis:[...$('analysis').children].map(r=>({dimension:r.firstChild.textContent,grade:r.querySelector('select').value,reason:r.querySelector('input').value})),bluePath,redPath,
  preparation:{status,context,notes,provenance:'manual_team_preparation_not_validated_strategy',winProbability:null}},null,2);
 exportedPreparationContext=JSON.stringify(context);renderPreparation();
},'preparationContext');
$('tierApply').onclick=handle(()=>{const v=JSON.parse($('tierInput').value||'[]');if(!Array.isArray(v))throw Error('평가 JSON 배열 필요');tierData=v;clearRecommendation();clearSeries();renderTiers();renderSwaps();renderChoicePanel();renderPreparation();},'tierStatus');
render();

let catalogRequest=0,profileRequest=0;
function resetProfiles(rows=[]){profileRequest++;$('profileResult').replaceChildren();$('profileStatus').textContent='';$('profileSelect').replaceChildren(...rows.map(c=>{const o=el('option',c.name);o.value=c.key;return o;}));$('profileLoad').disabled=!rows.length;}
async function loadChampions(){const request=++catalogRequest;$('catalogStatus').textContent='공식 챔피언 목록 불러오는 중';const r=await fetch('/api/champions?patch='+encodeURIComponent($('patchVersion').value.trim()));const v=await r.json();if(request!==catalogRequest)return;if(!r.ok)throw Error(v.error);const next=v.champions.map(c=>c.name);if([...actions,...history.flatMap(h=>[...h.B,...h.R])].some(c=>!next.includes(c)))throw Error('기존 픽밴이 새 패치 목록에 없습니다. 초기화 후 변경하세요.');catalog=next;officialCatalog=v;atlas=null;catalogVersion=v.patch;resetProfiles(v.champions);catalogComplete=true;tierData=[];$('tierInput').value='[]';$('catalog').value=catalog.join(', ');$('catalogStatus').textContent=v.source+' · '+v.patch+' · '+catalog.length+'명';render();refreshHistoryEditor();loadCurrentEvidence().catch(e=>{$('pairStatus').textContent=e.message;});}
$('loadChampions').onclick=handle(loadChampions,'catalogStatus');

import {assessComposition} from '../src/assessment.mjs';
import {exampleScenario} from '../src/scenario-example.mjs';
const scenarioDirections={B:'블루 조건 우세 사례',R:'레드 조건 우세 사례',same_declared_status:'선언된 조건 상태 동일',both_blocked:'양쪽 차단',mixed:'혼합 / 상충',incomplete:'일부 미확인',unassessed:'미평가'};
function clearScenario(){ $('scenarioSummary').replaceChildren();$('scenarioOutput').textContent=''; }
$('scenarioInput').oninput=clearScenario;
$('scenarioExample').onclick=()=>{clearScenario();$('scenarioStatus').textContent='가상 예제를 불러왔습니다. 비교 실행을 선택하세요.';$('scenarioInput').value=JSON.stringify(exampleScenario(),null,2);};
$('scenarioRun').onclick=handle(()=>{
 clearScenario();
 const raw=$('scenarioInput').value;
 if(raw.length>150000)throw Error('시나리오 입력 크기 제한');
 const result=assessComposition(JSON.parse(raw));
 $('scenarioSummary').append(table(['구도','선언된 사례 비교','전략 등급'],result.summary.map(r=>[r.dimension,scenarioDirections[r.direction]??r.direction,r.grade])));
 $('scenarioSummary').append(el('p','실제 승률 및 상대적 전략 등급은 미평가입니다.','note'));
 $('scenarioOutput').textContent=JSON.stringify(result,null,2);
},'scenarioStatus');

for(const name of ['goalKind','goalCards','goalDeadline','recommendCandidates'])$(name).oninput=clearRecommendation;
const csvNames=id=>$(id).value.split(',').map(s=>s.trim()).filter(Boolean);
$('recommendRun').onclick=handle(()=>{
 clearRecommendation();
 const extra=new Map(tierData.map(r=>[r.id,r]));
 if(extra.size!==tierData.length||tierData.some(r=>!r||!catalog.includes(r.id)))throw Error('평가 자료의 챔피언 목록 불일치');
 const result=recommendDraft({draft:{version:catalogVersion,catalogComplete,catalog:catalog.map(id=>({...extra.get(id),id})),format,history,firstSide,actions},
 goal:{kind:$('goalKind').value,cards:csvNames('goalCards'),deadlineStep:Number($('goalDeadline').value)},candidates:csvNames('recommendCandidates')});
 $('recommendStatus').textContent=result.status==='complete'?'밴픽 완료':((result.initialOutcome?'이미 결정된 목표 · ':'')+'비교 '+result.candidateCoverage.compared+'/'+result.candidateCoverage.legal+'개 · 목표 조건 충족 후보: '+(result.shortlist.join(', ')||'미확인/없음'));
 $('recommendSummary').append(table(['후보','전술 목표','후속 선택 예시','제약'],result.rows.map(r=>[r.id,r.interpretation,r.line.map(s=>s.side+' '+kind(s.kind)+' '+s.champion).join(' → ')||'—',r.reasons.join(' / ')])));
 $('recommendOutput').textContent=JSON.stringify(result,null,2);
},'recommendStatus');

for(const name of ['seriesInput','seriesCandidates','seriesPackages'])$(name).oninput=clearSeries;
$('seriesApply').onclick=handle(()=>{
 const v=seriesState(JSON.parse($('seriesInput').value));
 if(v.finished)throw Error('이미 종료된 시리즈입니다');
 draftState({format:v.format,history:v.history,actions,firstSide});
 format=v.format;history=v.history;appliedSeries=JSON.stringify([v.currentSides.B,v.currentSides.R,v.format,v.history,v.score,v.bestOf]);$('format').value=format;$('history').value=JSON.stringify(history,null,2);
 tierData=[];$('tierInput').value='[]';$('seriesReadiness').checked=false;render();
 $('seriesStatus').textContent='현재 진영 기준으로 이력 적용 완료 · 팀별 평가 초기화';
},'seriesStatus');
$('seriesReadiness').onchange=clearSeries;
$('seriesRun').onclick=handle(()=>{
 clearSeries();
 const series=JSON.parse($('seriesInput').value);
 const state=seriesState(series);
 if(appliedSeries!==JSON.stringify([state.currentSides.B,state.currentSides.R,state.format,state.history,state.score,state.bestOf])||state.format!==format||JSON.stringify(state.history)!==JSON.stringify(history.map(h=>({B:h.B,R:h.R}))))throw Error('현재 드래프트에 시리즈 이력을 먼저 적용하세요');
 const extra=new Map(tierData.map(r=>[r.id,r]));
 if(extra.size!==tierData.length||tierData.some(r=>!r||!catalog.includes(r.id)))throw Error('평가 자료의 챔피언 목록 불일치');
 const seriesCatalog=catalog.map(id=>({id,mechanisms:atlas?.version===catalogVersion?atlas.rows.find(r=>r.name===id)?.mechanisms??null:null,roles:extra.get(id)?.roles??null,byTeam:Object.fromEntries(['B','R'].map(side=>[series.currentSides[side],extra.get(id)?.teams?.[side]?.roles??null]))}));
 const result=analyzeSeries({series,catalogComplete,actions,firstSide,candidates:csvNames('seriesCandidates'),packages:JSON.parse($('seriesPackages').value||'[]'),catalog:seriesCatalog});
 if($('seriesReadiness').checked){if(!catalogVersion)throw Error('숙련도 분석에 패치 버전이 필요합니다');result.readiness=seriesReadiness({series,catalog:seriesCatalog,catalogComplete,actions,firstSide,candidates:csvNames('seriesCandidates'),...readinessSnapshot(catalogVersion,catalog)});}
 const label={confirmed:'구성 가능',unknown:'미확인',blocked:'구성 불가'};
 $('seriesStatus').textContent=result.state.teams.map(t=>t+' '+result.state.score[t]+'승').join(' / ')+' · '+(result.state.finished?'종료':'현재 '+result.state.nextGame+'세트')+' · 시리즈 승률 미평가';
 const target=$('seriesSummary');
 target.append(table(['이번 세트 승리 팀','이후 최소 경기','이후 최대 경기'],result.state.ifCurrentWinner.map(x=>[x.winner,x.remaining.min,x.remaining.max])));
 if(result.current){
  if(atlas?.version===catalogVersion){
   const mechanics=atlas.mechanisms;
   target.append(el('h3','남은 메커니즘 증거 후보 수'));
   target.append(table(['증거 유형',...result.state.teams],mechanics.map(m=>[m,...result.state.teams.map(t=>String(result.current.perTeam[t].mechanismCandidates[m]?.length??0))])));
   target.append(el('p','스킬 설명에서 검출된 후보의 수입니다. 동등한 기능, 체급, 대체 가치 또는 사용 가능성이 보장되지 않습니다.','note'));
  }else target.append(el('p','챔피언 상세 정보의 전체 증거 검색을 불러오면 메커니즘 후보 소진을 함께 확인할 수 있습니다.','note'));
  if(result.readiness?.current){
   const rl={confirmed:'숙련도 확인',conditional:'추가 확인 필요',blocked:'현재 제약상 불가'};
   target.append(el('h3','선수 숙련도 기반 후속 세트 구성'),table(['이후 경기 수','공동 완성 가능성'],result.readiness.current.map(x=>[x.games,rl[x.status]])));
   target.append(table(['팀','후속 세트 단독 구성'],result.state.teams.map(t=>[t,result.readiness.ownCurrent[t].map(x=>x.games+'경기 '+rl[x.status]).join(' / ')])));
   target.append(table(['후보','후속 세트 공동 제약',...result.state.teams],result.readiness.candidates.map(c=>[c.id,c.depth.map(x=>x.games+'경기 '+rl[x.status]).join(' / '),...result.state.teams.map(t=>c.ownDepth[t].map(x=>x.games+'경기 '+rl[x.status]).join(' / '))])));
   target.append(el('p','현재 진영에 입력한 선수와 숙련도가 팀 ID에 대응하며 이후 세트에도 유지된다는 가정입니다. 미확정 픽·미래 밴은 아직 차감하지 않습니다.','note'));
  }
  const auxiliary=el('details');auxiliary.append(el('summary','보조 포지션 구성 제약'),table(['이후 경기 수','공동 구성 가능성'],result.current.depth.map(x=>[x.games,label[x.status]])));target.append(auxiliary);
  target.append(table(['비교 후보','추가 소모','저지된 카드 묶음','후속 공동 구성'],result.candidates.map(c=>[c.id,result.state.teams.map(t=>t+': '+(c.newlyRemoved[t].join(', ')||'없음')).join(' / '),c.lostPackages.join(', ')||'없음',c.depth.map(x=>x.games+'경기 '+label[x.status]).join(' / ')])));
 }
 $('seriesOutput').textContent=JSON.stringify(result,null,2);
},'seriesStatus');

loadChampions().catch(e=>{$('catalogStatus').textContent='공식 목록 로딩 실패: '+e.message;});

$('profileSelect').onchange=()=>{profileRequest++;$('profileResult').replaceChildren();$('profileStatus').textContent='';};
$('profileLoad').onclick=handle(async()=>{
 const request=++profileRequest;
 $('profileResult').replaceChildren();
 const patch=catalogVersion,key=$('profileSelect').value;
 if(!patch||!key)throw Error('공식 챔피언 목록을 먼저 불러오세요');
 const r=await fetch('/api/champion-detail?patch='+encodeURIComponent(patch)+'&key='+encodeURIComponent(key));
 const p=await r.json();if(request!==profileRequest)return;
 if(!r.ok)throw Error(p.error);
 const target=$('profileResult');
 target.append(el('h3',p.name+' · '+p.version));
 target.append(table(['기본 능력치 (공식 필드)','값'],Object.entries(p.stats).map(([k,v])=>[k,String(v)])));
 for(const a of p.abilities){
  target.append(el('h3',a.slot+' · '+a.name),el('p',String(a.description??'').replace(/<[^>]*>/g,' ')));
  if(a.cooldown)target.append(el('p','재사용 대기시간 원자료: '+a.cooldown.join(' / '),'muted'));
 }
 target.append(el('h3','공식 스킬의 메커니즘 증거 후보'));
 target.append(table(['스킬','메커니즘','공식 영문 설명 근거'],p.mechanismEvidence.map(x=>[x.slot,x.mechanism,x.evidence])));
 target.append(el('p','자동 추출 증거 후보는 검증된 기능이 아닙니다. 미검출은 부재가 아닙니다.','note'));
 target.append(table(['전략 기능','검토 상태'],p.functionalReview.capabilities.map(c=>[c.label,c.state==='supported'?'조건부 기능 확인':'미평가'])));
 if(p.reviewedProfile)target.append(table(['기능','검토 근거','필요 조건'],p.reviewedProfile.capabilities.map(c=>[c.function,c.explanation,c.conditions.join(', ')])));
 try{
  const response=await fetch('/api/pro-observations');if(request!==profileRequest)return;
  if(response.ok){const obs=await response.json();if(request!==profileRequest)return;const row=obs.roleObservations.find(x=>x.champion===key);
   if(row){target.append(el('h3','실제 프로 경기 포지션 관측'),el('p',obs.first+' ~ '+obs.last+' · 여러 패치 합산, 현재 경쟁력과 다름','note'),table(['포지션','관측 횟수'],Object.entries(row.roles).map(([k,v])=>[k,String(v)])));}
  }
 }catch(e){if(request===profileRequest)target.append(el('p','프로 관측 자료 조회 실패','note'));}
 $('profileStatus').textContent='공식 원자료 · '+p.resource;
},'profileStatus');

function obsOptions(id,values){
 $(id).replaceChildren(...values.map(v=>{const o=el('option',v);o.value=v;return o;}));
}
function renderObserved(){
 const target=$('obsRows');target.replaceChildren();
 if(!obsReport)return;
 try{
  if(!officialCatalog)throw Error('공식 챔피언 목록을 먼저 불러오세요');
  const r=observedCandidates({report:obsReport,catalog:officialCatalog,league:$('obsLeague').value,patch:$('obsPatch').value,role:$('obsRole').value||null,format,history,firstSide,actions});
  $('obsStatus').textContent=r.league+' · 관측 패치 '+r.patch+' · '+r.sample+'경기 · 실제 선택 횟수 (현재 패치 평가 아님)';
  const q=$('champion').value.toLowerCase(),rows=r.rows.filter(x=>x.id.toLowerCase().includes(q));
  target.append(table(['선택 가능 챔피언','픽 횟수','관측 포지션','관측 승리'],rows.slice(0,60).map(x=>[x.id,x.state==='not_observed'?'미관측':x.games,x.roles.map(y=>y.role+': '+y.games).join(', ')||'—',x.state==='not_observed'?'—':x.wins])));
  if(rows.length>60)target.append(el('p','60개 표시 · 챔피언 검색으로 나머지 확인','muted'));
 }catch(e){$('obsStatus').textContent=e.message;}
}
function obsPatchOptions(){if(!obsReport)return;obsOptions('obsPatch',[...new Set(obsReport.leaguePatchCounts.filter(x=>x.league===$('obsLeague').value).map(x=>x.patch))].reverse());renderObserved();}
$('obsLeague').onchange=obsPatchOptions;$('obsPatch').onchange=renderObserved;$('obsRole').onchange=renderObserved;
$('obsLoad').onclick=handle(async()=>{const r=await fetch('/api/pro-observations'),v=await r.json();if(!r.ok)throw Error(v.error);obsReport=v;obsOptions('obsLeague',[...new Set(v.leaguePatchCounts.map(x=>x.league))]);obsPatchOptions();renderSwaps();},'obsStatus');

function renderAtlas(){
 const target=$('atlasRows');target.replaceChildren();
 if(!atlas||atlas.version!==catalogVersion)return;
 const m=$('atlasMechanism').value,state=draftState({format,history,firstSide,actions}),q=$('champion').value.toLowerCase();
 const rows=atlas.rows.filter(x=>state.allowed(x.name)&&x.name.toLowerCase().includes(q)&&(!m||x.mechanisms.includes(m)));
 $('atlasStatus').textContent=atlas.version+' · 전체 '+atlas.count+'명 / 현재 조건 '+rows.length+'명';
 target.append(table(['챔피언','증거 후보','스킬'],rows.map(x=>[x.name,x.mechanisms.join(', ')||'미검출',[...new Set(x.evidence.filter(e=>!m||e.mechanism===m).map(e=>e.slot))].join(', ')||'—'])));
}
$('atlasMechanism').onchange=renderAtlas;
$('atlasLoad').onclick=handle(async()=>{
 const patch=catalogVersion;
 if(!officialCatalog)throw Error('공식 목록 먼저 불러오기');
 const r=await fetch('/api/champion-atlas?patch='+encodeURIComponent(patch)),v=await r.json();
 if(patch!==catalogVersion)return;if(!r.ok)throw Error(v.error);
 atlas=v;obsOptions('atlasMechanism',['',...v.mechanisms]);clearSeries();renderAtlas();renderCurrentEvidence();renderDecisionContext();
},'atlasStatus');

function renderCurrentEvidence(){
 const target=$('pairResult');
 if(!pairIndex){target.replaceChildren();return;}
 try{
  const r=analyzeDraftEvidence({actions,history,format,firstSide,index:pairIndex,atlas,version:catalogVersion,catalog});
  renderEvidence(target,r,{query:$('champion').value,showCandidates:true});
 }catch(e){target.replaceChildren(el('p',e.message,'error'));}
}
function pairOptions(id,values,first){
 const old=$(id).value,select=$(id);select.replaceChildren();
 const all=el('option',first);all.value='';select.append(all,...values.map(v=>{const o=el('option',v);o.value=v;return o;}));
 if(values.includes(old))select.value=old;
}
function rebuildPairIndex(){
 if(!pairMatches)return;
 pairIndex=buildPairIndex(pairMatches,{league:$('pairLeague').value,patch:$('pairPatch').value});
 renderCurrentEvidence();
}
function pairPatches(){
 pairOptions('pairPatch',[...new Set(pairMatches.filter(m=>!$('pairLeague').value||m.league===$('pairLeague').value).map(m=>m.patch))].sort((a,b)=>b.localeCompare(a,'en',{numeric:true})),'여러 패치 합산');
 rebuildPairIndex();
}
async function loadCurrentEvidence(){
 const request=++pairRequest,version=catalogVersion;
 $('pairStatus').textContent='관측 자료 조회 중';
 const [matchesResult,atlasResult]=await Promise.allSettled([
  fetch('/api/pro-replays').then(async r=>{if(!r.ok)throw Error('저장 경기 조회 실패');return r.json();}),
  version&&officialCatalog?fetch('/api/champion-atlas?patch='+encodeURIComponent(version)).then(async r=>{if(!r.ok)throw Error('해당 패치 스킬 자료 없음');return r.json();}):Promise.resolve(null)
 ]);
 if(request!==pairRequest||version!==catalogVersion)return;
 if(atlasResult.status==='fulfilled'&&atlasResult.value){atlas=atlasResult.value;obsOptions('atlasMechanism',['',...atlas.mechanisms]);renderAtlas();renderDecisionContext();}
 if(matchesResult.status==='rejected'){$('pairStatus').textContent='경기 조회 실패';return;}
 pairMatches=matchesResult.value;
 pairOptions('pairLeague',[...new Set(pairMatches.map(m=>m.league).filter(Boolean))].sort(),'전체 리그');pairPatches();initMeta();
 $('pairStatus').textContent='저장 경기 '+pairMatches.length+'개 · '+(atlas?.version===version?'스킬 자료 연결':'스킬 자료 미등록');
}
$('pairLeague').onchange=()=>{if(pairMatches)pairPatches();};
$('pairPatch').onchange=rebuildPairIndex;
$('pairReload').onclick=handle(loadCurrentEvidence,'pairStatus');

function renderDecisionContext(){
 const target=$('decisionResult');
 try{
  const r=compareDecisionContext({actions,history,format,firstSide,catalog,atlas,version:catalogVersion});
  renderDecision(target,r,{query:$('champion').value,all:$('decisionAll').checked});
 }catch(e){target.replaceChildren(el('p',e.message,'error'));}
}
$('decisionAll').onchange=renderDecisionContext;

function metaFreshness(){
 if(!pairMatches||!catalogVersion){$('metaFreshness').textContent='경기 자료 또는 현재 챔피언 버전 미등록';return;}
 const prefix=/^\d+\.\d+\.\d+$/.test(catalogVersion)?catalogVersion.split('.').slice(0,2).join('.'):null;
 const dates=pairMatches.map(m=>m.date?.slice(0,10)).filter(Boolean).sort(),last=dates.at(-1);
 const count=prefix?pairMatches.filter(m=>m.patch.split('.').map(Number).join('.')===prefix.split('.').map(Number).join('.')).length:0;
 $('metaFreshness').textContent='선택 스킬 버전 '+catalogVersion+' · 저장 경기 최종일 '+(last??'없음')+' · '+(count?'같은 주/부 버전 번호의 관측 '+count+'경기 (실제 패치 대응 검증 필요)':'같은 주/부 버전 번호의 관측 없음 · 현재 메타 미평가');
}
function initMeta(){
 if(!pairMatches)return;
 pairOptions('metaLeague',[...new Set(pairMatches.map(m=>m.league).filter(Boolean))].sort(),'전체 리그');
 metaPatches();
 metaFreshness();
}
function metaPatches(){
 const league=$('metaLeague').value;
 const patches=[...new Set(pairMatches.filter(m=>!league||m.league===league).map(m=>m.patch))].sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
 const select=$('metaPatch'),old=select.value;
 select.replaceChildren(...patches.map(v=>{const o=el('option',v);o.value=v;return o;}));
 if(patches.includes(old))select.value=old;
 metaDate();
}
function metaDate(){
 if(!pairMatches)return;
 const league=$('metaLeague').value,patch=$('metaPatch').value;
 $('metaDate').value=pairMatches.filter(m=>(!league||m.league===league)&&m.patch===patch).map(m=>m.date.slice(0,10)).sort().at(-1)??'';
 showMeta();
}
function showMeta(){
 if(!pairMatches)return;
 const target=$('metaResult');
 try{renderMeta(target,compareMeta({matches:pairMatches,league:$('metaLeague').value,patch:$('metaPatch').value,asOf:$('metaDate').value,days:Number($('metaDays').value),catalog}),{query:$('metaQuery').value});}
 catch(e){target.replaceChildren(el('p',e.message,'error'));}
}
$('metaLeague').onchange=metaPatches;
$('metaPatch').onchange=metaDate;
$('metaDate').onchange=showMeta;
$('metaDays').onchange=showMeta;
$('metaQuery').oninput=showMeta;

$('backtestLoad').onclick=handle(async()=>{
 const res=await fetch('/api/competitive-backtest'),v=await res.json();
 if(!res.ok)throw Error(v.error??'검증 보고서 조회 실패');
 const t=$('backtestRows');t.replaceChildren();
 const labels={side:'진영',team:'팀-연도-지역',champion:'챔피언 추가',matchup:'동일 포지션 상대 추가',synergy:'아군 연계 추가'};
 for(const [tier,r] of Object.entries(v.tiers)){
  t.append(el('h3',tier==='top'?'최상위 대회':'개발·육성 대회'));
  t.append(el('p','훈련 '+r.counts.train+' / 검증 '+r.counts.validation+' / 최종 테스트 '+r.counts.test+' · '+(r.researchGate?'연구 검증 기준 통과':'추천 모형 승격 보류'),'note'));
  if(r.results)t.append(table(['모형','검증 Log loss','테스트 Log loss','테스트 Brier'],Object.entries(r.results).map(([k,m])=>[labels[k]??k,m.validation.logLoss.toFixed(4),m.test.logLoss.toFixed(4),m.test.brier.toFixed(4)])));
  if(r.testFirst)t.append(el('p','테스트 관측 '+r.testFirst+' ~ '+r.testLast+' · 패치 '+Object.keys(r.testPatches).sort().join(', '),'muted'));
 }
 $('backtestStatus').textContent=v.games+'경기 · 연구 검증 전용 · 자동 전략 점수 미적용';
},'backtestStatus');

function refreshHistoryEditor(){
 const target=$('historyEditor');let rows;try{rows=JSON.parse($('history').value);if(!Array.isArray(rows))return;}catch{return;}
 target.replaceChildren();
 const sync=()=>{$('history').value=JSON.stringify(rows,null,2);};
 rows.forEach((game,i)=>{const box=el('div',null,'history-game'),remove=el('button','세트 삭제','secondary');remove.onclick=()=>{rows.splice(i,1);sync();refreshHistoryEditor();};box.append(el('h3',(i+1)+'세트'),remove);
 for(const side of ['B','R']){box.append(el('h3',side==='B'?'BLUE':'RED',side==='B'?'blue':'red'));const group=el('div',null,'history-team');for(let k=0;k<5;k++){const select=el('select'),empty=el('option','챔피언 선택');empty.value='';select.append(empty);const old=game[side]?.[k]??'';for(const name of [...new Set([...catalog,...(old?[old]:[])])]){const o=el('option',name);o.value=name;select.append(o);}select.value=old;select.setAttribute('aria-label',(i+1)+'세트 '+side+' 픽 '+(k+1));select.onchange=()=>{game[side]??=Array(5).fill('');game[side][k]=select.value;sync();};group.append(select);}box.append(group);}target.append(box);});
}
$('historyAdd').onclick=()=>{try{const rows=JSON.parse($('history').value);rows.push({B:Array(5).fill(''),R:Array(5).fill('')});$('history').value=JSON.stringify(rows,null,2);refreshHistoryEditor();}catch(e){$('status').textContent=e.message;}};
$('history').addEventListener('change',refreshHistoryEditor);
refreshHistoryEditor();
