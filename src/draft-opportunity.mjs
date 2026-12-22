import {draftState} from './draft.mjs';
import {ROLES} from './tiers.mjs';

const SIDES=['B','R'],other=s=>s==='B'?'R':'B';
const text=x=>typeof x==='string'&&x.trim().length>0;

function cardState(st,side,card,format){
 if(st.picks[side].includes(card))return 'secured';
 if(st.used.includes(card))return 'removed';
 if(format==='hard'&&SIDES.some(t=>st.excluded[t].includes(card))||format==='soft'&&st.excluded[side].includes(card))return 'fearless_excluded';
 return 'available';
}

function timing(st,step,side,card,format){
 const status=cardState(st,side,card,format);
 if(status!=='available')return {status,nextPick:null,exposures:[]};
 const next=st.order.findIndex((a,i)=>i>=step&&a.side===side&&a.kind==='pick');
 if(next<0)return {status:'no_pick_remaining',nextPick:null,exposures:[]};
 const enemy=other(side),exposures=[];
 for(let i=step;i<next;i++){
  const a=st.order[i];
  if(a.side!==enemy)continue;
  if(a.kind==='pick'&&format==='soft'&&st.excluded[enemy].includes(card))continue;
  exposures.push({step:i+1,kind:a.kind,side:enemy});
 }
 return {status:exposures.length?'exposed_before_next_pick':'no_intervening_enemy_removal',nextPick:next+1,exposures};
}

function goalState(st,n,g,actor,format){
 const target=g.kind==='secure'?actor:other(actor);
 const missing=g.cards.filter(c=>!st.picks[target].includes(c));
 const unavailable=missing.filter(c=>cardState(st,target,c,format)!=='available');
 const slots=st.order.slice(n,g.deadlineStep).filter(a=>a.side===target&&a.kind==='pick').length;
 const outcome=!missing.length?'secured':unavailable.length||missing.length>slots||n>=g.deadlineStep?'denied':'pending';
 const status=outcome==='pending'?'pending':(outcome==='secured')===(g.kind==='secure')?'fulfilled':'lost';
 return {status,missing,unavailable,remainingPickSlots:slots,target,deadlineStep:g.deadlineStep};
}

function change(before,after){
 if(before===after)return 'unchanged';
 if(before==='pending'&&after==='fulfilled')return 'fulfilled_now';
 if(before==='pending'&&after==='lost')return 'lost_now';
 return 'changed';
}
function completionChange(before,after){
 if(before===after)return 'unchanged';
 if(before==='confirmed'&&after==='conditional')return 'confirmed_completion_lost';
 if(before!=='blocked'&&after==='blocked')return 'completion_blocked';
 if(before==='conditional'&&after==='confirmed')return 'completion_confirmed';
 return 'changed';
}
function defenseChange(before,after){
 if(before===after)return 'unchanged';
 if(before==='guaranteed'&&after==='deniable')return 'guarantee_lost';
 if(before==='deniable'&&after==='guaranteed')return 'guarantee_gained';
 return 'unresolved_change';
}

