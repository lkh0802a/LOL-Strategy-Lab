// Compare only Data Dragon fields actually supplied, not full game mechanics.
const fields=['description','tooltip','cooldown','cost','range','effect','effectBurn','vars','maxrank'];
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function compareChampionDetails(previous,current){
 if(!previous||!current||previous.champion!==current.champion||previous.riotId!==current.riotId||previous.version===current.version)throw Error('서로 다른 버전의 동일 챔피언 필요');
 const a=previous.languages?.en_US?.data,b=current.languages?.en_US?.data;
 if(!a||!b||!a.stats||!b.stats||!Array.isArray(a.spells)||!Array.isArray(b.spells)||a.spells.length!==4||b.spells.length!==4||!a.passive||!b.passive)throw Error('상세 원자료 오류');
 const stats=[...new Set([...Object.keys(a.stats),...Object.keys(b.stats)])].filter(k=>!same(a.stats[k],b.stats[k])).map(k=>({field:k,before:a.stats[k]??null,after:b.stats[k]??null}));
 const abilities=[a.passive,...a.spells].flatMap((spell,i)=>{
  const next=[b.passive,...b.spells][i],changes=fields.filter(k=>!same(spell[k],next[k])).map(k=>({field:k,before:spell[k]??null,after:next[k]??null}));
  return changes.length?[{slot:'PQWER'[i],changes}]:[];
 });
 return {key:current.champion,from:previous.version,to:current.version,stats,abilities,state:stats.length||abilities.length?'source_fields_changed':'no_detected_change',
  functionalReview:'revalidation_required',limitations:'Data Dragon fields only; no detected change does not establish unchanged gameplay. Items, runes, bugfixes and undocumented interactions require separate evidence.'};
}
