import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatchCache,wilsonInterval,requestJson,playerSummary,observations} from '../src/riot.mjs';
test('Wilson interval handles small samples and boundary outcomes',()=>{
 assert.equal(wilsonInterval(0,0),null);
 assert.equal(wilsonInterval(3,2),null);
 const [lo,hi]=wilsonInterval(5,10);
 assert.ok(Math.abs(lo-0.236593)<0.00001);
 assert.ok(Math.abs(hi-0.763407)<0.00001);
 assert.ok(wilsonInterval(1,1)[0]<0.3);
 assert.ok(wilsonInterval(0,1)[1]>0.7);
});
test('transient response retries without leaking credentials',async()=>{
 let calls=0;
 const result=await requestJson('https://example.invalid',{key:'test-key',fetcher:async()=>++calls===1?{ok:false,status:429,headers:new Headers({'Retry-After':'0'})}:{ok:true,json:async()=>({ok:true})}});
 assert.equal(calls,2);assert.deepEqual(result,{ok:true});
});
test('permanent API error is not retried',async()=>{
 let calls=0;
 await assert.rejects(requestJson('https://example.invalid',{fetcher:async()=>{calls++;return {ok:false,status:403};}}),/403/);
 assert.equal(calls,1);
});
test('empty sample has no estimated win rate',()=>{
 const r=observations([],'p');assert.equal(r.overall.winRate,null);assert.equal(r.overall.winRateInterval,null);
});
test('request count validation precedes network calls',async()=>{
 await assert.rejects(playerSummary('name#KR1',101,{key:'test',fetcher:async()=>{throw Error('unexpected request');}}),/1~100/);
});

test('match cache expires and evicts least recently used entries',()=>{let time=0;const c=createMatchCache({limit:2,ttl:100,now:()=>time});c.set('a',1);c.set('b',2);assert.equal(c.get('a'),1);c.set('c',3);assert.equal(c.get('b'),undefined);time=100;assert.equal(c.get('a'),undefined);});
test('repeated player lookup reuses completed match records',async()=>{const cache=createMatchCache();let calls=0;const fetcher=async url=>({ok:true,json:async()=>{if(url.includes('/accounts/'))return {puuid:'p',gameName:'name',tagLine:'KR1'};if(url.includes('/ids?'))return ['KR_1'];calls++;return {metadata:{matchId:'KR_1'},info:{gameDuration:1200,queueId:420,participants:[]}};}});const opts={key:'test',fetcher,cache};await playerSummary('name#KR1',1,opts);const second=await playerSummary('name#KR1',1,opts);assert.equal(calls,1);assert.equal(second.cacheHits,1);});
