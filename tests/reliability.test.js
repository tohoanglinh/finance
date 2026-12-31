'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'Code.gs'),'utf8');
function fixture(){
  const trace=[], cache=new Map(), sheets={};
  let locked=false;
  const lock={tryLock(){assert.equal(locked,false,'no nested locks');locked=true;trace.push('lock');return true;},
    releaseLock(){assert.equal(locked,true);trace.push('release');locked=false;}};
  const scriptCache={get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>{trace.push('invalidate');cache.delete(k);}};
  const ss={getSheetByName:n=>sheets[n],getSpreadsheetTimeZone:()=>{trace.push('timezone');return 'Asia/Ho_Chi_Minh';}};
  const c=vm.createContext({SpreadsheetApp:{flush(){trace.push('flush');}},LockService:{getScriptLock:()=>lock},
    CacheService:{getScriptCache:()=>scriptCache},Utilities:{sleep(){},formatDate(){return '2026-12-26';}}});
  vm.runInContext(code,c); c.ss_=()=>ss;c.today_=()=> '2026-12-26';
  function sheet(name,data,capacity=1000){
    const stats={reads:0,writes:0,formats:0}, rows=data.map(r=>r.slice());
    const sh={rows,stats,deleteRow(n){assert.equal(locked,true,'deletes must be locked');stats.writes++;rows.splice(n-1,1);},getLastRow:()=>rows.length,getMaxRows:()=>capacity,insertRowsAfter(n,count){assert.equal(n,capacity);capacity+=count;},
      getRange(row,col,height=1,width=1){
        assert.ok(row>=1&&col>=1&&row+height-1<=capacity);
        const range={
          getValues(){stats.reads++;return Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>rows[row+i-1]?.[col+j-1]??''));},
          setValues(values){assert.equal(locked,true,'writes must be locked');stats.writes++;for(let i=0;i<height;i++){const r=rows[row+i-1]||(rows[row+i-1]=[]);for(let j=0;j<width;j++)r[col+j-1]=values[i][j];}return range;},
          setValue(v){return range.setValues([[v]]);},setNumberFormat(){stats.formats++;return range;}
        };return range;
      }};
    sheets[name]=sh;return sh;
  }
  const columns=ent=>vm.runInContext('SCHEMA.'+ent+'.cols.map(c=>c[0])',c);
  const row=(ent,rec)=>Array.from(columns(ent),k=>rec[k]??'');
  return {c,trace,cache,sheets,sheet,row,ss};
}
const normalize=x=>JSON.parse(JSON.stringify(x));
test('120-month salary range uses one read and one contiguous write, grows sheet and keeps IDs',()=>{
  const {c,sheet,row,trace}=fixture();
  const sh=sheet('Luong',[['header'],row('salary',{id:'LG-005',month:'2026-01',base:50})],2);
  const result=c.saveSalaryRange_({month:'2026-01',base:40000000,bonus:0},'2035-12');
  assert.deepEqual(normalize(result),{created:119,updated:1,total:120});
  assert.equal(sh.stats.reads,1);assert.equal(sh.stats.writes,1);
  assert.equal(sh.rows[1][0],'LG-005');assert.equal(sh.rows[120][0],'LG-124');
  assert.equal(sh.rows[120][1],'2035-12');
  assert.deepEqual(trace,['lock','flush','invalidate','release']);
});
test('salary batch preserves unrelated rows, extra columns, gaps and case-insensitive IDs',()=>{
  const {c,sheet,row}=fixture();
  const untouched=row('salary',{id:'lg-009',month:'2025-01',base:99}).concat(['custom']);
  const existing=row('salary',{id:'legacy',month:'2026-02',base:5}).concat(['extra']);
  const sh=sheet('Luong',[['header'],untouched,[],existing]);
  const result=c.saveSalaryRange_({month:'2026-01',base:100},'2026-03');
  assert.deepEqual(normalize(result),{created:2,updated:1,total:3});
  assert.deepEqual(sh.rows[1],untouched);assert.deepEqual(sh.rows[2],[]);
  assert.equal(sh.rows[3][0],'legacy');assert.equal(sh.rows[3][10],'extra');
  assert.equal(sh.rows[4][0],'LG-010');assert.equal(sh.rows[5][0],'LG-011');
  assert.equal(sh.stats.reads,1);assert.equal(sh.stats.writes,1); // three adjacent targeted rows
});
test('ambiguous salary IDs and invalid ranges do not write any data',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('Luong',[['header'],row('salary',{id:'LG-001',month:'2026-01'}),row('salary',{id:'LG-001',month:'2026-02'})]);
  assert.throws(()=>c.saveSalaryRange_({month:'2026-02',base:1},'2026-03'),/ID lương trùng/);
  assert.throws(()=>c.saveSalaryRange_({month:'2026-01',base:-1},'2026-02'));
  assert.equal(sh.stats.writes,0);
});
test('period batch checks every value before appending, writes new parameters together',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('GiaiDoan',[['header'],row('period',{id:'AD-007',from:'2026-01',key:'bhxhRate',value:'8'})]);
  c.getConfig_=()=>vm.runInContext('Object.fromEntries(DEFAULT_CONFIG.map(d=>[d[0],d[1]]))',c);
  assert.throws(()=>c.savePeriodBatch_({from:'2026-12',values:{bhxhRate:'9',bhytRate:'200'}}));
  assert.equal(sh.stats.writes,0);
  const result=c.savePeriodBatch_({from:'2026-12',to:'2027-06',values:{bhxhRate:'9',bhytRate:'2',bhtnRate:'1'}});
  assert.deepEqual(normalize(result),{created:2,keys:['bhxhRate','bhytRate']});
  assert.equal(sh.stats.writes,1);
  assert.deepEqual(sh.rows.slice(2).map(r=>[r[0],r[1],r[2],r[3],r[5]]),
    [['AD-008','2026-12','bhxhRate','9','2027-06'],['AD-009','2026-12','bhytRate','2','2027-06']]);
});
test('schema initialization reuses cache and flushes before unlocking; cache failures fall back',()=>{
  const {c,trace}=fixture(); let setups=0;c.setup_=()=>setups++;
  c.ensureSetup_(false);c.ensureSetup_(false);
  assert.equal(setups,1);assert.equal(trace.at(-1),'release');assert.ok(trace.includes('flush'));
  c.CacheService.getScriptCache=()=>{throw new Error('unavailable');};
  c.ensureSetup_(false);assert.equal(setups,2);
});
test('API never replays mutations on ambiguous failure; read-only recovery remains available',()=>{
  const {c}=fixture();let saves=0,boots=0,setups=0;c.ensureSetup_=()=>setups++;
  c.save_=()=>{saves++;throw new TypeError("Cannot read properties of null (reading 'getRange')");};
  c.bootstrap_=()=>{if(++boots===1)throw new TypeError("Cannot read properties of null (reading 'getLastRow')");return {};};
  assert.equal(c.api('save',{entity:'salary',record:{}}).ok,false);assert.equal(saves,1);
  assert.equal(c.api('bootstrap',{}).ok,true);assert.equal(boots,2);assert.equal(setups,4);
});
test('price refresh skips edits and deletions during formula evaluation, updates unchanged price',()=>{
  const {c,sheet,row,sheets}=fixture();
  const rec=symbol=>({symbol,price:100,updated:'2026-12-25',auto:'NASDAQ:'+symbol,fx:'USD',fxNow:24000});
  const sh=sheet('GiaHienTai',[['header'],row('price',rec('A')),row('price',rec('B')),row('price',rec('C'))]);
  const noOp={setNumberFormat(){return this;},setValues(){return this;},setFormulas(){return this;},
    setFontWeight(){return this;},setBackground(){return this;},getValues(){return [[2,25000],[3,25000],[4,25000]];}};
  sheets.GiaTuDong={isSheetHidden:()=>false,clear(){},getRange:()=>noOp};
  c.Utilities.sleep=()=>{sh.rows[1][1]=12345;sh.rows.splice(2,1);}; // A manually updated, B deleted, C reindexed
  const result=c.refreshPricesRun_();
  assert.equal(result.updated,1);assert.equal(result.results.filter(x=>!x.ok).length,2);
  assert.equal(sh.rows[1][1],12345);assert.equal(sh.rows[2][0],'C');assert.equal(sh.rows[2][1],100000);
  assert.equal(sh.stats.reads,2);assert.equal(sh.stats.writes,2);
});
test('AI summary caching is serialized with changes and invalidates before unlock',()=>{
  const {c,trace}=fixture();let builds=0;c.aiSummaryBuild_=()=>({ngay:'2026-12-26',version:++builds});
  assert.equal(c.aiSummary_().version,1);assert.equal(c.aiSummary_().version,1);
  c.withLock_(()=>{});assert.equal(c.aiSummary_().version,2);
  assert.deepEqual(trace.slice(0,4),['lock','release','lock','release']);
  assert.ok(trace.indexOf('invalidate')<trace.lastIndexOf('release'));
});
test('browser ignores an older bootstrap response that arrives after the newer one',async()=>{
  const src=fs.readFileSync(path.join(root,'src/frontend/core.js'),'utf8');
  const c=vm.createContext({});vm.runInContext(src,c);
  const requests=[];let renders=0;
  c.call=()=>new Promise(resolve=>requests.push(resolve));c.renderAll=()=>renders++;
  const old=c.load(), fresh=c.load();
  requests[1]({version:2});await fresh;
  requests[0]({version:1});await old;
  assert.equal(c.S.version,2);assert.equal(renders,1);
});
test('bootstrap reads period configuration once and reuses it for salary projections',()=>{
  const {c}=fixture();const reads={};
  c.getConfig_=()=>vm.runInContext('Object.fromEntries(DEFAULT_CONFIG.map(d=>[d[0],d[1]]))',c);
  c.readAll_=ent=>{reads[ent]=(reads[ent]||0)+1;return ent==='salary'?[{id:'LG-001',month:'2026-12',base:10000000}]:[];};
  c.aiReady_=()=>false;
  const b=c.bootstrap_();
  assert.equal(reads.period,1);assert.equal(b.salary.length,1);
  assert.ok(b.dashboard.incoming.events.some(x=>x.kind==='salary'&&x.estimated));
});
test('background refresh rechecks cooldown inside its lock',()=>{
  const {c}=fixture();let timestamp='',writes=0,released=0;
  c.PropertiesService={getScriptProperties:()=>({getProperty:()=>timestamp,setProperty(k,v){writes++;timestamp=v;}})};
  c.LockService.getUserLock=()=>({tryLock(){timestamp=String(Date.now());return true;},releaseLock(){released++;}});
  c.refreshPricesRun_=()=>{throw new Error('must not reach refresh');};
  assert.equal(c.refreshPrices_(null,true).skipped,true);
  assert.equal(writes,0);assert.equal(released,1);
});
test('timezone is resolved once per Apps Script execution',()=>{
  const {c,trace}=fixture();
  assert.equal(c.tz_(),'Asia/Ho_Chi_Minh');assert.equal(c.tz_(),'Asia/Ho_Chi_Minh');
  assert.equal(trace.filter(x=>x==='timezone').length,1);
});

