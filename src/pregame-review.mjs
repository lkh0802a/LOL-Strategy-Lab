import {extractPowerSignals} from './power-strategy-signals.mjs';
import {generateStrategyCandidates} from './strategy-candidates.mjs';
import {evaluatePregamePortfolio} from './pregame-strategy.mjs';
import {compareSwapEvidence} from './swap-decision.mjs';
// Relative lane opportunity is not proof of a strategic objective's effectiveness.
export function reviewPregame({estimate,side,bindings,additionalSignals=[],portfolioSelection,resource,strategy,minimumRoleGames=1,minimumGoldGap=0}){
 const power=extractPowerSignals({estimate,side,minimumRoleGames,minimumGoldGap});
 const signals=[...power.signals.map(s=>({...s,status:'unknown'})),...additionalSignals];
 const candidates=generateStrategyCandidates({signals,bindings});
 if(!Array.isArray(portfolioSelection)||!portfolioSelection.length||new Set(portfolioSelection.map(s=>s.id)).size!==portfolioSelection.length)throw Error('invalid portfolio selection');
 const portfolio=portfolioSelection.map(s=>{
  const c=candidates.rows.find(r=>r.id===s.id);
  if(!c||c.status==='contradicted')throw Error('missing or contradicted strategy');
  return {id:c.id,role:s.role,objectives:c.objectives,requiredPaths:c.requiredPaths,dependencies:c.dependencies};
 });
 const primary=portfolio.find(p=>p.role==='primary');
 if(!primary)throw Error('primary required');
 const evidence=compareSwapEvidence({resource,strategy,essentialPaths:primary.requiredPaths});
 const review=evaluatePregamePortfolio({portfolio,swapEvidence:evidence,strategyEvidence:strategy});
 const rows=review.rows.map(r=>({...r,objectiveEvidence:portfolio.map(p=>({id:p.id,status:candidates.rows.find(c=>c.id===p.id).status})),
  status:r.status==='reviewable'&&portfolio.some(p=>p.role==='primary'&&candidates.rows.find(c=>c.id===p.id).status!=='candidate_for_review')?'objective_unresolved':r.status}));
 return {status:'integrated_review_only',power,candidates,review:{...review,rows},winProbability:null,notes:['Relative lane power identifies targets for investigation only. Independent evidence is required to support strategic objectives. Baseline power is not candidate-specific power.']};
}
