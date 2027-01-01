'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const navSource=fs.readFileSync(path.join(root,'src/frontend/navigation.js'),'utf8');

function setup(){
  function classes(initial=false){
    let active=initial;
    return { contains:()=>active,toggle:(name,value)=>{active=value;} };
  }
  const buttons=['dash','sav','inv','spend','sal','ai','cfg'].map((t,i)=>({
    dataset:{t},classList:classes(i===0),textContent:t,
    attrs:i===0?{'aria-current':'page'}:{},
    setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},
    getBoundingClientRect(){return {left:i*90,right:(i+1)*90};}
  }));
  const sections=buttons.map((b,i)=>({id:'t-'+b.dataset.t,classList:classes(i===0)}));
  const title={textContent:'dash'};
  let scrolls=0;
  const nav={addEventListener(){},querySelectorAll:()=>buttons,scrollWidth:630,clientWidth:300,scrollLeft:0,getBoundingClientRect:()=>({left:0,right:300})};
  const region={
    attrs:{},hasAttribute(k){return Object.hasOwn(this.attrs,k);},
    setAttribute(k,v){this.attrs[k]=v;},
    querySelectorAll(){return [{textContent:'Khoản chi'},{textContent:'Ngân sách'}];}
  };
  const document={
    getElementById:id=>id==='nav'?nav:title,addEventListener(){},
    querySelectorAll:selector=>selector==='.tab'?sections:selector==='.scroll'?[region]:[]
  };
  const ctx=vm.createContext({document,$:id=>document.getElementById(id),renderTab(){},window:{scrollTo(){scrolls++;}}});
  vm.runInContext(navSource,ctx);
  return {ctx,buttons,sections,title,nav,region,getScrolls:()=>scrolls};
}
test('navigation synchronizes visible page, current button, heading and mobile scroll; rejects unknown tabs',()=>{
  const {ctx,buttons,sections,title,nav,getScrolls}=setup();
  assert.equal(ctx.activateTab('unknown',true),false);
  assert.equal(ctx.activateTab('cfg',true),true);
  assert.equal(buttons.filter(b=>b.attrs['aria-current']==='page').length,1);
  assert.equal(buttons[6].attrs['aria-current'],'page');
  assert.equal(sections.filter(s=>s.classList.contains('on')).length,1);
  assert.equal(sections[6].classList.contains('on'),true);
  assert.equal(title.textContent,'cfg');
  assert.equal(nav.scrollLeft,330);
  assert.equal(getScrolls(),1);
  ctx.activateTab('cfg',true);
  assert.equal(getScrolls(),1);
});
test('dynamic table regions receive keyboard focus and descriptive accessible labels',()=>{
  const {ctx,region}=setup();
  ctx.enhanceScrollRegions();
  assert.equal(region.attrs.tabindex,'0');
  assert.equal(region.attrs.role,'region');
  assert.match(region.attrs['aria-label'],/Khoản chi, Ngân sách/);
  const old={...region.attrs};
  ctx.enhanceScrollRegions();
  assert.deepEqual(region.attrs,old);
});
