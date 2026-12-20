import test from 'node:test';
import assert from 'node:assert/strict';
import {champions,playerSummary,observations} from '../src/riot.mjs';
import {parseCSV,importOracle} from '../src/oracle.mjs';
import {ORDER} from '../src/draft.mjs';
const ok=data=>({ok:true,json:async()=>data});
test('patch-pinned champion catalog',async()=>{
 const calls=[];const r=await champions('1.2.3',{fetcher:async url=>{calls.push(url);return ok(url.endsWith('versions.json')?['1.2.4','1.2.3']:{data:{A:{id:'A',key:'1',name:'아',tags:[]}}});}});
 assert.equal(r.patch,'1.2.3');assert.equal(r.champions[0].name,'아');assert.match(calls[1],/1\.2\.3\/data\/ko_KR/);
});
const sample={metadata:{matchId:'KR_1'},info:{queueId:420,gameDuration:1800,gameCreation:100,gameVersion:'16.1.2',participants:[{puuid:'p',teamPosition:'TOP',championName:'A',win:true,kills:3,deaths:2,assists:5,goldEarned:12000,totalMinionsKilled:200,neutralMinionsKilled:10}]}};
test('observation sample handles duplicates and missing values',()=>{
 const r=observations([sample,sample,{...sample,metadata:{matchId:'KR_2'},info:{...sample.info,queueId:440}}],'p');
 assert.equal(r.sample,1);assert.equal(r.excluded.duplicate,1);assert.equal(r.excluded.nonSolo,1);assert.equal(r.byRole[0].goldMin,400);assert.equal(r.byRole[0].damageMin,null);assert.equal(r.byRole[1].winRate,null);
});
test('Riot fetch routing, authentication and KR filter',async()=>{
 const calls=[];const r=await playerSummary('name#KR1',2,{key:'fake-test-key',fetcher:async(url,opts)=>{calls.push(url);assert.equal(opts.headers['X-Riot-Token'],'fake-test-key');return ok(url.includes('by-riot-id')?{puuid:'p',gameName:'name',tagLine:'KR1'}:url.includes('/ids?')?['KR_1','JP1_2']:sample);}});
 assert.equal(r.sample,1);assert.equal(r.returnedIds,2);assert.equal(calls.length,3);
});
test('CSV quotes and exact team draft reconstruction',()=>{
 assert.deepEqual(parseCSV('a,b\r\n"x,y","a""b"'),[['a','b'],['x,y','a"b']]);
 const cols=['gameid','position','side','teamname','patch','league','result',...['pick','ban'].flatMap(k=>Array.from({length:5},(_,i)=>k+(i+1)))];
 const row=(side,result)=>['g','team',side,side,'16.1','LCK',result,...Array.from({length:10},(_,i)=>side+i)];
 const csv=[cols,row('Blue',1),row('Red',0)].map(x=>x.join(',')).join('\n');
 const r=importOracle(csv,{league:'LCK'});assert.equal(r.matches.length,1);assert.equal(r.matches[0].actions[0],'Blue5');assert.equal(r.matches[0].actions[6],'Blue0');assert.equal(r.matches[0].winner,'B');
 assert.equal(importOracle(csv+'\n'+row('Blue',1).join(',')).matches.length,0);
});
