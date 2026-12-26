const DDRAGON='https://ddragon.leagueoflegends.com';
const REGION='https://asia.api.riotgames.com';
// Bounded process-local cache for completed match records only.
export function createMatchCache({limit=500,ttl=3600000,now=Date.now}={}){
 const entries=new Map();return {get(id){const e=entries.get(id);if(!e)return undefined;if(now()-e.time>=ttl){entries.delete(id);return undefined;}entries.delete(id);entries.set(id,e);return e.value;},set(id,value){entries.delete(id);entries.set(id,{value,time:now()});while(entries.size>limit)entries.delete(entries.keys().next().value);}};
}
const matchCache=createMatchCache();
export async function requestJson(url,{fetcher=fetch,key}={}){
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetcher(url,{headers:key?{'X-Riot-Token':key}:{},signal:AbortSignal.timeout(15000)});
  if(r.ok)return r.json();
  const retryable=[429,502,503,504].includes(r.status);
  const raw=r.headers?.get?.('Retry-After');const seconds=raw==null?NaN:Number(raw);const wait=Number.isFinite(seconds)&&seconds>=0?seconds*1000:500*2**attempt;
  if(!retryable||attempt===2||wait>5000)throw Error(r.status===429?'API 요청 한도 초과. 나중에 다시 시도하세요.':'외부 API 응답 오류 ('+r.status+')');
  await new Promise(resolve=>setTimeout(resolve,wait));
 }
}
export async function champions(version='',opts={}){
 const versions=await requestJson(DDRAGON+'/api/versions.json',opts);
 if(!Array.isArray(versions)||!versions.length)throw Error('패치 목록 없음');
 const patch=version||versions[0];
 if(!versions.includes(patch)||!/^\d+\.\d+\.\d+$/.test(patch))throw Error('지원하지 않는 Data Dragon 버전');
 const raw=await requestJson(DDRAGON+'/cdn/'+patch+'/data/ko_KR/champion.json',opts);
 if(!raw.data||typeof raw.data!=='object')throw Error('챔피언 자료 오류');
 const rows=Object.values(raw.data).map(c=>({id:c.id,key:c.key,name:c.name,tags:c.tags}));
 if(!rows.length||rows.some(c=>!c.id||!c.name||!c.key))throw Error('챔피언 자료 없음 또는 누락');
 return {patch,versions,champions:rows.sort((a,b)=>a.name.localeCompare(b.name,'ko')),source:'Riot Data Dragon'};
}
const roles=['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'];
export function wilsonInterval(wins,n,z=1.959963984540054){if(!Number.isInteger(n)||n<=0||!Number.isInteger(wins)||wins<0||wins>n)return null;const p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,c-h),Math.min(1,c+h)];}
const mean=(arr,key)=>{const a=arr.map(x=>x[key]).filter(Number.isFinite);return a.length?a.reduce((s,x)=>s+x,0)/a.length:null;};
export function observations(matches,puuid){
 const seen=new Set(),rows=[],excluded={duplicate:0,invalid:0,nonSolo:0};
 for(const m of matches){
   const id=m?.metadata?.matchId,info=m?.info;
   if(!id||!info){excluded.invalid++;continue;}
   if(seen.has(id)){excluded.duplicate++;continue;}seen.add(id);
   if(info.queueId!==420){excluded.nonSolo++;continue;}
   const p=info.participants?.find(p=>p.puuid===puuid);
   const min=info.gameDuration/60;
   if(!p||!roles.includes(p.teamPosition)||!Number.isFinite(min)||min<5||p.gameEndedInEarlySurrender===true||typeof p.win!=='boolean'||!Number.isFinite(info.gameCreation)){excluded.invalid++;continue;}
   const rate=x=>Number.isFinite(x)?x/min:null;
   const cs=Number.isFinite(p.totalMinionsKilled)&&Number.isFinite(p.neutralMinionsKilled)?p.totalMinionsKilled+p.neutralMinionsKilled:null;
   rows.push({matchId:id,patch:String(info.gameVersion??'').split('.').slice(0,2).join('.'),date:info.gameCreation,role:p.teamPosition,champion:p.championName,win:p.win?1:0,kills:p.kills,deaths:p.deaths,assists:p.assists,goldMin:rate(p.goldEarned),damageMin:rate(p.totalDamageDealtToChampions),csMin:rate(cs),visionMin:rate(p.visionScore)});
 }
 function summarize(group){
   return {n:group.length,wins:group.filter(x=>x.win===1).length,winRate:mean(group,'win'),winRateInterval:wilsonInterval(group.filter(x=>x.win===1).length,group.length),kills:mean(group,'kills'),deaths:mean(group,'deaths'),assists:mean(group,'assists'),goldMin:mean(group,'goldMin'),damageMin:mean(group,'damageMin'),csMin:mean(group,'csMin'),visionMin:mean(group,'visionMin')};
 }
 const byRole=roles.map(role=>({role,...summarize(rows.filter(x=>x.role===role))}));
 const byChampion=[...new Set(rows.map(x=>x.champion))].filter(Boolean).map(champion=>({champion,...summarize(rows.filter(x=>x.champion===champion))})).sort((a,b)=>b.n-a.n);
 return {sample:rows.length,excluded,patches:[...new Set(rows.map(x=>x.patch))],from:rows.length?Math.min(...rows.map(x=>x.date)):null,to:rows.length?Math.max(...rows.map(x=>x.date)):null,byRole,byChampion,overall:summarize(rows),source:'Riot Match-V5 / KR ranked solo queue',assessment:'관측 지표만 산출; 역량 추정 미검증'};
}
export async function playerSummary(riotId,count=20,{key=process.env.RIOT_API_KEY,fetcher=fetch,cache=fetcher===fetch?matchCache:null}={}){
 if(!key)throw Error('서버에 RIOT_API_KEY 설정 필요');
 const parts=String(riotId).trim().split('#');
 if(parts.length!==2||parts.some(s=>!s.trim()||s.length>40))throw Error('Riot ID 형식: 게임명#태그');
 if(!Number.isInteger(count)||count<1||count>100)throw Error('표본 요청 범위: 1~100');
 const get=path=>requestJson(REGION+path,{key,fetcher});
 const account=await get('/riot/account/v1/accounts/by-riot-id/'+parts.map(encodeURIComponent).join('/'));
 if(!account.puuid)throw Error('계정 식별자 없음');
 const ids=await get('/lol/match/v5/matches/by-puuid/'+encodeURIComponent(account.puuid)+'/ids?queue=420&start=0&count='+count);
 if(!Array.isArray(ids))throw Error('경기 목록 오류');
 // Sequential requests avoid bursts. No partial sample is presented as complete.
 const matches=[];let cacheHits=0;for(const id of new Set(ids)){if(typeof id!=='string'||!id.startsWith('KR_'))continue;let match=cache?.get(id);if(match)cacheHits++;else{match=await get('/lol/match/v5/matches/'+encodeURIComponent(id));if(match?.metadata?.matchId===id&&match?.info?.gameDuration>0)cache?.set(id,match);}matches.push(match);}
 return {riotId:account.gameName+'#'+account.tagLine,requested:count,returnedIds:ids.length,krFetched:matches.length,cacheHits,...observations(matches,account.puuid)};
}
