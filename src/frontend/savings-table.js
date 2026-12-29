// Trạng thái sắp xếp / lọc của trang Tiết kiệm (giữ nguyên khi dữ liệu tải lại)
var SAVV = { sort: '', dir: 'asc', q: '', type: '', status: '', page: 1 };
var SAV_PAGE_SIZE = 10;
// Thanh phân trang dùng chung: cur = trang hiện tại, total = tổng số trang
function pagerHtml(cur, total, attr){
  attr = attr || 'data-pg';
  if (total <= 1) return '';
  var pages = [], i;
  for (i = 1; i <= total; i++) if (i === 1 || i === total || Math.abs(i - cur) <= 1) pages.push(i);
  var h = '<div class="pager"><button type="button" ' + attr + '="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>‹ Trước</button>';
  var prev = 0;
  pages.forEach(function(p){
    if (prev && p - prev > 1) h += '<span class="gap">…</span>';
    h += '<button type="button" ' + attr + '="' + p + '"' + (p === cur ? ' class="on"' : '') + '>' + p + '</button>';
    prev = p;
  });
  return h + '<button type="button" ' + attr + '="' + (cur + 1) + '"' + (cur >= total ? ' disabled' : '') + '>Sau ›</button></div>';
}
var SAV_COLS = [
  {k:'name', l:'Tên sổ'}, {k:'type', l:'Loại'}, {k:'principal', l:'Tiền gốc', n:1}, {k:'rate', l:'Lãi suất/năm', n:1},
  {k:'startDate', l:'Ngày gửi'}, {k:'maturityDate', l:'Ngày đáo hạn'}, {k:'accrued', l:'Lãi tích lũy ước tính', n:1},
  {k:'interestMid', l:'Lãi cuối kỳ / hằng tháng', n:1}, {k:'received', l:'Lãi ước tính đã nhận', n:1}
];
var SAV_EXTRA_SORT = [{k:'nextPayout', l:'Kỳ trả lãi tiếp theo'}];
function savStatus(s){ return s.status === 'closed' ? 'closed' : (s.calc.scheduled ? 'scheduled' : (s.calc.matured ? 'matured' : 'active')); }
function savSortVal(s, k){
  var c = s.calc;
  switch (k){
    case 'name': return String(s.name || '').toLowerCase();
    case 'type': return ({DEMAND:0, TERM_END:1, TERM_MONTHLY:2})[s.type];
    case 'principal': return Number(s.principal);
    case 'rate': return Number(s.rate);
    case 'startDate': return String(s.startDate || '');
    case 'maturityDate': return c.maturityDate || null;
    case 'accrued': return s.status === 'closed' ? null : c.accrued;
    case 'interestMid': return s.type === 'TERM_END' ? c.totalInterest : (s.type === 'TERM_MONTHLY' ? c.monthlyInterest : null);
    case 'received': return s.type === 'TERM_MONTHLY' ? c.received : null;
    case 'nextPayout': return s.status === 'closed' ? null : (c.nextPayout || null);
  }
  return null;
}
function termSavings(){ return S.savings.filter(function(s){ return s.type !== 'DEMAND'; }); }
function savView(){
  var q = SAVV.q.trim().toLowerCase();
  var list = termSavings().filter(function(s){
    if (SAVV.type && s.type !== SAVV.type) return false;
    if (SAVV.status && savStatus(s) !== SAVV.status) return false;
    if (q && (String(s.name || '') + ' ' + String(s.note || '')).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  if (SAVV.sort){
    var dir = SAVV.dir === 'desc' ? -1 : 1;
    list = list.map(function(s, i){ return {s: s, i: i, v: savSortVal(s, SAVV.sort)}; }).sort(function(a, b){
      var an = a.v === null || a.v === undefined, bn = b.v === null || b.v === undefined;
      if (an || bn) return an && bn ? a.i - b.i : (an ? 1 : -1);   // ô trống luôn xếp cuối
      if (a.v < b.v) return -dir; if (a.v > b.v) return dir;
      return a.i - b.i;
    }).map(function(x){ return x.s; });
  }
  return list;
}
function drawSavTable(){
  var box = $('savTbl'); if (!box) return;
  var list = savView();
  var pages = Math.max(1, Math.ceil(list.length / SAV_PAGE_SIZE));
  if (SAVV.page > pages) SAVV.page = pages;
  if (SAVV.page < 1) SAVV.page = 1;
  var from = (SAVV.page - 1) * SAV_PAGE_SIZE;
  var pageList = list.slice(from, from + SAV_PAGE_SIZE);
  var h = '';
  if (!list.length){
    h = '<div class="empty">' + (termSavings().length ? 'Không có sổ phù hợp với bộ lọc.' : 'Chưa có sổ tiết kiệm nào.') + '</div>';
  } else {
    h += '<div class="scroll"><table><thead><tr>' + SAV_COLS.map(function(c){
      var on = SAVV.sort === c.k;
      return '<th class="' + (c.n ? 'n ' : '') + 'sortable' + (on ? ' on' : '') + '" data-sort="' + c.k + '" title="Bấm để sắp xếp">' + esc(c.l) + '<span class="arr">' + (on ? (SAVV.dir === 'asc' ? '▲' : '▼') : '↕') + '</span></th>';
    }).join('') + '<th></th></tr></thead><tbody>';
    pageList.forEach(function(s){
      var c = s.calc, closed = s.status === 'closed';
      var st = closed ? '<span class="badge x">Đã tất toán</span>' : (c.scheduled ? '<span class="badge o">Chưa đến ngày gửi</span>' : (c.daysToMaturity === 0 ? '<span class="badge o">Đáo hạn hôm nay</span>' : (c.matured ? '<span class="badge o">Đã quá ngày đáo hạn</span>' : '<span class="badge g">Đang gửi</span>')));
      var mid = s.type === 'TERM_END' ? vnd(c.totalInterest) : (s.type === 'TERM_MONTHLY' ? (c.schedule ? 'Bình quân ' : '') + vnd(c.monthlyInterest) + '/tháng' : '—');
      h += '<tr><td><b>' + esc(s.name) + '</b> ' + st + (c.warning ? '<div class="sub neg" style="white-space:normal;max-width:260px">⚠ ' + esc(c.warning) + '</div>' : '') + '</td><td>' + esc(TYPE_LABEL[s.type] || s.type) + '</td><td class="n">' + vnd(s.principal) + '</td><td class="n">' + num(s.rate) + '%</td><td>' + esc(s.startDate) + '</td><td>' + esc(c.maturityDate || '—') + (c.daysToMaturity != null && !closed ? ' <span class="sub">(' + (c.daysToMaturity > 0 ? 'còn ' + c.daysToMaturity + ' ngày' : (c.daysToMaturity === 0 ? 'hôm nay' : 'quá ngày đáo hạn')) + ')</span>' : '') + '</td><td class="n">' + (closed ? '—' : vnd(c.accrued)) + '</td><td class="n">' + mid + '</td><td class="n">' + (s.type === 'TERM_MONTHLY' ? vnd(c.received) + (c.nextPayout && !closed ? '<div class="sub">Kỳ tiếp theo ' + esc(c.nextPayout) + ': ' + vnd(c.nextPayoutAmount) + '</div>' : '') : '—') + '</td><td>' + (c.schedule ? '<button class="lnk" data-act="sched" data-key="' + esc(s.id) + '">Lịch thanh toán</button>' : '') + acts('savings', s.id) + '</td></tr>';
    });
    var tp = 0, ta = 0;
    list.forEach(function(s){ if (s.status !== 'closed'){ tp += Number(s.principal) || 0; ta += s.calc.accrued || 0; } });
    h += '</tbody></table></div>' + pagerHtml(SAVV.page, pages, 'data-pg');
  }
  var filtered = list.length !== termSavings().length;
  var act = list.filter(function(s){ return s.status !== 'closed'; });
  var sumP = act.reduce(function(a, s){ return a + (Number(s.principal) || 0); }, 0);
  var sumA = act.reduce(function(a, s){ return a + (s.calc.accrued || 0); }, 0);
  h += '<div class="sub" style="margin-top:8px">' + (list.length ? 'Sổ ' + (from + 1) + '–' + (from + pageList.length) + ' / ' + list.length + (filtered ? ' (lọc từ ' + termSavings().length + ')' : '') : '0 sổ') +
       (act.length ? ' · gốc đang gửi ' + vnd(sumP) + ' · lãi tích lũy ' + vnd(sumA) : '') + '</div>';
  box.innerHTML = h;
  var rs = $('savReset'); if (rs) rs.style.display = (SAVV.q || SAVV.type || SAVV.status || SAVV.sort) ? '' : 'none';
  var sd = $('savDir'); if (sd) sd.textContent = SAVV.dir === 'asc' ? '▲ Tăng dần' : '▼ Giảm dần';
  var ss = $('savSort'); if (ss) ss.value = SAVV.sort;
}
function daysAgo(d){ var a = Date.parse(S.today), b = Date.parse(d); return isNaN(a) || isNaN(b) ? null : Math.round((a - b) / 86400000); }
// Chỉ lưu thứ tự hiển thị cục bộ (ID, không có số dư hoặc nội dung tài khoản).
var DEMAND_ORDER_KEY = 'finance.demand-card-order.v1';
var DEMAND_ORDER = null;
function demandSavedOrder(){
  if (DEMAND_ORDER === null){
    try {
      var raw = JSON.parse(window.localStorage.getItem(DEMAND_ORDER_KEY) || '[]');
      DEMAND_ORDER = Array.isArray(raw) ? Array.from(new Set(raw.filter(function(id){ return typeof id === 'string'; }))) : [];
    } catch (e) { DEMAND_ORDER = []; }
  }
  return DEMAND_ORDER;
}
function demandOrdered(list, order){
  var ranks = new Map(order.map(function(id, i){ return [id, i]; }));
  return list.map(function(s, i){
    var id = String(s.id);
    return {s:s, rank:ranks.has(id) ? ranks.get(id) : order.length + i, i:i};
  }).sort(function(a,b){ return a.rank - b.rank || a.i - b.i; }).map(function(x){ return x.s; });
}
function demandSaveOrder(order){
  DEMAND_ORDER = order.slice();
  try {
    if (order.length) window.localStorage.setItem(DEMAND_ORDER_KEY, JSON.stringify(order));
    else window.localStorage.removeItem(DEMAND_ORDER_KEY);
    return true;
  } catch (e) { return false; }
}
function demandWireOrder(box){
  var grid = box.querySelector('.demand-grid');
  if (!grid) return;
  var dragged = null, target = null;
  var status = box.querySelector('.demand-order-status');
  var reset = box.querySelector('.demand-order-reset');
  function cards(){ return Array.from(grid.querySelectorAll('.demand-card')); }
  function ids(){ return cards().map(function(card){ return card.dataset.demandId; }); }
  function syncButtons(){
    var current = cards();
    current.forEach(function(card,i){
      card.querySelector('[data-demand-move="-1"]').disabled = i === 0;
      card.querySelector('[data-demand-move="1"]').disabled = i === current.length - 1;
    });
  }
  syncButtons();
  function clear(){
    if (dragged) dragged.classList.remove('demand-dragging');
    if (target) target.classList.remove('demand-drop-target');
    dragged = target = null;
  }
  function move(card, destination, keyboard){
    if (!card || !destination || card === destination) return;
    var current = cards(), from = current.indexOf(card), to = current.indexOf(destination);
    if (from < 0 || to < 0) return;
    grid.insertBefore(card, from < to ? destination.nextSibling : destination);
    var saved = demandSaveOrder(ids());
    var index = cards().indexOf(card) + 1;
    status.textContent = 'Đã chuyển ' + card.querySelector('h3').textContent + ' đến vị trí ' + index + '/' + current.length +
      (saved ? '.' : '. Trình duyệt không cho lưu thứ tự khi tải lại.');
    reset.disabled = false;
    syncButtons();
    if (keyboard) card.querySelector('.demand-drag-handle').focus();
  }
  grid.addEventListener('dragstart', function(e){
    var handle = e.target.closest('.demand-drag-handle');
    if (!handle || !grid.contains(handle)) { e.preventDefault(); return; }
    clear();
    dragged = handle.closest('.demand-card');
    dragged.classList.add('demand-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', 'finance-demand-card');
    if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(dragged, 24, 24);
  });
  grid.addEventListener('dragover', function(e){
    if (!dragged) return;
    var card = e.target.closest('.demand-card');
    if (!card || !grid.contains(card) || card === dragged){
      if (target) target.classList.remove('demand-drop-target');
      target = null;
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (target && target !== card) target.classList.remove('demand-drop-target');
    target = card;
    target.classList.add('demand-drop-target');
  });
  grid.addEventListener('dragleave', function(e){
    if (target && !target.contains(e.relatedTarget)){
      target.classList.remove('demand-drop-target');
      target = null;
    }
  });
  grid.addEventListener('drop', function(e){
    if (!dragged) return;
    var card = e.target.closest('.demand-card');
    e.preventDefault();
    if (card && grid.contains(card)) move(dragged, card, false);
    clear();
  });
  grid.addEventListener('dragend', clear);
  grid.addEventListener('keydown', function(e){
    var handle = e.target.closest('.demand-drag-handle');
    var step = ({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1})[e.key];
    if (!handle || !step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    var card = handle.closest('.demand-card');
    var current = cards();
    move(card, current[current.indexOf(card) + step], true);
  });
  // Tùy chọn bấm nút (cả chuột và màn hình cảm ứng), không cần kéo.
  grid.addEventListener('click', function(e){
    var b = e.target.closest('[data-demand-move]');
    if (!b) return;
    var card = b.closest('.demand-card'), current = cards();
    move(card, current[current.indexOf(card) + Number(b.dataset.demandMove)], false);
  });
  reset.addEventListener('click', function(){
    var saved = demandSaveOrder([]);
    drawDemand();
    var restored = box.querySelector('.demand-order-status');
    if (restored) restored.textContent = saved ? 'Đã khôi phục thứ tự ban đầu.' : 'Đã khôi phục trong phiên này.';
    var handle = box.querySelector('.demand-drag-handle');
    if (handle && handle.getClientRects().length) handle.focus();
    else { var firstMove = box.querySelector('[data-demand-move]:not(:disabled)'); if (firstMove) firstMove.focus(); }
  });
}
// Tiền gửi không kỳ hạn: chỉ lưu số dư hiện tại (cập nhật tay), không tính lãi vào số dư
function drawDemand(){
  var box = $('savDemand'); if (!box) return;
  var list = S.savings.filter(function(s){ return s.type === 'DEMAND' && s.status !== 'closed'; });
  var h = '<div class="row"><h2>Tiền gửi không kỳ hạn</h2><button class="btn ghost" data-act="addDemand">+ Thêm tài khoản</button></div>';
  if (!list.length) h += '<div class="empty" style="margin-bottom:16px">Chưa có tài khoản không kỳ hạn. Bấm "+ Thêm tài khoản" để nhập số dư hiện tại.</div>';
  else {
    if (list.length > 1) h += '<div class="demand-order-tools"><span class="sub demand-order-mouse">Giữ biểu tượng ⠿ để kéo thả thẻ.</span><span class="sub demand-order-touch">Bấm mũi tên để đổi vị trí thẻ.</span><button type="button" class="lnk demand-order-reset"' +
      (demandSavedOrder().length ? '' : ' disabled') + '>Khôi phục thứ tự</button></div><div class="sub demand-order-status" role="status" aria-live="polite"></div>';
    h += '<div class="grid demand-grid">' + demandOrdered(list, demandSavedOrder()).map(function(s){
      var d = daysAgo(s.startDate), stale = d !== null && d > 30;
      var when = d === null ? esc(s.startDate) : (d <= 0 ? 'hôm nay' : d + ' ngày trước');
      var controls = list.length > 1 ? '<div class="demand-order-controls"><button type="button" class="demand-drag-handle" draggable="true" aria-label="Sắp xếp ' + esc(s.name) + ': dùng phím mũi tên" title="Kéo thả để đổi vị trí">⠿</button>' +
        '<button type="button" data-demand-move="-1" class="demand-move-button" aria-label="Di chuyển ' + esc(s.name) + ' về trước">←</button>' +
        '<button type="button" data-demand-move="1" class="demand-move-button" aria-label="Di chuyển ' + esc(s.name) + ' ra sau">→</button></div>' : '';
      return '<div class="card demand-card" data-demand-id="' + esc(s.id) + '"><div class="demand-card-heading"><h3>' + esc(s.name) + '</h3>' + controls + '</div><div class="big">' + vnd(s.principal) + '</div>' +
        '<div class="sub' + (stale ? ' warn' : '') + '">Cập nhật số dư: ' + when + (stale ? ' - nên cập nhật lại' : '') + '</div>' +
        (Number(s.rate) > 0 && s.calc.accrued > 0 ? '<div class="sub">Lãi ước tính từ lần cập nhật gần nhất: ' + vnd(s.calc.accrued) + ' (chưa cộng vào số dư)</div>' : '') +
        '<div style="margin-top:10px"><button class="btn" data-act="bal" data-key="' + esc(s.id) + '">Cập nhật số dư</button> ' + acts('savings', s.id) + '</div></div>';
    }).join('') + '</div>';
  }
  h += drawExpenses(list);
  box.innerHTML = h;
  if (list.length > 1) demandWireOrder(box);
}
