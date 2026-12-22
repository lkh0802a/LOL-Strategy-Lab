import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGY_TEMPLATES,generateStrategyCandidates} from '../src/strategy-candidates.mjs';
test('24 templates, combined objectives require evidence for each',()=>{
 assert.equal(STRATEGY_TEMPLATES.length,24);
 assert.equal(new Set(STRATEGY_TEMPLATES.map(t=>t.id)).size,24);
 const signals=[{id:'own',objective:'A',status:'supported',source:'declared matchup review'},{id:'enemy',objective:'D',status:'supported',source:'declared opponent review'},{id:'counter',objective:'D',status:'contradicted',source:'alternative review'}];
 const b={id:'top',template:'breakthrough',requiredPaths:['top_pressure'],dependencies:['top_growth']};
 const result=generateStrategyCandidates({signals,bindings:[{...b,signalIds:['own','enemy']},{...b,id:'unknown',signalIds:['own']},{...b,id:'conflict',signalIds:['own','enemy','counter']}]});
 assert.deepEqual(result.rows.map(r=>r.status),['candidate_for_review','unresolved','contradicted']);
 assert.equal(result.winProbability,null);
 assert.throws(()=>generateStrategyCandidates({signals,bindings:[{...b,template:'strength',signalIds:['enemy']}]}));
});
