import {draftState} from './draft.mjs';
const sides=['B','R'],other=t=>t==='B'?'R':'B';
const unique=a=>[...new Set(a)];
// This module compares concrete option changes, never assigns intrinsic bonuses
// to flex/bluff, counts links as strength, or assumes the opponent chooses a line.
export function compareDecisionContext({actions=[],history=[],format='normal',firstSide='B',catalog=[],atlas=null,version=null,candidates=null}={}){
 if(!Array.isArray(catalog)||catalog.length>250||catalog.some(c=>typeof c!=='string'||!c.trim())||unique(catalog).length!==catalog.length)throw Error('챔피언 목록 오류');
 const s=draftState({actions,history,format,firstSide});
 if(!s.next)return {status:'complete',rows:[]};
 const actor=s.next.side,enemy=other(actor),kind=s.next.kind;
 const valid=!!atlas&&!!version&&atlas.version===version;
 const legal=catalog.filter(c=>s.allowed(c));
 if(candidates!==null&&(!Array.isArray(candidates)||unique(candidates).length!==candidates.length||candidates.some(c=>!legal.includes(c))))throw Error('합법 비교 후보 필요');
 const cards=new Set(catalog);
 const links=valid?(atlas.links??[]).filter(l=>l.status==='conditional'&&l.members.length===2&&l.members.every(c=>cards.has(c))):[];
 const responses=valid?(atlas.opposingLinks??[]).filter(l=>l.members.every(c=>cards.has(c))):[];
 const map=new Map(catalog.map(c=>[c,[]]));
 for(const l of links)for(const c of l.members)map.get(c).push(l);
 const nextOwn=s.order.findIndex((x,i)=>i>actions.length&&x.side===actor&&x.kind==='pick');
 const intervening=nextOwn<0?[]:s.order.slice(actions.length+1,nextOwn).map((x,i)=>({...x,step:actions.length+i+2}));
 const slotsAfter=(t,n)=>s.order.slice(n).filter(x=>x.side===t&&x.kind==='pick').length;
 function pool(state,t,c,n){
  return state.picks[t].includes(c)||(!state.used.includes(c)&&slotsAfter(t,n)>0&&!(format==='hard'&&(state.excluded.B.includes(c)||state.excluded.R.includes(c)))&&!(format==='soft'&&state.excluded[t].includes(c)));
 }
 function possible(state,t,l,n){
  return l.members.every(c=>pool(state,t,c,n))&&l.members.filter(c=>!state.picks[t].includes(c)).length<=slotsAfter(t,n);
 }
 function summarize(l,t,state){
  return {id:l.id,rule:l.rule,members:l.members,description:l.description,status:l.status,conditions:l.conditions,anchored:l.members.some(c=>state.picks[t].includes(c))};
 }
 const rows=(candidates??legal).map(c=>{
  const after=draftState({actions:[...actions,c],history,format,firstSide}),n=actions.length+1;
  const relevant=map.get(c)??[];
  const lost=t=>relevant.filter(l=>possible(s,t,l,actions.length)&&!possible(after,t,l,n)).map(l=>summarize(l,t,s));
  const ready=kind==='pick'?relevant.filter(l=>l.members.every(x=>after.picks[actor].includes(x))).map(l=>summarize(l,actor,after)):[];
  const follow=kind==='pick'?relevant.filter(l=>possible(after,actor,l,n)&&!l.members.every(x=>after.picks[actor].includes(x))).map(l=>{
   const partner=l.members.find(x=>x!==c);
   return {...summarize(l,actor,after),partner,
    exposure:{opponentPickBeforeNextOwn:intervening.some(x=>x.side===enemy&&x.kind==='pick'&&!(format==='soft'&&after.excluded[enemy].includes(partner))),
     opponentBanBeforeNextOwn:intervening.some(x=>x.side===enemy&&x.kind==='ban')}};
  }):[];
  const opposition=kind==='pick'?responses.filter(l=>(l.members[0]===c&&after.picks[enemy].includes(l.members[1]))||(l.members[1]===c&&after.picks[enemy].includes(l.members[0]))).map(l=>({...l,side:l.members[0]===c?'own_response':'opponent_response'})):[];
  // Only card-specific lost links are counted here; general slot opportunity
  // costs and all role feasibility still require evaluation of full lineups.
  return {card:c,ready,follow,lostOwn:lost(actor),lostEnemy:lost(enemy),opposition,
   grade:null,coverage:valid?'conditional_mechanics_only':'unassessed'};
 });
 return {status:'option_changes_only',actor,kind,step:actions.length+1,legalCount:legal.length,rows,
  nextOwnPick:nextOwn<0?null:nextOwn+1,intervening,version:valid?version:null,
  notes:['조건부로 검토된 기계적 연계만 표시. 미기록은 관계 부재가 아니다.',
   '후속 카드 노출은 규칙상 선택 가능성이지 실제 상대 선택 확률이 아니다.',
   '포지션·체급·선수 숙련도·라인 상성·조합 균형·승률을 판정하지 않는다. 링크 수는 점수 또는 추천 순위가 아니다.',
   '밴으로 아군이 잃는 연계와 상대가 잃는 연계를 함께 표시한다. 포지션 및 남은 전체 조합의 기회비용은 별도 판단.']};
}
