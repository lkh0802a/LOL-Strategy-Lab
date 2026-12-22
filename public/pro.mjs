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
 $('replay').replaceChildren(table(['팀','픽','밴'],[['BLUE · '+match.blue,s.picks.B.join(', '),s.bans.B.join(', ')],['RED · '+match.red,s.picks.R.join(', '),s.bans.R.join(', ')]]));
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
 const rows=proReport.observations.filter(x=>x.league===league&&x.patch===patch&&(proNames.get(x.champion)??x.champion).toLowerCase().includes(q)).sort((a,b)=>b.games-a.games);
 const v=(r,k)=>r.metrics[k]?r.metrics[k].mean.toFixed(1)+' (n='+r.metrics[k].n+')':'—';
 $('proRows').replaceChildren(table(['챔피언','포지션','경기','승리','GD@15','XPD@15','DPM'],rows.slice(0,100).map(r=>[proNames.get(r.champion)??r.champion,r.role,r.games,r.wins,v(r,'golddiffat15'),v(r,'xpdiffat15'),v(r,'dpm')])));
 if(rows.length>100)$('proRows').append(el('p','100개 표시 · 챔피언명 검색 가능','muted'));
}
function patchOptions(){if(!proReport)return;proOptions('proPatch',[...new Set(proReport.leaguePatchCounts.filter(r=>r.league===$('proLeague').value).map(r=>r.patch))].reverse());showProRows();}
$('proLeague').onchange=patchOptions;$('proPatch').onchange=showProRows;$('proChampion').oninput=showProRows;
$('proLoad').onclick=handle(async()=>{
 const r=await fetch('/api/pro-observations'),v=await r.json();if(!r.ok)throw Error(v.error);
 const c=await fetch('/api/champions?patch='+encodeURIComponent(v.catalogVersion)),catalog=await c.json();if(!c.ok)throw Error(catalog.error);
 proReport=v;proNames=new Map(catalog.champions.map(x=>[x.key,x.name]));
 $('proStatus').textContent=v.games+'경기 · '+v.first+' ~ '+v.last+' · '+v.source;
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
 if(r.note){const p=el('p'),a=el('a','공식 패치 노트 · '+r.note.publishedDay);a.href=r.note.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);t.append(p);}
 const section=(title,rows)=>{
  t.append(el('h3',title+' ('+rows.length+')'));
  if(!rows.length){t.append(el('p','해당 관점 자료 없음 · 미평가','note'));return;}
  for(const c of rows){
   const p=el('p'),a=el('a',c.source.author+' · '+c.source.publishedDay+' · '+c.source.language);a.href=c.source.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);
   t.append(p,el('p',c.patches.join(' / ')+' · '+c.timing+' · '+c.region+' · '+c.condition,'muted'),el('p',c.summary),el('p','검증 과제: '+c.check,'note'));
  }
 };
 section('동일 패치 관점 · 미검증 가설',r.current);
 section('과거 자료 기반 해당 패치 전망',r.forecasts);
 section('다른 패치 또는 혼합 자료 · 직접 적용 금지',r.context);
 t.append(el('h3','영상 출처 · 내용 미검토'));
 for(const s of r.unreviewed){const p=el('p'),a=el('a',s.publisher+' · '+s.author+' · '+s.language+' · '+s.publishedDay);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);t.append(p);}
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
