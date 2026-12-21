import {el,table} from './ui.mjs';
const pct=x=>x===null?'비교 불가':(x*100).toFixed(1)+'%';
const pp=x=>x===null?'비교 불가':(x>0?'+':'')+(x*100).toFixed(1)+'%p';
const delta=x=>x===null?-1:Math.abs(x);
export function renderMeta(target,r,{query=''}={}){
 target.replaceChildren(el('p',r.patch+' · '+(r.league||'전체 리그')+' · '+r.early.from+' ~ '+r.early.to+' ('+r.early.games+'경기) / '+r.recent.from+' ~ '+r.recent.to+' ('+r.recent.games+'경기)','note'));
 if(!r.early.games||!r.recent.games)target.append(el('p','두 기간 중 하나에 자료가 없어 변화 판단 불가. 과거 패치를 자동으로 섞지 않습니다.','note'));
 const q=query.toLowerCase();
 const rows=r.rows.filter(x=>x.name.toLowerCase().includes(q)&&(x.early.picks+x.early.bans+x.recent.picks+x.recent.bans>0)).sort((a,b)=>delta(b.presenceChange)-delta(a.presenceChange)||a.name.localeCompare(b.name,'ko'));
 target.append(table(['챔피언','이전 픽','최근 픽','픽 변화','밴 변화','최근 선택 팀 수','최근 관측 승리'],rows.slice(0,60).map(x=>[x.name,x.early.picks+' ('+pct(x.picks.earlyRate)+')',x.recent.picks+' ('+pct(x.picks.recentRate)+')',pp(x.picks.change),pp(x.bans.change),x.recent.teams,x.recent.wins+'/'+x.recent.decided])));
 const pairs=r.pairs.filter(x=>x.members.some(n=>n.toLowerCase().includes(q))).sort((a,b)=>delta(b.change)-delta(a.change)||b.recent-a.recent);
 target.append(table(['아군 동시 픽','이전 경기','최근 경기','빈도 변화','관측 상태'],pairs.slice(0,60).map(x=>[x.members.join(' + '),x.early,x.recent,pp(x.change),({newly_observed:'최근에만 관측',no_recent_observation:'최근 미관측',observed:'양 기간 관측',insufficient:'비교 불가'})[x.state]??'미관측'])));
 target.append(el('p','빈도 변화와 새로운 관측은 검토 신호일 뿐입니다. 새로운 공략의 발견, 상성, 성능 향상, 인과효과를 증명하지 않습니다. 상대·선수·팀 구성 및 대회 일정의 변화도 영향을 줍니다. 각 표 최대 60행.','note'));
}
