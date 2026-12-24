import {searchDiscovery} from '../src/research-discovery.mjs';
import {selectPerspectives} from '../src/perspectives.mjs';
import {$,el,table,handle} from './ui.mjs';
import {draftState,frequencies,validateMatch} from '../src/draft.mjs';
import {importOracle} from '../src/oracle.mjs';
import {buildPairIndex,analyzeDraftEvidence} from '../src/draft-evidence.mjs';
import {renderEvidence} from './evidence-view.mjs';
let matches=[],match=null,replayIndex=null,replayIndexId=null;
function render(){
 const f=frequencies(matches,{patch:$('patch').value,team:$('team').value});
 $('count').textContent='필터 적용 경기 '+f.sample+' / 전체 '+matches.length;
 $('frequency').replaceChildren(table(['챔피언','픽','밴','합계'],f.rows.map(x=>[x.champion,x.pick,x.ban,x.pick+x.ban])));
}
function replay(){if(!match)return;const n=Number($('step').value),s=draftState({...match,actions:match.actions.slice(0,n)});$('progress').textContent=n+' / 20 · '+(match.orderAssumption?'순서 재구성 · ':'')+(s.next?(s.next.side==='B'?'BLUE':'RED')+' '+(s.next.kind==='pick'?'픽':'밴'):'완료');
 const board=el('div',null,'replay-teams');for(const side of ['B','R']){const team=el('div',null,'replay-team '+(side==='B'?'blue':'red'));team.append(el('h3',side==='B'?'BLUE · '+match.blue:'RED · '+match.red),el('small','픽'));for(let i=0;i<5;i++)team.append(el('div',s.picks[side][i]??'—','slot'));team.append(el('small','밴'),el('p',s.bans[side].join(' · ')||'—'));board.append(team);}$('replay').replaceChildren(board);$('replayPrev').disabled=n===0;$('replayNext').disabled=n===20;
 $('timeline').replaceChildren(...s.order.map((a,i)=>el('div',(i+1)+' '+a.side+' '+a.kind+' '+(i<n?match.actions[i]:'—'),'step '+(i===n?'active':''))));
 const target=$('replayEvidence');
 try{
  if(typeof match.date!=='string'||!match.league)throw Error('경기 날짜 또는 리그 없음 · 사전 관측 분석 미평가');
  if(replayIndexId!==match.id){
   replayIndex=buildPairIndex(matches,{league:match.league,patch:match.patch,beforeDay:match.date.slice(0,10),excludeId:match.id});replayIndexId=match.id;
  }
  renderEvidence(target,analyzeDraftEvidence({actions:match.actions.slice(0,n),history:match.history??[],format:match.format??'normal',firstSide:match.firstSide??'B',index:replayIndex}));
 }catch(e){target.replaceChildren(el('p',e.message,'note'));}
}
function load(raw){replayIndex=null;replayIndexId=null;if(!Array.isArray(raw)||!raw.length)throw Error('경기 배열 필요');const next=raw.map(validateMatch);if(new Set(next.map(m=>m.id)).size!==next.length)throw Error('경기 ID 중복');matches=next;
 $('match').replaceChildren(...matches.map((m,i)=>{const o=el('option',m.patch+' · '+m.blue+' vs '+m.red+' · '+m.id);o.value=i;return o;}));match=matches[0];$('step').value=0;render();replay();}
$('import').onclick=handle(()=>{$('importReport').textContent='직접 입력 기록';load(JSON.parse($('json').value));});
$('oracleImport').onclick=handle(async()=>{const file=$('oracleFile').files[0];if(!file)throw Error('CSV 파일 선택 필요');if(file.size>150*1024*1024)throw Error('150MB 초과: CSV를 리그별로 분할하세요');const result=importOracle(await file.text(),{league:$('oracleLeague').value.trim()});$('importReport').textContent='Oracle CSV · 유효 '+result.matches.length+' / 경기 그룹 '+result.totalGroups+' · 비정상 행 '+result.malformedRows+' · 제외 '+JSON.stringify(result.rejected);load(result.matches);});
$('match').onchange=()=>{match=matches[Number($('match').value)];$('step').value=0;replay();};
$('step').oninput=replay;$('patch').oninput=render;$('team').oninput=render;

