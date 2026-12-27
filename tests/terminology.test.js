'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'Index.html'),'utf8');
const code=fs.readFileSync(path.join(root,'Code.gs'),'utf8');
const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
function frontend(){
  const document={getElementById:()=>({addEventListener(){}}),querySelectorAll:()=>[],addEventListener(){}};
  const ctx=vm.createContext({document,console});
  vm.runInContext(scripts.replace(/load\(\)\.then\(autoRefreshIfStale\);\s*$/,''),ctx);
  return ctx;
}
test('Vietnamese display labels retain existing enum values and form field names',()=>{
  const c=frontend();
  assert.deepEqual(Object.keys(c.TYPE_LABEL),['DEMAND','TERM_END','TERM_MONTHLY']);
  assert.match(c.TYPE_LABEL.TERM_MONTHLY,/hằng tháng/);
  assert.deepEqual(Object.keys(c.ASSET_LABEL),['STOCK','FUND','ETF','OTHER']);
  assert.deepEqual(Array.from(c.FORMS.expense.fields,f=>f.k),['name','amount','from','to','status','note']);
  assert.deepEqual(Object.keys(c.FORMS.expense.fields.find(f=>f.k==='status').o),['active','paused']);
  assert.match(c.FORMS.expense.fields.find(f=>f.k==='amount').l,/Ngân sách hằng tháng/);
});
test('storage names and actual-spending validation remain compatible',()=>{
  const c=vm.createContext({});
  vm.runInContext(code,c);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(Object.fromEntries(Object.entries(SCHEMA).map(([k,v])=>[k,v.sheet])))',c)),
    {savings:'TietKiem',tx:'GiaoDichDauTu',price:'GiaHienTai',salary:'Luong',expense:'ChiTieu',spend:'ThucChi',period:'GiaiDoan'});
  for(const name of ['Utility','Others','Điện, nước']){
    assert.doesNotThrow(()=>c.validate_('spend',{month:'2026-12',name,amount:0}));
    assert.throws(()=>c.validate_('spend',{month:'2026-12',name,amount:-1}),/chi thực tế/);
  }
});
test('descriptions distinguish estimated interest, portfolio results and AI disclosures',()=>{
  for(const label of ['Lãi ước tính đã nhận','Lãi/lỗ đã thực hiện','Lãi/lỗ chưa thực hiện','Thu nhập trước thuế, bảo hiểm','tên khoản chi','khấu trừ theo cấu hình']){
    assert.ok(html.includes(label),label);
  }
});
test('legacy VCBF fund displays VCBF-BCF but forms keep the original storage key',()=>{
  const c=frontend();
  c.S={tx:[{symbol:'VCBF',assetType:'FUND'}],prices:[{symbol:'VCBF'}]};
  assert.equal(c.displayAssetSymbol('VCBF','FUND'),'VCBF-BCF');
  assert.equal(c.displayAssetSymbol('VCBF','STOCK'),'VCBF');
  assert.equal(c.assetSymbolListLabel('VCBF'),'VCBF-BCF');
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','tx','FUND','VCBF',''),'VCBF');
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','tx','FUND','',''),'VCBF');
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','price',null,'VCBF',''),'VCBF');
  assert.equal(c.isSupportedFundNav({symbol:'VCBF',assetType:'FUND'}),true);
  c.S.tx.push({symbol:'VCBF-BCF',assetType:'FUND'});
  assert.match(c.assetSymbolListLabel('VCBF'),/mã lưu VCBF/);
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','tx','FUND','',''),'VCBF-BCF');
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','tx','FUND','VCBF',''),'VCBF');
  assert.equal(c.resolveAssetSymbolInput('VCBF-BCF','tx','FUND','VCBF','VCBF-BCF'),'VCBF-BCF');
});
