import {draftState} from './draft.mjs';
export const ROLES=Object.freeze(['top','jng','mid','bot','sup']);
const text=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const unique=a=>new Set(a).size===a.length;
const all=31;
const other=s=>s==='B'?'R':'B';
const mask=roles=>roles.reduce((m,r)=>m|(1<<ROLES.indexOf(r)),0);
function validateRoles(r){
 if(r===null)return null;
 if(!Array.isArray(r)||!unique(r)||r.some(x=>!ROLES.includes(x)))throw Error('포지션 목록 오류');
 return r;
}
function validateRating(r,version){
 if(r==null)return null;
 if(!obj(r)||!Number.isSafeInteger(r.tier)||r.tier<1||r.tier>10||!text(r.basis)||!text(version)||r.version!==version)throw Error('평가에는 현재 버전, 1~10 순서 등급과 근거가 필요합니다');
 return {tier:r.tier,basis:r.basis,version:r.version};
}
function catalogIndex(catalog,version){
 if(!Array.isArray(catalog)||catalog.length>250||catalog.some(c=>!obj(c)||!text(c.id))||!unique(catalog.map(c=>c.id)))throw Error('챔피언 목록 오류');
 const map=new Map();
 for(const c of catalog){
  const roles=validateRoles(c.roles??null);
  const team={};
  for(const s of ['B','R']){
   const x=c.teams?.[s]??{};
   if(!obj(x))throw Error('팀별 데이터 오류');
   team[s]={roles:validateRoles(x.roles??null),rating:validateRating(x.rating,version)};
  }
  map.set(c.id,{id:c.id,roles,meta:validateRating(c.meta,version),teams:team});
 }
 return map;
}
function roleMask(c,side,optimistic){
 // General roles and team-specific allowed roles are separate constraints.
 // Unknown team roles do not erase a known general mechanical possibility;
 // they also never establish player proficiency.
 const known=[c?.roles,c?.teams[side]?.roles].filter(x=>x!=null);
 if(!known.length)return optimistic?all:0;
 return known.reduce((m,r)=>m&mask(r),all);
}
function advance(masks,roles,optional){
 const next=new Set(optional?masks:[]);
 for(const m of masks)for(let i=0;i<5;i++){
  const bit=1<<i;
  if((roles&bit)&&!(m&bit))next.add(m|bit);
 }
 return next;
}
function completion(picks,pool,map,side,optimistic){
 let states=new Set([0]);
 for(const c of picks){
  states=advance(states,roleMask(map.get(c),side,optimistic),false);
  if(!states.size)return false;
 }
 if(states.has(all))return true;
 for(const c of pool){
  states=advance(states,roleMask(map.get(c),side,optimistic),true);
  if(states.has(all))return true;
 }
 return false;
}
function evaluateTeam(state,map,side,format,catalogComplete){
 const past=new Set(state.excluded[side]);
 const used=new Set(state.used);
 const pool=[...map.keys()].filter(c=>!used.has(c)&&!(format==='soft'&&past.has(c))&&
  !(format==='hard'&&(state.excluded.B.includes(c)||state.excluded.R.includes(c))));
 const picks=state.picks[side];
 // Missing champions from a nonexhaustive catalog can fill unknown future roles.
 // Do not treat absent catalog entries as proof of role impossibility.
 const unknownFuture=catalogComplete?[]:Array.from({length:5-picks.length},(_,i)=>Symbol(i));
 const confirmed=completion(picks,pool,map,side,false);
 const optimistic=confirmed||completion(picks,[...pool,...unknownFuture],map,side,true);
 const availableByRole=Object.fromEntries(ROLES.map((r,i)=>{
  const bit=1<<i;
  return [r,{known:pool.filter(c=>roleMask(map.get(c),side,false)&bit).length,
    possible:catalogComplete?pool.filter(c=>roleMask(map.get(c),side,true)&bit).length:null}];
 }));
 return {status:confirmed?'confirmed':optimistic?'unknown':'blocked',remainingSlots:5-picks.length,
  availableByRole,knownPoolSize:pool.length};
}
function legalInFuture(state,side,c,format){
 return !state.used.includes(c)&&!(format==='hard'&&(state.excluded.B.includes(c)||state.excluded.R.includes(c)))&&
  !(format==='soft'&&state.excluded[side].includes(c));
}
// Compare declared ordinal inputs only within the same constraint/eligibility group.
function attachDeclaredFronts(rows,kind){
 const buckets=new Map();
 for(const r of rows){
  r.declaredLayer=null;r.declaredComparison=null;
  if(!['feasible','opponent_restricted'].includes(r.group)||!r.meta)continue;
  let criteria,context;
  if(kind==='pick'){
   if(!r.team)continue;
   criteria=[r.meta.tier,r.team.tier];
   context=r.group+'|pick';
  }else{
   if(!r.opportunity.enemyCouldPick||!r.opponentTeam||(r.opportunity.ownCouldPick&&!r.team))continue;
   criteria=[r.meta.tier,r.opponentTeam.tier];
   if(r.opportunity.ownCouldPick)criteria.push(-r.team.tier);
   context=r.group+'|ban|'+(r.opportunity.ownCouldPick?'own-eligible':'own-ineligible');
  }
  r.declaredComparison=context;
  if(!buckets.has(context))buckets.set(context,[]);
  buckets.get(context).push({row:r,criteria});
 }
 const dominates=(a,b)=>a.every((x,i)=>x<=b[i])&&a.some((x,i)=>x<b[i]);
 for(const items of buckets.values()){
  let remaining=items,layer=1;
  while(remaining.length){
   const front=remaining.filter(x=>!remaining.some(y=>y!==x&&dominates(y.criteria,x.criteria)));
   for(const x of front)x.row.declaredLayer=layer;
   const removed=new Set(front);remaining=remaining.filter(x=>!removed.has(x));layer++;
  }
 }
}
function phase(actions){
 return actions<6?'1페이즈 밴':actions<12?'1페이즈 픽':actions<16?'2페이즈 밴':actions<20?'2페이즈 픽':'완료';
}
export function dynamicTiers({version=null,catalog=[],catalogComplete=false,format='normal',history=[],actions=[],firstSide='B'}={}){
 if(typeof catalogComplete!=='boolean'||(version!==null&&!text(version)))throw Error('카탈로그 설정 오류');
 const map=catalogIndex(catalog,version);
 const state=draftState({format,history,firstSide,actions});
 if(catalogComplete&&[...state.used,...history.flatMap(h=>[...h.B,...h.R])].some(c=>!map.has(c)))throw Error('완전한 챔피언 목록에 기존 선택이 누락됨');
 const baseline=Object.fromEntries(['B','R'].map(s=>[s,evaluateTeam(state,map,s,format,catalogComplete)]));
 const next=state.next;
 if(!next)return {version,next:null,phase:'완료',baseline,rows:[],assessment:'constraint_only'};
 const acting=next.side,enemy=other(acting),rows=[];
 for(const c of map.values()){
  if(!state.allowed(c.id))continue;
  const afterState=draftState({format,history,firstSide,actions:[...actions,c.id]});
  const after=Object.fromEntries(['B','R'].map(s=>[s,evaluateTeam(afterState,map,s,format,catalogComplete)]));
  const own=after[acting],opponent=after[enemy];
  const ownLoss=baseline[acting].status==='confirmed'&&own.status==='blocked';
  const enemyLoss=baseline[enemy].status==='confirmed'&&opponent.status==='blocked';
  const ownUncertain=baseline[acting].status==='confirmed'&&own.status==='unknown';
  const enemyUncertain=baseline[enemy].status==='confirmed'&&opponent.status==='unknown';
  const group=own.status==='blocked'?'own_blocked':enemyLoss&&own.status==='confirmed'?'opponent_restricted':
    own.status==='unknown'?'unknown':'feasible';
  const reasons=[];
  if(ownLoss)reasons.push('기존에 가능했던 아군 포지션 완성 경로 차단');
  else if(own.status==='blocked')reasons.push('선언된 제약에서 아군 5포지션 완성 불가');
  if(ownUncertain)reasons.push('아군 완성 가능성의 확인 근거 감소');
  if(enemyLoss)reasons.push('상대의 확인된 포지션 완성 경로 차단');
  if(enemyUncertain)reasons.push('상대 완성 가능성의 확인 근거 감소');
  if(own.status==='unknown')reasons.push('아군 포지션 정보 또는 후보 목록 부족');
  if(own.status==='confirmed')reasons.push('선언된 포지션 제약에서 아군 완성 가능');
  const roles=c.teams[acting].roles??c.roles;
  const enemyRoles=c.teams[enemy].roles??c.roles;
  const opportunity={ownCouldPick:legalInFuture(state,acting,c.id,format)&&state.picks[acting].length<5,
   enemyCouldPick:legalInFuture(state,enemy,c.id,format)&&state.picks[enemy].length<5};
  if(next.kind==='ban'&&opportunity.ownCouldPick)reasons.push('밴하면 아군도 이 카드를 사용할 수 없음');
  if(next.kind==='pick'&&opportunity.enemyCouldPick)reasons.push('선택 시 상대의 해당 카드 사용 차단');
  const nextOpponentPick=state.order.slice(actions.length+1).findIndex(step=>step.side===enemy&&step.kind==='pick');
  const nextOwnPick=state.order.slice(actions.length+1).findIndex(step=>step.side===acting&&step.kind==='pick');
  const contested=opportunity.enemyCouldPick&&nextOpponentPick>=0&&(nextOwnPick<0||nextOpponentPick<nextOwnPick);
  rows.push({id:c.id,meta:c.meta,team:c.teams[acting].rating,opponentTeam:c.teams[enemy].rating,
   roles,opponentRoles:enemyRoles,after,group,opportunity,contestedBeforeNextOwnPick:contested,reasons,strategicTier:null});
 }
 // Constraint groups describe feasibility, not strategic rank. Within a group
 // use deterministic names only, not unvalidated tier combinations or scores.
 attachDeclaredFronts(rows,next.kind);
 const order=['opponent_restricted','feasible','unknown','own_blocked'];
 rows.sort((a,b)=>order.indexOf(a.group)-order.indexOf(b.group)||a.id.localeCompare(b.id,'ko'));
 return {version,next,phase:phase(actions.length),baseline,rows,assessment:'constraint_only',
   notes:['포지션 완성은 팀별 독립 탐색이며 양 팀의 동시 완성이나 후속 상대 밴픽에 대한 보장은 아님.',
   '메타·팀 평가의 숫자는 입력자의 순서 등급이며 모델 검증 결과가 아님. 상대적 전략 티어는 미평가.',
   '입력 비교층은 같은 제약 및 선택 가능성 집단 내의 파레토 층이며, 미등록 후보를 제외하므로 전체 순위가 아님.',
   '후속 선택 경쟁은 현재 규칙과 선택 순서의 가능성만 나타내며 상대의 의도나 확률이 아님.']};
}