let proReport=null,proNames=new Map();
function proOptions(id,values){
 $(id).replaceChildren(...values.map(v=>{const o=el('option',v);o.value=v;return o;}));
}
function showProRows(){
 if(!proReport)return;
 const league=$('proLeague').value,patch=$('proPatch').value,q=$('proChampion').value.toLowerCase();
 const rows=proReport.observations.filter(x=>x.league===league&&x.patch===patch&&(!$('proRole').value||x.role===$('proRole').value)&&(proNames.get(x.champion)??x.champion).toLowerCase().includes(q)).sort((a,b)=>b.games-a.games);
 const v=(r,k)=>r.metrics[k]?r.metrics[k].mean.toFixed(1)+' (n='+r.metrics[k].n+')':'—';
 const kpis=$('proKpis');kpis.replaceChildren();for(const [label,value] of [['리그',league],['패치',patch],['관측 챔피언',new Set(rows.map(r=>r.champion)).size],['챔피언·포지션 표본',rows.length]]){const card=el('div',null,'pro-kpi');card.append(el('small',label),el('strong',String(value)));kpis.append(card);}
 $('proRows').replaceChildren(table(['챔피언','포지션','경기','승리','승률','GD@15','XPD@15','DPM'],rows.slice(0,100).map(r=>[proNames.get(r.champion)??r.champion,r.role,r.games,r.wins,r.games?(100*r.wins/r.games).toFixed(1)+'%':'—',v(r,'golddiffat15'),v(r,'xpdiffat15'),v(r,'dpm')])));
 if(rows.length>100)$('proRows').append(el('p','100개 표시 · 챔피언명 검색 가능','muted'));
}
function patchOptions(){if(!proReport)return;proOptions('proPatch',[...new Set(proReport.leaguePatchCounts.filter(r=>r.league===$('proLeague').value).map(r=>r.patch))].reverse());showProRows();}
$('proLeague').onchange=patchOptions;$('proPatch').onchange=showProRows;$('proChampion').oninput=showProRows;$('proRole').onchange=showProRows;
$('proLoad').onclick=handle(async()=>{
 const r=await fetch('/api/pro-observations'),v=await r.json();if(!r.ok)throw Error(v.error);
 const c=await fetch('/api/champions?patch='+encodeURIComponent(v.catalogVersion)),catalog=await c.json();if(!c.ok)throw Error(catalog.error);
 proReport=v;proNames=new Map(catalog.champions.map(x=>[x.key,x.name]));
 $('proStatus').textContent=v.games+'경기 · '+v.first+' ~ '+v.last;
 const model=v.evaluation;
 $('proSummary').replaceChildren(el('p','기준 모형: '+(model.status==='research_only'?'훈련 '+model.train+'경기 / 홀드아웃 '+model.test+'경기 · '+model.split:'평가 불가'),'note'));
 if(model.metrics)$('proSummary').append(table(['모형','Log loss','Brier','정확도'],Object.entries(model.metrics).map(([k,m])=>[k,m.test.log_loss.toFixed(4),m.test.brier.toFixed(4),(m.test.accuracy*100).toFixed(1)+'%'])));
 proOptions('proLeague',[...new Set(v.leaguePatchCounts.map(r=>r.league))]);patchOptions();
},'proStatus');

$('storedReplays').onclick=handle(async()=>{
 const r=await fetch('/api/pro-replays'),v=await r.json();if(!r.ok)throw Error(v.error);
 load(v);$('importReport').textContent='저장된 '+v.length+'경기 · 일반 토너먼트 순서 재구성, 실제 순서·피어리스 미확인';
});

