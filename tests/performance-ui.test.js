'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const src=name=>fs.readFileSync(path.join(root,'src/frontend',name+'.js'),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));

test('only active tab renders on startup and refresh; other tabs render once per snapshot',()=>{
  const renders=[], nodes={};
  const c=vm.createContext({
    S:{today:'2027-01-01'}, LOAD_ERROR:'', $:id=>nodes[id]||(nodes[id]={}),
    setSnapshotStatus(){}, enhanceScrollRegions(){},
    ...Object.fromEntries(['Dash','Sav','Inv','Spend','Sal','Ai','Cfg'].map(k=>['r'+k,()=>renders.push(k)]))
  });
  vm.runInContext(src('render'),c);
  c.renderAll();
  assert.deepEqual(renders,['Dash']);
  c.renderTab('inv'); c.renderTab('dash'); c.renderTab('inv');
  assert.deepEqual(renders,['Dash','Inv']);
  c.renderAll(); // new snapshot while Investments is active
  assert.deepEqual(renders,['Dash','Inv','Inv']);
  c.renderTab('dash');
  assert.deepEqual(renders,['Dash','Inv','Inv','Dash']);
  c.renderTab('spend');
  c.invalidateTabs(['dash','sav']); // spending changed
  assert.deepEqual(renders,['Dash','Inv','Inv','Dash','Spend']);
  c.renderTab('dash'); c.renderTab('sav');
  assert.deepEqual(renders,['Dash','Inv','Inv','Dash','Spend','Dash','Sav']);
});
test('loading and retry feedback survives navigation before bootstrap and escapes errors',()=>{
  const nodes={}; let integrity=0;
  const c=vm.createContext({S:null,LOAD_ERROR:'', $:id=>nodes[id]||(nodes[id]={}),
    esc:s=>s.replace(/</g,'&lt;'),drawIntegrityPanel(){integrity++;}});
  vm.runInContext(src('render'),c);
  c.renderTab('inv'); assert.match(nodes['t-inv'].innerHTML,/Đang tải dữ liệu/);
  c.LOAD_ERROR='<error>';
  c.renderTab('sal'); assert.match(nodes['t-sal'].innerHTML,/&lt;error>/);
  assert.match(nodes['t-sal'].innerHTML,/Tải lại/);
  c.renderTab('cfg'); assert.match(nodes['t-cfg'].innerHTML,/integrityPanel/);
  assert.equal(integrity,1);
});
test('cached Vietnamese numeric formatting preserves existing currency, precision and rounding',()=>{
  const c=vm.createContext({}); vm.runInContext(src('core'),c);
  for(const x of [0,1,-1,-0,4.465,-4.465,1234567.89,NaN,null,'1234.56',Infinity]){
    assert.equal(c.vnd(x),Math.round(Number(x)||0).toLocaleString('vi-VN')+' ₫');
    for(const d of [undefined,0,1,2,4]) assert.equal(c.num(x,d),(Number(x)||0).toLocaleString('vi-VN',{maximumFractionDigits:d??2}));
  }
});
test('spending index visits history once per array and preserves category, month, duplicate and zero semantics',()=>{
  let nameReads=0;
  const expenses=[{name:'Rent',amount:100,status:'active'},{name:'Food',amount:50,status:'active'}];
  const spends=Array.from({length:1200},(_,i)=>({month:'2025-'+String(i%12+1).padStart(2,'0'),get name(){nameReads++;return 'Misc '+i;},amount:1}));
  spends.push({id:'1',month:'2026-12',name:' rent ',amount:0},{id:'2',month:'2026-12',name:'Rent',amount:500},
    {id:'3',month:'2026-12',name:'Others',amount:8});
  const c=vm.createContext({S:{expenses,spends}}); vm.runInContext(src('spending'),c);
  const first=c.monthTotals('2026-12');
  assert.equal(first.budget,150);assert.equal(first.actual,8);
  assert.deepEqual(plain(first.rows.map(r=>[r.name,r.actual])),[['Rent',0],['Food',null],['Others',8]]);
  assert.equal(nameReads,1200);
  for(let i=0;i<12;i++) c.monthTotals('2026-'+String(i+1).padStart(2,'0'));
  assert.equal(nameReads,1200,'unrelated history rescanned');
  c.S.spends=[{id:'1',month:'2026-12',name:'Rent',amount:25}];
  assert.equal(c.monthTotals('2026-12').actual,25);
  assert.equal(c.spendRec('2026-12','Rent').amount,25);
});
test('investment history filters by date and symbol, preserves order, bounds DOM rows and clamps stale pages',()=>{
  const tx=Array.from({length:62},(_,i)=>({id:'DT-'+i,date:i<40?'2026-12-20':'2026-11-10',symbol:i===61?'VCBF':'DEMO',assetType:i===61?'FUND':'STOCK'}));
  const c=vm.createContext({S:{tx},displayAssetSymbol:s=>s==='VCBF'?'VCBF-BCF':s});
  vm.runInContext(src('investments'),c);
  let p=c.txHistoryPage();
  assert.equal(p.pages,3);assert.equal(p.pageRows.length,25);assert.equal(p.pageRows[0].id,'DT-0');
  c.TXV.page=3;p=c.txHistoryPage();assert.equal(p.pageRows.length,12);assert.equal(p.pageRows[11].id,'DT-61');
  c.TXV.q='vcbf-bcf';p=c.txHistoryPage();assert.equal(p.pages,1);assert.equal(c.TXV.page,1);assert.equal(p.pageRows[0].id,'DT-61');
  c.TXV.q='2026-12';p=c.txHistoryPage();assert.equal(p.list.length,40);
  c.TXV.q='not found';p=c.txHistoryPage();assert.equal(p.pageRows.length,0);
});
