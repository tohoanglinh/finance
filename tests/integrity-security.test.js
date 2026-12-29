'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'Code.gs'),'utf8');
const ctx=()=>{const c=vm.createContext({});vm.runInContext(code,c);return c;};
function fixture(){
  const c=ctx(), schema=JSON.parse(vm.runInContext('JSON.stringify(SCHEMA)',c)), defaults=JSON.parse(vm.runInContext('JSON.stringify(DEFAULT_CONFIG)',c));
  const data={}, formulaRows={};
  for(const s of Object.values(schema)) data[s.sheet]=[s.cols.map(c=>c[1])];
  data.CauHinh=[['Khóa','Giá trị','Mô tả'],...defaults];
  const ss={getSpreadsheetTimeZone:()=> 'Asia/Ho_Chi_Minh',getSheetByName(name){
    const rows=data[name];if(!rows)return null;
    return {getLastRow:()=>rows.length,getMaxColumns:()=>30,getRange(start,col,n,width){
      assert.equal(start,1);assert.equal(col,1);
      const matrix=(input)=>Array.from({length:n},(_,i)=>Array.from({length:width},(_,j)=>input[i]?.[j]??''));
      return {getValues:()=>matrix(rows),getFormulas:()=>matrix(formulaRows[name]||[])};
    }};
  }};
  const add=(ent,r)=>{const s=schema[ent];data[s.sheet].push(s.cols.map(c=>r[c[0]]??''));};
  return {c,ss,data,formulaRows,add};
}
test('integrity checker returns a clean report for valid tables with unchanged data',()=>{
  const {c,ss,data,add}=fixture();
  add('salary',{id:'LG-001',month:'2026-12',base:100});
  add('expense',{id:'CT-001',name:'Private Name',amount:100,status:'active'});
  add('spend',{id:'TC-001',month:'2026-12',name:'Private Name',amount:0});
  const before=JSON.stringify(data);
  const r=c.inspectIntegrity_(ss);
  assert.equal(r.sheets,8);assert.equal(r.errors,0);assert.equal(r.warnings,0);
  assert.equal(r.complete,true);assert.equal(JSON.stringify(data),before);
});
test('checker reports locations for invalid rows, duplicate keys, duplicate months and sales without holdings',()=>{
  const {c,ss,data,formulaRows,add}=fixture();
  add('salary',{id:'LG-001',month:'2026-12',base:100});
  add('salary',{id:'lg-001',month:'2026-12',base:100});
  add('savings',{id:'',name:'Private Name',type:'DEMAND',principal:-9,status:'active',startDate:'2026-02-31'});
  add('spend',{id:'TC-001',month:'2026-12',name:'Secret Category',amount:100});
  add('spend',{id:'TC-002',month:'2026-12',name:' secret category ',amount:100});
  add('tx',{id:'DT-001',date:'2026-12-01',symbol:'PRIVATE_TICKER',side:'SELL',assetType:'STOCK',qty:2,price:123});
  data.GiaHienTai[0][0]='wrong header';formulaRows.Luong=[[],['=PRIVATE_FORMULA()']];
  data.CauHinh.push(['unknown_secret','PRIVATE_CONFIG','Private Description']);
  const r=c.inspectIntegrity_(ss), findings=Array.from(r.findings);
  for(const code of ['DUPLICATE_KEY','DUPLICATE_MONTH','MISSING_KEY','INVALID_RECORD','DUPLICATE_SPENDING','OVERSELL','HEADER_MISMATCH','FORMULA','UNKNOWN_CONFIG'])
    assert.ok(findings.some(f=>f.code===code),code);
  assert.ok(findings.some(f=>f.sheet==='Luong'&&f.row===3&&f.code==='DUPLICATE_MONTH'));
  assert.doesNotMatch(JSON.stringify(r),/Private Name|Secret Category|PRIVATE_TICKER|PRIVATE_FORMULA|PRIVATE_CONFIG|unknown_secret/i);
});
test('checker reports a missing sheet and caps displayed findings without claiming complete scan',()=>{
  const {c,ss,data,add}=fixture();
  delete data.GiaHienTai;
  for(let i=0;i<10005;i++)add('salary',{id:'LG-001',month:'2026-12',base:100});
  const r=c.inspectIntegrity_(ss);
  assert.equal(r.complete,false);assert.equal(r.findings.length,200);assert.ok(r.omitted>0);
  assert.equal(r.errors+r.warnings,r.findings.length+r.omitted);
});
test('integrity API bypasses setup and reads existing spreadsheet only',()=>{
  const {c,ss}=fixture();let released=0,opened=0;
  c.ensureSetup_=()=>{throw new Error('must not set up');};
  c.SpreadsheetApp={getActiveSpreadsheet:()=>null,openById:id=>{assert.equal(id,'existing');opened++;return ss;}};
  c.PropertiesService={getScriptProperties:()=>({getProperty:k=>{assert.equal(k,'SS_ID');return 'existing';}})};
  c.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>released++})};
  const r=c.api('integrityCheck',{});
  assert.equal(r.ok,true);assert.equal(opened,1);assert.equal(released,1);
});
test('formula-like text and malformed entities are rejected before any spreadsheet changes',()=>{
  const c=ctx();c.withLock_=()=>{throw new Error('must not acquire lock');};
  for(const record of [{name:'=1+1'},{name:'  =IMPORTXML("x","y")'},{name:['=1+1']}])
    assert.throws(()=>c.save_('savings',record),/công thức|Kiểu dữ liệu/);
  assert.throws(()=>c.save_('__proto__',{}),/Thực thể/);
  assert.throws(()=>c.remove_('constructor','x'),/Thực thể/);
  assert.throws(()=>c.saveConfig_({excludeSymbols:'=1+1'}),/công thức/);
  assert.throws(()=>c.saveConfig_({unknown:'text'}),/Tham số/);
  assert.doesNotThrow(()=>c.rejectRecordFormula_('savings',{name:'A = B',note:'-50',principal:0}));
});
test('batch write validates every record for formulas before capacity or formatting changes',()=>{
  const c=ctx();
  const sh=new Proxy({}, {get(){throw new Error('must not access spreadsheet');}});
  assert.throws(()=>c.writeRows_('salary',sh,[{row:2,record:{base:1}},{row:3,record:{note:'=1+1'}}]),/công thức/);
});
test('AI errors never return provider response details or network exceptions, redirects disabled',()=>{
  const c=ctx();const cfg={provider:'gemini',model:'demo',key:'SYNTHETIC_SECRET'};
  c.UrlFetchApp={fetch(url,opts){
    assert.equal(opts.followRedirects,false);assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
    return {getResponseCode:()=>403,getContentText:()=>JSON.stringify({error:{message:'SYNTHETIC_SECRET private-data'}})};
  }};
  assert.throws(()=>c.aiCall_(cfg,'system','question'),e=>/403/.test(e.message)&&!/SYNTHETIC_SECRET|private-data/.test(e.message));
  c.UrlFetchApp.fetch=()=>{throw new Error('SYNTHETIC_SECRET private-data');};
  assert.throws(()=>c.aiCall_(cfg,'system','question'),e=>!/SYNTHETIC_SECRET|private-data/.test(e.message));
  c.UrlFetchApp.fetch=()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({candidates:[{content:{parts:[{text:'result SYNTHETIC_SECRET'}]}}]})});
  assert.doesNotMatch(c.aiCall_(cfg,'system','question'),/SYNTHETIC_SECRET/);
});
test('unknown config values are not returned to the app, and invalid price formula sources are never run',()=>{
  const c=ctx();
  c.ss_=()=>({getSheetByName:()=>({getLastRow:()=>3,getRange:()=>({getValues:()=>[['unknown_secret','secret-value'],['bhxhRate','8']]})})});
  assert.doesNotMatch(JSON.stringify(c.getConfig_()),/unknown_secret|secret-value/);
  c.readAll_=()=>[{symbol:'DEMO',auto:'x"bad',fx:'USD'}];
  c.ss_=()=>{throw new Error('must not create scratch sheet');};
  const r=c.refreshPricesRun_();assert.equal(r.updated,0);assert.equal(r.results.length,1);assert.equal(r.results[0].ok,false);
});

test('integrity checker flags ambiguous saved payment schedules without disclosing or changing the row',()=>{
  const {c,ss,data,add}=fixture();
  add('savings',{id:'TK-001',name:'Synthetic private name',type:'TERM_MONTHLY',principal:10000000,rate:12,startDate:'2026-12-02',termMonths:2,status:'active',schedule:'1\t02/01/2027\t101.918\n02/02/2027 10.101.918'});
  const before=JSON.stringify(data);
  const r=c.inspectIntegrity_(ss);
  assert.ok(r.findings.some(f=>f.sheet==='TietKiem'&&f.row===2&&f.code==='INVALID_RECORD'));
  assert.doesNotMatch(JSON.stringify(r),/Synthetic private name|101\.918|TK-001/);
  assert.equal(JSON.stringify(data),before);
});
