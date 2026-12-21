// Keep attributed opinions out of objective feature and outcome tables.
const text=x=>typeof x==='string'&&x.trim().length>0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const patch=x=>typeof x==='string'&&/^\d+\.\d{2}$/.test(x);
const scopes=['exact_patch','forecast_from_mixed_history','mixed_patch','unknown_patch'];
const allowedUrl=x=>{try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
export function validatePerspectives(data){
 if(!data||data.version!==1||!day(data.asOf)||!Array.isArray(data.sources)||!Array.isArray(data.claims)||!Array.isArray(data.patchNotes))throw Error('관점 자료 형식 오류');
 const sources=new Map();
 for(const s of data.sources){
  if(!s||!['id','publisher','author','origin','kind'].every(k=>text(s[k]))||sources.has(s.id)||typeof s.language!=='string'||!s.language.match(/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/)||!day(s.publishedDay)||s.publishedDay>data.asOf||!allowedUrl(s.url)||!['metadata_only','text_reviewed','transcript_reviewed','video_reviewed'].includes(s.review))throw Error('출처 기록 오류');
  sources.set(s.id,s);
 }
 const ids=new Set();
 for(const c of data.claims){
  const s=sources.get(c?.sourceId);
  if(!s||s.review==='metadata_only'||!c||!['id','topic','timing','region','condition','summary','check','locator'].every(k=>text(c[k]))||ids.has(c.id)||!scopes.includes(c.scope)||!Array.isArray(c.patches)||!c.patches.every(patch)||new Set(c.patches).size!==c.patches.length||c.status!=='hypothesis')throw Error('검토 관점 기록 오류');
  if((['exact_patch','forecast_from_mixed_history'].includes(c.scope)&&c.patches.length!==1)||(c.scope==='mixed_patch'&&c.patches.length<2)||(c.scope==='unknown_patch'&&c.patches.length!==0))throw Error('패치 범위 오류');
  ids.add(c.id);
 }
 const notes=new Set();
 for(const p of data.patchNotes){
  if(!p||!patch(p.patch)||notes.has(p.patch)||!day(p.publishedDay)||p.publishedDay>data.asOf||!allowedUrl(p.url)||p.kind!=='official_note')throw Error('패치 노트 기록 오류');
  notes.add(p.patch);
 }
 return data;
}
export function selectPerspectives(data,{patch:target,asOf,language='',topic=''}={}){
 validatePerspectives(data);
 if(!patch(target)||!day(asOf)||typeof language!=='string'||typeof topic!=='string')throw Error('패치와 기준일을 확인하세요');
 // Use publication day strictly before cutoff, since local-time publication times and match times may differ.
 const sources=new Map(data.sources.filter(s=>s.publishedDay<asOf&&(!language||s.language===language)).map(s=>[s.id,s]));
 const rows=data.claims.filter(c=>sources.has(c.sourceId)&&(!topic||c.topic===topic)).map(c=>({...c,source:sources.get(c.sourceId)}));
 const current=rows.filter(c=>c.scope==='exact_patch'&&c.patches[0]===target);
 const forecasts=rows.filter(c=>c.scope==='forecast_from_mixed_history'&&c.patches[0]===target);
 const context=rows.filter(c=>!current.includes(c)&&!forecasts.includes(c));
 const groups=new Map();
 for(const c of current){
  if(!groups.has(c.topic))groups.set(c.topic,{topic:c.topic,origins:new Set(),claims:[]});
  const g=groups.get(c.topic);g.origins.add(c.source.origin);g.claims.push(c.id);
 }
 return {patch:target,asOf,language,topic,current,forecasts,context,
  topics:[...groups.values()].map(g=>({topic:g.topic,sourceFamilies:g.origins.size,claims:g.claims})),
  unreviewed:[...sources.values()].filter(s=>s.review==='metadata_only'),
  note:data.patchNotes.find(p=>p.patch===target&&p.publishedDay<asOf)??null,
  interpretation:'attributed_hypotheses_only',grade:null};
}
