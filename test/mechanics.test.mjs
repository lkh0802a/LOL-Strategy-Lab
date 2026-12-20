import test from 'node:test';
import assert from 'node:assert/strict';
import {mechanismEvidence,reviewedProfile} from '../src/mechanics.mjs';
const fixture={version:'16.24.1',champion:'54',languages:{en_US:{source:'https://example.com',data:{passive:{description:'A shield.'},spells:[{name:'Q',description:'Slows enemies.'},{name:'W',description:'Deals physical damage.'},{name:'E',description:''},{name:'R',description:'Knocks enemies into the air.'}]}}}};
test('literal evidence is candidate only; scoped reviewed functions do not generalize',()=>{
 const a=mechanismEvidence(fixture);assert.ok(a.some(x=>x.slot==='R'&&x.mechanism==='airborne'));assert.ok(a.every(x=>x.status==='candidate_only'));
 assert.equal(reviewedProfile(fixture).capabilities.length,2);
 assert.equal(reviewedProfile({...fixture,version:'16.24.2'}),null);
 assert.equal(reviewedProfile({...fixture,champion:'1'}),null);
});
