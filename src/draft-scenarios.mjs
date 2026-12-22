import {draftState} from './draft.mjs';
import {teamInput} from './draft-evaluator.mjs';
import {ROLES} from './tiers.mjs';
import {rosterCompletion} from './roster-completion.mjs';
import {swapOptions} from './swap-options.mjs';

const SIDES=['B','R'],other=s=>s==='B'?'R':'B';
const text=x=>typeof x==='string'&&x.trim().length>0;
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const key=(s,r,c)=>JSON.stringify([s,r,c]);
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};

export function generateDraftScenarios({draft,teams={},candidates,priorities={},perCandidate=4,nodeBudget=500,branchLimit=12,opponentLineup=null}={}){
 if(!draft||!Array.isArray(draft.catalog)||!Array.isArray(draft.actions)||draft.catalogComplete!==true)throw Error('Complete draft catalog required');
 if(!integer(perCandidate,1,4)||!integer(nodeBudget,1,2000)||!integer(branchLimit,1,32))throw Error('Invalid scenario budget');
 const ids=draft.catalog.map(c=>c.id);
 if(ids.length>250||!ids.every(text)||new Set(ids).size!==ids.length)throw Error('Invalid catalog');
 const root=draftState(draft);
 if([...root.used,...root.excluded.B,...root.excluded.R].some(c=>!ids.includes(c)))throw Error('Incomplete catalog');
 if(!root.next)return {status:'complete',scenarios:[],coverage:[]};
 if(!Array.isArray(candidates)||!integer(candidates.length,1,12)||new Set(candidates).size!==candidates.length||candidates.some(c=>!ids.includes(c)||!root.allowed(c)))throw Error('1–12 legal candidates required');
 if(!teams||typeof teams!=='object'||Array.isArray(teams)||Object.keys(teams).some(s=>!SIDES.includes(s)))throw Error('Invalid teams');
 if(!priorities||typeof priorities!=='object'||Array.isArray(priorities)||Object.keys(priorities).some(s=>!SIDES.includes(s)))throw Error('Invalid priorities');
 const team=Object.fromEntries(SIDES.map(s=>[s,teamInput(draft,teams,s)]));
 const ready=new Map(),possible=new Map();
 for(const s of SIDES){
  swapOptions({...team[s],picks:root.picks[s]});
  const p=priorities[s]??[];
  if(!Array.isArray(p)||new Set(p).size!==p.length||p.some(c=>!ids.includes(c)))throw Error('Invalid priority cards');
  const ev=new Map(team[s].readiness.map(e=>[key(e.player.trim(),e.role,e.champion),e.status]));
  for(const c of ids){
   let n=0,m=0;
   for(const role of ROLES){
    if(team[s].allowed[c]!=null&&!team[s].allowed[c].includes(role))continue;
    const player=team[s].roster[role],status=text(player)?ev.get(key(player.trim(),role,c))??'unknown':'unknown';
    if(status==='ready')n++;
    if(status!=='unavailable')m++;
   }
   ready.set(key(s,'',c),n);possible.set(key(s,'',c),m);
  }
 }
 const actor=root.next.side,format=draft.format??'normal';
 const enemy=other(actor);
 if(opponentLineup!==null&&(!opponentLineup||typeof opponentLineup!=='object'||Object.keys(opponentLineup).length!==5||!ROLES.every(r=>Object.hasOwn(opponentLineup,r)&&ids.includes(opponentLineup[r]))||new Set(Object.values(opponentLineup)).size!==5))throw Error('Invalid fixed opponent lineup');
 const fixed=opponentLineup===null?null:new Set(Object.values(opponentLineup));
 const compatible=st=>!fixed||(st.picks[enemy].every(c=>fixed.has(c))&&[...fixed].every(c=>!st.used.includes(c)||st.picks[enemy].includes(c))&&[...fixed].every(c=>format==='normal'||!st.excluded[enemy].includes(c)&&(format!=='hard'||!st.excluded[actor].includes(c))));

 const pool=(st,s)=>ids.filter(c=>!st.used.includes(c)&&!(format==='soft'&&st.excluded[s].includes(c))&&!(format==='hard'&&SIDES.some(t=>st.excluded[t].includes(c))));
 const scenarios=[],coverage=[];
 for(const candidate of candidates){
  const rows=[],seen=new Set(),stats={nodes:0,pruned:0,branchTruncated:false,budgetReached:false,quotaReached:false};
  // Separate confirmed and optimistic passes; quotas are sample limits, not probabilities.
  const modes=perCandidate===1?['possible']:['confirmed','possible'];
  const passes=[];
  for(const mode of modes){
   const start=stats.nodes;
   const quota=mode==='confirmed'?Math.ceil(perCandidate/2):perCandidate-rows.length;
   const limit=mode==='confirmed'?Math.max(1,Math.floor(nodeBudget/2)):nodeBudget-stats.nodes;
   let added=0,limited=false,truncated=false;
   const memo=new Map();
   function feasible(st,s){
    const remaining=pool(st,s);
    const k=JSON.stringify([s,[...st.picks[s]].sort(),remaining]);
    if(!memo.has(k)){
     const q=rosterCompletion({...team[s],picks:st.picks[s],pool:remaining,poolComplete:true,stress:false});
     memo.set(k,mode==='confirmed'?q.status==='confirmed':q.status!=='blocked');
    }
    return memo.get(k);
   }
   function walk(seq){
    if(added>=quota){stats.quotaReached=true;return;}
    if(stats.nodes-start>=limit){limited=true;return;}
    stats.nodes++;
    const st=draftState({...draft,actions:seq});
    if(!compatible(st)||SIDES.some(s=>!feasible(st,s))){stats.pruned++;return;}
    if(!st.next){
     const choices=Object.fromEntries(SIDES.map(s=>{
      const q=swapOptions({...team[s],picks:st.picks[s]});
      const assignments=mode==='confirmed'?q.ready:[...q.ready,...q.conditional];
      return [s,fixed&&s===enemy?assignments.filter(a=>ROLES.every(r=>a.lineup[r]===opponentLineup[r])):assignments];
     }));
     // Interleave assignment pairs rather than exhausting all swaps of one side first.
     for(let sum=0;sum<choices.B.length+choices.R.length-1;sum++){
      for(let i=0;i<choices.B.length;i++){
       const j=sum-i;if(j<0||j>=choices.R.length)continue;
       const B=choices.B[i].lineup,R=choices.R[j].lineup;
       const signature=JSON.stringify(SIDES.map(s=>ROLES.map(r=>(s==='B'?B:R)[r])));
       if(seen.has(signature))continue;
       seen.add(signature);
       rows.push({id:'scenario-'+(scenarios.length+rows.length+1),candidate,continuation:seq.slice(draft.actions.length+1),B,R});
       if(++added>=quota){stats.quotaReached=true;return;}
      }
     }
     return;
    }
    const s=st.next.side,op=other(s),isPick=st.next.kind==='pick';
    const n=c=>ready.get(key(s,'',c)),p=c=>possible.get(key(s,'',c));
    const opp=c=>ready.get(key(op,'',c));
    const priority=c=>{const i=(priorities[s]??[]).indexOf(c);return i<0?251:i;};
    let legal=ids.filter(c=>st.allowed(c)&&(!isPick||(mode==='confirmed'?n(c)>0:p(c)>0))&&(!fixed||(isPick&&s===enemy?fixed.has(c):!fixed.has(c))));
    legal.sort((a,b)=>isPick?
     priority(a)-priority(b)||n(b)-n(a)||p(b)-p(a)||hash(candidate+'|'+seq.length+'|'+a)-hash(candidate+'|'+seq.length+'|'+b):
     (opp(b)-n(b))-(opp(a)-n(a))||priority(b)-priority(a)||hash(candidate+'|'+seq.length+'|'+a)-hash(candidate+'|'+seq.length+'|'+b));
    if(legal.length>branchLimit){truncated=true;legal=legal.slice(0,branchLimit);}
    for(const c of legal){
     if(added>=quota){stats.quotaReached=true;break;}
     if(stats.nodes-start>=limit){limited=true;break;}
     walk([...seq,c]);
    }
   }
   if(quota>0&&limit>0)walk([...draft.actions,candidate]);
   stats.branchTruncated ||= truncated;stats.budgetReached ||= limited;
   passes.push({mode,nodes:stats.nodes-start,scenarios:added,branchTruncated:truncated,budgetReached:limited});
  }
  scenarios.push(...rows);
  coverage.push({candidate,scenarios:rows.length,...stats,passes,status:rows.length?'sampled':stats.budgetReached||stats.branchTruncated?'unresolved':'no_sample_found'});
 }
 return {status:'bounded_scenario_sample',actor,scenarios,coverage,limits:{perCandidate,nodeBudget,branchLimit},fixedOpponent:opponentLineup,
  notes:['Both teams must have a complete compatible assignment. Confirmed and possible passes have separate quotas.','Priority and readiness heuristics only order search; sampled paths do not estimate opponent choice probabilities.','No sample is not proof of impossibility. No universal strategic or resource comparison is established.']};
}
