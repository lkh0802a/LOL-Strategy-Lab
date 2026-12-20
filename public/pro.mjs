import {$,el,table,handle} from './ui.mjs';
import {ORDER,draftState,frequencies,validateMatch} from '../src/draft.mjs';
import {importOracle} from '../src/oracle.mjs';
let matches=[],match=null;
function render(){
 const f=frequencies(matches,{patch:$('patch').value,team:$('team').value});
 $('count').textContent='필터 적용 경기 '+f.sample+' / 전체 '+matches.length;
 $('frequency').replaceChildren(table(['챔피언','픽','밴','합계'],f.rows.map(x=>[x.champion,x.pick,x.ban,x.pick+x.ban])));
}
function replay(){if(!match)return;const n=Number($('step').value),s=draftState({...match,actions:match.actions.slice(0,n)});$('progress').textContent=n+' / 20 · '+(match.orderAssumption?'순서 재구성 · ':'')+(s.next?(s.next.side==='B'?'BLUE':'RED')+' '+(s.next.kind==='pick'?'픽':'밴'):'완료');
 $('replay').replaceChildren(table(['팀','픽','밴'],[['BLUE · '+match.blue,s.picks.B.join(', '),s.bans.B.join(', ')],['RED · '+match.red,s.picks.R.join(', '),s.bans.R.join(', ')]]));
 $('timeline').replaceChildren(...ORDER.map((a,i)=>el('div',(i+1)+' '+a.side+' '+a.kind+' '+(i<n?match.actions[i]:'—'),'step '+(i===n?'active':''))));
}
function load(raw){if(!Array.isArray(raw)||!raw.length)throw Error('경기 배열 필요');const next=raw.map(validateMatch);if(new Set(next.map(m=>m.id)).size!==next.length)throw Error('경기 ID 중복');matches=next;
 $('match').replaceChildren(...matches.map((m,i)=>{const o=el('option',m.patch+' · '+m.blue+' vs '+m.red+' · '+m.id);o.value=i;return o;}));match=matches[0];$('step').value=0;render();replay();}
$('import').onclick=handle(()=>{$('importReport').textContent='직접 입력 기록';load(JSON.parse($('json').value));});
$('oracleImport').onclick=handle(async()=>{const file=$('oracleFile').files[0];if(!file)throw Error('CSV 파일 선택 필요');if(file.size>150*1024*1024)throw Error('150MB 초과: CSV를 리그별로 분할하세요');const result=importOracle(await file.text(),{league:$('oracleLeague').value.trim()});$('importReport').textContent='Oracle CSV · 유효 '+result.matches.length+' / 경기 그룹 '+result.totalGroups+' · 비정상 행 '+result.malformedRows+' · 제외 '+JSON.stringify(result.rejected);load(result.matches);});
$('match').onchange=()=>{match=matches[Number($('match').value)];$('step').value=0;replay();};
$('step').oninput=replay;$('patch').oninput=render;$('team').oninput=render;
