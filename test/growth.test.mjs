import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGrowth} from '../src/growth.mjs';
const version='1.2.3',roles=['top','jng','mid','bot','sup'];
function snapshot(at,level=5,gold=2000,items={},ready=false){
 return {version,at,teams:{B:{totalGold:gold*5,players:roles.map((role,i)=>({role,champion:String(i+1),level:i===0?level:5,earnedGold:gold,experience:1000,unspentGold:100,items:i===0?items:{},skills:{R:{rank:i===0&&level>=6?1:0,ready:i===0?ready:false}}}))},R:{totalGold:10000,players:roles.map((role,i)=>({role,champion:String(i+6),level:5,earnedGold:2000,experience:1000,unspentGold:100,items:{},skills:{R:{rank:0,ready:false}}}))}}};
}
const rule={champion:'1',version,condition:'1.window',scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',sources:['https://example.com/fixture'],explanation:'synthetic threshold',requires:[{kind:'minimum',field:'level',amount:6},{kind:'item',item:'100',amount:1},{kind:'skill_rank',skill:'R',amount:1},{kind:'skill_ready',skill:'R'},{kind:'relative_minimum',field:'level',amount:1}]};
const profile={champion:'1',version,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities:[{function:'engage',state:'supported',conditions:['$provider.window'],sources:['https://example.com/fixture'],explanation:'synthetic'}]};
const path={id:'fight',axis:'교전 구도',goal:'synthetic',stages:[{id:'start',function:'engage',dependsOn:[],distinctFrom:[],conditions:[],allowedProviders:['1']}]};
test('state changes unlock declared ability window, not automatic strength',()=>{
 const r=analyzeGrowth({previous:snapshot(100),current:snapshot(200,6,2400,{'100':1},true),rules:[rule],profiles:[profile],paths:{B:[path]}});
 assert.equal(r.current.differences.teamGold,2000);
 assert.equal(r.changes.differences.teamGold,2000);
 assert.equal(r.current.roleDifferences[0].level,1);
 assert.deepEqual(r.changes.milestones,[{condition:'1.window',side:'B',before:false,after:true}]);
 assert.equal(r.paths.B[0].status,'possible');
 assert.equal(r.growthAdvantage,'미평가');assert.equal(r.winProbability,null);
});
test('equal earned gold does not imply equal item or readiness state',()=>{
 const a=analyzeGrowth({current:snapshot(200,6,2000,{'100':1},true),rules:[rule]});
 const b=analyzeGrowth({current:snapshot(200,6,2000,{},false),rules:[rule]});
 assert.equal(a.current.differences.teamGold,b.current.differences.teamGold);
 assert.equal(a.current.conditions['1.window'],true);assert.equal(b.current.conditions['1.window'],false);
});
test('missing data and wrong patch remain unknown',()=>{
 const s=snapshot(200,6,2400,{'100':1},true);
 s.teams.B.players[0].items=null;s.teams.B.players[1].experience=null;
 const r=analyzeGrowth({current:s,rules:[rule],profiles:[profile],paths:{B:[path]}});
 assert.equal(r.current.conditions['1.window'],null);
 assert.equal(r.current.totals.B.experience,null);
 assert.equal(r.paths.B[0].status,'conditional');
 assert.equal(analyzeGrowth({current:s,rules:[{...rule,scope:'reference_only'}]}).current.conditions['1.window'],null);
 assert.equal(analyzeGrowth({current:s,rules:[{...rule,version:'1.2.4'}],profiles:[profile],paths:{B:[path]}}).paths.B[0].status,'conditional');
});
test('rejects impossible snapshots, incompatible histories, and overriding state facts',()=>{
 const s=snapshot(200,6,2400,{'100':1},true);
 assert.throws(()=>analyzeGrowth({current:s,previous:s}));
 assert.throws(()=>analyzeGrowth({current:s,rules:[rule],scenario:{B:{'1.window':true}}}));
 const changed=snapshot(300);changed.teams.B.players[0].champion='11';
 assert.throws(()=>analyzeGrowth({current:changed,previous:s}));
 s.teams.B.players[0].skills.R={rank:0,ready:true};
 assert.throws(()=>analyzeGrowth({current:s}));
});
