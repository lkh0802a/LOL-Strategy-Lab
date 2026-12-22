import {draftState,validateMatch} from './draft.mjs';
const sides=['B','R'];
const pair=(a,b)=>JSON.stringify([a,b].sort());
const ordered=(a,b)=>JSON.stringify([a,b]);
function dateKey(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(v))return null;
 const day=v.slice(0,10),d=new Date(day+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day?day:null;
}
function add(map,k,win){
 const x=map.get(k)??{games:0,wins:0,decided:0};
 x.games++;
 if(win!==null){x.decided++;x.wins+=Number(win);}
 map.set(k,x);
}
function read(map,k){const x=map.get(k)??{games:0,wins:0,decided:0};return {...x,winRate:x.decided?x.wins/x.decided:null};}
export function buildPairIndex(matches,{league='',patch='',beforeDay=null,excludeId=null}={}){
 if(!Array.isArray(matches))throw Error('경기 배열 필요');
 if(beforeDay!==null&&dateKey(beforeDay)!==beforeDay)throw Error('기준 날짜 오류');
 const ally=new Map(),enemy=new Map(),seen=new Set();
 let sample=0,first=null,last=null;
 for(const m of matches){
  if(m.id===excludeId||league&&m.league!==league||patch&&m.patch!==patch)continue;
  const day=dateKey(m.date);
  // Exclude undated rows, and the entire replay day: match end times are unknown.
  if(!day||beforeDay!==null&&day>=beforeDay)continue;
  validateMatch(m);if(seen.has(m.id))throw Error('경기 ID 중복');seen.add(m.id);
  const s=draftState(m);sample++;first=first===null||day<first?day:first;last=last===null||day>last?day:last;
  for(const t of sides){
   const a=s.picks[t],b=s.picks[t==='B'?'R':'B'],win=m.winner==null?null:m.winner===t;
   for(let i=0;i<a.length;i++){
    for(let j=i+1;j<a.length;j++)add(ally,pair(a[i],a[j]),win);
    for(const c of b)add(enemy,ordered(a[i],c),win);
   }
  }
 }
 return {sample,first,last,league,patch,beforeDay,ally,enemy};
}
export function analyzeDraftEvidence({actions=[],history=[],format='normal',firstSide='B',index,atlas=null,version=null,catalog=[]}){
 if(!index||!(index.ally instanceof Map)||!(index.enemy instanceof Map))throw Error('관측 색인 필요');
 if(!Array.isArray(catalog)||new Set(catalog).size!==catalog.length)throw Error('후보 목록 오류');
 const state=draftState({actions,history,format,firstSide});
 const validAtlas=atlas!==null&&version!==null&&atlas.version===version;
 const lookup=new Map(validAtlas?atlas.rows.map(r=>[r.name,r]):[]);
 const links=validAtlas?(atlas.links??[]):[];
 const activeLinks=names=>links.filter(l=>l.members.every(c=>names.includes(c)));
 const teams=Object.fromEntries(sides.map(t=>{
  const cards=state.picks[t].map(name=>{
   const p=lookup.get(name);
   return {name,evidence:p?p.mechanisms:null,reviewed:p?p.reviewed:null};
  });
  const allies=[];
  for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++)allies.push({a:cards[i].name,b:cards[j].name,...read(index.ally,pair(cards[i].name,cards[j].name))});
  return [t,{cards,allies,links:activeLinks(state.picks[t])}];
 }));
 const opponents=state.picks.B.flatMap(a=>state.picks.R.map(b=>({a,b,...read(index.enemy,ordered(a,b))})));
 // Candidate-specific observations relative to each current pick; no sum of
 // pairwise win rates or sample sizes (the same game can support several pairs).
 const candidates=state.next?.kind==='pick'?catalog.filter(c=>state.allowed(c)).map(c=>{
  const t=state.next.side,other=t==='B'?'R':'B',p=lookup.get(c);
  return {name:c,evidence:p?p.mechanisms:null,reviewed:p?p.reviewed:null,links:activeLinks([...state.picks[t],c]).filter(l=>l.members.includes(c)),
   allies:state.picks[t].map(b=>({with:b,...read(index.ally,pair(c,b))})),
   opponents:state.picks[other].map(b=>({against:b,...read(index.enemy,ordered(c,b))}))};
 }):[];
 return {teams,opponents,candidates,next:state.next,sample:index.sample,first:index.first,last:index.last,
  scope:{league:index.league,patch:index.patch,beforeDay:index.beforeDay},mechanicsVersion:validAtlas?version:null,
  interpretation:'historical_pair_observations_not_effects',grade:'미평가'};
}
