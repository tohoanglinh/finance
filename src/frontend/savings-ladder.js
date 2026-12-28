// ---- Thang đáo hạn & lãi: tiền sẽ nhận từ các sổ có kỳ hạn theo tháng/ngày (gốc đáo hạn, lãi khi đáo hạn, lãi trả hàng tháng) ----
var LAD = { range: 12, view: 'month', page: 1 };   // range: 12 / 24 tháng tới, 0 = tất cả (tối đa 60 tháng); view: month | day
var LAD_PAGE = 10;
function ladLabel(m){ return m.slice(5) + '/' + m.slice(2, 4); }
function ladDM(d){ return d.slice(8, 10) + '/' + d.slice(5, 7); }
function drawLadder(){
  var box = $('savLadder'); if (!box) return;
  var cur = S.today.slice(0, 7), lg = S.dashboard.ladder || { taxRate: 5, events: [] };
  var items = termSavings().filter(function(s){ return s.status !== 'closed' && s.calc && s.calc.maturityDate; });
  var h = '<div class="row" style="margin:0 0 8px"><h3 style="margin:0">Lịch đáo hạn và lãi dự kiến nhận</h3><div class="seg">' +
    [[12, '12 tháng'], [24, '24 tháng'], [0, 'Tất cả']].map(function(o){
      return '<button type="button" data-lr="' + o[0] + '" class="' + (LAD.range === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
    }).join('') + '</div></div>';

  if (!items.length){
    h += '<div class="sub">Chưa có sổ tiết kiệm có kỳ hạn để lập lịch đáo hạn.</div>';
  } else {
    var lastM = cur;
    items.forEach(function(s){ var k = s.calc.maturityDate.slice(0, 7); if (k > lastM) lastM = k; });
    var endM = LAD.range ? shiftMonth(cur, LAD.range - 1) : lastM;
    if (endM > shiftMonth(cur, 59)) endM = shiftMonth(cur, 59);
    if (endM < cur) endM = cur;
    var keys = ['over'], bk = { over: mkSlot() };
    for (var m = cur; m <= endM; m = shiftMonth(m, 1)){ keys.push(m); bk[m] = mkSlot(); }
    var beyond = 0;
    // Chỉ sổ quá ngày đáo hạn chưa tất toán; ngày đáo hạn hôm nay nằm trong lịch sắp nhận.
    items.forEach(function(s){
      if (s.calc.maturityDate >= S.today) return;
      var rate = lg.overdueRates && lg.overdueRates[s.calc.maturityDate];
      if (rate == null) rate = lg.taxRate;
      var p = Number(s.principal) || 0, i = s.type === 'TERM_END' ? Math.round((Number(s.calc.totalInterest) || 0) * (1 - rate / 100)) : 0;
      bk.over.p += p; bk.over.iE += i; bk.over.list.push({ name: s.name, date: s.calc.maturityDate, kind: 'over', p: p, i: i, taxRate: rate });
    });
    // Các khoản sẽ nhận (lãi đã trừ thuế khấu trừ, gốc hoàn lại khi đáo hạn)
    lg.events.forEach(function(e){
      var sl = bk[String(e.date).slice(0, 7)];
      if (!sl){ if (e.kind === 'maturity') beyond++; return; }
      var p = Number(e.principal) || 0, i = Number(e.interest) || 0;
      if (e.kind === 'maturity'){ sl.p += p; sl.iE += i; } else sl.iM += i;
      sl.list.push({ name: e.name, date: e.date, kind: e.kind, p: p, i: i, taxRate: e.taxRate });
    });
    if (!bk.over.list.length) keys.shift();
    keys.forEach(function(k){ bk[k].list.sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); });

    // Gom theo ngày để biết ngày nào chỉ nhận lãi
    var dayMap = {}, days = [];
    keys.forEach(function(k){
      bk[k].list.forEach(function(x){
        var dk = (k === 'over' ? 'over|' : '') + x.date, d = dayMap[dk];
        if (!d){ d = dayMap[dk] = { date: x.date, over: k === 'over', p: 0, i: 0, list: [] }; days.push(d); }
        d.p += x.p; d.i += x.i; d.list.push(x);
      });
    });
    days.sort(function(a, b){ return (a.over === b.over ? 0 : a.over ? -1 : 1) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0); });
    var interestOnlyDays = days.filter(function(d){ return !d.over && d.p === 0 && d.i > 0; }).length;

    var sumP = 0, sumI = 0, peak = null, rates = [];
    keys.forEach(function(k){
      var t = bk[k].p + bk[k].iE + bk[k].iM; sumP += bk[k].p; sumI += bk[k].iE + bk[k].iM;
      bk[k].list.forEach(function(x){ rates.push(x.taxRate); });
      if (t > 0 && (!peak || t > bk[peak].p + bk[peak].iE + bk[peak].iM)) peak = k;
    });
    var peakT = peak ? bk[peak].p + bk[peak].iE + bk[peak].iM : 0;
    h += '<div class="sc-stats">' +
      '<div><div class="sub">Tổng sẽ nhận trong khoảng này</div><div class="v">' + vnd(sumP + sumI) + '</div><div class="sub">Gốc ' + vnd(sumP) + '</div></div>' +
      '<div><div class="sub">Trong đó lãi (sau khấu trừ ' + payoutTaxLabel(rates, lg.taxRate) + ')</div><div class="v pos">' + vnd(sumI) + '</div></div>' +
      '<div><div class="sub">Số ngày chỉ nhận lãi (không có gốc)</div><div class="v">' + interestOnlyDays + '</div></div>' +
      '<div><div class="sub">Tháng nhận nhiều nhất</div><div class="v">' + (peak ? (peak === 'over' ? 'Đã đến hạn' : esc(ladLabel(peak))) : '—') + '</div>' +
        (peak ? '<div class="sub">' + vnd(peakT) + '</div>' : '') + '</div></div>';

    var mx = 0; keys.forEach(function(k){ mx = Math.max(mx, bk[k].p + bk[k].iE + bk[k].iM); });
    if (!(mx > 0)){
      h += '<div class="empty">Không có khoản nào sắp nhận trong khoảng này. Chọn "Tất cả" để xem xa hơn.</div>';
    } else {
      var W = 760, H = 250, L = 46, R = 10, T = 18, B = 28, pw = W - L - R, ph = H - T - B, n = keys.length, slot = pw / n, bw = Math.min(34, slot * 0.62);
      var topV = niceMax(mx * 1.12), Y = function(v){ return T + ph - v / topV * ph; };
      var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;overflow:visible" role="img" aria-label="Biểu đồ tiền nhận từ sổ tiết kiệm theo tháng: gốc đáo hạn, lãi khi đáo hạn, lãi hằng tháng">';
      for (var t = 0; t <= 4; t++){
        var v = topV * t / 4, y = Y(v);
        svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e5e7eb"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#6b7280">' + trFmt(v) + '</text>';
      }
      var every = Math.max(1, Math.ceil(n / 14));
      keys.forEach(function(k, idx){
        var d = bk[k], cx = L + slot * (idx + 0.5), x = cx - bw / 2, over = k === 'over', acc = 0;
        [[d.p, over ? '#d97706' : '#2563eb'], [d.iE, over ? '#fbbf24' : '#93c5fd'], [d.iM, '#34d399']].forEach(function(sg){
          if (!(sg[0] > 0)) return;
          var y1 = Y(acc), y0 = Y(acc + sg[0]);
          svg += '<rect x="' + x + '" y="' + y0 + '" width="' + bw + '" height="' + (y1 - y0) + '" fill="' + sg[1] + '" stroke="#fff" stroke-width="1"/>';
          acc += sg[0];
        });
        if (acc > 0) svg += '<text x="' + cx + '" y="' + (Y(acc) - 6) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#374151">' + trFmt(acc) + '</text>';
        if (idx % every === 0 || idx === n - 1) svg += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="#6b7280">' + (over ? 'Đến hạn' : esc(ladLabel(k))) + '</text>';
        var tt = (over ? 'Đã đến hạn, chưa tất toán' : 'Tháng ' + k) + (d.list.length ? '&#10;' + d.list.map(function(x2){
          return esc(x2.name) + ' (' + esc(ladDM(x2.date)) + '): ' + (x2.p ? 'gốc ' + vnd(x2.p) + (x2.i ? ' + lãi ' + vnd(x2.i) : '') : 'lãi ' + vnd(x2.i));
        }).join('&#10;') : '&#10;Không có khoản nào');
        svg += '<rect x="' + (cx - slot / 2) + '" y="' + T + '" width="' + slot + '" height="' + ph + '" fill="transparent"><title>' + tt + '</title></rect>';
      });
      h += '<div class="legend" style="margin:4px 0 6px"><span><i class="dot" style="background:#2563eb"></i> Gốc hoàn trả khi đáo hạn</span> <span><i class="dot" style="background:#93c5fd"></i> Lãi nhận khi đáo hạn</span> <span><i class="dot" style="background:#34d399"></i> Lãi trả hằng tháng</span>' +
        (bk.over && bk.over.list.length ? ' <span><i class="dot" style="background:#d97706"></i> Đã đến hạn, chưa tất toán</span>' : '') + '</div>' + svg + '</svg>';

      h += '<div class="row" style="margin:14px 0 8px"><h3 style="margin:0">Chi tiết</h3><div class="seg"><button type="button" data-lv="month" class="' + (LAD.view === 'month' ? 'on' : '') + '">Theo tháng</button><button type="button" data-lv="day" class="' + (LAD.view === 'day' ? 'on' : '') + '">Theo ngày</button></div></div>';
      var tag = function(x){ return x.kind === 'interest' ? 'lãi' : 'đáo hạn'; };
      var itemHtml = function(x, short){ return esc(x.name) + ' <span class="sub">' + (short ? '' : esc(ladDM(x.date)) + ' · ') + tag(x) + '</span>'; };
      if (LAD.view === 'month'){
        var rows = keys.filter(function(k){ return bk[k].list.length; });
        h += '<div class="scroll"><table><thead><tr><th>Tháng</th><th>Các khoản</th><th class="n">Gốc</th><th class="n">Lãi</th><th class="n">Tổng nhận</th></tr></thead><tbody>' + rows.map(function(k){
          var d = bk[k], li = d.iE + d.iM;
          return '<tr><td><b>' + (k === 'over' ? 'Đã đến hạn' : esc(k)) + '</b></td><td style="white-space:normal;max-width:420px">' +
            d.list.map(function(x){ return itemHtml(x, false); }).join(', ') + '</td><td class="n">' + (d.p ? vnd(d.p) : '—') + '</td><td class="n pos">' + (li ? vnd(li) : '—') + '</td><td class="n"><b>' + vnd(d.p + li) + '</b></td></tr>';
        }).join('') + '</tbody></table></div>';
      } else {
        var pages = Math.max(1, Math.ceil(days.length / LAD_PAGE));
        if (LAD.page > pages) LAD.page = pages; if (LAD.page < 1) LAD.page = 1;
        var from = (LAD.page - 1) * LAD_PAGE, slice = days.slice(from, from + LAD_PAGE);
        h += '<div class="scroll"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Các khoản</th><th class="n">Gốc</th><th class="n">Lãi</th><th class="n">Tổng nhận</th></tr></thead><tbody>' + slice.map(function(d){
          var kind = d.over ? '<span class="badge o">Đã đến hạn</span>' : (d.p > 0 ? '<span class="badge g">Đáo hạn</span>' : '<span class="badge">Chỉ nhận lãi</span>');
          return '<tr><td><b>' + esc(d.date) + '</b></td><td>' + kind + '</td><td style="white-space:normal;max-width:380px">' + d.list.map(function(x){ return itemHtml(x, true); }).join(', ') +
            '</td><td class="n">' + (d.p ? vnd(d.p) : '—') + '</td><td class="n pos">' + (d.i ? vnd(d.i) : '—') + '</td><td class="n"><b>' + vnd(d.p + d.i) + '</b></td></tr>';
        }).join('') + '</tbody></table></div>' +
          '<div class="sub" style="margin-top:6px">Ngày ' + (days.length ? from + 1 : 0) + '–' + (from + slice.length) + ' / ' + days.length + ' ngày có tiền về</div>' + pagerHtml(LAD.page, pages, 'data-lp');
      }
      h += '<div class="sub" style="margin-top:6px">Lãi đã trừ khoản khấu trừ theo cấu hình của tháng đến hạn (bằng với thẻ "Tiền dự kiến nhận"). Sổ trả lãi hằng tháng có các kỳ chỉ nhận lãi; tiền gốc được hoàn trả khi đáo hạn.' + (beyond ? ' Còn ' + beyond + ' sổ đáo hạn sau khoảng này.' : '') + '</div>';
    }
  }
  box.innerHTML = h;
  [].forEach.call(box.querySelectorAll('[data-lr]'), function(btn){
    btn.onclick = function(){ LAD.range = Number(btn.getAttribute('data-lr')); LAD.page = 1; drawLadder(); };
  });
  [].forEach.call(box.querySelectorAll('[data-lv]'), function(btn){
    btn.onclick = function(){ LAD.view = btn.getAttribute('data-lv'); LAD.page = 1; drawLadder(); };
  });
  [].forEach.call(box.querySelectorAll('[data-lp]'), function(btn){
    btn.onclick = function(){ if (btn.disabled) return; LAD.page = Number(btn.getAttribute('data-lp')) || 1; drawLadder(); };
  });
  function mkSlot(){ return { p: 0, iE: 0, iM: 0, list: [] }; }
}

