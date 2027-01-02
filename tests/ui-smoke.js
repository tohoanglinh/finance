'use strict';
// Optional Chromium smoke test, using only synthetic data and an in-memory
// google.script.run stub. Run with Playwright installed locally:
// node tests/ui-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chromium, webkit, devices } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'Code.gs'), 'utf8'), ctx);
const data = {
  savings: [
    {id:'TK-001',type:'DEMAND',name:'Tài khoản thanh toán thử nghiệm',principal:180000000,rate:0.5,startDate:'2026-12-01',status:'active'},
    {id:'TK-004',type:'DEMAND',name:'Tài khoản B thử nghiệm',principal:2000000,rate:0,startDate:'2026-12-01',status:'active'},
    {id:'TK-005',type:'DEMAND',name:'Tài khoản C thử nghiệm',principal:3000000,rate:0,startDate:'2026-12-01',status:'active'},
    {id:'TK-002',type:'TERM_END',name:'Sổ tiết kiệm dài hạn thử nghiệm',principal:300000000,rate:6.2,startDate:'2026-01-31',termMonths:12,status:'active'},
    {id:'TK-003',type:'TERM_MONTHLY',name:'Sổ trả lãi hàng tháng',principal:160000000,rate:5.8,startDate:'2026-06-01',termMonths:18,status:'active'}
  ],
  tx:[{id:'DT-001',date:'2026-02-02',symbol:'DEMO',assetType:'STOCK',side:'BUY',qty:1000,price:100000,fee:20000,currency:'VND'},
    {id:'DT-002',date:'2026-02-02',symbol:'DCDE',assetType:'FUND',side:'BUY',qty:10,price:20000},
    {id:'DT-003',date:'2026-02-02',symbol:'VCBF',assetType:'FUND',side:'BUY',qty:20,price:30000}],
  price:[{symbol:'DEMO',price:125000,updated:'2026-12-26'},
    {symbol:'DCDE',price:22095.85,updated:'2026-12-24',auto:'NAV:DCDE'},
    {symbol:'VCBF',price:34993.51,updated:'2026-12-25',auto:'NAV:VCBF-BCF'}],
  salary:Array.from({length:12},(_,i)=>({id:'LG-'+i,month:'2026-'+String(i+1).padStart(2,'0'),base:i<6?40000000:44000000,bonus:i===11?5000000:0,dependents:1})),
  period:[{id:'AD-001',from:'2026-07',key:'capSocial',value:'50600000'},{id:'AD-002',from:'2026-01',to:'2026-06',key:'capSocial',value:'46800000',note:'Giai đoạn thử nghiệm'},{id:'AD-003',from:'2027-01',to:'2027-01',key:'savingsTaxRate',value:'0'}],
  expense:[{id:'CT-001',name:'Nhà ở',amount:12000000,status:'active',from:'2026-01'},{id:'CT-002',name:'Utility',amount:8000000,status:'active',from:'2026-01'},{id:'CT-003',name:'Others',amount:1000000,status:'active',from:'2026-01'}],
  spend:[{id:'TC-001',month:'2026-12',name:'Nhà ở',amount:11000000}]
};
ctx.readAll_ = entity => JSON.parse(JSON.stringify(data[entity] || []));
ctx.getConfig_ = () => vm.runInContext('Object.fromEntries(DEFAULT_CONFIG.map(d=>[d[0],d[1]]))',ctx);
ctx.today_=()=> '2026-12-26';
ctx.aiReady_=()=>true;
const fixture = ctx.bootstrap_();
data.tx.push(...Array.from({length:60},(_,i)=>({id:'DT-LARGE-'+i,date:'2026-11-'+String(i%28+1).padStart(2,'0'),symbol:'DEMO',assetType:'STOCK',side:'BUY',qty:1,price:100000})));
const largeFixture = ctx.bootstrap_();
const mock = `<script>
window.__calls = [];
const demo = location.search==='?large-history'?${JSON.stringify(largeFixture)}:${JSON.stringify(fixture)};
window.google = {script:{run:{
  withSuccessHandler(fn){const chain={success:fn,withFailureHandler(fail){this.failure=fail;return this},api(action,p){
    window.__calls.push({action,p});
    if(action==='bootstrap'){
      const finish=()=>this.success({ok:true,data:JSON.parse(JSON.stringify(demo))});
      if(location.search==='?slow-bootstrap' && !window.__finishBootstrap)
        window.__finishBootstrap=ok=>ok?finish():this.success({ok:false,error:'Synthetic startup failure'});
      else finish();
    }
    else if(action==='refreshPrices'){
      if(location.search==='?delayed-refresh' && p.background){
        window.__finishAutoRefresh=()=>{
          demo.prices[1].updated=demo.today;
          this.success({ok:true,data:{updated:1,results:[{symbol:'DCDE',ok:true}]}});
        };
      }else this.success({ok:true,data:{updated:0,results:[{symbol:'DCDE',ok:true,unchanged:true}]}});
    }
    else if(action==='integrityCheck') this.success({ok:true,data:{checkedAt:'2026-12-26T00:00:00Z',sheets:8,rows:20,errors:1,warnings:1,complete:true,omitted:0,findings:[{sheet:'Luong',row:3,level:'error',code:'DUPLICATE_MONTH',message:'Tháng lương trùng.'},{sheet:'TietKiem',row:2,level:'warning',code:'FORMULA',message:'Có công thức.'}]}});
    else if(action==='updateDemandBalance'){
      if(window.__balanceConflict) return this.success({ok:false,error:'Tài khoản hoặc số dư đã thay đổi. Hãy tải lại trang.'});
      const row=demo.savings.find(x=>x.id===p.id);
      row.principal=p.balance;row.startDate='2027-01-01';
      this.success({ok:true,data:{principal:row.principal,startDate:row.startDate}});
    }
    else if(action==='updateSpend'){
      if(window.__spendConflict) return this.success({ok:true,data:{conflict:true}});
      const record=p.amount===null?null:{id:p.expected?.id||'TC-NEW',month:p.month,name:p.name,amount:p.amount,note:p.expected?.note||''};
      const finish=()=>{
        demo.spends=demo.spends.filter(x=>x.month!==p.month||x.name.toLowerCase()!==p.name.toLowerCase());
        if(record) demo.spends.push(record);
        this.success({ok:true,data:{record}});
      };
      if(window.__holdSpend) window.__finishSpend=finish; else finish();
    } else this.failure(new Error('Unexpected mock action: '+action));
  }};return chain}
}}};
</script>`;
const html = fs.readFileSync(path.join(ROOT,'Index.html'),'utf8').replace('</head>',mock+'</head>');
const screenshots=process.env.UI_SCREENSHOTS;
if(screenshots) fs.mkdirSync(screenshots,{recursive:true});
(async()=>{
  const ios=process.env.UI_BROWSER==='webkit';
  const browser=ios?await webkit.launch({headless:true}):await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  try {
    for(const width of ios?[414]:[360,390,414,768,1440]){
      const page=await browser.newPage(ios?devices['iPhone 11']:{viewport:{width,height:width<700?780:900},deviceScaleFactor:1,hasTouch:width<700});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      // A synthetic origin lets us exercise browser-local order persistence.
      await page.route('https://finance.test/**',route=>route.fulfill({contentType:'text/html',body:html}));
      await page.goto('https://finance.test/');
      await page.waitForSelector('.hero .big');
      assert.equal(await page.locator('#t-inv > *').count(),0,'hidden Investments rendered at startup');
      assert.equal(await page.locator('#t-sal > *').count(),0,'hidden Salary rendered at startup');
      await page.evaluate(()=>{window.__heroNode=document.querySelector('.hero');});
      await page.locator('nav button[data-t="spend"]').click();
      await page.locator('nav button[data-t="dash"]').click();
      assert.equal(await page.evaluate(()=>window.__heroNode===document.querySelector('.hero')),true,'unchanged tab redrawn');
      // January payouts use the dated zero estimate; expanding to February mixes rates.
      assert.match(await page.locator('#incBody').innerText(), /sau khấu trừ 0%/);
      await page.locator('#incBox [data-id="60"]').click();
      assert.match(await page.locator('#incBody').innerText(), /sau khấu trừ theo tháng nhận/);
      await page.locator('#incBox [data-id="30"]').click();
      for(const tab of ['dash','sav','inv','spend','sal','ai','cfg']){
        await page.locator('nav button[data-t="'+tab+'"]').click();
        await page.waitForSelector('#t-'+tab+'.on');
        const status=await page.evaluate(()=>{
          const active=document.querySelector('.tab.on');
          const button=document.querySelector('nav [aria-current="page"]');
          const rect=button.getBoundingClientRect(), nav=document.querySelector('nav').getBoundingClientRect();
          return {
            width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
            overflow:[...document.querySelectorAll('body *')].map(e=>({e,r:e.getBoundingClientRect()}))
              .filter(({e,r})=>r.width>0&&r.right>document.documentElement.clientWidth+2&&
                !e.parentElement?.closest('.scroll,.chart-scroll,nav'))
              .slice(0,20).map(({e,r})=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'svg',right:Math.round(r.right),width:Math.round(r.width),scroll:e.scrollWidth,client:e.clientWidth})),
            viewport:window.innerWidth,
            active:active.id,label:button.textContent.trim(),title:document.getElementById('pageTitle').textContent,
            current:document.querySelectorAll('nav [aria-current="page"]').length,
            selectedVisible:rect.left>=nav.left-2&&rect.right<=nav.right+2,
            tables:[...active.querySelectorAll('.scroll')].every(x=>x.tabIndex===0&&x.getAttribute('aria-label'))
          }
        });
        assert.ok(status.scrollWidth<=status.width+1,`${width}px ${tab} overflows: ${JSON.stringify(status)}`);
        assert.equal(status.active,'t-'+tab);
        assert.equal(status.title,status.label);
        assert.equal(status.current,1);
        assert.ok(status.selectedVisible,`${width}px ${tab} nav clipped`);
        assert.ok(status.tables,`${tab} missing scroll labels`);
        if(width<=620){
          const cells=await page.locator('#t-'+tab+' .scroll table :is(thead th,tbody td):first-child:not([colspan])').evaluateAll(els=>els.filter(e=>e.getBoundingClientRect().width>0).map(e=>({
            text:e.textContent.trim().slice(0,80),width:e.getBoundingClientRect().width
          })));
          for(const cell of cells)assert.ok(cell.width>=103,`${width}px ${tab} collapsed first column: ${JSON.stringify(cell)}`);
        }
        if(tab==='cfg'&&width<=620){
          const dateLayout=await page.locator('#perBox tbody td:first-child b').evaluateAll(els=>els.map(el=>{
            const range=document.createRange();range.selectNodeContents(el);
            return {text:el.textContent,lines:new Set([...range.getClientRects()].map(r=>Math.round(r.top))).size};
          }));
          assert.ok(dateLayout.length>=2,'expected two period dates');
          for(const date of dateLayout)assert.equal(date.lines,1,`${width}px wrapped month: ${JSON.stringify(date)}`);
          const scroll=await page.locator('#perBox .scroll').evaluate(el=>{
            const first=el.querySelector('tbody td:first-child'),before=first.getBoundingClientRect().left;
            const max=el.scrollWidth-el.clientWidth;el.scrollLeft=Math.min(max,120);
            const after=first.getBoundingClientRect().left;const moved=el.scrollLeft;el.scrollLeft=0;
            return {max,moved,delta:Math.abs(after-before)};
          });
          assert.ok(scroll.max>0&&scroll.moved>0,`${width}px settings table cannot scroll horizontally`);
          assert.ok(scroll.delta<=2,`${width}px first column not sticky: ${JSON.stringify(scroll)}`);
        }
        if(tab==='inv'){
          const dc=page.locator('#t-inv table').first().getByRole('row').filter({hasText:'DCDE'});
          assert.match(await dc.innerText(),/NAV 2026-12-24 · Dragon Capital/);
          const bcf=page.locator('#t-inv table').first().getByRole('row').filter({hasText:'VCBF-BCF'});
          assert.match(await bcf.innerText(),/NAV 2026-12-25 · CafeF/);
          await page.locator('#t-inv [data-act="refresh"]').click();
          await page.waitForFunction(()=>window.__calls.some(x=>x.action==='refreshPrices'&&x.p.navSymbols?.includes('DCDE')&&x.p.navSymbols?.includes('VCBF')));
          await page.locator('#t-inv [data-act="navprice"][data-key="DCDE"]').click();
          await page.waitForFunction(()=>window.__calls.some(x=>x.action==='refreshPrices'&&x.p.symbol==='DCDE'&&x.p.navSymbols?.length===1));
          await page.locator('#t-inv [data-act="edit"][data-key="VCBF"]').click();
          await page.waitForSelector('#dlg[open]');
          assert.equal(await page.locator('#field-auto').inputValue(),'');
          assert.equal(await page.locator('#field-symbol').inputValue(),'VCBF-BCF');
          assert.match(await page.locator('#dlgBody').innerText(),/chuyển sang giá nhập tay/);
          await page.locator('#fc').click();
          await page.waitForSelector('#dlg[open]',{state:'hidden'});
        }
        if(tab==='sav'){
          assert.match(await page.locator('#savLadder').innerText(), /sau khấu trừ theo tháng nhận/);
          const order=()=>page.locator('.demand-card').evaluateAll(els=>els.map(el=>el.dataset.demandId));
          const orig=['TK-001','TK-004','TK-005'];
          const grid=page.locator('.demand-grid');
          const cards=grid.locator('.demand-card');
          const balances=await cards.evaluateAll(els=>Object.fromEntries(els.map(el=>[el.dataset.demandId,el.querySelector('.big').textContent])));
          assert.deepEqual(await order(),orig);
          const callsBefore=await page.evaluate(()=>window.__calls.length);
          if(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches)){
            await cards.first().locator('[data-demand-move="1"]').click();
            await cards.nth(1).locator('[data-demand-move="1"]').click();
          }else{
            // A real pointer drag from the handle to the final card.
            await cards.first().locator('.demand-drag-handle').dragTo(cards.last());
          }
          assert.deepEqual(await order(),['TK-004','TK-005','TK-001']);
          assert.deepEqual(await cards.evaluateAll(els=>Object.fromEntries(els.map(el=>[el.dataset.demandId,el.querySelector('.big').textContent]))),balances);
          assert.equal(await page.evaluate(()=>window.__calls.length),callsBefore,'reordering called server');
          assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('finance.demand-card-order.v1'))),['TK-004','TK-005','TK-001']);
          // Redraw/refresh and reload keep the chosen order (with same origin).
          await page.evaluate(()=>rSav());
          assert.deepEqual(await order(),['TK-004','TK-005','TK-001']);
          await page.reload();
          await page.waitForSelector('.hero .big');
          await page.locator('nav button[data-t="sav"]').click();
          assert.deepEqual(await order(),['TK-004','TK-005','TK-001']);
          if(!(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches))){
            await cards.last().locator('.demand-drag-handle').press('ArrowLeft');
            assert.deepEqual(await order(),['TK-004','TK-001','TK-005']);
          }
          // No conflict with the account actions or identity.
          await grid.locator('[data-act="bal"][data-key="TK-001"]').click();
          await page.waitForSelector('#dlg[open]');
          assert.match(await page.locator('#dlgBody').innerText(),/Tài khoản thanh toán thử nghiệm/);
          await page.evaluate(()=>{window.__balanceConflict=true});
          await page.locator('#bdelta').fill('-1000000');
          await page.locator('#bsave').click();
          await page.waitForFunction(()=>document.getElementById('berr').textContent.includes('đã thay đổi'));
          assert.equal(await page.locator('#bdelta').inputValue(),'-1000000');
          assert.deepEqual(await page.evaluate(()=>window.__calls.find(x=>x.action==='updateDemandBalance').p),
            {id:'TK-001',expectedName:'Tài khoản thanh toán thử nghiệm',expectedDate:'2026-12-01',expectedBalance:180000000,balance:179000000});
          await page.locator('#dlg button').filter({hasText:'Hủy'}).click();
          await page.waitForSelector('#dlg[open]',{state:'hidden'});
          await page.evaluate(()=>{window.__balanceConflict=false});
          await grid.locator('[data-act="bal"][data-key="TK-004"]').click();
          await page.locator('#bnew').fill('2500000');
          await page.locator('#bsave').click();
          await page.waitForSelector('#dlg[open]',{state:'hidden'});
          await page.waitForFunction(()=>window.__calls.some(x=>x.action==='updateDemandBalance'&&x.p.id==='TK-004'&&x.p.balance===2500000));
          await page.locator('.demand-order-reset').click();
          assert.deepEqual(await order(),orig);
          assert.equal(await page.evaluate(()=>localStorage.getItem('finance.demand-card-order.v1')),null);
        }
        const visible=await page.locator('#t-'+tab).innerText();
        const terminology={sav:['Lãi tích lũy ước tính'],inv:['Lãi/lỗ đã thực hiện','Lãi/lỗ chưa thực hiện'],spend:['Utility','Others','Chi thực tế'],sal:['Thu nhập'],ai:['tên khoản chi']};
        for(const label of terminology[tab]||[]) assert.ok(visible.includes(label),`${width}px ${tab} missing ${label}`);
        if(screenshots&&[390,1440].includes(width)&&['dash','sav','spend','sal'].includes(tab))await page.screenshot({path:path.join(screenshots,tab+'-'+width+'.png'),fullPage:false});
      }
      await page.locator('nav button[data-t="cfg"]').click();
      await page.locator('[data-act="integrity"]').click();
      await page.waitForSelector('#integrityPanel table');
      const report=await page.locator('#integrityPanel').innerText();
      assert.ok(report.includes('Tháng lương trùng.')&&report.includes('Luong'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'integrity report overflow');
      await page.locator('nav button[data-t="dash"]').click();
      await page.locator('.hero [data-go="sav"]').click();
      assert.equal(await page.locator('#t-sav').evaluate(e=>e.classList.contains('on')),true);
      await page.locator('#t-sav [data-act="add"][data-ent="savings"]').first().click();
      await page.waitForSelector('#dlg[open]');
      assert.ok(await page.locator('#f [data-k]').evaluateAll(els=>els.every(e=>e.labels&&e.labels.length)));
      if(screenshots&&width===390)await page.screenshot({path:path.join(screenshots,'dialog-390.png')});
      await page.locator('#fc').click();
      await page.waitForSelector('#dlg[open]',{state:'hidden'});
      await page.locator('nav button[data-t="spend"]').click();
      const input=page.locator('#spBody .spamt').first();
      await input.fill('1234567');await input.press('Tab');
      await page.waitForFunction(()=>window.__calls.some(x=>x.action==='updateSpend'&&Number(x.p.amount)===1234567));
      assert.equal(await input.inputValue(),'1234567');
      await input.fill('2345678');await input.press('Tab');
      await page.waitForFunction(()=>window.__calls.some(x=>x.action==='updateSpend'&&Number(x.p.amount)===2345678));
      // Type an incomplete exponent with real key events, not invalid fill().
      // Chromium reports badInput; WebKit may reject the keystroke instead.
      const beforeInvalid=await page.evaluate(()=>window.__calls.filter(x=>x.action==='updateSpend').length);
      await input.press('End');await input.press('e');
      const invalid=await input.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
      if(!ios)assert.equal(invalid.badInput,true,'expected Chromium incomplete numeric input');
      await input.press('Tab');
      assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.action==='updateSpend').length),beforeInvalid,'invalid numeric edit wrote spending');
      assert.equal(await input.inputValue(),'2345678','invalid numeric edit did not restore the saved amount');
      if(invalid.badInput)assert.match(await page.locator('#toasts').innerText(),/Số tiền không hợp lệ/);
      console.log(width+'px invalid numeric input: '+JSON.stringify(invalid)+'; no spending write');
      await input.fill('0');await input.press('Tab');
      await page.waitForFunction(()=>window.__calls.some(x=>x.action==='updateSpend'&&x.p.amount===0));
      assert.equal(await input.inputValue(),'0');
      await input.fill('');await input.press('Tab');
      await page.waitForFunction(()=>window.__calls.some(x=>x.action==='updateSpend'&&x.p.amount===null));
      assert.equal(await input.inputValue(),'');
      await page.evaluate(()=>{window.__spendConflict=true});
      await input.fill('7654321');await input.press('Tab');
      await page.waitForFunction(()=>document.querySelector('#spConflicts').textContent.includes('7654321'));
      assert.equal(await input.isDisabled(),true);
      assert.deepEqual(errors,[],`${width}px browser errors`);
      console.log(width+'px: all seven tabs, navigation, form labels/cancel, spending save/edit/clear passed');
      await page.close();
    }
    // New navigation during the first request: every tab has feedback and the retry renders the selected tab.
    const startup=await browser.newPage(ios?devices['iPhone 11']:{viewport:{width:390,height:780},hasTouch:true});
    await startup.route('https://finance.test/**',route=>route.fulfill({contentType:'text/html',body:html}));
    await startup.goto('https://finance.test/?slow-bootstrap');
    await startup.waitForFunction(()=>typeof window.__finishBootstrap==='function');
    await startup.locator('nav button[data-t="inv"]').click();
    assert.match(await startup.locator('#t-inv .boot').innerText(),/Đang tải dữ liệu/);
    await startup.evaluate(()=>window.__finishBootstrap(false));
    await startup.locator('#t-inv .boot button').waitFor();
    await startup.locator('nav button[data-t="sal"]').click();
    assert.match(await startup.locator('#t-sal .boot').innerText(),/Không tải được dữ liệu/);
    await startup.locator('#t-sal .boot button').click();
    await startup.waitForSelector('#t-sal .boot',{state:'hidden'});
    assert.equal(await startup.locator('#t-sal.on').count(),1);
    assert.equal(await startup.locator('#t-dash .hero').count(),0);
    await startup.close();

    const history=await browser.newPage(ios?devices['iPhone 11']:{viewport:{width:390,height:780},hasTouch:true});
    await history.route('https://finance.test/**',route=>route.fulfill({contentType:'text/html',body:html}));
    await history.goto('https://finance.test/?large-history');
    await history.waitForSelector('.hero .big');
    await history.locator('nav button[data-t="inv"]').click();
    const count=()=>history.locator('#txHistory tbody tr').count();
    assert.equal(await count(),25);
    const initialTotals=await history.locator('#t-inv > .grid').innerText();
    await history.locator('#txHistory [data-txp="3"]').first().click();
    assert.equal(await count(),13);
    await history.locator('#txQ').fill('VCBF-BCF');
    assert.equal(await count(),1);
    assert.match(await history.locator('#txHistory tbody').innerText(),/VCBF-BCF/);
    await history.locator('nav button[data-t="dash"]').click();
    await history.locator('nav button[data-t="inv"]').click();
    assert.equal(await history.locator('#txQ').inputValue(),'VCBF-BCF');
    assert.equal(await history.locator('#t-inv > .grid').innerText(),initialTotals);
    await history.locator('#txReset').click();
    assert.equal(await count(),25);
    const sticky=await history.locator('#txHistory .scroll').evaluate(el=>{
      const first=el.querySelector('tbody td'), second=el.querySelector('tbody td:nth-child(2)');
      const a=first.getBoundingClientRect().left,b=second.getBoundingClientRect().left;
      const max=el.scrollWidth-el.clientWidth; el.scrollLeft=Math.min(max,120);
      const out={max,first:Math.abs(first.getBoundingClientRect().left-a),second:Math.abs(second.getBoundingClientRect().left-b)};
      el.scrollLeft=0; return out;
    });
    assert.ok(sticky.max>0&&sticky.second>2&&sticky.first<=2,'investment history sticky column: '+JSON.stringify(sticky));
    await history.close();

    // A background quote refresh also preserves the active history-search field and filter.
    const searchPage=await browser.newPage(ios?devices['iPhone 11']:{viewport:{width:390,height:780},hasTouch:true});
    await searchPage.route('https://finance.test/**',route=>route.fulfill({contentType:'text/html',body:html}));
    await searchPage.goto('https://finance.test/?delayed-refresh');
    await searchPage.waitForFunction(()=>typeof window.__finishAutoRefresh==='function');
    await searchPage.locator('nav button[data-t="inv"]').click();
    await searchPage.locator('#txQ').fill('VCBF');
    await searchPage.evaluate(()=>window.__finishAutoRefresh());
    await searchPage.waitForTimeout(650);
    assert.equal(await searchPage.evaluate(()=>window.__calls.filter(x=>x.action==='bootstrap').length),1);
    assert.equal(await searchPage.locator('#txQ').inputValue(),'VCBF');
    assert.ok(await searchPage.locator('#txQ').evaluate(el=>document.activeElement===el));
    await searchPage.locator('nav button[data-t="inv"]').focus();
    await searchPage.waitForFunction(()=>window.__calls.filter(x=>x.action==='bootstrap').length===2);
    assert.equal(await searchPage.locator('#txQ').inputValue(),'VCBF');
    assert.equal(await searchPage.locator('#txHistory tbody tr').count(),1);
    await searchPage.close();

    // Real browser event order: hold startup NAV refresh, edit without committing,
    // then hold the save itself before resuming the bootstrap.
    const page=await browser.newPage(ios?devices['iPhone 11']:{viewport:{width:390,height:780},hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://finance.test/**',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto('https://finance.test/?delayed-refresh');
    await page.waitForFunction(()=>typeof window.__finishAutoRefresh==='function');
    await page.locator('nav button[data-t="spend"]').click();
    const input=page.locator('#spBody .spamt').first();
    const month=await page.locator('#spM').inputValue();
    await input.fill('1234567');
    await page.evaluate(()=>window.__finishAutoRefresh());
    await page.waitForTimeout(650);
    assert.equal(await input.inputValue(),'1234567','price refresh discarded typed draft');
    assert.ok(await input.evaluate(el=>document.activeElement===el),'price refresh replaced focused input');
    assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.action==='updateSpend').length),0,'price refresh committed draft');
    assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.action==='bootstrap').length),1,'bootstrapped while editing');
    await page.evaluate(()=>{window.__holdSpend=true});
    await input.press('Enter');
    await page.waitForFunction(()=>typeof window.__finishSpend==='function');
    // Leave spending focus while the deliberate save is still pending.
    await page.locator('nav button[data-t="spend"]').focus();
    await page.waitForTimeout(650);
    assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.action==='bootstrap').length),1,'bootstrapped during pending write');
    await page.evaluate(()=>window.__finishSpend());
    await page.waitForFunction(()=>window.__calls.filter(x=>x.action==='bootstrap').length===2);
    await page.waitForFunction(()=>!document.querySelector('#spBody .spamt').disabled);
    assert.equal(await input.inputValue(),'1234567','refresh replaced committed value');
    assert.equal(await page.locator('#spM').inputValue(),month);
    assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.action==='updateSpend').length),1,'duplicate spend save');
    assert.deepEqual(errors,[]);
    console.log('Delayed automatic NAV refresh preserves draft, focus, pending write and selected month');
    await page.close();
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