$('vodLoad').onclick=handle(async()=>{
 const response=await fetch('/api/pro-vods'),data=await response.json();
 if(!response.ok)throw Error('영상 자료 조회 실패');
 const target=$('vodRows');target.replaceChildren();
 for(const v of data.videos){
  const url=new URL(v.url);
  if(url.origin!=='https://www.youtube.com'||url.pathname!=='/watch'||url.searchParams.get('v')!==v.id)continue;
  const row=el('p'),a=el('a',v.title);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
  row.append(a,document.createTextNode(' · '+v.publisher+' · 게시 '+v.published+' · '+(v.kind==='full_broadcast'?'전체 중계':'하이라이트')+' · 영상 내용 미검토'));target.append(row);
 }
 for(const v of data.archives??[]){
  const url=new URL(v.url);if(url.origin!=='https://game.naver.com')continue;
  const p=el('p'),a=el('a',v.publisher+' 다시보기');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';p.append(a);target.append(p);
 }
 $('vodStatus').textContent=data.videos.length+'개 영상 링크 · 화면 관찰 완료 '+data.videos.filter(v=>v.verification==='reviewed').length+'개';
},'vodStatus');

let perspectives=null;
function showPerspectives(){
 if(!perspectives)return;
 const r=selectPerspectives(perspectives,{patch:$('perspectivePatch').value,asOf:$('perspectiveDate').value,language:$('perspectiveLanguage').value});
 const t=$('perspectiveRows');t.replaceChildren();
 const section=(title,rows)=>{
  t.append(el('h3',title+' ('+rows.length+')'));
  if(!rows.length){t.append(el('p','해당 관점 자료 없음 · 미평가','note'));return;}
  for(const c of rows){
   t.append(el('p',c.patches.join(' / ')+' · '+c.timing+' · '+c.region+' · '+c.condition,'muted'),el('p',c.summary),el('p','검증 과제: '+c.check,'note'));
  }
 };
 section('동일 패치 관점 · 미검증 가설',r.current);
 section('과거 자료 기반 해당 패치 전망',r.forecasts);
 section('다른 패치 또는 혼합 자료 · 직접 적용 금지',r.context);
 $('perspectiveStatus').textContent='기준일 이전 발언만 표시 · 같은 패치 '+r.current.length+'개 · 통계적 합의나 평가 점수 없음';
}
$('perspectiveLoad').onclick=handle(async()=>{
 const res=await fetch('/api/pro-perspectives'),v=await res.json();if(!res.ok)throw Error('관점 자료 조회 실패');
 perspectives=v;
 const patches=[...new Set([...v.patchNotes.map(x=>x.patch),...v.claims.flatMap(x=>x.patches)])].sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
 proOptions('perspectivePatch',patches);
 if(patches.includes('26.20'))$('perspectivePatch').value='26.20';
 proOptions('perspectiveLanguage',['',...new Set(v.sources.map(x=>x.language))]);$('perspectiveLanguage').options[0].textContent='전체 언어';
 $('perspectiveDate').value=v.asOf;showPerspectives();
},'perspectiveStatus');
for(const id of ['perspectivePatch','perspectiveDate','perspectiveLanguage'])$(id).onchange=handle(showPerspectives,'perspectiveStatus');