test('NAV enablement updates existing price and creates missing price only on verified quotes; no-op on unchanged valuation',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('GiaHienTai',[['header'],row('price',{symbol:'DCDE',price:20000,updated:'2026-12-26'}).concat(['extra']),row('price',{symbol:'OTHER',price:123})]);
  let calls=[];
  c.fetchFundNav_=(symbol,today)=>{
    calls.push(symbol);assert.equal(today,'2026-12-26');
    return symbol==='DCDE'?{price:22095.85,date:'2026-12-24'}:{price:34993.51,date:'2026-12-25'};
  };
  const result=c.refreshPricesRun_(null,['DCDE','VCBF-BCF','OTHER']);
  assert.equal(result.updated,2);assert.deepEqual(calls,['DCDE','VCBF-BCF']);
  assert.deepEqual(sh.rows[1],['DCDE',22095.85,'2026-12-24','NAV:DCDE','','','extra']);
  assert.deepEqual(sh.rows[2],row('price',{symbol:'OTHER',price:123}));
  assert.deepEqual(sh.rows[3],['VCBF-BCF',34993.51,'2026-12-25','NAV:VCBF-BCF','','']);
  const writes=sh.stats.writes;calls=[];
  const again=c.refreshPricesRun_();
  assert.equal(again.updated,0);assert.equal(again.results.filter(x=>x.unchanged).length,2);
  assert.equal(sh.stats.writes,writes);
  assert.deepEqual(calls,['DCDE','VCBF-BCF']);
});
test('NAV source failure, stale value, in-flight edit and duplicate rows preserve saved prices',()=>{
  const {c,sheet,row}=fixture();
  const old=row('price',{symbol:'DCDE',price:22095.85,updated:'2026-12-24',auto:'NAV:DCDE'});
  const sh=sheet('GiaHienTai',[['header'],old]);
  c.fetchFundNav_=()=>{throw new Error('unavailable');};
  assert.equal(c.refreshPricesRun_(null,['DCDE','VCBF-BCF']).updated,0);
  assert.deepEqual(sh.rows[1],old);assert.equal(sh.rows.length,2);assert.equal(sh.stats.writes,0);
  c.fetchFundNav_=()=>({price:25000,date:'2026-12-23'});
  assert.equal(c.refreshPricesRun_().updated,0);assert.deepEqual(sh.rows[1],old);
  c.fetchFundNav_=()=>{sh.rows[1][1]=24000;return {price:23000,date:'2026-12-25'};};
  assert.equal(c.refreshPricesRun_().updated,0);assert.equal(sh.rows[1][1],24000);assert.equal(sh.stats.writes,0);
  sh.rows.push(old.slice());let called=false;c.fetchFundNav_=()=>{called=true;return {price:23000,date:'2026-12-25'};};
  assert.equal(c.refreshPricesRun_().updated,0);assert.equal(called,false);assert.equal(sh.stats.writes,0);
});
test('NAV remains independent if Google Finance fails; manual saves cannot masquerade as verified NAV',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('GiaHienTai',[['header'],row('price',{symbol:'DCDE',price:20000}),row('price',{symbol:'OTHER',price:123,auto:'NASDAQ:OTHER'})]);
  c.fetchFundNav_=()=>({price:22095.85,date:'2026-12-24'});
  // No temporary Google Finance sheet/API in fixture; NAV still succeeds.
  const r=c.refreshPricesRun_(null,['DCDE']);
  assert.equal(r.updated,1);assert.equal(r.results.filter(x=>!x.ok).length,1);assert.equal(sh.rows[1][1],22095.85);
  assert.throws(()=>c.save_('price',{symbol:'DCDE',price:30000,auto:'NAV:DCDE'}),/NAV đã xác nhận/);
});
test('refresh legacy VCBF in place; canonical and legacy price rows are not conflated',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('GiaHienTai',[['header'],row('price',{symbol:'VCBF',price:37932,updated:'2026-12-26'}).concat(['extra']),
    row('price',{symbol:'VCBF-BCF',price:35000})]);
  const calls=[];
  c.fetchFundNav_=(symbol)=>{calls.push(symbol);return {price:34993.51,date:'2026-12-25'};};
  assert.equal(c.refreshPricesRun_(null,['VCBF']).updated,1);
  assert.deepEqual(sh.rows[1],['VCBF',34993.51,'2026-12-25','NAV:VCBF-BCF','','','extra']);
  assert.deepEqual(sh.rows[2],row('price',{symbol:'VCBF-BCF',price:35000}));
  assert.deepEqual(calls,['VCBF']);
  assert.equal(c.refreshPricesRun_().updated,0);assert.equal(calls.at(-1),'VCBF');
});

