import {$,el,table,handle} from './ui.mjs';
const roles=['탑','정글','미드','원딜','서포터'];let auth='',data=null;
async function api(path,body){const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const v=await r.json();if(!r.ok)throw Error(v.error);return v;}
function teamCard(c){const card=el('section',null,'panel');card.append(table(['포지션','BLUE','RED','평가치 차이'],roles.map((r,i)=>[r,c.blue[i].name,c.red[i].name,c.gaps[i].toFixed(1)])),el('p','평균 전력 차이 '+c.teamGap.toFixed(1)+' · 최대 포지션 차이 '+c.maxGap.toFixed(1),'muted'));return card;}
function render(){
 const isAdmin=Object.hasOwn(data,'candidates');$('admin').hidden=!isAdmin;$('participant').hidden=isAdmin;
 $('rosterView').replaceChildren(table(['선수',...roles,'평가 출처'],data.players.map(p=>[p.name,...p.ratings,p.source])));
 $('published').replaceChildren(data.published?teamCard(data.published):el('p','아직 확정되지 않았습니다.','muted'));
 $('candidates').replaceChildren();if(isAdmin)for(const [i,c] of (data.candidates??[]).entries()){const card=teamCard(c),b=el('button','이 팀 확정');b.onclick=handle(async()=>{await api('publish',{index:i});data=await api('session');render();});card.prepend(el('h3','후보 '+(i+1)));card.append(b);$('candidates').append(card);}
 if(!isAdmin){const p=data.players.find(p=>p.preferences);if(p){$('preferences').value=JSON.stringify({preferences:p.preferences,want:p.want??[],avoid:p.avoid??[],together:p.together??[],apart:p.apart??[]},null,2);$('ids').replaceChildren(table(['ID','참가자'],data.players.map(p=>[p.id,p.name])));}}
 $('type').value=data.type;
}
$('login').onclick=handle(async()=>{$('tokens').textContent='';$('roster').value='';$('preferences').value='';$('ids').replaceChildren();$('candidates').replaceChildren();$('result').textContent='';$('workspace').hidden=true;auth=$('token').value.trim();data=await api('session');$('token').value='';$('workspace').hidden=false;render();});
$('example').onclick=()=>{$('roster').value=JSON.stringify(Array.from({length:10},(_,i)=>({name:'가상 선수 '+(i+1),ratings:roles.map((_,j)=>j===i%5?65+(i%3)*5:40),preferences:roles.map((_,j)=>j===i%5?4:1),source:'가상 예시 — 실제 평가 아님'})),null,2);};
$('register').onclick=handle(async()=>{if(!confirm('기존 세션을 새 명단으로 교체할까요? 이전 참가자 토큰은 무효화됩니다.'))return;data=await api('roster',{players:JSON.parse($('roster').value),type:$('type').value});$('tokens').textContent=data.tokens.map(p=>p.name+' / '+p.token).join('\n');$('roster').value='';render();});
$('optimize').onclick=handle(async()=>{ $('optimize').disabled=true;try{const r=await api('optimize',{type:$('type').value});data=await api('session');render();$('result').textContent=r.candidates.length?'가능한 팀 분할 '+r.feasibleSplits+'개 · 배정 '+r.evaluated+'개 평가':'필수 조건을 모두 만족하는 배정이 없습니다. 거부 포지션 및 고정 팀 조건을 검토하세요.';}finally{$('optimize').disabled=false;}});
$('savePrefs').onclick=handle(async()=>{data=await api('preferences',JSON.parse($('preferences').value));render();$('status').textContent='본인 선호도 저장 완료';});
