// ---------- render ----------
function renderAll(){
  $('pageDate').textContent = S.today ? 'Dữ liệu ngày ' + S.today.split('-').reverse().join('/') : '';
  rDash(); rSav(); rInv(); rSpend(); rSal(); rAi(); rCfg();
  enhanceScrollRegions();
}