const demandFixture = (overrides={}) => ({id:'TK-001',name:'Demo demand',type:'DEMAND',status:'active',principal:10000000,rate:0.5,startDate:'2026-12-31',note:'Old note',...overrides});
const quickPayload = (overrides={}) => ({id:'TK-001',expectedName:'Demo demand',expectedBalance:10000000,expectedDate:'2026-12-31',balance:12000000,...overrides});
test('quick balance uses server date and only changes balance and date, including after midnight',()=>{
  const {c,sheet,row,trace}=fixture();
  const before=row('savings',demandFixture({note:'New note',rate:0.75})).concat(['extra']);
  const sh=sheet('TietKiem',[['header'],before]);
  c.ensureSetup_=()=>{};c.today_=()=> '2027-01-01';
  const result=c.api('updateDemandBalance',quickPayload({startDate:'2026-12-31',note:'Old note',rate:0.5}));
  assert.equal(result.ok,true);
  const expected=before.slice();expected[3]=12000000;expected[5]='2027-01-01';
  assert.deepEqual(sh.rows[1],expected);
  assert.equal(sh.stats.writes,2);
  assert.ok(trace.includes('lock'));assert.ok(trace.includes('release'));
  // A stale withdrawal must not overwrite the first deposit.
  assert.equal(c.api('updateDemandBalance',quickPayload({balance:9000000})).ok,false);
  assert.deepEqual(sh.rows[1],expected);
  assert.equal(sh.stats.writes,2);
  // A refreshed form explicitly submits the revised balance.
  assert.equal(c.api('updateDemandBalance',quickPayload({expectedBalance:12000000,expectedDate:'2027-01-01',balance:11000000})).ok,true);
  assert.equal(sh.rows[1][3],11000000);
});
test('quick balance rejects deleted, duplicate, changed identity, stale date, closed or converted records',()=>{
  for(const records of [[],[demandFixture(),demandFixture({id:'tk-001'})],[demandFixture({name:'Replacement'})],
    [demandFixture({startDate:'2027-01-01'})],[demandFixture({status:'closed'})],[demandFixture({type:'TERM_END'})]]){
    const {c,sheet,row}=fixture();
    const sh=sheet('TietKiem',[['header'],...records.map(r=>row('savings',r))]);
    c.ensureSetup_=()=>{};
    const old=normalize(sh.rows);
    assert.equal(c.api('updateDemandBalance',quickPayload()).ok,false);
    assert.equal(sh.stats.writes,0);
    assert.deepEqual(sh.rows,old);
  }
});
test('quick balance validates input; zero and explicit historical generic edits remain supported',()=>{
  const {c,sheet,row}=fixture();
  const sh=sheet('TietKiem',[['header'],row('savings',demandFixture())]);
  c.ensureSetup_=()=>{};
  for(const balance of [-1,Infinity,NaN,null,'',false,{},'12000000']){
    assert.equal(c.api('updateDemandBalance',quickPayload({balance})).ok,false);
    assert.equal(sh.stats.writes,0);
  }
  assert.equal(c.api('updateDemandBalance',quickPayload({expectedBalance:null})).ok,false);
  assert.equal(c.api('updateDemandBalance',quickPayload({balance:0})).ok,true);
  assert.equal(sh.rows[1][3],0);
  assert.equal(c.api('save',{entity:'savings',record:demandFixture({startDate:'2026-11-30'})}).ok,true);
  assert.equal(sh.rows[1][5],'2026-11-30');
});

