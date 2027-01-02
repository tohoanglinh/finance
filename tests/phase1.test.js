'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'Code.gs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'Index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
assert.ok(scripts.length, 'Client script is present');
const client = scripts.join('\n');
new vm.Script(client); // Parse the complete browser JavaScript, including code not used below.
function backend() {
  const ctx = vm.createContext({});
  vm.runInContext(code, ctx);
  return ctx;
}
const saving = (over = {}) => ({ name: 'Test', type: 'TERM_MONTHLY', principal: 100000000, rate: 6,
  startDate: '2026-12-01', termMonths: 12, status: 'active', ...over });
const tx = (over = {}) => ({ date: '2026-12-01', symbol: 'TEST', side: 'BUY', assetType: 'STOCK', qty: 1, price: 100, ...over });
function checkInvalid(ctx, entity, record) { assert.throws(() => ctx.validate_(entity, record)); }

test('calendar validation rejects impossible dates and months; accepts leap day', () => {
  const c = backend();
  for (const date of ['2026-02-31', '2025-02-29', '2026-00-01', '2026-04-31']) {
    checkInvalid(c, 'savings', saving({startDate: date}));
    checkInvalid(c, 'tx', tx({date}));
  }
  assert.doesNotThrow(() => c.validate_('savings', saving({startDate: '2024-02-29'})));
  for (const month of ['2026-00', '2026-13', '2026-99']) {
    checkInvalid(c, 'salary', {month, base: 100});
    checkInvalid(c, 'spend', {month, name:'Test', amount: 0});
    checkInvalid(c, 'expense', {name:'Test', amount:100, status:'active', from:month});
  }
  assert.throws(() => c.saveSalaryRange_({month:'2026-99', base:10}, '2027-01'));
  assert.throws(() => c.savePeriodBatch_({from:'2026-13'}));
});
test('financial validation rejects non-finite amounts, malformed types and negative fees', () => {
  const c = backend();
  for (const invalid of [Infinity, 'Infinity', ' ', NaN, true]) {
    checkInvalid(c, 'savings', saving({principal:invalid}));
    checkInvalid(c, 'tx', tx({qty:invalid}));
    checkInvalid(c, 'spend', {month:'2026-12',name:'Test',amount:invalid});
  }
  checkInvalid(c, 'tx', tx({fee:-1}));
  checkInvalid(c, 'tx', tx({side:'OTHER'}));
  checkInvalid(c, 'tx', tx({assetType:'UNKNOWN'}));
  checkInvalid(c, 'savings', saving({status:'UNKNOWN'}));
  checkInvalid(c, 'savings', saving({termMonths:1.5}));
  checkInvalid(c, 'salary', {month:'2026-12',base:100,dependents:1.2});
  assert.doesNotThrow(() => c.validate_('tx', tx({fee:0})));
  assert.doesNotThrow(() => c.validate_('spend', {month:'2026-12',name:'Test',amount:0}));
});
test('configuration validation enforces finite rates and percentage ranges', () => {
  const c = backend();
  for (const key of ['savingsTaxRate','sellTaxRate','bhxhRate','bhytRate','bhtnRate']) {
    assert.throws(() => c.checkConfigValue_(key,'150'));
    assert.throws(() => c.checkConfigValue_(key,'Infinity'));
    assert.doesNotThrow(() => c.checkConfigValue_(key,'0'));
    assert.doesNotThrow(() => c.checkConfigValue_(key,'100'));
  }
  assert.throws(() => c.checkConfigValue_('defaultDependents','1.5'));
  assert.throws(() => c.checkBrackets_('Infinity:5,inf:35'));
  assert.doesNotThrow(() => c.checkBrackets_('10000000:5,inf:35'));
});
test('payment schedule validates dates, start boundary, duplicates and amounts', () => {
  const c = backend();
  for (const schedule of ['2026-02-31', '2026-11-30', '2026-12-31\n2026-12-31', '2026-12-31 -100']) {
    checkInvalid(c,'savings',saving({schedule}));
  }
  const entries = c.parseSchedule_('31/12/2026 1.000.000\n2027-01-31','2026-12-01');
  assert.equal(entries[0].amount,1000000);
  assert.equal(entries[1].amount,null);
});
test('future deposits accrue zero and remain scheduled, with existing principal treatment preserved', () => {
  const c = backend();
  for (const extra of [{}, {type:'TERM_END'}, {schedule:'2027-02-01\n2027-03-01'}]) {
    const result = c.calcSaving_(saving({startDate:'2027-01-01',...extra}),'2026-12-26');
    assert.equal(result.scheduled,true);
    assert.equal(result.accrued,0);
    assert.equal(result.received,0);
    assert.equal(result.valueNow,100000000);
  }
});
test('legacy invalid dates/schedules do not crash dashboard calculations', () => {
  const c = backend();
  assert.ok(c.calcSaving_(saving({startDate:'2026-02-31'}),'2026-12-26').warning);
  assert.ok(c.calcSaving_(saving({schedule:'2026-11-01'}),'2026-12-26').warning);
  assert.ok(c.calcSaving_(saving({termMonths:Infinity}),'2026-12-26').warning);
});
test('monthly deposit: due today is upcoming, accrued in full and not already received', () => {
  const c = backend(); c.readAll_ = () => [];
  for (const extra of [{}, {schedule:'2026-12-26 10000'}]) {
    const s = saving({principal:1000000,rate:12,startDate:'2026-11-26',termMonths:1,...extra});
    s.calc = c.calcSaving_(s,'2026-12-26');
    assert.equal(s.calc.received,0);
    assert.equal(s.calc.accrued,10000);
    assert.equal(s.calc.nextPayout,'2026-12-26');
    assert.equal(s.calc.matured,true);
    const cfg = {savingsTaxRate:0};
    assert.equal(c.nextSavingsPayout_([s],'2026-12-26',cfg).net,10000);
    const income = c.upcomingIncome_([s],[],'2026-12-26',cfg,30);
    assert.equal(income.events.length,1);
    assert.equal(income.events[0].interest,10000);
    const next = c.calcSaving_(s,'2026-12-27');
    assert.equal(next.received,10000);
    assert.equal(next.accrued,0);
    assert.equal(next.nextPayout,'');
  }
});
test('month-end clamping and existing weighted-average math remain intact', () => {
  const c = backend();
  assert.equal(c.calcSaving_(saving({startDate:'2024-01-31',termMonths:1,type:'TERM_END'}),'2024-02-29').maturityDate,'2024-02-29');
  const p = c.calcPortfolio_([tx({qty:10,price:100}),tx({date:'2026-12-02',qty:10,price:200}),tx({date:'2026-12-03',side:'SELL',qty:5,price:250})],[],{sellTaxRate:0,sellTaxTypes:''});
  assert.equal(p.positions[0].qty,15);
  assert.equal(p.positions[0].avgCost,150);
  assert.equal(p.totals.realized,500);
});
const expenses = [
  {name:'Rent',amount:10000000,from:'2026-01',to:'2026-06',status:'active'},
  {name:' rent ',amount:12000000,from:'2026-07',status:'active'},
  {name:'Rent',amount:13000000,from:'2027-01',status:'active'},
  {name:'Paused',amount:5000000,status:'paused'}
];
test('AI summary and scenario budget use the same effective month and category', () => {
  const c = backend();
  c.bootstrap_ = () => ({today:'2026-12-26',savings:[],portfolio:{positions:[],totals:{value:0}},
    dashboard:{totalAssets:20000000,demandBalance:20000000,salarySeries:[]},expenses,spends:[{month:'2026-12',name:'Unbudgeted',amount:123}]});
  const a = c.aiSummaryBuild_();
  assert.equal(a.chi_tieu.thang_nay.tong_ngan_sach,12000000);
  assert.equal(a.chi_tieu_hang_thang_uoc_tinh.tong,12000000);
  assert.equal(a.chi_tieu.thang_nay.theo_khoan.find(x=>x.khoan==='Unbudgeted').thuc_chi,123);
  assert.equal(c.simBudgetTotal_(expenses,'2026-06'),10000000);
  assert.equal(c.simBudgetTotal_(expenses,'2026-12'),12000000);
  assert.equal(c.simBudgetTotal_(expenses,'2027-01'),13000000);
  assert.equal(c.simBudgetTotal_([{name:'__proto__',amount:100,status:'active'}],'2026-12'),100);
});
function frontend(initial = []) {
  const inputs = [], nodes = new Map(), calls = [];
  const el = id => { if (!nodes.has(id)) nodes.set(id,{addEventListener(){},innerHTML:'',textContent:''}); return nodes.get(id); };
  const state = {expenses:[{name:'Rent',status:'active',amount:1000},{name:'Food',status:'active',amount:1000}],spends:initial,today:'2026-12-26'};
  const ctx = vm.createContext({document:{getElementById:el,addEventListener(){},querySelectorAll:()=>inputs},console});
  vm.runInContext(client.replace(/load\(\)\.then\(autoRefreshIfStale\);\s*$/, ''),ctx);
  ctx.S=state; ctx.activeTab='spend'; ctx.spMonth='2026-12'; ctx.spView='month';
  ctx.rDash=()=>{};ctx.rSav=()=>{};ctx.ok=()=>{};ctx.bad=()=>{};
  let id=1;
  ctx.call = async (action,payload) => {
    calls.push({action,payload});
    if(action==='updateSpend') return {record:payload.amount===null?null:{id:payload.expected?.id||'TC-'+id++,month:payload.month,name:payload.name,amount:payload.amount,note:payload.expected?.note||''}};
    return null;
  };
  function input(month,name,i,value) {
    const x={dataset:{spKey:ctx.spendKey(month,name),i:String(i)},value:String(value),disabled:false};
    inputs.push(x); return x;
  }
  return {ctx,inputs,calls,input,el};
}
test('spending entry may be saved, edited back and cleared without a page reload', async () => {
  const {ctx,calls,input} = frontend();
  const x=input('2026-12','Rent',0,500);
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(ctx.S.spends[0].amount,500);
  x.value='800'; await ctx.saveSpend('2026-12','Rent',x);
  x.value='500'; await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(ctx.S.spends[0].amount,500);
  x.value=''; await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(ctx.S.spends.length,0);
  assert.deepEqual(calls.map(x=>x.action),['updateSpend','updateSpend','updateSpend','updateSpend']);
});
test('unparseable numeric spending edits cannot clear a saved row', async () => {
  const original = {id:'TC-1',month:'2026-12',name:'Rent',amount:100,note:'keep'};
  const {ctx,calls,input} = frontend([original]);
  const x=input('2026-12','Rent',0,'');
  const messages=[]; ctx.bad=message=>messages.push(message);
  x.validity={badInput:true};
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(calls.length,0);
  assert.equal(ctx.S.spends[0],original);
  assert.equal(Number(x.value),100);
  assert.match(messages[0],/Số tiền không hợp lệ/);
  // Some browsers can sanitize the invalid text before change fires.
  x.value=''; x.validity.badInput=false; x._spBadInput=true;
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(calls.length,0);
  assert.equal(ctx.S.spends[0],original);
  assert.equal(x._spBadInput,false);
  x.value='0';
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(calls[0].payload.amount,0);
  assert.equal(ctx.S.spends[0].amount,0);
  x.value='';
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(calls[1].payload.amount,null);
  assert.equal(ctx.S.spends.length,0);
});
test('bad numeric input in a previously empty spending row shows validation feedback without saving', async () => {
  const {ctx,calls,input} = frontend();
  const x=input('2026-12','Rent',0,'');
  x.validity={badInput:true};
  let message=''; ctx.bad=m=>{message=m;};
  await ctx.saveSpend('2026-12','Rent',x);
  assert.equal(calls.length,0);
  assert.match(message,/Số tiền không hợp lệ/);
});
test('finishing a spending save preserves unfinished edits in other rows', async () => {
  const {ctx,input} = frontend();
  const a=input('2026-12','Rent',0,500), b=input('2026-12','Food',1,777);
  b.disabled=true;
  await ctx.saveSpend('2026-12','Rent',a);
  assert.equal(b.value,'777');
  assert.equal(b.disabled,true);
});
test('pending spend save keeps its original month and does not overwrite another month input', async () => {
  const {ctx,input,inputs} = frontend();
  const a=input('2026-12','Rent',0,500);
  let finish;
  ctx.call=(action,payload)=>new Promise(resolve=>{finish=()=>resolve({record:{id:'TC-1',month:payload.month,name:payload.name,amount:payload.amount,note:''}});});
  const pending=ctx.saveSpend('2026-12','Rent',a);
  ctx.spMonth='2027-01'; inputs.splice(0,inputs.length);
  const b=input('2027-01','Rent',0,888);
  finish(); await pending;
  assert.equal(ctx.S.spends[0].month,'2026-12');
  assert.equal(b.value,'888');
  assert.equal(b.disabled,false);
});
test('failed spending request restores the saved value and allows another attempt', async () => {
  const {ctx,input} = frontend([{id:'TC-1',month:'2026-12',name:'Rent',amount:100}]);
  const a=input('2026-12','Rent',0,500);
  let reported=false; ctx.bad=()=>{reported=true;}; ctx.call=()=>Promise.reject(new Error('test failure'));
  await ctx.saveSpend('2026-12','Rent',a);
  assert.equal(reported,true);
  assert.equal(Number(a.value),100);
  assert.equal(a.disabled,false);
  assert.equal(ctx.S.spends[0].amount,100);
});

test('stale spending conflict preserves attempted amount in notice and blocks resubmit until reload', async () => {
  const {ctx,input,el,calls}=frontend([{id:'TC-1',month:'2026-12',name:'Rent',amount:100,note:'seen'}]);
  const a=input('2026-12','Rent',0,500), b=input('2026-12','Food',1,777);
  ctx.call=async(action,payload)=>{calls.push({action,payload});return {conflict:true};};
  await ctx.saveSpend('2026-12','Rent',a);
  assert.equal(calls[0].payload.expected.note,'seen');
  assert.equal(calls[0].payload.expected.amount,100);
  assert.equal(ctx.S.spends[0].amount,100);
  assert.match(el('spConflicts').innerHTML,/500 ₫/);
  assert.equal(a.disabled,true);
  assert.equal(b.value,'777');
  await ctx.saveSpend('2026-12','Rent',a);
  assert.equal(calls.length,1);
});
