export const ORDER = [
  ...['B','R','B','R','B','R'].map(side=>({side,kind:'ban'})),
  ...['B','R','R','B','B','R'].map(side=>({side,kind:'pick'})),
  ...['R','B','R','B'].map(side=>({side,kind:'ban'})),
  ...['R','B','B','R'].map(side=>({side,kind:'pick'}))
];
export function draftOrder(firstSide='B') {
 if(!['B','R'].includes(firstSide))throw Error('선픽 진영 오류');
 return ORDER.map(x=>({...x,side:firstSide==='B'?x.side:x.side==='B'?'R':'B'}));
}
export function draftState({format='normal',history=[],actions=[],firstSide='B'}={}) {
  const order=draftOrder(firstSide);
  if(!['normal','soft','hard'].includes(format)) throw Error('지원하지 않는 드래프트 규칙');
  if(!Array.isArray(actions)||actions.length>20||!Array.isArray(history)) throw Error('잘못된 드래프트 기록');
  const old={B:new Set(),R:new Set()};
  for(const set of history){
    for(const side of ['B','R']){
      if(!Array.isArray(set[side])||set[side].length!==5||new Set(set[side]).size!==5||set[side].some(c=>typeof c!=='string'||!c.trim())) throw Error('이전 세트마다 팀별 챔피언 5개 필요');
      for(const c of set[side]) old[side].add(c);
    }
    if(new Set([...set.B,...set.R]).size!==10) throw Error('이전 세트 내 챔피언 중복');
  }
  const used=new Set(),picks={B:[],R:[]},bans={B:[],R:[]};
  function allowed(c,step) {
    if(!step||typeof c!=='string'||!c.trim()||used.has(c))return false;
    // Soft: previous picks of the same team only restrict its picks. Hard: global removal.
    if(format==='hard'&&(old.B.has(c)||old.R.has(c)))return false;
    if(format==='soft'&&step.kind==='pick'&&old[step.side].has(c))return false;
    return true;
  }
  for(let i=0;i<actions.length;i++){
    const c=actions[i],s=order[i];
    if(!allowed(c,s))throw Error('선택 불가: '+c+' (순서 '+(i+1)+')');
    used.add(c);(s.kind==='pick'?picks:bans)[s.side].push(c);
  }
  const next=order[actions.length]??null;
  return {next,picks,bans,firstSide,order,used:[...used],excluded:{B:[...old.B],R:[...old.R]},allowed:c=>allowed(c,next)};
}
export const dimensions=['초반 구도','성장 구도','교전 구도','운영 구도','코인','난이도'];
export const grades=['매우 불리','불리','조금 불리','반반','조금 유리','유리','매우 유리'];
// Empirical draft selection frequencies are observations, NOT strategic value or win probability.
export function frequencies(matches, {patch='',team=''}={}){
 const rows=matches.filter(m=>(!patch||m.patch===patch)&&(!team||m.blue===team||m.red===team));
 const count=new Map();
 for(const m of rows){
   const s=draftState(m);
   for(const side of ['B','R']){
     if(team&&(side==='B'?m.blue:m.red)!==team)continue;
     for(const [kind,list] of [['pick',s.picks[side]],['ban',s.bans[side]]])
       for(const c of list){if(!count.has(c))count.set(c,{champion:c,pick:0,ban:0});count.get(c)[kind]++;}
   }
 }
 return {sample:rows.length,rows:[...count.values()].sort((a,b)=>(b.pick+b.ban)-(a.pick+a.ban)||a.champion.localeCompare(b.champion))};
}
export function validateMatch(m){
 if(!m||typeof m!=='object'||!['id','patch','blue','red'].every(k=>typeof m[k]==='string'&&m[k].trim())||m.blue===m.red||!Array.isArray(m.actions)||m.actions.length!==20)throw Error('경기 ID, 패치, 팀명, 20개 드래프트 선택 필요');
 if(m.winner!=null&&!['B','R'].includes(m.winner))throw Error('승자는 B/R 또는 생략');
 draftState(m);return m;
}