test('background reload waits for spending focus and pending saves, then fetches a fresh snapshot',async()=>{
  const core=fs.readFileSync(path.join(root,'src/frontend/core.js'),'utf8');
  const spend=fs.readFileSync(path.join(root,'src/frontend/spending.js'),'utf8');
  const timers=[],requests=[];
  const c=vm.createContext({document:{activeElement:{matches:()=>true}},setTimeout:fn=>timers.push(fn)});
  vm.runInContext(core,c);vm.runInContext(spend,c);
  let renders=0;c.renderAll=()=>renders++;
  c.call=()=>new Promise(resolve=>requests.push(resolve));
  c.load(true);
  assert.equal(requests.length,0);
  assert.equal(timers.length,1);
  c.document.activeElement=null;
  c.spPending.test=true;
  timers.shift()();
  assert.equal(requests.length,0);
  assert.equal(timers.length,1);
  delete c.spPending.test;
  timers.shift()();
  assert.equal(requests.length,1);
  requests[0]({version:1});
  await Promise.resolve();
  assert.equal(c.S.version,1);
  assert.equal(renders,1);
});
test('background bootstrap cannot replace a focused draft or a newer completed spending save',async()=>{
  const core=fs.readFileSync(path.join(root,'src/frontend/core.js'),'utf8');
  const spend=fs.readFileSync(path.join(root,'src/frontend/spending.js'),'utf8');
  const timers=[],requests=[];
  const c=vm.createContext({document:{activeElement:null},setTimeout:fn=>timers.push(fn)});
  vm.runInContext(core,c);vm.runInContext(spend,c);
  let renders=0;c.renderAll=()=>renders++;
  c.call=()=>new Promise(resolve=>requests.push(resolve));
  c.S={version:0};
  const first=c.load(true);
  c.document.activeElement={matches:()=>true};
  requests.shift()({version:1});
  await first;
  assert.equal(c.S.version,0);assert.equal(renders,0);
  c.document.activeElement=null;
  timers.shift()();
  assert.equal(requests.length,1);
  // A write started and finished while bootstrap was in flight.
  c.spendWriteSeq++;
  c.S={version:2};
  requests.shift()({version:1});
  await Promise.resolve();
  assert.equal(c.S.version,2);assert.equal(renders,0);
  timers.shift()();
  requests.shift()({version:3});
  await Promise.resolve();
  assert.equal(c.S.version,3);assert.equal(renders,1);
});

