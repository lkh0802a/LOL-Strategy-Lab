import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const port=31785,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.mjs','draft'],{env:{...process.env,PORT:String(port)},stdio:'ignore'});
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
 await page.locator('#firstSide').selectOption('R');
 await page.locator('#apply').click();
 assert.match(await page.locator('#next').textContent(),/RED 밴/);
 assert.deepEqual(errors,[]);
 console.log('DRAFT_BROWSER_SMOKE passed');
}finally{
 await browser?.close();server.kill();
}