let discovery=null;
function showDiscovery(){
 if(!discovery)return;
 const r=searchDiscovery(discovery,{language:$('discoveryLanguage').value,platform:$('discoveryPlatform').value,kind:$('discoveryKind').value,review:$('discoveryReview').value,patchHint:$('discoveryPatch').value,query:$('discoveryQuery').value});
 const t=$('discoveryRows');t.replaceChildren();
 for(const x of r.rows){
  const p=el('p'),a=el('a',x.title);a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a,document.createTextNode(' · '+x.platform+' · '+x.language+' · '+x.kind+' · '+(x.patchHint?'패치 단서 '+x.patchHint:'패치 미확인')+' · '+(x.review==='text_reviewed'?'텍스트 일부 검토':'내용 미검토')+' · '+(x.publishedDay??'게시일 미확인')));t.append(p);
 }
 $('discoveryStatus').textContent=r.rows.length+'/'+r.total+'건 · 텍스트 검토 '+r.reviewed+'건 · 내용 미검토 '+r.unreviewed+'건';
}
$('discoveryLoad').onclick=handle(async()=>{
 const res=await fetch('/api/pro-research-discovery'),v=await res.json();if(!res.ok)throw Error('수집 목록 조회 실패');
 discovery=v;
 for(const [id,k] of [['discoveryLanguage','language'],['discoveryPlatform','platform'],['discoveryKind','kind'],['discoveryReview','review'],['discoveryPatch','patchHint']]){
  proOptions(id,['',...new Set(v.entries.map(x=>x[k]).filter(Boolean))]);$(id).options[0].textContent='전체 '+({language:'언어',platform:'플랫폼',kind:'종류',review:'상태',patchHint:'패치 단서'}[k]);
 }
 showDiscovery();
},'discoveryStatus');
for(const id of ['discoveryLanguage','discoveryPlatform','discoveryKind','discoveryReview','discoveryPatch'])$(id).onchange=()=>showDiscovery();
$('discoveryQuery').oninput=showDiscovery;


// Only the confirmed workflow log summary is exposed, not a fabricated
// reconstruction of the full report or any live game data.
let trajectory=null;
const trajectoryLabels={widened:'격차 확대',narrowed:'격차 축소',reversed:'역전',unchanged:'유지',tied:'동점'};
const trajectoryPct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';


let reviewCase=null,reviewBefore=null;
const reviewInputs=['reviewSide','reviewTime','reviewSource','reviewKnown','reviewChoice','reviewResult','reviewRevision'];
function resetReviewAfter(){
 $('reviewResult').value='';$('reviewRevision').value='';$('reviewOutput').textContent='';
}
function setReviewLocked(locked){
 $('reviewBeforeFields').disabled=locked;$('reviewAfterFields').disabled=!locked;
 $('reviewLock').disabled=locked;$('reviewUnlock').disabled=!locked;$('reviewExport').disabled=!locked;
}
function openDecisionReview(c){
 // One active note. Do not silently attach it to a different match/window.
 const same=reviewCase?.id===c.id&&reviewCase?.window===c.window;
 if(!same){
  if(reviewCase&&reviewInputs.slice(1).some(id=>$(id).value.trim())&&!confirm('현재 복기 메모를 교체할까요? 필요한 경우 먼저 JSON을 보관하세요.'))return;
  reviewCase=structuredClone(c);reviewBefore=null;
  for(const id of reviewInputs.slice(1))$(id).value='';
  $('reviewSide').value=c.initialLeader;
  setReviewLocked(false);$('reviewOutput').textContent='';$('reviewStatus').textContent='';
 }
 $('decisionReview').hidden=false;
 $('reviewContext').textContent=c.day+' · '+c.league+' · '+c.patch+' · '+c.window+'분 · '+c.id;
 $('decisionReview').scrollIntoView({block:'start'});
}
$('reviewLock').onclick=handle(()=>{
 if(!reviewCase)throw Error('복기 경기 선택 필요');
 const raw=$('reviewTime').value,time=Number(raw),side=$('reviewSide').value;
 const source=$('reviewSource').value.trim(),known=$('reviewKnown').value.trim(),choice=$('reviewChoice').value.trim();
 if(!raw||!Number.isSafeInteger(time)||time<0||time>7200||!['B','R'].includes(side)||!source||!known||!choice)throw Error('게임 시간, 진영, 관찰 출처, 당시 정보, 선택 근거를 기록하세요.');
 reviewBefore={side,gameSecond:time,source,knownInformation:known,choiceAndTradeoff:choice};
 resetReviewAfter();setReviewLocked(true);
 $('reviewStatus').textContent='당시 판단 메모 확정 · 실제 결과를 별도로 기록하세요.';
},'reviewStatus');
$('reviewUnlock').onclick=handle(()=>{
 if(($('reviewResult').value.trim()||$('reviewRevision').value.trim())&&!confirm('당시 판단을 수정하면 이후 결과 및 수정점 메모가 초기화됩니다. 계속할까요?'))return;
 reviewBefore=null;resetReviewAfter();setReviewLocked(false);
 $('reviewStatus').textContent='당시 판단 수정 중 · 다시 확정 필요';
},'reviewStatus');
for(const id of ['reviewResult','reviewRevision'])$(id).oninput=()=>{$('reviewOutput').textContent='';};
$('reviewExport').onclick=handle(()=>{
 if(!reviewCase||!reviewBefore)throw Error('당시 판단 먼저 확정');
 const result=$('reviewResult').value.trim(),revision=$('reviewRevision').value.trim();
 if(!result||!revision)throw Error('실제 결과와 수정점 또는 판단 보류 이유를 기록하세요.');
 const {id,league,day,patch,window}=reviewCase;
 $('reviewOutput').textContent=JSON.stringify({status:'manual_review_not_independently_validated',match:{id,league,day,patch,window},before:reviewBefore,after:{result,revision},outcomeBlind:false,winProbability:null},null,2);
 $('reviewStatus').textContent='복기 JSON 생성 · 검증된 전략 점수 또는 자동 관찰 기록이 아닙니다.';
},'reviewStatus');

