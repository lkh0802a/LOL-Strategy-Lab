const str=x=>typeof x==='string'&&x.trim().length>0;
function day(x){return typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;}
export function validateDiscovery(data){
 if(data?.version!==1||!day(data.asOf)||!Array.isArray(data.entries))throw Error('수집 목록 형식 오류');
 const ids=new Set(),urls=new Set();
 for(const x of data.entries){
  if(!x||!['id','title','platform','kind','language'].every(k=>str(x[k]))||ids.has(x.id)||urls.has(x.url)||!day(x.discoveredDay)||x.discoveredDay>data.asOf||
     !['discovered','text_reviewed'].includes(x.review)||
     (x.publishedDay!==null&&(!day(x.publishedDay)||x.publishedDay>data.asOf))||
     (x.review==='text_reviewed'&&x.publishedDay===null)||
     (x.patchHint!==null&&(typeof x.patchHint!=='string'||!/^\d+\.\d{2}$/.test(x.patchHint))))throw Error('수집 목록 항목 오류');
  const u=new URL(x.url);if(u.protocol!=='https:'||u.username||u.password)throw Error('출처 URL 오류');
  ids.add(x.id);urls.add(x.url);
 }
 return data;
}
export function searchDiscovery(data,{language='',platform='',kind='',review='',patchHint='',query=''}={}){
 validateDiscovery(data);
 const q=query.trim().toLowerCase();
 const rows=data.entries.filter(x=>(!language||x.language===language)&&(!platform||x.platform===platform)&&(!kind||x.kind===kind)&&(!review||x.review===review)&&(!patchHint||x.patchHint===patchHint)&&(!q||[x.title,x.platform,x.kind,x.language].some(v=>v.toLowerCase().includes(q))));
 return {rows,total:data.entries.length,reviewed:rows.filter(x=>x.review==='text_reviewed').length,unreviewed:rows.filter(x=>x.review==='discovered').length};
}
