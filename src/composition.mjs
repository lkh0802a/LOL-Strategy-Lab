// Qualitative, conditional mechanics links. No summation or automatic win probability.
export const RELATIONS=['강화','보완','대체','독립','충돌'];
export const AXES=['초반 구도','성장 구도','교전 구도','운영 구도'];
const text=x=>typeof x==='string'&&x.trim().length>0;
function unique(a){return new Set(a).size===a.length;}
function validateRule(r){
 if(!r||!text(r.id)||!RELATIONS.includes(r.relation)||!AXES.includes(r.axis)||!text(r.explanation))throw Error('invalid relation rule');
 if(!['reference_only','patch_reviewed'].includes(r.scope))throw Error('invalid rule scope');
 if(r.scope==='patch_reviewed'&&(!text(r.patch)||!text(r.reviewedBy)||!text(r.reviewedAt)))throw Error('patch review required');
 if(!Array.isArray(r.sources)||!r.sources.length||r.sources.some(s=>!text(s)||!s.startsWith('https://')))throw Error('mechanics source required');
 if(!Array.isArray(r.members)||r.members.length<2||r.members.some(x=>!text(x))||!unique(r.members))throw Error('invalid rule members');
 if(!Array.isArray(r.steps)||r.steps.length<1||!unique(r.steps.map(s=>s.id)))throw Error('invalid steps');
 const previous=new Set();
 for(const s of r.steps){
  if(!text(s.id)||!text(s.function)||!r.members.includes(s.champion)||!Array.isArray(s.dependsOn)||s.dependsOn.some(k=>!previous.has(k))||!Array.isArray(s.conditions)||s.conditions.some(c=>!text(c))||!unique(s.conditions))throw Error('invalid step or forward dependency');
  previous.add(s.id);
 }
 if(r.members.some(m=>!r.steps.some(s=>s.champion===m)))throw Error('member not represented in steps');
 return r;
}
// Conditions are explicit scenario observations/assumptions; absence = unknown.
// "possible" is a conditional mechanical route, never a realized play or match outcome.
export function analyzeLinks({patch,lineup,conditions={},rules=[]}){
 if(!text(patch)||!Array.isArray(lineup)||lineup.length>5||lineup.some(x=>!text(x))||!unique(lineup))throw Error('invalid composition');
 if(!conditions||typeof conditions!=='object'||Array.isArray(conditions)||Object.values(conditions).some(v=>v!==true&&v!==false&&v!==null))throw Error('invalid condition state');
 if(!Array.isArray(rules)||!unique(rules.map(r=>r.id)))throw Error('duplicate relation rule');
 const picked=new Set(lineup);
 const links=[];
 for(const r of rules.map(validateRule)){
  if(!r.members.some(m=>picked.has(m)))continue;
  const missing=r.members.filter(m=>!picked.has(m));
  if(r.scope!=='patch_reviewed'||r.patch!==patch){
    links.push({id:r.id,relation:r.relation,axis:r.axis,status:'unverified_patch',members:r.members,missing,explanation:r.explanation,sources:r.sources});
    continue;
  }
  if(missing.length){
    links.push({id:r.id,relation:r.relation,axis:r.axis,status:lineup.length===5?'not_present':'pending_picks',members:r.members,missing,explanation:r.explanation,sources:r.sources});
    continue;
  }
  const stages=new Map();
  for(const s of r.steps){
    const unknown=s.conditions.filter(c=>!Object.hasOwn(conditions,c)||conditions[c]===null);
    const failed=s.conditions.filter(c=>Object.hasOwn(conditions,c)&&conditions[c]===false);
    const upstream=s.dependsOn.map(id=>stages.get(id).status);
    const status=failed.length||upstream.includes('blocked')?'blocked':unknown.length||upstream.includes('conditional')?'conditional':'possible';
    stages.set(s.id,{id:s.id,champion:s.champion,function:s.function,dependsOn:s.dependsOn,status,unknown,failed});
  }
  const steps=[...stages.values()];
  const status=steps.some(s=>s.status==='blocked')?'blocked':steps.some(s=>s.status==='conditional')?'conditional':'possible';
  links.push({id:r.id,relation:r.relation,axis:r.axis,status,members:r.members,missing,explanation:r.explanation,sources:r.sources,steps});
 }
 // No catalog coverage does not mean independence or absence of synergy.
 return {patch,lineup,complete:lineup.length===5,links,assessment:'mechanics_links_only',axes:Object.fromEntries(AXES.map(a=>[a,'미평가'])),coins:'미평가',difficulty:'미평가',winProbability:null};
}
