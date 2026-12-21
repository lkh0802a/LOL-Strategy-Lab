import {el,table} from './ui.mjs';
const textLinks=(arr,anchored=false)=>{
 const rows=anchored?arr.filter(x=>x.anchored):arr;
 return rows.map(x=>x.description).join(' / ')||'미확인';
};
export function renderDecision(target,r,{query='',all=false}={}){
 target.replaceChildren();
 if(r.status==='complete'){target.append(el('p','밴픽 완료'));return;}
 target.append(el('p',r.step+'번째 선택 · '+r.actor+' '+(r.kind==='ban'?'밴':'픽')+' · '+r.legalCount+'개 합법 후보','note'));
 target.append(el('p',r.version?'현재 패치 조건부 연계 근거 · '+r.version:'일치하는 스킬 자료 없음','note'));
 if(r.nextOwnPick)target.append(el('p','다음 아군 픽 '+r.nextOwnPick+'번째 · 그전 단계 '+(r.intervening.map(s=>s.side+' '+(s.kind==='ban'?'밴':'픽')).join(' → ')||'없음'),'muted'));
 const rows=r.rows.filter(x=>x.card.toLowerCase().includes(query.toLowerCase()));
 const shown=all?rows:rows.slice(0,60);
 target.append(table(['카드','즉시 연계','후속 연계 · 상대 선점/밴 노출','아군 잃는 연계','상대 잃는 연계','상대 관계 후보'],shown.map(x=>[
  x.card,textLinks(x.ready),x.follow.map(y=>y.description+' ['+(y.exposure.opponentPickBeforeNextOwn?'픽 노출 ':'')+(y.exposure.opponentBanBeforeNextOwn?'밴 노출':'')+(!y.exposure.opponentPickBeforeNextOwn&&!y.exposure.opponentBanBeforeNextOwn?'상대 픽·밴 없음':'')+']').join(' / ')||'미확인',
  textLinks(x.lostOwn),textLinks(x.lostEnemy),x.opposition.map(l=>l.description).join(' / ')||'미확인'
 ])));
 if(rows.length>shown.length)target.append(el('p',shown.length+'개 표시 · 챔피언명 검색 또는 전체 표시','muted'));
 target.append(el('p','연계는 조건부 가능성입니다. 상대 대응 판정은 미검증 후보이며 순위·승률을 산출하지 않습니다.','note'));
}
