import {analyzeGrowth} from './growth.mjs';
export const ACTION_PURPOSES=Object.freeze(['create','use','deny','reverse','preserve','convert']);
export const PLAY_THEORIES=Object.freeze(['turn','initiative','allocation','investment','forcing','risk','information','chain','priority','reversibility','transition']);
const dimensions=['overall','local','future','total','available','effective','potential'];
const directions=['ahead','behind','balanced','unknown'];
export function assessIngameState({growth,side,asOf,power=[],facts=[]}){
 if(!['B','R'].includes(side)||!Number.isSafeInteger(asOf)||asOf<0||growth?.current?.at!==asOf||growth.previous&&growth.previous.at>=asOf)throw Error('invalid decision time');
 const observed=analyzeGrowth(growth);
 const check=r=>typeof r.source==='string'&&r.source.length>0&&Number.isSafeInteger(r.knownAt)&&r.knownAt>=0&&r.knownAt<=asOf;
 if(!Array.isArray(power)||new Set(power.map(p=>p.dimension)).size!==power.length||power.some(p=>!dimensions.includes(p.dimension)||!directions.includes(p.direction)||!check(p)||typeof p.context!=='string'||!p.context))throw Error('invalid power assessment');
 if(!Array.isArray(facts)||new Set(facts.map(f=>f.id)).size!==facts.length||facts.some(f=>typeof f.id!=='string'||!f.id||![true,false,null].includes(f.value)||!check(f)))throw Error('invalid decision facts');
 const assessments=Object.fromEntries(dimensions.map(d=>[d,power.find(p=>p.dimension===d)??{dimension:d,direction:'unknown',source:null,context:null}]));
 const now=assessments.overall.direction,future=assessments.future.direction;
 const regime=now==='unknown'||future==='unknown'?'uncertain':now==='balanced'||future==='balanced'?'balanced_or_mixed':now+'_'+future;
 const sign=side==='B'?1:-1;
 return {status:'decision_state_only',version:observed.version,asOf,side,assessments,regime,
 resources:Object.fromEntries(Object.entries(observed.current.differences).map(([k,v])=>[k,v===null?null:sign*v])),
 growth:observed,paths:observed.paths[side],facts:Object.fromEntries(facts.map(f=>[f.id,f.value])),factEvidence:facts,
 winProbability:null,notes:['Power directions are declared contextual assessments, not inferred from gold. Snapshot must contain only information available to the decision maker at asOf. Timestamp checks alone cannot establish visibility.']};
}
