import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const port=31785,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.mjs','all'],{env:{...process.env,PORT:String(port)},stdio:'ignore'});
let browser;
try{
 let online=false;
 for(let i=0;i<60;i++){
  try{if((await fetch(base+'/draft')).ok){online=true;break;}}catch{}
  await new Promise(r=>setTimeout(r,250));
 }
 assert(online,'Local server did not start');
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Isolated synthetic catalog, never a training or production dataset.
 await page.route('**/api/champions?*',route=>route.fulfill({json:{patch:'16.24.1',source:'browser test fixture',champions:'ABCDEFGHIJKLMNOPQRSTUVWX'.split('').map((name,i)=>({name,key:String(i+1)}))}}));
 await page.route('**/api/pro-replays',route=>route.fulfill({json:[]}));
 await page.route('**/api/champion-atlas?*',route=>route.fulfill({status:404,json:{error:'fixture: no atlas'}}));
 await page.goto(base+'/draft');
 await page.waitForFunction(()=>document.getElementById('catalogStatus').textContent.includes('browser test fixture'));
 await page.getByText('선수 숙련도 · 스왑픽 지원',{exact:true}).click();
 const swap=page.locator('#swapInputs');
 await swap.locator('input[placeholder="선수 ID 또는 이름"]').nth(0).fill('top-player');
 await swap.locator('input[placeholder="선수 ID 또는 이름"]').nth(0).press('Tab');
 await swap.locator('input[placeholder="선수 ID 또는 이름"]').nth(2).fill('mid-player');
 await swap.locator('input[placeholder="선수 ID 또는 이름"]').nth(2).press('Tab');
 await swap.getByPlaceholder('챔피언명 입력').fill('G, H');
 await swap.getByRole('button',{name:'검토 목록 적용'}).click();
 await swap.getByLabel('G 탑 숙련도',{exact:true}).selectOption('ready');
 await swap.getByLabel('H 미드 숙련도',{exact:true}).selectOption('ready');
 for(const c of 'ABCDEF'){
  await page.locator('#champion').fill(c);await page.locator('#add').click();
 }
 await page.waitForFunction(()=>document.getElementById('swapResult').textContent.includes('이번 픽 후보별 배치 가능성'));
 assert.match(await page.locator('#swapResult').textContent(),/남은 픽의 팀 구성 가능성/);
 assert.match(await page.locator('#swapResult').textContent(),/남은 팀 구성/);
 await page.getByRole('button',{name:'실제 후속 밴픽 순서로 구성 방어 검사'}).click();
 assert.match(await page.locator('#swapResult').textContent(),/확인된 구성 방어 보장 불가/);
 assert.match(await page.locator('#swapResult').textContent(),/아군 이번 픽 이후 구성 방어/);
 assert.match(await page.locator('#swapResult').textContent(),/확인된 구성 방어 보장 불가 \(18\)/);
 await page.locator('#champion').fill('G');await page.locator('#add').click();
 assert.match(await page.locator('#swapStatus').textContent(),/확인 1/);
 await swap.getByLabel('탑 현재 배치',{exact:true}).selectOption('G');
 await swap.getByLabel('G 탑 숙련도',{exact:true}).selectOption('unavailable');
 assert.match(await page.locator('#swapStatus').textContent(),/확인 0/);
 assert.match(await page.locator('#swapStatus').textContent(),/수행 불가 1/);
 await page.locator('#undo').click();
 await page.waitForFunction(()=>document.getElementById('swapResult').textContent.includes('이번 픽 후보별 배치 가능성'));
 // First side may be changed only before any actions; reset current draft.
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#reset').click();
 await page.getByText('드래프트 설정 · 피어리스 · 패치',{exact:true}).click();
 await page.locator('#firstSide').selectOption('R');
 await page.locator('#apply').click();
 assert.match(await page.locator('#next').textContent(),/RED 밴/);
 // Separate synthetic model, deliberately not a learned bundle.
 for(const c of 'ABCDEFGH'){
  await page.locator('#champion').fill(c);await page.locator('#add').click();
 }
 await page.locator('#swapSide').selectOption('R');
 await swap.getByLabel('탑 현재 배치',{exact:true}).selectOption('G');
 await page.locator('#swapSide').selectOption('B');
 await swap.getByLabel('탑 현재 배치',{exact:true}).selectOption('H');
 const metric={intercept:0,fields:['role'],coefficients:{role:1},scale:{top:100,jng:100,mid:100,bot:100,sup:100},
  entries:[[['role','top','H'],1,10]],testMAE:{top:200},parity:[{role:'top',blue:'H',red:'G',patchYear:'2026',patch:'16.24',expected:100}]};
 const fixture={schema:1,status:'research_only',scope:'neutral_context',asOf:'2026-12-22',sourceThrough:'2026-12-20',trainedThrough:'2026-02-22',patches:['2026:16.24'],champions:['G','H'],metrics:Object.fromEntries(['gold10','gold15','xp15','cs15','goldDelta'].map(k=>[k,metric]))};
 await page.getByText('포지션별 자원 성능 연구 모델',{exact:true}).click();
 await page.locator('#processFile').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await page.locator('#processPatch').selectOption('2026:16.24');
 assert.match(await page.locator('#processResult').textContent(),/\+100/);
 // The next turn is BLUE, so select RED as our perspective.
 const ids=Array.from({length:24},(_,i)=>String(i+1)),uniform=ids.map(()=>1/24);
 const choiceFixture={schema:1,status:'research_only',sourceThrough:'2026-08-31',champions:ids,patches:['2026:16.14'],teams:[],tiers:['top'],
  selected:{ban:{halfLife:30,mode:'team'},pick:{halfLife:30,mode:'role_full'}},
  snapshots:{'30.0':{halfLife:30,asOf:'2026-09-03',seen:ids.map((_,i)=>i),entries:[],
   parity:[{step:0,side:'B',kind:'ban',year:'2026',patch:'16.14',tier:'top',team:'',own:[],opp:[],legal:ids,expected:{team:uniform,role_full:uniform}}]}}};
 await page.getByText('상대 밴픽 선택 성향 연구',{exact:true}).click();
 await page.locator('#choiceFile').setInputFiles({name:'choice-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(choiceFixture))});
 await page.locator('#choicePatch').selectOption('2026:16.14');
 await page.locator('#choiceTier').selectOption('top');
 await page.locator('#swapSide').selectOption('R');
 await page.getByRole('button',{name:'상대 후보별 아군 구성 방어 비교'}).click();
 assert.match(await page.locator('#choiceResult').textContent(),/평가 가능 16개/);
 assert.match(await page.locator('#choiceResult').textContent(),/아군 구성 방어/);
 await page.locator('#swapSide').selectOption('B');
 await page.locator('#seriesApply').evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
 await page.locator('#seriesApply').click();
 await page.locator('#seriesReadiness').check();
 await page.locator('#seriesRun').click();
 assert.match(await page.locator('#seriesSummary').textContent(),/선수 숙련도 기반 후속 세트 구성/);
 assert.match(await page.locator('#seriesSummary').textContent(),/후속 세트 단독 구성/);
 assert.match(await page.locator('#seriesSummary').textContent(),/추가 확인 필요/);
 await swap.getByLabel('H 탑 숙련도',{exact:true}).selectOption('ready');
 assert.equal(await page.locator('#seriesSummary').textContent(),'');
 // Existing win-path record exports a manual preparation note bound to current lineup.
 await page.locator('#bluePath').evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
 assert.match(await page.locator('#quickGuide').textContent(),/지금 확인할 것/);
 await page.locator('#quickSide').selectOption('R');
 assert.equal(await page.locator('#swapSide').inputValue(),'R');
 await page.locator('#quickSide').selectOption('B');
 await page.locator('#bluePath').fill('가상 블루 주력');
 await page.locator('#redPath').fill('가상 레드 주력');
 await page.locator('#planAhead').fill('우위 전환');
 await page.locator('#planBehind').fill('손실 차단');
 await page.locator('#planSwitch').fill('조건 변경 시 재평가');
 await page.locator('#export').click();
 let note=JSON.parse(await page.locator('#output').textContent());
 assert.equal(note.preparation.status,'incomplete_context');
 assert.equal(note.preparation.context.ownSide,'B');
 assert.equal(note.preparation.context.teams.B.lineup.top,'H');
 assert.equal(note.preparation.notes.ahead,'우위 전환');
 assert.equal(await page.locator('#copyPlan').isEnabled(),true);
 await page.locator('#swapSide').selectOption('R');
 assert.equal(await page.locator('#output').textContent(),'');
 assert.equal(await page.locator('#planAhead').inputValue(),'우위 전환');
 assert.match(await page.locator('#preparationContext').textContent(),/RED 기준/);
 assert.equal(await page.locator('#quickSide').inputValue(),'R');
 assert.equal(await page.locator('#copyPlan').isDisabled(),true);
 await page.locator('#swapSide').selectOption('B');
 // Finish the existing synthetic draft and set the actual five-role assignments.
 for(const c of 'IJKLMNOPQRST'){
  await page.locator('#champion').fill(c);await page.locator('#add').click();
 }
 const final=await page.locator('#Bpick .slot').allTextContents();
 for(const [i,r] of ['탑','정글','미드','바텀','서포터'].entries()){
  await swap.getByLabel(r+' 현재 배치',{exact:true}).selectOption(final[i]);
 }
 await page.locator('#export').click();
 note=JSON.parse(await page.locator('#output').textContent());
 assert.equal(note.preparation.context.complete,true);
 assert.equal(note.preparation.status,'conditional_readiness');
 assert.equal(Object.keys(note.preparation.context.teams.B.lineup).length,5);
 await page.locator('#undo').click();
 assert.equal(await page.locator('#output').textContent(),'');
 assert.equal(await page.locator('#planBehind').inputValue(),'손실 차단');
 assert.deepEqual(errors,[]);
 console.log('DRAFT_BROWSER_SMOKE passed');
 // Pro Lab uses the checked-in actual aggregate and existing match index.
 // The review notes below are synthetic UI fixtures, not observed decisions.
 const pro=await browser.newPage();
 const proErrors=[];pro.on('pageerror',e=>proErrors.push(e.message));
 await pro.goto(base+'/pro');
 await pro.locator('#trajectoryLoad').click();
 await pro.waitForFunction(()=>document.getElementById('trajectoryStatus').textContent.includes('15,058'));
 assert.match(await pro.locator('#trajectoryRows').textContent(),/6040|6,040/);
 await pro.locator('#trajectoryWindow').selectOption('15-20');
 await pro.locator('#trajectoryThreshold').selectOption('2000');
 assert.match(await pro.locator('#trajectoryRows').textContent(),/5845|5,845/);
 await pro.locator('#trajectoryWindow').selectOption('10-15');
 const cases=pro.locator('#trajectoryCases');
 await cases.getByRole('button',{name:'판단 복기',exact:true}).first().click();
 await pro.locator('#reviewLock').click();
 assert.match(await pro.locator('#reviewStatus').textContent(),/기록하세요/);
 await pro.locator('#reviewTime').fill('840');
 await pro.locator('#reviewSource').fill('synthetic test only');
 await pro.locator('#reviewKnown').fill('가상 정보 · 시야 미확인');
 await pro.locator('#reviewChoice').fill('가상 선택 및 비용');
 await pro.locator('#reviewLock').click();
 assert.equal(await pro.locator('#reviewTime').isDisabled(),true);
 await pro.locator('#reviewResult').fill('가상 결과');
 await pro.locator('#reviewRevision').fill('판단 보류');
 await pro.locator('#reviewExport').click();
 let record=JSON.parse(await pro.locator('#reviewOutput').textContent());
 assert.equal(record.before.gameSecond,840);
 assert.equal(record.match.window,'10-15');
 assert.equal(record.outcomeBlind,false);
 assert.equal(record.status,'manual_review_not_independently_validated');
 await pro.locator('#reviewRevision').fill('추가 검증 필요');
 assert.equal(await pro.locator('#reviewOutput').textContent(),'');
 pro.once('dialog',d=>d.dismiss());
 await cases.getByRole('button',{name:'판단 복기',exact:true}).nth(1).click();
 assert.equal(await pro.locator('#reviewKnown').inputValue(),'가상 정보 · 시야 미확인');
 pro.once('dialog',d=>d.accept());
 await cases.getByRole('button',{name:'판단 복기',exact:true}).nth(1).click();
 assert.equal(await pro.locator('#reviewKnown').inputValue(),'');
 assert.equal(await pro.locator('#reviewExport').isDisabled(),true);
 await cases.getByRole('button',{name:'밴픽 보기',exact:true}).nth(1).click();
 await pro.waitForFunction(()=>document.getElementById('trajectoryStatus').textContent.includes('연결:'));
 assert.match(await pro.locator('#progress').textContent(),/20 \/ 20/);
 assert.deepEqual(proErrors,[]);
 console.log('PRO_BROWSER_SMOKE passed');
}finally{
 await browser?.close();server.kill();
}
