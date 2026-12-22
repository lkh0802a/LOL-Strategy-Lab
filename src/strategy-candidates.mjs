import {OBJECTIVES} from './pregame-strategy.mjs';
const templates=[
 ['strength','강점 극대화','A'],['repair','약점 보완','B'],['breakthrough','일점 돌파','AD'],['direct','정면 제압','AC'],
 ['block','핵심 봉쇄','C'],['exploit','약점 붕괴','D'],['offset','열세 상쇄','BC'],['structure','구조 붕괴','CD'],
 ['trade','비대칭 교환','EF'],['timing','시간차 경쟁','EF'],['force','구도 강제','EH'],['pressure','선택 압박','GH'],
 ['expand','연쇄 확장','AE'],['self_sustain','우위 자립화','AG'],['multi','다중 승리 플랜','GK'],['surprise','변칙 공략','J'],
 ['options','선택권 선점','GH'],['conceal','의도 은폐','J'],['probe','탐색 유도','I'],['trap','대응 함정','HJ'],
 ['isolate','손실 격리','BK'],['stage','단계적 투자','IK'],['conditional','조건부 승부','EL'],['adapt','적응적 전환','GIK']
];
export const STRATEGY_TEMPLATES=Object.freeze(templates.map(([id,name,codes])=>Object.freeze({id,name,objectives:Object.freeze([...codes])})));
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
export function generateStrategyCandidates({signals,bindings}){
 if(!Array.isArray(signals)||!Array.isArray(bindings)||bindings.length>120||!unique(signals.map(s=>s.id))||!unique(bindings.map(b=>b.id)))throw Error('invalid candidate input');
 const index=new Map(signals.map(s=>[s.id,s]));
 for(const s of signals)if(typeof s.id!=='string'||!s.id||!Object.hasOwn(OBJECTIVES,s.objective)||!['supported','contradicted','unknown'].includes(s.status)||typeof s.source!=='string'||!s.source)throw Error('invalid signal');
 const rows=bindings.map(b=>{
  const t=STRATEGY_TEMPLATES.find(t=>t.id===b.template);
  if(!t||!b.id||!unique(b.signalIds)||!unique(b.requiredPaths)||!b.requiredPaths.length||!unique(b.dependencies)||!b.signalIds.every(id=>index.has(id)))throw Error('invalid binding');
  const evidence=b.signalIds.map(id=>index.get(id));
  const objectives=t.objectives.map(objective=>{
   const matches=evidence.filter(s=>s.objective===objective);
   return {objective,status:matches.some(s=>s.status==='contradicted')?'contradicted':matches.some(s=>s.status==='supported')?'supported':'unknown',signals:matches.map(s=>s.id)};
  });
  if(evidence.some(s=>!t.objectives.includes(s.objective)))throw Error('unrelated objective signal');
  const status=objectives.some(o=>o.status==='contradicted')?'contradicted':objectives.every(o=>o.status==='supported')?'candidate_for_review':'unresolved';
  return {id:b.id,template:t.id,name:t.name,objectives:t.objectives,requiredPaths:b.requiredPaths,dependencies:b.dependencies,status,evidence:objectives};
 });
 return {status:'candidate_generation_only',rows,winProbability:null,notes:['Signals are declared evidence, not causal effects. Supported intent does not establish path feasibility. No additive score or automatic primary selection.']};
}
