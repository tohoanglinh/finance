'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'Code.gs'),'utf8');
const html=fs.readFileSync(path.join(root,'Index.html'),'utf8');
const client=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
const maturity='2027-01-15', principal=10000000;
function render(today,record,view){
  const server=vm.createContext({});
  vm.runInContext(code,server);
  server.readAll_=entity=>entity==='savings'?[{...record}]:[];
  server.getConfig_=()=>vm.runInContext('Object.fromEntries(DEFAULT_CONFIG.map(d=>[d[0],d[1]]))',server);
  server.today_=()=>today;server.aiReady_=()=>false;
  const state=server.bootstrap_();
  const box={innerHTML:'',querySelectorAll:()=>[],addEventListener(){}};
  const browser=vm.createContext({document:{getElementById:()=>box,addEventListener(){},querySelectorAll:()=>[]},console});
  vm.runInContext(client.replace(/load\(\)\.then\(autoRefreshIfStale\);\s*$/,''),browser);
  browser.S=state;
  browser.LAD.view=view;
  browser.drawLadder();
  return {state,markup:box.innerHTML,format:browser.vnd};
}
for(const [label,extra,net] of [
  ['term-end',{type:'TERM_END'},114000],
  ['monthly',{type:'TERM_MONTHLY'},9500],
  ['custom',{type:'TERM_MONTHLY',schedule:'2027-01-15 25000'},23750]
]){
  test(`savings ladder counts ${label} maturity exactly once across the due date in both views`,()=>{
    const record={id:'SYNTHETIC',name:'Synthetic deposit',startDate:'2026-01-15',termMonths:12,principal,rate:1.2,status:'active',...extra};
    for(const today of ['2027-01-14',maturity,'2027-01-16']){
      const past=today>maturity;
      for(const view of ['month','day']){
        const {state,markup,format}=render(today,record,view);
        const expectedInterest=past&&label!=='term-end'?0:net;
        const expectedTotal=principal+expectedInterest;
        const context=`${label}, ${today}, ${view}`;
        assert.equal(state.savings[0].calc.maturityDate,maturity,context);
        assert.equal(state.savings[0].calc.matured,today>=maturity,context);
        assert.equal(state.dashboard.ladder.events.filter(e=>e.kind==='maturity').length,past?0:1,context);
        const totals=markup.match(/Tổng sẽ nhận trong khoảng này<\/div><div class="v">([^<]+)<\/div><div class="sub">Gốc ([^<]+)<\/div>/);
        assert.ok(totals,context);
        assert.equal(totals[1],format(expectedTotal),context);
        assert.equal(totals[2],format(principal),context);
        const body=markup.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1];
        assert.ok(body,context);
        assert.equal((body.match(/<tr>/g)||[]).length,1,context);
        assert.ok(body.includes('<b>'+format(expectedTotal)+'</b>'),context);
        assert.equal(body.includes('Đã đến hạn'),past,context);
      }
    }
  });
}
