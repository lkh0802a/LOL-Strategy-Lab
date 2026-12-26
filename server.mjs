import http from 'node:http';
import {playerSummary} from './src/riot.mjs';
import {loadCatalog} from './src/catalog.mjs';
import {detailPath,profileFromDetail} from './src/champion-profile.mjs';
import {buildAtlas} from './src/atlas.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {optimize,viewSession,TYPES} from './src/inhouse.mjs';
import {evaluateDraftPower,evaluateGeneratedDraftPower} from './src/power-adapter.mjs';
const base=new URL('./',import.meta.url);
const mode=process.argv[2]??'all';
if(!['all','inhouse','draft','pro'].includes(mode))throw Error('실행 모드 오류');
const admin=process.env.ADMIN_TOKEN||randomBytes(24).toString('hex');
let playerQueryActive=false;
const token=()=>randomBytes(24).toString('hex');
const storage=new URL('./runtime/session.json',base);
let session={type:'일반형',players:[],published:null,candidates:null};
try{session=JSON.parse(readFileSync(storage,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const persist=()=>{mkdirSync(new URL('./runtime/',base),{recursive:true,mode:0o700});const temp=new URL('./runtime/session.tmp',base);writeFileSync(temp,JSON.stringify(session),{mode:0o600});renameSync(temp,storage);};
function equal(a,b){const x=Buffer.from(a??''),y=Buffer.from(b??'');return x.length===y.length&&timingSafeEqual(x,y);}
function identity(req){const t=req.headers.authorization?.replace(/^Bearer /,'')??'';if(equal(t,admin))return 'admin';return session.players.find(p=>p.token&&equal(t,p.token))?.id;}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>150000)throw Error('입력 크기 제한');}return JSON.parse(s||'{}');}
const routes={'/assets/style.css':['public/style.css','text/css'],'/assets/inhouse.mjs':['public/inhouse.mjs','text/javascript'],'/assets/draft.mjs':['public/draft.mjs','text/javascript'],'/assets/pro.mjs':['public/pro.mjs','text/javascript'],'/assets/ui.mjs':['public/ui.mjs','text/javascript'],'/src/draft.mjs':['src/draft.mjs','text/javascript'],'/src/oracle.mjs':['src/oracle.mjs','text/javascript'],'/': [ 'public/index.html','text/html']};
if(mode==='all'||mode==='draft')for(const name of ['assessment','growth','resources','strategy','realization','responses','scenario-example','tiers','recommend','series','observed-candidates','preparation-guide'])routes['/src/'+name+'.mjs']=['src/'+name+'.mjs','text/javascript'];
for(const site of ['inhouse','draft','pro'])if(mode==='all'||mode===site)routes['/'+site]=['public/'+site+'.html','text/html'];
if(mode==='all'||mode==='draft'||mode==='pro'){routes['/src/draft-evidence.mjs']=['src/draft-evidence.mjs','text/javascript'];routes['/assets/evidence-view.mjs']=['public/evidence-view.mjs','text/javascript'];}
if(mode==='all'||mode==='draft'){routes['/src/choice-evidence.mjs']=['src/choice-evidence.mjs','text/javascript'];routes['/assets/choice-view.mjs']=['public/choice-view.mjs','text/javascript'];routes['/src/process-evidence.mjs']=['src/process-evidence.mjs','text/javascript'];routes['/assets/process-view.mjs']=['public/process-view.mjs','text/javascript'];routes['/src/series-readiness.mjs']=['src/series-readiness.mjs','text/javascript'];routes['/src/roster-draft-guard.mjs']=['src/roster-draft-guard.mjs','text/javascript'];routes['/src/roster-completion.mjs']=['src/roster-completion.mjs','text/javascript'];routes['/src/swap-options.mjs']=['src/swap-options.mjs','text/javascript'];routes['/assets/swap-view.mjs']=['public/swap-view.mjs','text/javascript'];routes['/src/decision-context.mjs']=['src/decision-context.mjs','text/javascript'];routes['/assets/decision-view.mjs']=['public/decision-view.mjs','text/javascript'];}
if(mode==='all'||mode==='draft'||mode==='pro'){routes['/src/meta-evolution.mjs']=['src/meta-evolution.mjs','text/javascript'];routes['/assets/meta-view.mjs']=['public/meta-view.mjs','text/javascript'];}
if(mode==='all'||mode==='pro')routes['/src/perspectives.mjs']=['src/perspectives.mjs','text/javascript'];
if(mode==='all'||mode==='pro')routes['/src/research-discovery.mjs']=['src/research-discovery.mjs','text/javascript'];
let atlasCache=null,powerBusy=false;
const server=http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/draft-power'&&req.method==='POST'&&(mode==='all'||mode==='draft')){
   if(!process.env.ROLE_POWER_BUNDLE||!process.env.ADMIN_TOKEN)return send(res,503,{error:'연구용 전력 모델 및 관리자 토큰을 서버에 설정하세요'});
   if(identity(req)!=='admin')return send(res,401,{error:'관리자 토큰 필요'});
   if(powerBusy)return send(res,429,{error:'전력 분석 실행 중'});
   powerBusy=true;
   try{
    const {input,context,scenarios,generation}=await body(req);
    if((scenarios===undefined)===(generation===undefined))throw Error('수동 시나리오 또는 자동 생성 설정 중 하나만 입력하세요');
    const officialCatalog=JSON.parse(readFileSync(new URL('./data/champions/catalog.json',base),'utf8'));
    const args={input,context,officialCatalog,bundlePath:process.env.ROLE_POWER_BUNDLE};
    const result=generation===undefined?await evaluateDraftPower({...args,scenarios}):await evaluateGeneratedDraftPower({...args,generation});
    return send(res,200,result);
   }finally{powerBusy=false;}
  }
  if(path==='/api/champions'&&req.method==='GET' ){
     const patch=new URL(req.url,'http://localhost').searchParams.get('patch')??'';
     let stored=null;
     try{stored=JSON.parse(readFileSync(new URL('./data/champions/catalog.json',base),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
     return send(res,200,await loadCatalog(patch,{stored}));
  }
  if(path==='/api/champion-atlas'&&req.method==='GET'){
   const patch=new URL(req.url,'http://localhost').searchParams.get('patch');
   const c=JSON.parse(readFileSync(new URL('./data/champions/catalog.json',base),'utf8'));
   if(patch!==c.patch)return send(res,404,{error:'이 버전의 메커니즘 자료가 등록되지 않았습니다'});
   if(!atlasCache||atlasCache.version!==patch)atlasCache=buildAtlas(c,(v,k)=>JSON.parse(readFileSync(new URL('./'+detailPath(v,k),base),'utf8')));
   return send(res,200,atlasCache);
  }
  if(path==='/api/competitive-backtest'&&req.method==='GET'&&(mode==='all'||mode==='draft'||mode==='pro')){
   return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/competitive-backtest-report.json',base),'utf8')));
  }
  if(path==='/api/pro-ingame-trajectory'&&req.method==='GET'&&(mode==='all'||mode==='pro')){
   try{return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/ingame-trajectory-summary.json',base),'utf8')));}
   catch(e){if(e.code==='ENOENT')return send(res,404,{error:'검증된 자원 흐름 자료 미등록'});throw e;}
  }
  if(path==='/api/pro-research-discovery'&&req.method==='GET'&&(mode==='all'||mode==='pro')){
   return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/research-discovery.json',base),'utf8')));
  }
  if(path==='/api/pro-perspectives'&&req.method==='GET'&&(mode==='all'||mode==='pro')){
   return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/analyst-perspectives.json',base),'utf8')));
  }
  if(path==='/api/pro-vods'&&req.method==='GET'&&(mode==='all'||mode==='pro')){
   return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/vod-index.json',base),'utf8')));
  }
  if(path==='/api/pro-replays'&&req.method==='GET'){
   try{return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/replays.json',base),'utf8')));}catch(e){if(e.code==='ENOENT')return send(res,404,{error:'저장 경기 미등록'});throw e;}
  }
  if(path==='/api/pro-observations'&&req.method==='GET'){
   try{return send(res,200,JSON.parse(readFileSync(new URL('./data/pro/observations.json',base),'utf8')));}catch(e){if(e.code==='ENOENT')return send(res,404,{error:'실경기 관측 자료 미등록'});throw e;}
  }
  if(path==='/api/champion-detail'&&req.method==='GET'){
   const q=new URL(req.url,'http://localhost').searchParams,patch=q.get('patch'),key=q.get('key');
   const file=detailPath(patch,key);
   let record;
   try{record=JSON.parse(readFileSync(new URL('./'+file,base),'utf8'));}catch(e){if(e.code==='ENOENT')return send(res,404,{error:'해당 패치 상세 자료가 등록되지 않았습니다'});throw e;}
   return send(res,200,profileFromDetail(record,patch,key));
  }
  if(path.startsWith('/api/')){
   if(mode!=='all'&&mode!=='inhouse')return send(res,404,{error:'서비스 없음'});
   const who=identity(req);if(!who)return send(res,401,{error:'접근 토큰이 필요합니다'});
   if(req.method==='GET'&&path==='/api/session')return send(res,200,viewSession(session,who));
   if(req.method!=='POST')return send(res,405,{error:'지원하지 않는 요청'});
   const data=await body(req);
   if(path==='/api/preferences'){
      if(who==='admin')return send(res,403,{error:'참가자 토큰으로 설정하세요'});
      const p=session.players.find(p=>p.id===who);
      const keys=['want','avoid','together','apart'];
      if(!Array.isArray(data.preferences)||data.preferences.length!==5||data.preferences.some(x=>!Number.isInteger(x)||x<0||x>4))throw Error('포지션 선호도 오류');
      for(const k of keys)if(!Array.isArray(data[k]??[])||(data[k]??[]).some(id=>id===who||!session.players.some(q=>q.id===id)))throw Error('팀원 조건 오류');
      p.preferences=data.preferences;for(const k of keys)p[k]=data[k]??[];session.candidates=null;persist();
      return send(res,200,viewSession(session,who));
   }
   if(who!=='admin')return send(res,403,{error:'주최자 권한 필요'});
   if(path==='/api/player-summary'){if(playerQueryActive)return send(res,429,{error:'다른 경기 조회가 진행 중입니다. 완료 후 다시 시도하세요.'});playerQueryActive=true;try{return send(res,200,await playerSummary(data.riotId,data.count??20));}finally{playerQueryActive=false;}}
   if(path==='/api/roster'){
      if(!Array.isArray(data.players)||data.players.length!==10)throw Error('10명 필요');
      const players=data.players.map((p,i)=>({
         id:String(i+1),name:String(p.name??'').trim(),ratings:p.ratings,source:String(p.source??'사용자 제공 평가치'),
         preferences:p.preferences??[2,2,2,2,2],fixedRole:p.fixedRole??null,want:p.want??[],avoid:p.avoid??[],together:p.together??[],apart:p.apart??[],token:token()
      }));
      const type=data.type??'일반형';
      if(!TYPES.includes(type))throw Error('내전 유형 오류');
      // Validation also accepts impossible constraints so the host can revise them.
      optimize(players,type,1);
      session={players,type,published:null,candidates:null};persist();
      return send(res,200,{...viewSession(session,'admin'),tokens:players.map(p=>({name:p.name,id:p.id,token:p.token}))});
   }
   if(path==='/api/optimize'){
      if(!TYPES.includes(data.type))throw Error('내전 유형 오류');
      const result=optimize(session.players,data.type);
      session.type=data.type;session.candidates=result.candidates;persist();return send(res,200,result);
   }
   if(path==='/api/publish'){
      if(!Number.isInteger(data.index)||!session.candidates?.[data.index])throw Error('추천 후보 없음');
      session.published=session.candidates[data.index];persist();return send(res,200,{published:session.published});
   }
   return send(res,404,{error:'경로 없음'});
  }
  if(req.method!=='GET'){res.writeHead(405);return res.end();}
  if(path==='/'&&mode!=='all'){res.writeHead(302,{Location:'/'+mode});return res.end();}
  const route=routes[path];if(!route){res.writeHead(404);return res.end('Not found');}
  const payload=readFileSync(new URL(route[0],base));
  res.writeHead(200,{'Content-Type':route[1]+'; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(payload);
 }catch(e){send(res,400,{error:e.message});}
});
server.listen(Number(process.env.PORT??3000),process.env.HOST??'127.0.0.1',()=>{console.log('http://'+(process.env.HOST??'127.0.0.1')+':'+server.address().port);if(mode==='all'||mode==='inhouse'){if(process.env.ADMIN_TOKEN)console.log('주최자 인증: 환경 변수 설정됨');else if((process.env.HOST??'127.0.0.1')==='127.0.0.1')console.log('로컬 주최자 토큰 (비공개): '+admin);else console.warn('외부 접속 환경에서는 ADMIN_TOKEN 설정 필요');}});
