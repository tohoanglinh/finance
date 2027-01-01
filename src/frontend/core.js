var S = null;
var TYPE_LABEL = { DEMAND: 'Không kỳ hạn', TERM_END: 'Có kỳ hạn – trả lãi cuối kỳ', TERM_MONTHLY: 'Có kỳ hạn – trả lãi hằng tháng' };
var CUR_LABEL = { VND: 'VND (₫)', USD: 'USD ($)', EUR: 'EUR (€)', JPY: 'JPY (¥)', SGD: 'SGD (S$)', GBP: 'GBP (£)', HKD: 'HKD (HK$)', AUD: 'AUD (A$)', CNY: 'CNY (¥)', KRW: 'KRW (₩)' };
var ASSET_LABEL = { STOCK: 'Cổ phiếu', FUND: 'Chứng chỉ quỹ', ETF: 'Quỹ ETF', OTHER: 'Khác' };

// ---------- tiện ích ----------
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
var VND_FORMAT = new Intl.NumberFormat('vi-VN'), NUMBER_FORMATS = Object.create(null);
function vnd(n){ return VND_FORMAT.format(Math.round(Number(n)||0)) + ' ₫'; }
function num(n, d){
  d = d == null ? 2 : d;
  if (!NUMBER_FORMATS[d]) NUMBER_FORMATS[d] = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: d});
  return NUMBER_FORMATS[d].format(Number(n)||0);
}
function payoutTaxLabel(rates, fallback){
  var rr = Array.from(new Set(rates.map(function(r){ return r == null ? Number(fallback) : Number(r); })));
  return rr.length > 1 ? 'theo tháng nhận' : num(rr.length ? rr[0] : fallback) + '%';
}
function pct(n){ return (Number(n)||0).toFixed(2) + '%'; }
function cls(n){ return n > 0 ? 'pos' : (n < 0 ? 'neg' : ''); }
function toast(m, type){
  type = type || 'info';
  var box = $('toasts');
  try { if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } } catch (e) {}
  var t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = '<span class="ic">' + ({ok:'✓', bad:'!', warn:'!', info:'i'}[type] || 'i') + '</span><span>' + esc(m) + '</span>';
  box.appendChild(t);
  var done = function(){ t.classList.add('out'); setTimeout(function(){ t.remove(); if (!box.children.length) { try { box.hidePopover && box.hidePopover(); } catch (e) {} } }, 200); };
  t.onclick = done;
  setTimeout(done, type === 'bad' ? 6000 : (type === 'warn' ? 9000 : 2800));
}
function ok(m){ toast(m, 'ok'); }
function bad(m){ toast(m, 'bad'); }
// Hộp xác nhận riêng (confirm() của trình duyệt bị chặn trong iframe của Apps Script)
function askConfirm(msg, yesLabel, title){
  return new Promise(function(res){
    var d = $('cdlg');
    $('cTitle').textContent = title || 'Xác nhận';
    $('cMsg').textContent = msg;
    $('cYes').textContent = yesLabel || 'Đồng ý';
    var finish = function(v){ d.removeEventListener('cancel', onCancel); d.close(); res(v); };
    var onCancel = function(e){ e.preventDefault(); finish(false); };
    $('cYes').onclick = function(){ finish(true); };
    $('cNo').onclick = function(){ finish(false); };
    d.addEventListener('cancel', onCancel);
    d.showModal();
    $('cNo').focus();
  });
}
// Khóa nút + hiện "đang xử lý" trong lúc chờ máy chủ
function busy(btns, label, promise){
  btns = [].concat(btns).filter(Boolean);
  var old = btns.map(function(b){ return b.innerHTML; });
  btns.forEach(function(b, i){ b.disabled = true; if (i === 0 && label) b.innerHTML = '<span class="spin"></span>' + label; });
  var restore = function(){ btns.forEach(function(b, i){ b.disabled = false; b.innerHTML = old[i]; }); };
  return promise.then(function(v){ restore(); return v; }, function(e){ restore(); throw e; });
}
function call(action, payload){
  return new Promise(function(res, rej){
    var done = false;
    var timer = setTimeout(function(){ if (!done){ done = true; rej(new Error('Máy chủ chưa phản hồi sau 90 giây. Hãy tải lại trang để kiểm tra dữ liệu trước khi thử lại.')); } }, 90000);
    var fin = function(f, v){ if (done) return; done = true; clearTimeout(timer); f(v); };
    google.script.run.withSuccessHandler(function(r){ r && r.ok ? fin(res, r.data) : fin(rej, new Error(r ? r.error : 'Đã xảy ra lỗi không xác định')); })
      .withFailureHandler(function(e){ fin(rej, e); }).api(action, payload || {});
  });
}
var LOAD_SEQ = 0, BACKGROUND_LOAD_TIMER = null, LOAD_ERROR = '';
function setSnapshotStatus(status){
  if (typeof document === 'undefined' || !document.getElementById) return;
  var date = $('pageDate');
  if (date) date.textContent = (S && S.today ? 'Dữ liệu ngày ' + S.today.split('-').reverse().join('/') : '') +
    (status ? ' · ' + status : '');
}
// A price refresh must not remove a focused tab field or replace an outstanding spending write.
// Only retry the bootstrap when editing has settled; never trigger a blur or a save.
function deferBackgroundLoad(){
  if (BACKGROUND_LOAD_TIMER !== null) return;
  BACKGROUND_LOAD_TIMER = setTimeout(function(){
    BACKGROUND_LOAD_TIMER = null;
    load(true);
  }, 500);
}
function load(background){
  if (background && spendRefreshBlocked()){ deferBackgroundLoad(); return Promise.resolve(); }
  if (!background && BACKGROUND_LOAD_TIMER !== null){
    clearTimeout(BACKGROUND_LOAD_TIMER); BACKGROUND_LOAD_TIMER = null;
  }
  var seq = ++LOAD_SEQ, spendSeq = background ? spendWriteSeq : null;
  if (S) setSnapshotStatus('Đang cập nhật…');
  return call('bootstrap').then(function(d){
    if (seq !== LOAD_SEQ) return;
    if (background && (spendRefreshBlocked() || spendSeq !== spendWriteSeq)){
      setSnapshotStatus(''); deferBackgroundLoad(); return;
    }
    LOAD_ERROR = ''; S = d; renderAll();
  }).catch(function(e){
    if (seq !== LOAD_SEQ) return;
    bad('Lỗi tải dữ liệu: ' + e.message);
    if (S) setSnapshotStatus('Chưa cập nhật được');
    else { LOAD_ERROR = e.message; renderPendingTab(activeTab); }
  });
}

