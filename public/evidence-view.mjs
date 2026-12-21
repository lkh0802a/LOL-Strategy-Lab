import {el,table} from './ui.mjs';
const obs=x=>x.games===0?'미관측':x.wins+'승/'+x.decided+'결과 · '+x.games+'경기';
const scope=r=>(r.scope.league||'전체 리그')+' / '+(r.scope.patch||'여러 패치 합산')+' · '+r.sample+'경기'+(r.first?' · '+r.first+' ~ '+r.last:'');
export function renderEvidence(target,r,{query='',showCandidates=false}={}){
 target.replaceChildren(el('p',scope(r),'note'));
 if(r.scope.beforeDay)target.append(el('p',r.scope.beforeDay+' 이전 경기만 포함 (당일 및 이후 제외)','note'));
 target.append(el('p',r.mechanicsVersion?'스킬 증거: '+r.mechanicsVersion+' · 검토 기능과 자동 검출을 구분':'일치하는 스킬 자료 없음 · 기능 미평가','note'));
 for(const t of ['B','R']){
  const p=r.teams[t];
  target.append(el('h3',t==='B'?'BLUE':'RED'));
  target.append(table(['선택 챔피언','검토 기능','스킬 증거 후보'],p.cards.map(c=>[c.name,c.reviewed?.join(', ')||'미평가',c.evidence===null?'미평가':c.evidence.join(', ')||'미검출'])));
  if(p.links.length)target.append(table(['연계 유형','검토 상태','필요 조건'],p.links.map(x=>[x.description,x.status==='conditional'?'조건부 연계':'검토 필요 후보',x.conditions.join(' / ')])));
  if(p.allies.length)target.append(table(['아군 카드 조합','동시 픽 관측'],p.allies.map(x=>[x.a+' + '+x.b,obs(x)])));
 }
 if(r.opponents.length)target.append(table(['블루 카드','레드 카드','블루 관측 승리'],r.opponents.map(x=>[x.a,x.b,obs(x)])));
 if(showCandidates&&r.next?.kind==='pick'){
  const rows=r.candidates.filter(x=>x.name.toLowerCase().includes(query.toLowerCase()));
  target.append(el('h3','다음 픽 후보 · '+r.next.side),table(['후보','검토 기능','조건부 연계','스킬 증거 후보','아군 동시 픽','상대 동시 등장'],rows.slice(0,60).map(x=>[x.name,x.reviewed?.join(', ')||'미평가',x.links.map(l=>(l.status==='conditional'?'조건부: ':'검토 필요: ')+l.description).join(' / ')||'미평가',x.evidence===null?'미평가':x.evidence.join(', ')||'미검출',x.allies.map(a=>a.with+': '+obs(a)).join(' / ')||'—',x.opponents.map(a=>a.against+': '+obs(a)).join(' / ')||'—'])));
  if(rows.length>60)target.append(el('p','60개 표시 · 챔피언 검색으로 나머지 확인','muted'));
 }
 target.append(el('p','동시 픽·상대 등장과 승패의 관측입니다. 포지션이 확인되지 않아 라인 상성으로 해석할 수 없으며, 인과적 시너지·체급·승률 추천이 아닙니다. 미관측은 약함이 아닙니다.','note'));
}
