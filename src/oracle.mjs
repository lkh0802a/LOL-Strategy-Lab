import {ORDER,validateMatch} from './draft.mjs';
// RFC 4180-style reader; quoted fields, escaped quotes, CRLF and BOM.
export function parseCSV(text){
 const rows=[];let row=[],field='',quoted=false,closed=false;
 const input=String(text).replace(/^\uFEFF/,'');
 for(let i=0;i<input.length;i++){
  const c=input[i];
  if(quoted){if(c==='"'){if(input[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c===','){row.push(field);field='';closed=false;continue;}
  if(c==='\r'||c==='\n'){if(c==='\r'&&input[i+1]==='\n')i++;row.push(field);if(row.some(x=>x!==''))rows.push(row);row=[];field='';closed=false;continue;}
  if(closed)throw Error('CSV 따옴표 뒤 잘못된 문자');
  if(c==='"'){if(field!=='')throw Error('CSV 따옴표 오류');quoted=true;}else field+=c;
 }
 if(quoted)throw Error('CSV 따옴표 닫힘 누락');
 if(field||row.length){row.push(field);rows.push(row);}return rows;
}
export function importOracle(text,{league='',patch=''}={}){
 const [headers,...rows]=parseCSV(text);
 const req=['gameid','position','side','teamname','patch','league','result',...['pick','ban'].flatMap(k=>Array.from({length:5},(_,i)=>k+(i+1)))];
 if(!headers||req.some(x=>!headers.includes(x))||new Set(headers).size!==headers.length)throw Error('Oracle 팀 단위 CSV 열 누락 또는 중복');
 const index=Object.fromEntries(headers.map((h,i)=>[h,i])),groups=new Map();
 let malformedRows=0;
 for(const cells of rows){
  if(cells.length!==headers.length){malformedRows++;continue;}
  const get=k=>cells[index[k]].trim();
  if(get('position').toLowerCase()!=='team'||(league&&get('league')!==league)||(patch&&get('patch')!==patch))continue;
  const id=get('gameid');if(!id){malformedRows++;continue;}
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(Object.fromEntries(req.map(k=>[k,get(k)])));
 }
 const matches=[],rejected={};
 const drop=k=>rejected[k]=(rejected[k]??0)+1;
 for(const [id,group] of groups){
  const blue=group.filter(r=>r.side.toLowerCase()==='blue'),red=group.filter(r=>r.side.toLowerCase()==='red');
  if(group.length!==2||blue.length!==1||red.length!==1){drop('팀 행 누락/중복');continue;}
  const b=blue[0],r=red[0];
  if(b.patch!==r.patch||b.league!==r.league||!['0','1'].includes(b.result)||!['0','1'].includes(r.result)||b.result===r.result){drop('팀 정보 불일치');continue;}
  const sides={B:b,R:r},counters={B:{pick:0,ban:0},R:{pick:0,ban:0}};
  const actions=ORDER.map(({side,kind})=>sides[side][kind+(++counters[side][kind])]);
  if(actions.some(x=>!x||['none','nan','null','no ban','-'].includes(x.toLowerCase()))){drop('픽밴 누락');continue;}
  try{matches.push(validateMatch({id,patch:b.patch,league:b.league,blue:b.teamname,red:r.teamname,winner:b.result==='1'?'B':'R',actions,source:'Oracle’s Elixir CSV',orderAssumption:'standard tournament draft; actual order not independently verified'}));}
  catch{drop('중복 챔피언 또는 잘못된 팀 정보');}
 }
 return {matches,totalGroups:groups.size,malformedRows,rejected};
}
