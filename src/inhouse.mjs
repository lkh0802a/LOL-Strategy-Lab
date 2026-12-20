export const ROLES=['탑','정글','미드','원딜','서포터'];
export const TYPES=['경쟁형','일반형','친목형','연습형'];
const compare=(a,b)=>{for(let i=0;i<a.length;i++){if(a[i]!==b[i])return a[i]-b[i];}return 0;};
// Prototype uses externally supplied comparable role estimates (not rank conversion or fitted skill).
// Missing estimates block scoring; no imputation. Position denial is a hard constraint.
export function optimize(players,type='일반형',limit=3){
 if(!TYPES.includes(type))throw Error('내전 유형 오류');
 if(!Array.isArray(players)||players.length!==10||new Set(players.map(p=>p.id)).size!==10)throw Error('서로 다른 참가자 10명 필요');
 for(const p of players){
   if(!p.id||typeof p.name!=='string'||!p.name.trim())throw Error('참가자 정보 오류');
   if(!Array.isArray(p.ratings)||p.ratings.length!==5||p.ratings.some(x=>!Number.isFinite(x)||x<0||x>100))throw Error(p.name+': 포지션별 비교 가능한 평가치 5개 필요 (0~100)');
   if(!Array.isArray(p.preferences)||p.preferences.length!==5||p.preferences.some(x=>!Number.isInteger(x)||x<0||x>4))throw Error(p.name+': 포지션 선호도 오류');
   for(const key of ['together','apart','want','avoid']){
      if(!Array.isArray(p[key]??[])||(p[key]??[]).some(id=>id===p.id||!players.some(q=>q.id===id)))throw Error(p.name+': 팀원 조건 대상 오류');
   }
   if(p.fixedRole!=null&&(!Number.isInteger(p.fixedRole)||p.fixedRole<0||p.fixedRole>4))throw Error('고정 포지션 오류');
 }
 const n=10, all=1023, candidates=[];
 const bitCount=m=>{let n=0;while(m){m&=m-1;n++;}return n;};
 function assignments(mask){
   const out=[];function walk(role,remaining,arr,total,penalty){
     if(role===5){out.push({arr:arr.slice(),total,penalty});return;}
     for(let i=0;i<n;i++)if(remaining&(1<<i)){
       const p=players[i], pref=p.preferences[role];
       if(pref===0||(p.fixedRole!=null&&p.fixedRole!==role))continue;
       arr.push(i);walk(role+1,remaining^(1<<i),arr,total+p.ratings[role],penalty+4-pref);arr.pop();
     }
   }walk(0,mask,[],0,0);return out;
 }
 function membership(mask,i){return Boolean(mask&(1<<i));}
 function relations(mask){
   let penalty=0;
   for(let i=0;i<n;i++){
     const p=players[i], same=id=>membership(mask,i)===membership(mask,players.findIndex(q=>q.id===id));
     if((p.together??[]).some(id=>!same(id))||(p.apart??[]).some(id=>same(id)))return null;
     penalty+=(p.want??[]).filter(id=>!same(id)).length+(p.avoid??[]).filter(id=>same(id)).length;
   }return penalty;
 }
 let evaluated=0, feasibleSplits=0;
 for(let mask=1;mask<all;mask+=2){
   if(bitCount(mask)!==5)continue;
   const relation=relations(mask);if(relation===null)continue;
   const blue=assignments(mask),red=assignments(all^mask);
   if(!blue.length||!red.length)continue;feasibleSplits++;
   let best=null;
   for(const a of blue)for(const b of red){
     evaluated++;
     const gaps=a.arr.map((i,j)=>players[i].ratings[j]-players[b.arr[j]].ratings[j]);
     const abs=gaps.map(Math.abs), max=Math.max(...abs),sum=abs.reduce((s,x)=>s+x,0),team=Math.abs(a.total-b.total)/5;
     const pref=a.penalty+b.penalty+relation;
     // Guard against excessive role mismatches in all modes: provisional 20-point threshold.
     // Equal-weight and threshold are explicit design assumptions, not learned coefficients.
     const excess=Math.max(0,max-20);
     const key=type==='경쟁형'?[excess,team,max,sum,pref]:
       type==='친목형'?[excess,pref,team,max,sum]:
       type==='연습형'?[excess,a.penalty+b.penalty,team,max,sum,relation]:
       [excess,Math.max(team,max/2),pref,team,max,sum];
     if(!best||compare(key,best.key)<0)best={key,a,b,gaps,max,sum,team};
   }
   if(best){
      const team=t=>t.arr.map((i,role)=>({id:players[i].id,name:players[i].name,role:ROLES[role],rating:players[i].ratings[role]}));
      candidates.push({key:best.key,blue:team(best.a),red:team(best.b),gaps:best.gaps,maxGap:best.max,meanGap:best.sum/5,teamGap:best.team});
   }
 }
 candidates.sort((a,b)=>compare(a.key,b.key));
 return {evaluated,feasibleSplits,candidates:candidates.slice(0,limit).map(({key,...rest})=>rest)};
}
export function publicPlayer(p){return {id:p.id,name:p.name,ratings:p.ratings,source:p.source??'사용자 제공 평가치'};}
export function viewSession(session,identity){
 if(identity!=='admin'&&!session.players.some(p=>p.id===identity))throw Error('권한 없음');
 return {type:session.type,players:session.players.map(p=>identity==='admin'||p.id===identity?{...publicPlayer(p),preferences:p.preferences,together:p.together,apart:p.apart,want:p.want,avoid:p.avoid,fixedRole:p.fixedRole}:publicPlayer(p)),published:session.published??null,...(identity==='admin'?{candidates:session.candidates??null}:{} )};
}
