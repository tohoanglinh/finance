// ---------- tab ----------
function activateTab(t, moveToTop){
  var nav = $('nav');
  var button = Array.from(nav.querySelectorAll('button[data-t]')).find(function(b){ return b.dataset.t === t; });
  if (!button) return false;
  var alreadyActive = button.classList.contains('on');
  nav.querySelectorAll('button[data-t]').forEach(function(b){
    var active = b === button;
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.tab').forEach(function(s){ s.classList.toggle('on', s.id === 't-' + t); });
  $('pageTitle').textContent = button.textContent.trim();
  // Keep the selected item visible in the horizontally scrolling mobile nav.
  if (nav.scrollWidth > nav.clientWidth) {
    var outer = nav.getBoundingClientRect(), inner = button.getBoundingClientRect();
    if (inner.left < outer.left) nav.scrollLeft += inner.left - outer.left;
    else if (inner.right > outer.right) nav.scrollLeft += inner.right - outer.right;
  }
  if (!alreadyActive && moveToTop && typeof window !== 'undefined') window.scrollTo(0, 0);
  return true;
}
$('nav').addEventListener('click', function(e){
  var b = e.target.closest('button[data-t]'); if (b) activateTab(b.dataset.t, true);
});
document.addEventListener('click', function(e){
  var g = e.target.closest('[data-go]'); if (g) activateTab(g.getAttribute('data-go'), true);
});

// Make scrollable data tables reachable by keyboard, including dynamically redrawn tables.
function enhanceScrollRegions(){
  document.querySelectorAll('.scroll').forEach(function(region){
    if (region.hasAttribute('tabindex')) return;
    region.setAttribute('tabindex', '0');
    region.setAttribute('role', 'region');
    var headings = Array.from(region.querySelectorAll('thead th')).slice(0, 3)
      .map(function(th){ return th.textContent.trim(); }).filter(Boolean);
    region.setAttribute('aria-label', 'Bảng dữ liệu' + (headings.length ? ': ' + headings.join(', ') : '') + '. Cuộn ngang để xem thêm.');
  });
}
if (typeof MutationObserver !== 'undefined') {
  new MutationObserver(enhanceScrollRegions).observe($('mainContent'), {childList:true, subtree:true});
}
