import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog,validateCatalog} from '../src/catalog.mjs';
const snapshot={patch:'1.2.3',complete:true,count:1,champions:[{id:'A',key:'1',name:'가',nameEn:'A',tags:[]}]};
test('default and matching version use pinned catalog offline',async()=>{
 const fail=()=>{throw Error('network unavailable');};
 assert.equal((await loadCatalog('',{stored:snapshot,fetcher:fail})).storage,'snapshot');
 assert.equal((await loadCatalog('1.2.3',{stored:snapshot,fetcher:fail})).count,1);
});
test('different requested version never silently falls back',async()=>{
 await assert.rejects(loadCatalog('1.2.4',{stored:snapshot,fetcher:async()=>{throw Error('unavailable');}}));
 assert.throws(()=>validateCatalog({...snapshot,count:2}));
});
