import {ACTION_PURPOSES,PLAY_THEORIES} from './ingame-state.mjs';
export const ACTIONS=Object.freeze(['farm','wave','recall','group','roam','gank','countergank','dive','invade','vision','objective_take','objective_pressure','siege','side','engage','delay','avoid','disengage','crossmap','preserve','ambush','transition','wait']);
export const PHASES=Object.freeze(['prepare','shape','execute','secure','reset']);
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const condition=(facts,keys)=>keys.some(k=>facts[k]===false)?'blocked':keys.every(k=>facts[k]===true)?'possible':'unresolved';
export function reviewIngameActions({state,actions}){
 if(state?.status!=='decision_state_only'||!Array.isArray(actions)||actions.length>100||!unique(actions.map(a=>a.id)))throw Error('invalid action review');
 const rows=actions.map(a=>{
  if(typeof a.id!=='string'||!a.id||!ACTIONS.includes(a.kind)||!unique(a.purposes)||!a.purposes.length||a.purposes.some(p=>!ACTION_PURPOSES.includes(p))||!unique(a.theories)||a.theories.some(t=>!PLAY_THEORIES.includes(t))||!unique(a.requires)||!unique(a.stopIf)||!unique(a.paths)||!Array.isArray(a.actors)||!unique(a.actors)||a.actors.some(c=>!state.growth.current.roleDifferences.some(r=>(state.side==='B'?r.blue:r.red)===c)))throw Error('invalid action');
  const feasibility=condition(state.facts,a.requires);
  const stop=a.stopIf.filter(k=>state.facts[k]===true);
  const unknownStops=a.stopIf.filter(k=>state.facts[k]!==true&&state.facts[k]!==false);
  const paths=a.paths.map(id=>({id,status:state.paths.find(p=>p.id===id)?.status??'unassessed'}));
  const status=stop.length?'stop':feasibility==='blocked'||paths.some(p=>p.status==='blocked')?'blocked':feasibility==='unresolved'||unknownStops.length||paths.some(p=>p.status!=='possible')?'unresolved':'reviewable';
  return {id:a.id,kind:a.kind,purposes:a.purposes,theories:a.theories,actors:a.actors,status,feasibility,stop,unknownStops,paths,requires:a.requires,missing:a.requires.filter(k=>state.facts[k]!==true),investment:a.investment??null,gain:a.gain??null,loss:a.loss??null,followup:a.followup??null,opportunityCost:null,opponentResponse:null,difficulty:null};
 });
 if(!rows.some(r=>r.kind==='wait'))rows.push({id:null,kind:'wait',status:'unresolved',purposes:['preserve'],note:'Waiting has opportunity costs; no safety or benefit assumed.'});
 return {status:'action_review_only',rows,winProbability:null,notes:['No ranking or expected gain inferred from declared feasibility. All outcomes and costs require evidence.']};
}
