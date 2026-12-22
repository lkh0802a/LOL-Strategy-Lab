import {draftState} from './draft.mjs';
export function observedCandidates({report,catalog,league,patch,role=null,format='normal',history=[],actions=[],firstSide='B'}){
 if(!Array.isArray(report?.observations)||!Array.isArray(catalog?.champions)||catalog.patch!==report.catalogVersion)throw Error('자료 버전 불일치');
 if(!['top','jng','mid','bot','sup',null].includes(role))throw Error('포지션 오류');
 const sample=report.leaguePatchCounts.find(x=>x.league===league&&x.patch===patch);
 if(!sample)throw Error('선택 리그·패치의 관측 자료 없음');
 const state=draftState({format,history,actions,firstSide});
 const eligible=catalog.champions.filter(c=>state.allowed(c.name));
 const rows=eligible.map(c=>{
  const obs=report.observations.filter(x=>x.champion===c.key&&x.league===league&&x.patch===patch&&(role===null||role===x.role));
  const games=obs.reduce((s,x)=>s+x.games,0),wins=obs.reduce((s,x)=>s+x.wins,0);
  return {id:c.name,key:c.key,games,wins,pickRate:sample.games?games/sample.games:null,roles:obs.map(x=>({role:x.role,games:x.games})),state:games?'observed':'not_observed'};
 }).sort((a,b)=>b.games-a.games||a.id.localeCompare(b.id,'ko'));
 return {league,patch,sample:sample.games,rows,interpretation:'historical_selection_only',next:state.next,source:report.source};
}
