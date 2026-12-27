'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.resolve(__dirname,'../Code.gs'),'utf8');
function ctx(){const c=vm.createContext({});vm.runInContext(code,c);return c;}
const normalize=x=>JSON.parse(JSON.stringify(x));
const dragon=(over={})=>'<script type="application/ld+json" data-dc-nav-schema="true">'+JSON.stringify({'@graph':[
  {'@type':'InvestmentFund',tickerSymbol:'DCDS',provider:{'@id':'https://dautu.dragoncapital.com.vn/#organization'},price:90000,priceCurrency:'VND',dateModified:'2026-12-24'},
  {'@type':'InvestmentFund',tickerSymbol:'DCDE',provider:{'@id':'https://dautu.dragoncapital.com.vn/#organization'},price:22095.85,priceCurrency:'VND',dateModified:'2026-12-24',...over}
]})+'</script>';
const cafe=(over={})=>{
  const url='https://apiweb.cafef.vn/cafefdata/api/v1/fund/';
  const entry=(name,data)=>({u:url+name,s:200,b:{success:true,data}});
  return '<script id="ng-state" type="application/json">'+JSON.stringify({
    a:entry('nav-intro',{price:34993.51,date:'2026-12-25T00:00:00',...(over.nav||{})}),
    b:entry('information',{symbol:'vcbf-bcf',price:{price:34993.51,date:'2026-12-27T11:21:00'},...(over.info||{})}),
    c:entry('price-chart',{unit:'VND',price:34993.51,...(over.chart||{})})
  })+'</script>';
};
test('fund quotes extract the exact ticker, decimal VND NAV and valuation date, not the page timestamp',()=>{
  const c=ctx();
  assert.deepEqual(normalize(c.parseDragonNav_(dragon(),'DCDE')),{price:22095.85,date:'2026-12-24'});
  assert.deepEqual(normalize(c.parseCafeFundNav_(cafe(),'VCBF-BCF')),{price:34993.51,date:'2026-12-25'});
  assert.throws(()=>c.parseDragonNav_(dragon({tickerSymbol:'OTHER'}),'DCDE'));
  assert.throws(()=>c.parseDragonNav_(dragon({priceCurrency:'USD'}),'DCDE'));
  assert.throws(()=>c.parseDragonNav_(dragon()+dragon(),'DCDE'));
  assert.throws(()=>c.parseCafeFundNav_(cafe({info:{symbol:'other'}}),'VCBF-BCF'));
  assert.throws(()=>c.parseCafeFundNav_(cafe({chart:{unit:'USD'}}),'VCBF-BCF'));
  assert.throws(()=>c.parseCafeFundNav_(cafe({nav:{price:123}}),'VCBF-BCF'));
  assert.throws(()=>c.parseCafeFundNav_(cafe({nav:{date:'not-a-date'}}),'VCBF-BCF'));
});
test('reject bad, ambiguous, future and stale NAV data; never call unknown URLs or reveal errors',()=>{
  const c=ctx(), today='2026-12-27';
  for(const quote of [{price:'100',date:'2026-12-25'},{price:0,date:'2026-12-25'},{price:Infinity,date:'2026-12-25'},
    {price:100,date:'2026-12-31'},{price:100,date:'2026-12-01'},{price:100,date:'2026-02-31'}]){
    assert.throws(()=>c.validateFundNavQuote_(quote,today));
  }
  c.UrlFetchApp={fetch(){throw new Error('must not call arbitrary URL');}};
  assert.throws(()=>c.fetchFundNav_('https://evil.test',today),/chưa được hỗ trợ/);
  c.UrlFetchApp.fetch=(url,opts)=>{
    assert.equal(url,'https://dautu.dragoncapital.com.vn/bang-gia-chung-chi-quy');
    assert.equal(opts.followRedirects,false);assert.equal(opts.method,'get');assert.ok(!opts.payload);
    throw new Error('private raw network failure');
  };
  assert.throws(()=>c.fetchFundNav_('DCDE',today),e=>/Dragon Capital/.test(e.message)&&!e.message.includes('private'));
  c.UrlFetchApp.fetch=()=>({getResponseCode:()=>403,getContentText:()=>{throw Error('must not read body');}});
  assert.throws(()=>c.fetchFundNav_('DCDE',today),/Dragon Capital/);
});
test('portfolio identifies NAV separately, preserves fractional price and published date',()=>{
  const c=ctx();
  const p=c.calcPortfolio_([{symbol:'DCDE',assetType:'FUND',date:'2026-01-01',side:'BUY',qty:3,price:20000}],
    [{symbol:'DCDE',price:22095.85,updated:'2026-12-24',auto:'NAV:DCDE'}],{});
  assert.equal(p.positions[0].price,22095.85);
  assert.equal(p.positions[0].priceSource,'nav');
  assert.equal(p.positions[0].navSource,'Dragon Capital');
  assert.equal(p.positions[0].priceUpdated,'2026-12-24');
  assert.equal(p.positions[0].value,3*22095.85);
  assert.doesNotThrow(()=>c.validate_('price',{symbol:'DCDE',price:22095.85,updated:'2026-12-24',auto:'NAV:DCDE'}));
  assert.throws(()=>c.validate_('price',{symbol:'VCBF-BCF',price:100,updated:'2026-12-24',auto:'NAV:DCDE'}));
});
test('legacy VCBF code retrieves the exact VCBF-BCF quote and uses a canonical provenance marker',()=>{
  const c=ctx();
  c.UrlFetchApp={fetch(url,opts){
    assert.equal(url,'https://cafef.vn/du-lieu/chung-chi-quy/vcbf-bcf.chn');
    assert.equal(opts.followRedirects,false);
    return {getResponseCode:()=>200,getContentText:()=>cafe()};
  }};
  assert.deepEqual(normalize(c.fetchFundNav_('VCBF','2026-12-27')),{price:34993.51,date:'2026-12-25'});
  assert.equal(c.fundNavMarker_('VCBF'),'NAV:VCBF-BCF');
  assert.equal(c.fundNavSource_('VCBF','NAV:VCBF-BCF').name,'CafeF');
  assert.doesNotThrow(()=>c.validate_('price',{symbol:'VCBF',price:34993.51,updated:'2026-12-25',auto:'NAV:VCBF-BCF'}));
  const t={symbol:'VCBF',assetType:'FUND',date:'2026-01-01',side:'BUY',qty:3,price:30000};
  const p=c.calcPortfolio_([t],[{symbol:'VCBF',price:34993.51,updated:'2026-12-25',auto:'NAV:VCBF-BCF'}],{});
  assert.equal(t.symbol,'VCBF');assert.equal(p.positions[0].symbol,'VCBF');
  assert.equal(p.positions[0].cost,90000);assert.equal(p.positions[0].price,34993.51);
});
