import {profileFromDetail} from './champion-profile.mjs';
import {validateCatalog} from './catalog.mjs';
export function buildAtlas(catalog,readDetail){
 const c=validateCatalog(catalog);
 const rows=c.champions.map(x=>{
  const p=profileFromDetail(readDetail(c.patch,x.key),c.patch,x.key);
  if(p.name!==x.name||p.riotId!==x.id)throw Error('챔피언 정보 불일치');
  return {key:x.key,name:x.name,mechanisms:[...new Set(p.mechanismEvidence.map(e=>e.mechanism))].sort(),evidence:p.mechanismEvidence,reviewed:p.reviewedProfile?.capabilities.map(v=>v.function)??[]};
 });
 return {version:c.patch,count:rows.length,mechanisms:[...new Set(rows.flatMap(r=>r.mechanisms))].sort(),rows,interpretation:'candidate_only'};
}
