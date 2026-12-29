'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/frontend/savings-table.js'),'utf8');
function setup(initial, blocked=false){
  let value=initial;
  const storage={
    getItem(){if(blocked) throw Error('Unavailable'); return value;},
    setItem(key,next){if(blocked) throw Error('Unavailable'); value=next;},
    removeItem(){if(blocked) throw Error('Unavailable'); value=null;}
  };
  const ctx=vm.createContext({window:{localStorage:storage}});
  vm.runInContext(source,ctx);
  return {ctx,stored:()=>value};
}
const order=(ctx,list)=>Array.from(ctx.demandOrdered(list,ctx.demandSavedOrder()),s=>s.id);
test('sort saved IDs only, append newly added accounts, ignore removed IDs, never mutate records',()=>{
  const {ctx,stored}=setup('["C","removed","A","C",null,12]');
  const original=[{id:'A',principal:10},{id:'B',principal:20},{id:'C',principal:30},{id:'D',principal:40}];
  const snapshot=JSON.stringify(original);
  assert.deepEqual(order(ctx,original),['C','A','B','D']);
  assert.equal(JSON.stringify(original),snapshot);
  assert.equal(ctx.demandSaveOrder(['D','C','A','B']),true);
  assert.equal(stored(),'["D","C","A","B"]');
  assert.deepEqual(order(ctx,original.filter(x=>x.id!=='C')),['D','A','B']);
  assert.equal(ctx.demandSaveOrder([]),true);
  assert.equal(stored(),null);
  assert.deepEqual(order(ctx,original),['A','B','C','D']);
});
test('invalid or blocked storage does not break rendering or current-session ordering',()=>{
  const rows=[{id:'A'},{id:'B'}];
  for(const initial of ['not JSON','{"x":1}',null]){
    const {ctx}=setup(initial);
    assert.deepEqual(order(ctx,rows),['A','B']);
  }
  const {ctx}=setup(null,true);
  assert.deepEqual(order(ctx,rows),['A','B']);
  assert.equal(ctx.demandSaveOrder(['B','A']),false);
  assert.deepEqual(order(ctx,rows),['B','A']);
});
