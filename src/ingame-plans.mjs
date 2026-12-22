import {generateSituationActions} from './ingame-situations.mjs';

export const PRIORITY_DIMENSIONS=Object.freeze(['urgency','strategicFit','tradeEfficiency','lossControl','executionEase','followupValue']);
export const RESPONSE_TYPES=Object.freeze(['direct','engage','crossmap','concede','delay','ambush','reinforce']);
const levels=['low','medium','high'];
const str=x=>typeof x==='string'&&x.trim().length>0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const within=(state,x)=>str(x.source)&&Number.isSafeInteger(x.knownAt)&&x.knownAt>=0&&x.knownAt<=state.asOf;
const dominates=(a,b)=>PRIORITY_DIMENSIONS.every(k=>levels.indexOf(a[k])>=levels.indexOf(b[k]))&&PRIORITY_DIMENSIONS.some(k=>levels.indexOf(a[k])>levels.indexOf(b[k]));

/**
 * Compare explicit mutually exclusive options, using caller-supplied ordinal
 * evidence. No inferred utility, universal weights or probability. All six
 * axes are oriented so that high is favorable. Incomplete ratings never win.
 */
export function reviewSituationPriority({state,situations,choiceSets=[],evaluations=[]}){
 const review=generateSituationActions({state,situations});
 const rows=new Map(review.rows.map(r=>[r.id,r]));
 if(!Number.isSafeInteger(state.asOf)||state.asOf<0||!unique(choiceSets.map(x=>x.id))||!unique(evaluations.map(x=>x.actionId)))throw Error('invalid priority inputs');
 const ratings=new Map();
 for(const e of evaluations){
  if(!rows.has(e.actionId)||!within(state,e)||!obj(e.values)||Object.keys(e.values).some(k=>!PRIORITY_DIMENSIONS.includes(k))||Object.values(e.values).some(v=>v!==null&&!levels.includes(v)))throw Error('invalid evaluation');
  ratings.set(e.actionId,e);
 }
 const groups=choiceSets.map(g=>{
  if(!str(g.id)||!str(g.reason)||!unique(g.actionIds)||g.actionIds.length<2||g.actionIds.some(id=>!rows.has(id)))throw Error('invalid choice set');
  const members=g.actionIds.map(id=>{
   const r=rows.get(id),e=ratings.get(id);
   const missing=PRIORITY_DIMENSIONS.filter(k=>!levels.includes(e?.values[k]));
   const status=r.status==='reviewable'?(missing.length?'unrated':'comparable'):r.status;
   return {id,status,missing,values:e?.values??null,source:e?.source??null,knownAt:e?.knownAt??null};
  });
  const comparable=members.filter(m=>m.status==='comparable');
  const comparisons=[];
  for(let i=0;i<comparable.length;i++)for(let j=i+1;j<comparable.length;j++){
   const a=comparable[i],b=comparable[j];
   const aBetter=PRIORITY_DIMENSIONS.filter(k=>levels.indexOf(a.values[k])>levels.indexOf(b.values[k]));
   const bBetter=PRIORITY_DIMENSIONS.filter(k=>levels.indexOf(b.values[k])>levels.indexOf(a.values[k]));
   comparisons.push({a:a.id,b:b.id,result:dominates(a.values,b.values)?'a_dominates':dominates(b.values,a.values)?'b_dominates':aBetter.length||bBetter.length?'tradeoff':'tie',aBetter,bBetter});
  }
  const frontier=comparable.filter(a=>!comparable.some(b=>a!==b&&dominates(b.values,a.values))).map(a=>a.id);
  const unresolved=members.filter(m=>['unrated','unresolved'].includes(m.status)).map(m=>m.id);
  return {id:g.id,reason:g.reason,members,comparisons,frontier,unresolved,
   coverage:unresolved.length?'incomplete':'declared_options_only',
   decision:frontier.length===1&&!unresolved.length?'single_nondominated_declared_option':frontier.length?'tradeoff_or_incomplete':'no_comparable_option'};
 });
 return {status:'ordinal_priority_review',regime:state.regime,groups,winProbability:null,
  notes:['Choice sets assert mutually exclusive actions. No automatic conflict detection or global optimization.','A frontier is relative to rated, reviewable candidates, not a verified best play. Unknown and unrated alternatives remain visible.']};
}

/**
 * Counterfactual branches do not inherit present facts. Caller must explicitly
 * declare conditions assumed to hold after each opponent response. Reusing
 * the same decision snapshot only preserves roster context, not observed time.
 */
export function reviewSituationResponses({state,situations,branches=[]}){
 const initial=generateSituationActions({state,situations});
 const rows=new Map(initial.rows.map(r=>[r.id,r]));
 const factKeys=new Set(initial.rows.flatMap(r=>[...r.requires,...r.stop,...r.unknownStops]));
 // Known-false stop conditions are absent from the original review's stop
 // lists; use a blank review to recover the full set of template conditions.
 const blank=generateSituationActions({state:{...state,facts:{}},situations});
 for(const r of blank.rows)for(const k of r.unknownStops)factKeys.add(k);
 if(!Array.isArray(branches)||branches.length>100||!unique(branches.map(b=>b.id)))throw Error('invalid branches');
 const results=[];
 for(const b of branches){
  if(!str(b.id)||!rows.has(b.actionId)||!RESPONSE_TYPES.includes(b.response)||!str(b.explanation)||!obj(b.assumptions)||Object.entries(b.assumptions).some(([k,v])=>!factKeys.has(k)||![true,false,null].includes(v))||!unique(b.followupIds)||!b.followupIds.length||b.followupIds.some(id=>!rows.has(id)))throw Error('invalid response branch');
  const after=generateSituationActions({state:{...state,facts:{...b.assumptions},factEvidence:[]},situations});
  const candidates=after.rows.filter(r=>b.followupIds.includes(r.id)).map(r=>({...r,status:r.status==='reviewable'?'conditional_reviewable':r.status}));
  results.push({id:b.id,actionId:b.actionId,parentStatus:rows.get(b.actionId).status,response:b.response,explanation:b.explanation,
   assumptions:b.assumptions,followups:candidates,probability:null});
 }
 const coverage=initial.rows.map(r=>({actionId:r.id,unmodeled:RESPONSE_TYPES.filter(t=>!results.some(b=>b.actionId===r.id&&b.response===t))}));
 return {status:'counterfactual_response_review',branches:results,coverage,winProbability:null,
  notes:['All branch facts are assumptions, not observations or predicted effects. Present facts are not carried forward automatically.','Parent feasibility is reported separately; a branch does not make a blocked parent viable. No time progression, opponent probabilities, or exhaustive coverage inferred.']};
}
