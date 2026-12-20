import {champions} from './riot.mjs';
export function validateCatalog(v){
 if(!v||v.complete!==true||!/^\d+\.\d+\.\d+$/.test(v.patch)||!Array.isArray(v.champions)||v.count!==v.champions.length||!v.count||
  v.champions.some(c=>typeof c.id!=='string'||!c.id||typeof c.name!=='string'||!c.name||typeof c.nameEn!=='string'||!c.nameEn||!/^[1-9]\d*$/.test(c.key)||!Array.isArray(c.tags))||
  ['id','key','name'].some(k=>new Set(v.champions.map(c=>c[k])).size!==v.count))throw Error('저장된 챔피언 목록 검증 실패');
 return {...v,champions:[...v.champions].sort((a,b)=>a.name.localeCompare(b.name,'ko'))};
}
export async function loadCatalog(version,{stored=null,fetcher=champions}={}){
 const local=stored===null?null:validateCatalog(stored);
 // Default reproducible, offline-first version; explicit patch fetch remains available.
 if(local&&(!version||version===local.patch))return {...local,source:'Riot Data Dragon · 저장된 스냅샷',versions:[local.patch],storage:'snapshot'};
 const live=await fetcher(version);
 return {...live,count:live.champions.length,complete:true,storage:'live'};
}
