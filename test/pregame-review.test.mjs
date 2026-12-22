import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPregame} from '../src/pregame-review.mjs';
test('integrated review does not treat relative power as proof of investment benefit',()=>{
 const lineup={top:'1'};
 const estimate={status:'research_only',roles:{top:{status:'estimated',metrics:{gold:{blueMinusRed:300,observedResidualRange80:[100,500],extrapolation:false,evidence:{B:{roleGames:10},R:{roleGames:10}}}}}}};
 const resource={status:'research_only',rows:[{lineup,readiness:'ready',resourceFront:true}]};
 const strategy={status:'declared_scenario_only',rows:[{lineup,readiness:'ready',possible:[{id:'pressure',cases:1,counts:{lost:0,uncertain:0},after:{possible:1,blocked:0}}],cases:[{scenario:'s',opponent:{top:'2'},opponentReadiness:'ready',paths:[{id:'pressure',after:'possible'}]}]}]};
 const input={estimate,side:'B',resource,strategy,bindings:[{id:'main',template:'strength',signalIds:['top:A'],requiredPaths:['pressure'],dependencies:['top']}],portfolioSelection:[{id:'main',role:'primary'}]};
 const out=reviewPregame(input);
 assert.equal(out.power.rows.find(r=>r.role==='top').direction,'own_advantage');
 assert.equal(out.candidates.rows[0].status,'unresolved');
 assert.equal(out.review.rows[0].status,'objective_unresolved');
 assert.equal(out.review.rows[0].recovery.possible.primaryBlocked,0);
 const supported=reviewPregame({...input,additionalSignals:[{id:'investment',objective:'A',status:'supported',source:'declared independent review'}],bindings:[{...input.bindings[0],signalIds:['top:A','investment']}]});
 assert.equal(supported.review.rows[0].status,'reviewable');
 assert.equal(supported.winProbability,null);
});