function spendFixture(records){
  const f=fixture();
  const sh=f.sheet('ThucChi',[['header'],...records.map(r=>f.row('spend',r))]);
  f.c.ensureSetup_=()=>{};
  const update=(expected,amount,month=expected?.month||'2026-12',name=expected?.name||'Rent')=>
    normalize(f.c.api('updateSpend',{month,name,expected,amount}));
  return {...f,sh,update};
}
const rent={id:'TC-001',month:'2026-12',name:'Rent',amount:100,note:'original'};
test('spending accepts first entry, zero, new edits and clear; preserves note and extra column',()=>{
  const {sh,update}=spendFixture([rent]);
  sh.rows[1].push('extra');
  const res=update(rent,0);
  assert.equal(res.ok,true);assert.equal(res.data.record.amount,0);
  assert.deepEqual(sh.rows[1],['TC-001','2026-12','Rent',0,'original','extra']);
  assert.equal(update(res.data.record,700).data.record.amount,700);
  assert.equal(update({...rent,amount:700},null).data.record,null);
  assert.equal(sh.rows.length,1);
  const fresh=update(null,5,'2027-01','Food');
  assert.deepEqual(fresh.data.record,{id:'TC-001',month:'2027-01',name:'Food',amount:5,note:''});
});
test('stale save and clear cannot overwrite newer spending values or notes, or recreate a cleared row',()=>{
  for(const records of [[{...rent,amount:200}],[{...rent,note:'newer'}],[]]){
    const {sh,update}=spendFixture(records);const before=normalize(sh.rows);
    for(const amount of [300,null]) assert.deepEqual(update(rent,amount),{ok:true,data:{conflict:true}});
    assert.deepEqual(sh.rows,before);assert.equal(sh.stats.writes,0);
  }
});
test('reused highest spending ID cannot overwrite or clear an unrelated month/category',()=>{
  const {sh,update}=spendFixture([rent]);
  assert.equal(update(rent,null).ok,true);
  assert.equal(update(null,401,'2027-01','Food').data.record.id,rent.id);
  const before=normalize(sh.rows);
  assert.equal(update(rent,900).data.conflict,true);
  assert.equal(update(rent,null).data.conflict,true);
  assert.deepEqual(sh.rows,before);
});
test('expected blank conflicts with concurrent first entry but other categories can be edited',()=>{
  const {sh,update}=spendFixture([]);
  assert.equal(update(null,100).data.record.amount,100);
  assert.equal(update(null,800,'2026-12',' rent ').data.conflict,true);
  assert.equal(update(null,200,'2026-12','Food').data.record.amount,200);
  assert.equal(sh.rows.length,3);
});
test('duplicate spending keys or IDs, invalid payload and legacy unguarded actions cannot write',()=>{
  for(const duplicate of [{...rent,id:'TC-002',name:' rent '},{...rent,month:'2027-01',name:'Food'}]){
    const {sh,c,update}=spendFixture([rent,duplicate]);
    assert.equal(update(rent,400).data.conflict,true);
    assert.equal(update(rent,null).data.conflict,true);
    assert.equal(update(undefined,1).ok,false);
    assert.equal(update(rent,-1).ok,false);
    assert.equal(c.api('save',{entity:'spend',record:{...rent,amount:800}}).ok,false);
    assert.equal(c.api('remove',{entity:'spend',key:rent.id}).ok,false);
    assert.equal(sh.stats.writes,0);
  }
});
