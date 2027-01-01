// ---------- Render the visible tab; reuse other tabs until the snapshot changes. ----------
var activeTab = 'dash', renderedTabs = Object.create(null);
function renderPendingTab(t){
  var box = $('t-' + t);
  if (!box) return;
  var content = LOAD_ERROR
    ? '<div class="neg">Không tải được dữ liệu.</div><div class="sub">' + esc(LOAD_ERROR) + '</div><button class="btn" type="button" onclick="retryBootstrap()">Tải lại</button>'
    : '<div class="ring"></div><div>Đang tải dữ liệu<span class="dots"></span></div><div class="sub">Lần mở đầu có thể mất vài giây</div>';
  box.innerHTML = '<div class="boot" role="status" aria-live="polite">' + content + '</div>' +
    (t === 'cfg' ? '<div id="integrityPanel"></div>' : '');
  if (t === 'cfg') drawIntegrityPanel();
}
function retryBootstrap(){
  LOAD_ERROR = '';
  renderPendingTab(activeTab);
  load().then(autoRefreshIfStale);
}
function renderTab(t){
  activeTab = t;
  if (!S){ renderPendingTab(t); return; }
  if (renderedTabs[t]) return;
  var renderers = {dash:rDash, sav:rSav, inv:rInv, spend:rSpend, sal:rSal, ai:rAi, cfg:rCfg};
  if (!Object.prototype.hasOwnProperty.call(renderers, t)) return;
  renderers[t]();
  renderedTabs[t] = true;
  enhanceScrollRegions($('t-' + t));
}
function invalidateTabs(tabs){
  tabs.forEach(function(t){ delete renderedTabs[t]; });
  if (tabs.indexOf(activeTab) !== -1) renderTab(activeTab);
}
function renderAll(){
  setSnapshotStatus('');
  renderedTabs = Object.create(null);
  renderTab(activeTab);
}
