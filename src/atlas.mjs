import {profileFromDetail} from './champion-profile.mjs';
import {validateCatalog} from './catalog.mjs';
import {interfaces,deriveLinks,deriveOpposingLinks} from './link-interfaces.mjs';
export function buildAtlas(catalog,readDetail){
 const c=validateCatalog(catalog);
 const records=new Map();
 const rows=c.champions.map(x=>{
  const record=readDetail(c.patch,x.key);records.set(x.key,record);
  const p=profileFromDetail(record,c.patch,x.key);
  if(p.name!==x.name||p.riotId!==x.id)throw Error('챔피언 정보 불일치');
  return {key:x.key,name:x.name,mechanisms:[...new Set(p.mechanismEvidence.map(e=>e.mechanism))].sort(),evidence:p.mechanismEvidence,reviewed:p.reviewedProfile?.capabilities.map(v=>v.function)??[],interfaces:interfaces(record)};
 });
 const links=deriveLinks(rows);
 return {version:c.patch,count:rows.length,links,opposingLinks:deriveOpposingLinks(rows),mechanisms:[...new Set(rows.flatMap(r=>r.mechanisms))].sort(),rows,interpretation:'candidate_only'};
}