export function assessDraftOpportunity({draft,rows,baseline,baselineDefense,goals=[],watchCards=[]}={}){
 if(!draft||!Array.isArray(draft.catalog)||!Array.isArray(rows))throw Error('Draft opportunity input required');
 const st=draftState(draft);
 if(!st.next)return {status:'complete',rows:[],watched:[]};
 const actor=st.next.side,enemy=other(actor),n=draft.actions.length,format=draft.format??'normal';
 const ids=new Set(draft.catalog.map(c=>c.id));
 if(!Array.isArray(watchCards)||watchCards.length>20||new Set(watchCards).size!==watchCards.length||watchCards.some(c=>!text(c)||!ids.has(c)))throw Error('Up to 20 distinct catalog watch cards required');
 if(!Array.isArray(goals)||goals.length>4||new Set(goals.map(g=>g?.id)).size!==goals.length||goals.some(g=>!g||!text(g.id)||!['secure','deny'].includes(g.kind)||!Array.isArray(g.cards)||!g.cards.length||g.cards.length>5||new Set(g.cards).size!==g.cards.length||g.cards.some(c=>!ids.has(c))||!Number.isInteger(g.deadlineStep)||g.deadlineStep<=n||g.deadlineStep>20))throw Error('Invalid opportunity goals');
 if(rows.some(r=>!r||!ids.has(r.id)||!st.allowed(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Legal distinct evaluation rows required');
 const watched=[...new Set([...watchCards,...goals.flatMap(g=>g.cards)])];
 const initial=Object.fromEntries(SIDES.map(s=>[s,new Map(watched.map(c=>[c,timing(st,n,s,c,format)]))]));
 const initialGoals=new Map(goals.map(g=>[g.id,goalState(st,n,g,actor,format)]));
 const evaluated=rows.map(r=>{
  const after=draftState({...draft,actions:[...draft.actions,r.id]});
  const cards=watched.map(c=>({card:c,teams:Object.fromEntries(SIDES.map(s=>[s,{before:initial[s].get(c),after:timing(after,n+1,s,c,format)}]))}));
  const goalChanges=goals.map(g=>{
   const before=initialGoals.get(g.id),next=goalState(after,n+1,g,actor,format);
   return {id:g.id,required:g.required===true,before,after:next,change:change(before.status,next.status)};
  });
  const composition=Object.fromEntries(SIDES.map(s=>{
   const b=baseline?.[s],a=r.completion?.[s],d=baselineDefense?.[s]?.confirmed,e=r.defense?.[s]?.confirmed;
   return [s,{completion:b&&a?{before:b.status,after:a.status,change:completionChange(b.status,a.status)}:null,
    confirmedDefense:d&&e?{before:d,after:e,change:defenseChange(d,e)}:null,
    rolePool:b&&a?Object.fromEntries(ROLES.map(p=>[p,{confirmedBefore:b.rolePool[p].confirmed,confirmedAfter:a.rolePool[p].confirmed,possibleBefore:b.rolePool[p].possible,possibleAfter:a.rolePool[p].possible}])):null}];
  }));
  return {id:r.id,cards,goalChanges,composition,mechanicalOptions:r.mechanics?{coverage:r.mechanics.coverage,lostOwn:r.mechanics.lostOwn,lostEnemy:r.mechanics.lostEnemy,ready:r.mechanics.ready,follow:r.mechanics.follow}:null};
 });
 const urgency=watched.map(card=>{
  const now=st.next.kind==='pick'&&st.allowed(card);
  const alternatives=evaluated.filter(r=>r.id!==card).map(r=>({candidate:r.id,...r.cards.find(c=>c.card===card).teams[actor].after}));
  return {card,selectableNow:now,comparedNow:evaluated.some(r=>r.id===card),alternatives,
   exposedAlternatives:alternatives.filter(a=>a.status==='exposed_before_next_pick').map(a=>a.candidate),
   noInterveningRemovalAlternatives:alternatives.filter(a=>a.status==='no_intervening_enemy_removal').map(a=>a.candidate),
   lostAlternatives:alternatives.filter(a=>['removed','fearless_excluded','no_pick_remaining'].includes(a.status)).map(a=>a.candidate)};
 });
 return {status:'opportunity_review_only',actor,enemy,kind:st.next.kind,step:n+1,watched,rows:evaluated,urgency,
  notes:['Timing records rule-level exposure before the next own pick, not the probability of removal or a guarantee that other draft constraints can be met.','Goal changes are immediate structural outcomes only; pending does not imply guaranteed success. Deny means blocking the complete bundle.','Role pool counts measure remaining distinct cards by role, not marginal power; spending a pick can reduce the pool while improving completion.','No numeric opportunity cost, overall ranking or observed opponent intent is inferred.']};
}
