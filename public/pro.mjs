import {$,el,table,handle} from './ui.mjs';
import {ORDER,draftState,frequencies,validateMatch} from '../src/draft.mjs';
let matches=[],match=null;
function render(){
 const f=frequencies(matches,{patch:$('patch').value,team:$('team').value});
 $('count').textContent='필터 적용 경기 '+f.sample+' / 전체 '+matches.length;
 $('frequency').replaceChildren(table(['챔피언','픽','밴','합계'],f.rows.map(x=>[x.champion,x.pick,x.ban,x.pick+x.ban])));
}
function replay(){if(!match)return;const n=Number($('step').value),s=draftState({...match,actions:match.actions.slice(0,n)});$('progress').textContent=n+' / 20 · '+(s.next?(s.next.side==='B'?'BLUE':'RED')+' '+(s.next.kind==='pick'?'픽':'밴'):'완료');
 $('replay').replaceChildren(table(['팀','픽','밴'],[['BLUE · '+match.blue,s.picks.B.join(', '),s.bans.B.join(', ')],['RED · '+match.red,s.picks.R.join(', '),s.bans.R.join(', ')]]));
 $('timeline').replaceChildren(...ORDER.map((a,i)=>el('div',(i+1)+' '+a.side+' '+a.kind+' '+(i<n?match.actions[i]:'—'),'step '+(i===n?'active':''))));
}
$('import').onclick=handle(()=>{const raw=JSON.parse($('json').value);if(!Array.isArray(raw)||!raw.length)throw Error('경기 배열 필요');const next=raw.map(validateMatch);if(new Set(next.map(m=>m.id)).size!==next.length)throw Error('경기 ID 중복');matches=next;
 $('match').replaceChildren(...matches.map((m,i)=>{const o=el('option',m.patch+' · '+m.blue+' vs '+m.red+' · '+m.id);o.value=i;return o;}));match=matches[0];$('step').value=0;render();replay();});
$('match').onchange=()=>{match=matches[Number($('match').value)];$('step').value=0;replay();};
$('step').oninput=replay;$('patch').oninput=render;$('team').oninput=render;
