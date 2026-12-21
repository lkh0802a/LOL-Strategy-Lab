import {profileFromDetail} from './champion-profile.mjs';
import {validateCatalog} from './catalog.mjs';
export function buildAtlas(catalog,readDetail){
 const c=validateCatalog(catalog);
 const records=new Map();
 const rows=c.champions.map(x=>{
  const record=readDetail(c.patch,x.key);records.set(x.key,record);
  const p=profileFromDetail(record,c.patch,x.key);
  if(p.name!==x.name||p.riotId!==x.id)throw Error('챔피언 정보 불일치');
  return {key:x.key,name:x.name,mechanisms:[...new Set(p.mechanismEvidence.map(e=>e.mechanism))].sort(),evidence:p.mechanismEvidence,reviewed:p.reviewedProfile?.capabilities.map(v=>v.function)??[]};
 });
 const links=[];
 // Only explicit relationships inspected in the stored 16.24.1 descriptions.
 if(c.patch==='16.24.1'){
  const a=records.get('54'),b=records.get('157'),o=records.get('61');
  if(a&&b){
   const ar=a.languages.en_US.data.spells[3],br=b.languages.en_US.data.spells[3];
   if(/knocking them into the air/i.test(ar.description)&&/Airborne/i.test(br.description))links.push({id:'malphite-yasuo',members:[a.name,b.name],relation:'강화',axis:'교전 구도',description:'말파이트 R 적중으로 야스오 R의 공중에 뜬 적 조건을 만들 수 있음.',conditions:['말파이트 R 적중','야스오 R 사용 가능','대상과 야스오의 거리·시점 조건 충족'],sources:[a.languages.en_US.source,b.languages.en_US.source],status:'conditional'});
  }
  if(a&&o){
   const ae=a.languages.en_US.data.spells[3],oe=o.languages.en_US.data.spells[2],or=o.languages.en_US.data.spells[3];
   if(/launches himself/i.test(ae.description)&&/attach to an allied champion/i.test(oe.description)&&/towards the Ball/i.test(or.description))links.push({id:'malphite-orianna',members:[a.name,o.name],relation:'보완',axis:'교전 구도',description:'오리아나 E로 아군 말파이트에 구체를 부착한 후 진입 위치 주변에 R을 연계할 수 있음.',conditions:['구체 부착 및 유지','말파이트 진입','오리아나 R 준비','구체 주변 적과 거리·타이밍 조건 충족'],sources:[a.languages.en_US.source,o.languages.en_US.source],status:'conditional'});
  }
 }
 return {version:c.patch,count:rows.length,links,mechanisms:[...new Set(rows.flatMap(r=>r.mechanisms))].sort(),rows,interpretation:'candidate_only'};
}