function rSav(){
  var h = '<div id="savDemand"></div>';
  h += '<div class="row"><h2>Sổ tiết kiệm có kỳ hạn</h2><button class="btn" data-act="add" data-ent="savings">+ Thêm sổ</button></div>';
  h += '<div class="note">Lãi cuối kỳ ước tính: gốc × lãi suất năm × số tháng / 12. Lãi trả hằng tháng ước tính: gốc × lãi suất năm / 12. Lãi trong bảng chưa trừ khoản khấu trừ theo cấu hình; lịch tiền dự kiến nhận áp dụng tỷ lệ savingsTaxRate của tháng đến hạn nhận lãi. Số liệu chỉ là ước tính, không xác nhận tiền đã nhận.</div>';
  h += '<div class="card" id="savLadder" style="margin-bottom:14px"></div>';
  var sortOpts = '<option value="">Thứ tự gốc (mặc định)</option>' + SAV_COLS.concat(SAV_EXTRA_SORT).map(function(c){ return '<option value="' + c.k + '">' + esc(c.l) + '</option>'; }).join('');
  h += '<div class="toolbar">' +
    '<input id="savQ" type="search" placeholder="Tìm theo tên sổ / ghi chú..." value="' + esc(SAVV.q) + '">' +
    '<select id="savType"><option value="">Tất cả loại tiền gửi</option>' + Object.keys(TYPE_LABEL).filter(function(k){ return k !== 'DEMAND'; }).map(function(k){ return '<option value="' + k + '"' + (SAVV.type === k ? ' selected' : '') + '>' + esc(TYPE_LABEL[k]) + '</option>'; }).join('') + '</select>' +
    '<select id="savStatus"><option value="">Tất cả trạng thái</option>' + [['active','Đang gửi'],['scheduled','Chưa đến ngày gửi'],['matured','Đã đến hoặc quá ngày đáo hạn'],['closed','Đã tất toán']].map(function(o){ return '<option value="' + o[0] + '"' + (SAVV.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
    '<select id="savSort" title="Sắp xếp theo">' + sortOpts + '</select>' +
    '<button type="button" class="btn ghost" id="savDir"></button>' +
    '<button type="button" class="btn ghost" id="savReset" style="display:none">✕ Xóa bộ lọc</button>' +
    '</div><div id="savTbl"></div>';
  $('t-sav').innerHTML = h;
  drawDemand();
  drawLadder();
  $('savQ').oninput = function(){ SAVV.q = this.value; SAVV.page = 1; drawSavTable(); };
  $('savType').onchange = function(){ SAVV.type = this.value; SAVV.page = 1; drawSavTable(); };
  $('savStatus').onchange = function(){ SAVV.status = this.value; SAVV.page = 1; drawSavTable(); };
  $('savSort').onchange = function(){ SAVV.sort = this.value; SAVV.page = 1; drawSavTable(); };
  $('savDir').onclick = function(){ SAVV.dir = SAVV.dir === 'asc' ? 'desc' : 'asc'; SAVV.page = 1; drawSavTable(); };
  $('savReset').onclick = function(){
    SAVV = { sort: '', dir: 'asc', q: '', type: '', status: '', page: 1 };
    $('savQ').value = ''; $('savType').value = ''; $('savStatus').value = ''; drawSavTable();
  };
  $('savTbl').onclick = function(e){
    var pg = e.target.closest('[data-pg]');
    if (pg && !pg.disabled){ SAVV.page = Number(pg.dataset.pg) || 1; drawSavTable(); var t = $('savTbl'); if (t) t.scrollIntoView({block: 'start', behavior: 'smooth'}); return; }
    var th = e.target.closest('th[data-sort]'); if (!th) return;
    var k = th.dataset.sort;
    if (SAVV.sort === k) SAVV.dir = SAVV.dir === 'asc' ? 'desc' : 'asc';
    else { SAVV.sort = k; SAVV.dir = (k === 'name' || k === 'type' || k === 'startDate' || k === 'maturityDate') ? 'asc' : 'desc'; }
    SAVV.page = 1; drawSavTable();
  };
  drawSavTable();
}