function renderCaseEvidence(target,evidence){
 const box=el('details');
 box.append(el('summary','외부 기록 대조 · '+evidence.game+'세트'));
 box.append(el('p','외부 경기 기록 대조 완료 · 직접 영상 관찰 미실시 · 15분 블루 골드 차이 '+(evidence.blueGold15>0?'+':'')+evidence.blueGold15.toLocaleString('ko-KR'),'note'));
 box.append(table(['15분 골드 차이','탑','정글','미드','바텀','서포터'],[['블루−레드',...evidence.blueRoleGold15]]));
 if(evidence.finalObjectives)box.append(table(['최종 오브젝트','포탑','드래곤','바론'],['B','R'].map(s=>[s==='B'?'BLUE':'RED',...['towers','dragons','barons'].map(k=>evidence.finalObjectives[s][k])])));
 if(evidence.observations.length)box.append(table(['게임 시간','진영','기록된 사건'],evidence.observations.map(e=>[Math.floor(e.at/60)+':'+String(e.at%60).padStart(2,'0'),e.side==='B'?'BLUE':'RED',e.event])));
 else box.append(el('p','시간별 사건 기록 미확인','note'));
 box.append(
  el('p','확인 가능한 해석: '+evidence.implication),el('p','복기 질문: '+evidence.reviewQuestion,'note'),
  el('p','게임 시간은 영상 재생 시간이 아닙니다. 사건 기록만으로 선수의 의도·판단의 질·시야·대안의 성공을 확정하지 않습니다.','muted'));
 target.append(box);
}

