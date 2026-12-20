import test from 'node:test';
import assert from 'node:assert/strict';
import {assessResources} from '../src/resources.mjs';
const V='1.2.3',lineup=['1','2','3','4','5'];
const cap=(fn,conditions=[])=>({function:fn,state:'supported',conditions,sources:['https://example.com/fixture'],explanation:'synthetic'});
const profiles=[
 {champion:'1',version:V,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities:[cap('engage',['$provider.ready'])]},
 {champion:'2',version:V,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities:[cap('damage_delivery')]},
 {champion:'3',version:V,scope:'patch_reviewed',reviewedBy:'fixture',reviewedAt:'2026-01-01',capabilities:[cap('side_pressure',['$provider.ready'])]}
];
const stage=(id,fn,dependsOn=[],distinctFrom=[])=>({id,function:fn,dependsOn,distinctFrom,conditions:[]});
const paths=[
 {id:'fight',goal:'fight',axis:'교전 구도',stages:[stage('start','engage'),stage('hit','damage_delivery',['start'],['start'])]},
 {id:'side',goal:'side',axis:'운영 구도',stages:[stage('push','side_pressure')]}
];
const cost=(pool,recipient,amount)=>({pool,recipient,amount});
const plans=[
 {id:'first',pathId:'fight',providers:{start:'1',hit:'2'},duration:20,investments:[cost('gold','2',700),cost('jungle','1',1)]},
 {id:'retry',pathId:'fight',providers:{start:'1',hit:'2'},duration:15,investments:[cost('gold','2',200),cost('jungle','1',1)]},
 {id:'switch',pathId:'side',providers:{push:'3'},duration:20,investments:[cost('gold','3',500)]}
];
const pools=[{id:'gold',owner:'team',unit:'gold',available:1000},{id:'jungle',owner:'team',unit:'intervention',available:1},{id:'held',owner:'2',unit:'gold',available:300}];
const input={version:V,lineup,profiles,paths,plans,pools,now:0,deadline:60,primary:'first',conditions:{'1.ready':true,'3.ready':true}};
test('funding uses shared pools without cross-unit sum, planned spending crowds out alternatives',()=>{
 const r=assessResources(input);
 assert.equal(r.primary.status,'possible');
 assert.equal(r.plans.find(p=>p.id==='switch').status,'possible');
 assert.equal(r.crowdingOut.find(p=>p.id==='switch').lostFunding,true);
 assert.equal(r.crowdingOut.find(p=>p.id==='retry').lostFunding,true);
 assert.equal(r.coins,'미평가');assert.equal(r.investmentEfficiency,'미평가');
});
test('failure deducts actual sunk cost, not planned cost, and recomputes alternatives',()=>{
 const r=assessResources({...input,failure:{elapsed:20,spent:[cost('gold','2',400),cost('jungle','1',1)],poolChanges:{},conditions:{'1.ready':false,'3.ready':true}}});
 assert.equal(r.recovery.remaining.find(p=>p.id==='gold').available,600);
 assert.equal(r.recovery.retry.find(p=>p.id==='retry').status,'blocked');
 assert.equal(r.recovery.switch[0].status,'possible');
 assert.deepEqual(r.recovery.commonProviders,['3']);
 assert.deepEqual(r.recovery.commonPools,['gold']);
});
test('recovery does not silently carry prior readiness or grant resources over time',()=>{
 const r=assessResources({...input,failure:{elapsed:20,spent:[],poolChanges:{},conditions:{}}});
 assert.equal(r.recovery.switch[0].status,'conditional');
 assert.equal(r.recovery.remaining.find(p=>p.id==='gold').available,1000);
 const late=assessResources({...input,failure:{elapsed:50,spent:[],poolChanges:{},conditions:{'3.ready':true}}});
 assert.equal(late.recovery.switch[0].status,'blocked');
});
test('unknown budget and timing remain unassessed, explicit zero investment is allowed',()=>{
 const unknown=assessResources({...input,pools:pools.map(p=>p.id==='gold'?{...p,available:null}:p)});
 assert.equal(unknown.primary.status,'unassessed');assert.equal(unknown.crowdingOut,null);
 const zero=assessResources({...input,plans:[{...plans[0],investments:[]},...plans.slice(1)]});
 assert.equal(zero.primary.status,'possible');
 const missing=assessResources({...input,plans:[{...plans[0],investments:null},...plans.slice(1)]});
 assert.equal(missing.primary.status,'unassessed');
});
test('rejects resource double spending, invalid assignment and ownership transfer',()=>{
 assert.throws(()=>assessResources({...input,plans:[{...plans[0],providers:{start:'1',hit:'1'}},...plans.slice(1)]}));
 assert.throws(()=>assessResources({...input,plans:[{...plans[0],investments:[cost('held','3',100)]},...plans.slice(1)]}));
 assert.throws(()=>assessResources({...input,failure:{elapsed:10,spent:[cost('gold','2',600),cost('gold','2',600)],poolChanges:{},conditions:{}}}));
 const r=assessResources({...input,plans:[{...plans[0],investments:[cost('gold','2',600),cost('gold','1',600)]},...plans.slice(1)]});
 assert.equal(r.primary.status,'blocked');
});
