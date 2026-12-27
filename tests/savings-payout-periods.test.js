'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'Code.gs'),'utf8');
const today='2026-12-27';
const periods=[{key:'savingsTaxRate',from:'2027-01',to:'2027-01',value:'0'}];
function fixture(periodRows=periods){
  const c=vm.createContext({});
  vm.runInContext(code,c);
  const data={savings:[
    {name:'January maturity',type:'TERM_END',principal:10000000,rate:1,startDate:'2026-01-15',termMonths:12,status:'active'},
    {name:'February maturity',type:'TERM_END',principal:10000000,rate:1,startDate:'2026-02-15',termMonths:12,status:'active'},
    {name:'Monthly interest',type:'TERM_MONTHLY',principal:12000000,rate:12,startDate:'2026-12-10',termMonths:2,status:'active'},
    {name:'Overdue maturity',type:'TERM_END',principal:10000000,rate:1,startDate:'2025-12-15',termMonths:12,status:'active'}
  ],period:periodRows};
  c.readAll_=ent=>JSON.parse(JSON.stringify(data[ent]||[]));
  c.getConfig_=()=>vm.runInContext('Object.fromEntries(DEFAULT_CONFIG.map(d=>[d[0],d[1]]))',c);
  c.today_=()=>today;c.aiReady_=()=>false;
  return {c,b:c.bootstrap_()};
}
function event(list,name,date){return list.find(e=>e.name===name&&e.date===date);}
test('payout estimates apply dated rates, revert outside the period, and keep principal unchanged without salary rows',()=>{
  const {b}=fixture();
  const {incoming,ladder,nextSavingsPayout}=b.dashboard;
  for(const list of [incoming.events,ladder.events]){
    const jan=event(list,'January maturity','2027-01-15');
    const feb=event(list,'February maturity','2027-02-15');
    assert.equal(jan.interest,100000);assert.equal(jan.taxRate,0);assert.equal(jan.principal,10000000);
    assert.equal(feb.interest,95000);assert.equal(feb.taxRate,5);
    assert.equal(event(list,'Monthly interest','2027-01-10').interest,120000);
    assert.equal(event(list,'Monthly interest','2027-02-10').interest,114000);
  }
  assert.equal(nextSavingsPayout.net,120000);
  assert.equal(nextSavingsPayout.taxRate,0);
  assert.equal(nextSavingsPayout.following[0].net,100000);
  assert.equal(ladder.overdueRates['2026-12-15'],5);
  assert.equal(incoming.totals.interest,429000);
});
test('no overrides preserve existing payout values and rate',()=>{
  const {b}=fixture([]);
  assert.equal(event(b.dashboard.incoming.events,'January maturity','2027-01-15').interest,95000);
  assert.equal(b.dashboard.nextSavingsPayout.taxRate,5);
});
test('cash-flow simulation uses the configured rate for existing and hypothetical deposits at payout month',()=>{
  const {c,b}=fixture();
  const scenario=c.simSanitize_({months:2,newTermDeposits:[{offset:0,amount:12000000,ratePct:12,termMonths:1}]});
  const result=c.simulate_(b,scenario);
  assert.equal(result.base[1],10220000);
  assert.equal(result.scn[1]-result.base[1],120000);
  assert.equal(result.base[2]-result.base[1],22209000);
});
test('rate labels distinguish zero, a base rate, and a mixed displayed range',()=>{
  const c=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root,'src/frontend/core.js'),'utf8'),c);
  assert.equal(c.payoutTaxLabel([0,0],5),'0%');
  assert.equal(c.payoutTaxLabel([5,5],5),'5%');
  assert.equal(c.payoutTaxLabel([0,5],5),'theo tháng nhận');
  assert.equal(c.payoutTaxLabel([],5),'5%');
});