function showTrajectory(){
 if(!trajectory)return;
 const window=$('trajectoryWindow').value,threshold=Number($('trajectoryThreshold').value);
 const row=trajectory.allLeagueCohorts.find(r=>r.window===window&&r.threshold===threshold);
 if(!row)throw Error('해당 분석 결과 없음');
 const coverage=trajectory.coverage[window],target=$('trajectoryRows');
 target.replaceChildren(el('p','전체 리그 · 유효 '+coverage.eligibleGames.toLocaleString('ko-KR')+' / '+coverage.inputGames.toLocaleString('ko-KR')+'경기 · 기준 충족 선두 '+row.initialLeaders.toLocaleString('ko-KR')+'경기','note'),
  el('p','결측 '+(coverage.missing_gold??0)+' · 기준 시각 이전 종료 '+(coverage.ended_before_landmark??0)+' · 기타 제외 '+(coverage.inputGames-coverage.eligibleGames-(coverage.missing_gold??0)-(coverage.ended_before_landmark??0))+' · 유효 경기 중 선두 기준 미충족 '+row.noInitialLeadAtThreshold,'muted'),
  table(['골드 격차 변화','경기','선두 사례 중 비율','최초 선두 팀 최종 승률'],['widened','narrowed','reversed','unchanged','tied'].map(k=>{const v=row.categories[k];return [trajectoryLabels[k],v.games,trajectoryPct(v.games,row.initialLeaders),trajectoryPct(v.leaderWins,v.games)];})),
  el('p','최초 선두 팀 최종 승률 '+trajectoryPct(row.leaderWins,row.initialLeaders)+' ('+row.leaderWins+'/'+row.initialLeaders+') · 결과를 조건으로 분류한 기술통계이며 행동 효과가 아님.','note'));
 const cases=$('trajectoryCases');cases.replaceChildren();
 for(const c of trajectory.reviewQueue.filter(c=>c.window===window&&['widened','narrowed','reversed'].includes(c.category))){
  const p=el('p'),button=el('button','밴픽 보기');button.type='button';
  button.onclick=handle(async()=>{
   let i=matches.findIndex(m=>m.id===c.id);
   if(i<0){
    const response=await fetch('/api/pro-replays'),records=await response.json();if(!response.ok)throw Error(records.error??'경기 자료 조회 실패');
    i=records.findIndex(m=>m.id===c.id);if(i<0)throw Error('현재 재구성 경기 자료에 해당 ID 없음');
    load(records);$('importReport').textContent='저장된 '+records.length+'경기 · 일반 토너먼트 순서 재구성';
   }
   $('match').value=String(i);match=matches[i];$('step').value=20;replay();
   $('trajectoryStatus').textContent='연결: '+match.blue+' vs '+match.red+' · 실제 인게임 영상은 미확인';
   $('match').scrollIntoView({block:'center'});
  },'trajectoryStatus');
  p.append(document.createTextNode(c.day+' · '+c.league+' · '+c.patch+' · '+trajectoryLabels[c.category]+' · 최초 선두 '+c.initialLeader+' '),button);
  const review=el('button','판단 복기','secondary');review.type='button';review.onclick=()=>openDecisionReview(c);p.append(document.createTextNode(' '),review);cases.append(p);
  const evidence=trajectory.externalCaseEvidence?.cases?.find(x=>x.id===c.id);
  if(evidence)renderCaseEvidence(cases,evidence);
 }
 if(!cases.childElementCount)cases.append(el('p','복기 후보 없음','note'));
}
$('trajectoryLoad').onclick=handle(async()=>{
 const res=await fetch('/api/pro-ingame-trajectory'),v=await res.json();if(!res.ok)throw Error(v.error??'분석 결과 조회 실패');
 if(v.status!=='descriptive_resource_trajectory_only'||!Array.isArray(v.allLeagueCohorts)||!Array.isArray(v.reviewQueue))throw Error('검증 결과 형식 오류');
 trajectory=v;showTrajectory();
 $('trajectoryStatus').replaceChildren(document.createTextNode('중복 제거 '+v.uniqueGames.toLocaleString('ko-KR')+'경기 · '+v.cutoffExclusive+' 이전 · 전체 리그 집계'));
},'trajectoryStatus');
for(const id of ['trajectoryWindow','trajectoryThreshold'])$(id).onchange=()=>{try{showTrajectory();}catch(e){$('trajectoryStatus').textContent=e.message;}};

$('matchSearch').oninput=()=>{const q=$('matchSearch').value.trim().toLowerCase(),select=$('match');select.replaceChildren(...matches.flatMap((m,i)=>{const label=m.patch+' · '+m.blue+' vs '+m.red+' · '+m.id;if(!label.toLowerCase().includes(q))return [];const o=el('option',label);o.value=i;return [o];}));if(select.options.length){match=matches[Number(select.value)];$('step').value=0;replay();}else{match=null;for(const id of ['replay','timeline','replayEvidence'])$(id).replaceChildren();$('progress').textContent='검색 결과 없음';}};
for(const [id,delta] of [['replayPrev',-1],['replayNext',1]])$(id).onclick=()=>{if(!match)return;$('step').value=Math.max(0,Math.min(20,Number($('step').value)+delta));replay();};
$('proLoad').click();
