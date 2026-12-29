'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8');
function backend(){const c=vm.createContext({});vm.runInContext(code,c);c.readAll_=()=>[];return c;}
const record={id:'TK-001',name:'Synthetic deposit',type:'TERM_MONTHLY',principal:10000000,rate:12,startDate:'2026-12-02',termMonths:2,status:'active'};
const last='02/02/2027 10.101.918';
test('schedule validation rejects extra columns, multiple dates, decimals, mixed separators and unsafe amounts',()=>{
  const c=backend();
  for(const line of ['1\t02/01/2027\t101.918','02/01/2027 101,918.00','02/01/2027 101.918,00','02/01/2027 101.918 200','02/01/2027 2027-01-03 101918','02/01/2027 1.101,918','02/01/2027 101.91','02/01/2027 101918 USD','02/01/2027 9007199254740992','02/01/2027 -101918']){
    assert.throws(()=>c.validate_('savings',{...record,schedule:line+'\n'+last}),/dòng 1/,line);
  }
  assert.throws(()=>c.validate_('savings',{...record,schedule:'02/01/2027 101918\n02/02/2027 10.101.918,00'}),/dòng 2/);
});
test('unambiguous supported schedule inputs preserve exact amounts and date-only entries',()=>{
  const c=backend();
  const good=['02/01/2027 101918','2027-01-02\t101.918','02/01/2027 101,918','02/01/2027 101.918 đ','02/01/2027 101918 ₫','02/01/2027 101918 VND','02/01/2027 101918 VNĐ'];
  for(const line of good){
    const schedule=line+'\n'+last;
    assert.doesNotThrow(()=>c.validate_('savings',{...record,schedule}));
    const rows=c.parseSchedule_(schedule,record.startDate);
    assert.equal(rows[0].amount,101918);
    assert.equal(rows[1].amount,10101918);
    const s={...record,schedule};s.calc=c.calcSaving_(s,'2026-12-29');
    assert.equal(s.calc.schedule[0].interest,101918);
    assert.equal(s.calc.schedule[1].interest,101918);
    const events=c.upcomingIncome_([s],[],'2026-12-29',{savingsTaxRate:5},60,[{key:'savingsTaxRate',from:'2027-02',to:'2027-02',value:'0'}]).events;
    assert.equal(events[0].interest,96822);assert.equal(events[0].principal,0);
    assert.equal(events[1].interest,101918);assert.equal(events[1].principal,10000000);
  }
  assert.equal(c.parseSchedule_('02/01/2027 0\n02/02/2027',record.startDate)[0].amount,0);
  assert.equal(c.parseSchedule_('02/01/2027 0\n02/02/2027',record.startDate)[1].amount,null);
});
test('ambiguous legacy rows keep their existing numeric forecast and gain a review warning without mutation',()=>{
  const c=backend();
  for(const [line,amount] of [['1\t02/01/2027\t101.918',1101918],['02/01/2027 101,918.00',10191800]]){
    const s={...record,schedule:line+'\n'+last};
    const snapshot=JSON.stringify(s);
    const calc=c.calcSaving_(s,'2026-12-29');
    assert.equal(calc.schedule[0].interest,amount);
    assert.equal(calc.schedule[1].interest,101918);
    assert.match(calc.warning,/định dạng lịch thanh toán/);
    assert.match(calc.warning,/không khớp công thức/);
    assert.equal(JSON.stringify(s),snapshot);
    assert.throws(()=>c.validate_('savings',s),/dòng 1/);
  }
});
