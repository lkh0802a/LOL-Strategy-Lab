import test from 'node:test';
import assert from 'node:assert/strict';
import {extractPowerSignals} from '../src/power-strategy-signals.mjs';
test('relative gold signals reverse by side and reject unsupported estimates',()=>{
 const metric={blueMinusRed:300,observedResidualRange80:[100,500],extrapolation:false,evidence:{B:{roleGames:10},R:{roleGames:10}}};
 const estimate={status:'research_only',roles:{top:{status:'estimated',metrics:{gold:metric}},mid:{status:'estimated',metrics:{gold:{...metric,extrapolation:true}}},bot:{status:'estimated',metrics:{gold:{...metric,observedResidualRange80:[-100,500]}}}}};
 const blue=extractPowerSignals({estimate,side:'B'});
 const red=extractPowerSignals({estimate,side:'R'});
 assert.equal(blue.rows.find(r=>r.role==='top').direction,'own_advantage');
 assert.equal(red.rows.find(r=>r.role==='top').direction,'opponent_advantage');
 assert.equal(blue.signals.find(s=>s.id==='top:A').status,'supported');
 assert.equal(red.signals.find(s=>s.id==='top:B').status,'supported');
 assert.equal(blue.signals.find(s=>s.id==='mid:A').status,'unknown');
 assert.equal(blue.signals.find(s=>s.id==='bot:A').status,'unknown');
 assert.equal(extractPowerSignals({estimate,side:'B',minimumRoleGames:11}).signals.find(s=>s.id==='top:A').status,'unknown');
});
