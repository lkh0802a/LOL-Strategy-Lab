import {FUNCTIONS} from './strategy.mjs';
import {mechanismEvidence,reviewedProfile} from './mechanics.mjs';
const version=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
const key=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v);
export function detailPath(patch,id){
 if(!version(patch)||!key(id))throw Error('패치 또는 챔피언 ID 오류');
 return 'data/champions/details/'+patch+'/'+id+'.json';
}
export function profileFromDetail(record,patch,id){
 if(!record||record.version!==patch||record.champion!==id)throw Error('챔피언 상세 ID 불일치');
 const langs=record.languages;
 for(const l of ['ko_KR','en_US']){
  const entry=langs?.[l],d=entry?.data;
  if(!d||d.key!==id||d.id!==record.riotId||!Array.isArray(d.spells)||d.spells.length!==4||!d.passive||!d.stats)throw Error('챔피언 상세 자료 불완전');
 }
 const ko=langs.ko_KR.data;
 const reviewed=reviewedProfile(record);
 const ability=(s,slot)=>({slot,id:s.id??null,name:s.name,description:s.description??null,tooltip:s.tooltip??null,
   cooldown:s.cooldown??null,cost:s.cost??null,range:s.range??null,maxrank:s.maxrank??null});
 return {version:patch,champion:id,riotId:record.riotId,name:record.name,
  resource:ko.partype??null,stats:ko.stats,tags:ko.tags,
  abilities:[ability(ko.passive,'P'),...ko.spells.map((s,i)=>ability(s,['Q','W','E','R'][i]))],
  sources:Object.fromEntries(['ko_KR','en_US'].map(l=>[l,{url:langs[l].source,sha256:langs[l].sha256}])),
  mechanismEvidence:mechanismEvidence(record),
  reviewedProfile:reviewed,
  functionalReview:{status:reviewed?'partial':'unreviewed',capabilities:Object.entries(FUNCTIONS).map(([functionId,label])=>({function:functionId,label,state:reviewed?.capabilities.find(c=>c.function===functionId)?.state??'unknown'}))},
  notes:['스킬 수치 및 설명은 공식 원자료입니다. 미해결 변수나 특수 형태가 존재할 수 있습니다.','기능 미평가는 기능 부재를 뜻하지 않습니다.']};
}
