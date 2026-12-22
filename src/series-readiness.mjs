import {analyzeSeries} from './series.mjs';
import {ROLES} from './tiers.mjs';
import {swapOptions} from './swap-options.mjs';

export function seriesReadiness({series,catalog,catalogComplete=false,actions=[],firstSide='B',candidates=[],rosters={},readiness={}}){
 const sides=['B','R'];
 if(!Array.isArray(catalog)||new Set(catalog.map(c=>c.id)).size!==catalog.length)throw Error('챔피언 목록 오류');
 for(const s of sides)swapOptions({picks:[],roster:rosters[s]??{},readiness:readiness[s]??[]});
 const maps=Object.fromEntries(sides.map(s=>[s,new Map((readiness[s]??[]).map(e=>[JSON.stringify([e.player.trim(),e.role,e.champion]),e.status]))]));
 function build(optimistic){
  return catalog.map(c=>{
   const byTeam=Object.fromEntries(sides.map(s=>{
    const team=series.currentSides[s];
    const roleList=ROLES.filter(r=>{
     const constraints=[c.roles,c.byTeam?.[team]].filter(x=>x!=null);
     if(constraints.some(x=>!Array.isArray(x)||x.some(v=>!ROLES.includes(v))))throw Error('역할 제약 오류');
     if(constraints.some(x=>!x.includes(r)))return false;
     const player=rosters[s]?.[r];
     const q=player?maps[s].get(JSON.stringify([player.trim(),r,c.id]))??'unknown':'unknown';
     return optimistic?q!=='unavailable':q==='ready';
    });
    return [team,roleList];
   }));
   return {id:c.id,roles:null,byTeam};
  });
 }
 const options={series,catalogComplete,actions,firstSide,candidates};
 const lower=analyzeSeries({...options,catalog:build(false)});
 const upper=analyzeSeries({...options,catalog:build(true)});
 function join(a,b){
  if(!a||!b)return null;
  return a.depth.map((d,i)=>({games:d.games,status:d.status==='confirmed'?'confirmed':b.depth[i].status==='blocked'?'blocked':'conditional'}));
 }
 return {initial:join(lower.initial,upper.initial),current:join(lower.current,upper.current),
  candidates:lower.candidates.map((c,i)=>({id:c.id,depth:join(c.preview,upper.candidates[i].preview)})),
  assumptions:'Current roster and patch readiness remain fixed across future games; team identity mapped from current sides. Joint completion with no future bans, only currently locked picks consumed. No series outcome or strategy optimization.'};
}
