// Chi tiêu ước tính hàng tháng, đối chiếu với tổng số dư tiền gửi không kỳ hạn
var EXP_TARGET_MONTHS = 4;
// ---------- Chi tiêu: ngân sách (ChiTieu) so với chi thực tế (ThucChi) ----------
function shiftMonth(m, n){ var y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)) - 1 + n; var d = new Date(Date.UTC(y, mo, 1)); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2); }
function lowName(x){ return String(x || '').trim().toLowerCase(); }
// Ngân sách hiệu lực của từng khoản trong một tháng: dòng có "từ tháng" muộn hơn thì thắng
function budgetMap(month){
  var out = Object.create(null), order = [];
  (S.expenses || []).filter(function(x){ return x.status !== 'paused' && (!x.from || String(x.from) <= month) && (!x.to || month <= String(x.to)); })
    .sort(function(a, b){ return String(a.from || '').localeCompare(String(b.from || '')); })
    .forEach(function(x){ var k = lowName(x.name); if (!(k in out)) order.push(k); out[k] = {name: String(x.name).trim(), amount: Number(x.amount) || 0}; });
  return {map: out, order: order};
}
// Index the current immutable snapshot of actual spending once, not once per category/month.
var spendIndexSource = null, spendIndex = Object.create(null);
function spendingForMonth(month){
  var source = S.spends;
  if (source !== spendIndexSource){
    spendIndexSource = source;
    spendIndex = Object.create(null);
    (source || []).forEach(function(r){
      var m = r.month, k = lowName(r.name);
      var entry = spendIndex[m] || (spendIndex[m] = {rows:[], byName:Object.create(null)});
      entry.rows.push(r);
      if (!(k in entry.byName)) entry.byName[k] = r;
    });
  }
  return spendIndex[month] || {rows:[], byName:Object.create(null)};
}
function spendRec(month, name){
  return spendingForMonth(month).byName[lowName(name)] || null;
}
// Danh sách khoản chi của một tháng: có ngân sách trước, rồi các khoản có chi thực tế nhưng không có ngân sách
function monthRows(month){
  var b = budgetMap(month), rows = [], seen = Object.create(null);
  b.order.forEach(function(k){ seen[k] = 1; var r = spendRec(month, b.map[k].name); rows.push({name: b.map[k].name, budget: b.map[k].amount, rec: r, actual: r ? Number(r.amount) || 0 : null}); });
  spendingForMonth(month).rows.filter(function(r){ return !seen[lowName(r.name)]; }).forEach(function(r){ seen[lowName(r.name)] = 1; rows.push({name: String(r.name), budget: 0, rec: r, actual: Number(r.amount) || 0, noBudget: true}); });
  return rows;
}
function spColor(p){ return p > 100 ? '#dc2626' : p >= 90 ? '#d97706' : '#16a34a'; }
function spLabel(p){ return p > 100 ? 'Vượt ngân sách' : p >= 90 ? 'Gần hết ngân sách' : 'Trong ngân sách'; }
function monthTotals(month){
  var rows = monthRows(month), b = 0, a = 0, any = false;
  rows.forEach(function(r){ b += r.budget; if (r.actual != null) { a += r.actual; any = true; } });
  return {budget: b, actual: a, any: any, rows: rows};
}
function expSummary(demandList){
  var cur = S.today.slice(0, 7), bt = monthTotals(cur).budget;
  var tot = 0, n = 0;
  for (var i = 1; i <= 3; i++){ var t = monthTotals(shiftMonth(cur, -i)); if (t.any){ tot += t.actual; n++; } }
  var avg = n ? tot / n : 0, basis = n && avg > 0 ? avg : bt;
  var bal = demandList.reduce(function(a, s){ return a + (Number(s.principal) || 0); }, 0);
  var months = basis > 0 ? bal / basis : null;
  return {count: budgetMap(cur).order.length, monthly: basis, budget: bt, avgActual: avg, avgN: n, bal: bal, months: months,
    tone: months === null ? '' : months >= EXP_TARGET_MONTHS ? 'pos' : months >= 3 ? 'warn' : 'neg'};
}
function expBasisText(E){
  return E.avgN ? 'theo chi thực tế trung bình ' + E.avgN + ' tháng gần nhất (' + vnd(E.avgActual) + ')' : 'theo ngân sách tháng này';
}
// Phần trong tab Tiết kiệm: tiền gửi không kỳ hạn đủ chi trả bao lâu
function drawExpenses(demandList){
  var E = expSummary(demandList);
  var h = '<div class="row" style="margin-top:20px"><h2>Chi tiêu hằng tháng so với tiền gửi không kỳ hạn</h2><button class="btn ghost" data-go="spend">Xem chi tiêu</button></div>';
  if (!(E.monthly > 0)) return h + '<div class="empty" style="margin-bottom:16px">Chưa có ngân sách chi tiêu. Vào tab Chi tiêu để đặt ngân sách (Điện, nước, Con cái, Khác) và nhập chi thực tế, rồi quay lại đây xem tiền gửi không kỳ hạn đủ chi trả bao lâu.</div>';
  var diff = E.bal - E.monthly * EXP_TARGET_MONTHS;
  return h + '<div class="grid">' +
    '<div class="card"><h3>Chi tiêu hằng tháng</h3><div class="big">' + vnd(E.monthly) + '</div><div class="sub">' + expBasisText(E) + (E.avgN ? '<br>Ngân sách tháng này: ' + vnd(E.budget) : '') + '</div></div>' +
    '<div class="card"><h3>Số tháng chi trả từ tiền gửi không kỳ hạn</h3><div class="big ' + E.tone + '">' + num(E.months, 1) + ' tháng</div><div class="sub">Số dư ' + vnd(E.bal) + ' ÷ ' + vnd(E.monthly) + '/tháng</div></div>' +
    '<div class="card"><h3>So với quỹ ' + EXP_TARGET_MONTHS + ' tháng chi tiêu</h3><div class="big ' + (diff >= 0 ? 'pos' : 'neg') + '">' + (diff >= 0 ? '+' : '-') + vnd(Math.abs(diff)) + '</div><div class="sub">' + (diff >= 0 ? 'Dư' : 'Còn thiếu') + ' so với mức tham chiếu ' + vnd(E.monthly * EXP_TARGET_MONTHS) + '</div></div></div>' +
    '<div class="sub" style="margin:6px 0 16px">Mốc tham chiếu của ứng dụng là ' + EXP_TARGET_MONTHS + ' tháng chi tiêu: xanh từ ' + EXP_TARGET_MONTHS + ' tháng, vàng từ 3 tháng, đỏ dưới 3 tháng.</div>';
}
// Ô trên Tổng quan: tiền gửi không kỳ hạn đủ chi trả + tình hình chi tiêu tháng này
function runwayCard(){
  var dl = S.savings.filter(function(s){ return s.type === 'DEMAND' && s.status !== 'closed'; });
  var E = expSummary(dl), cur = S.today.slice(0, 7), T = monthTotals(cur), h = '';
  if (E.monthly > 0)
    h += '<div class="card"><h3>Số tháng chi trả từ tiền gửi không kỳ hạn</h3><div class="big ' + E.tone + '">' + num(E.months, 1) + ' tháng chi tiêu</div>' +
      '<div class="sub">Số dư ' + vnd(E.bal) + ' ÷ ' + vnd(E.monthly) + '/tháng, ' + expBasisText(E) + '. Mốc tham chiếu của ứng dụng là ' + EXP_TARGET_MONTHS + ' tháng.</div></div>';
  if (T.budget > 0){
    var over = T.rows.filter(function(r){ return r.budget > 0 && r.actual != null && r.actual > r.budget; });
    var p = T.budget > 0 ? T.actual / T.budget * 100 : 0;
    h += '<div class="card"><h3>Chi tiêu tháng ' + esc(cur) + '</h3><div class="big" style="font-size:22px">' + vnd(T.actual) + ' <span class="sub">/ ' + vnd(T.budget) + ' ngân sách</span></div>' +
      '<div class="pbar" role="img" aria-label="Đã dùng ' + p.toFixed(0) + '% ngân sách"><i style="width:' + Math.min(100, p) + '%;background:' + spColor(p) + '"></i></div>' +
      '<div class="sub">' + (T.any ? spLabel(p) + ' · ' + p.toFixed(0) + '% ngân sách' : 'Chưa nhập chi thực tế tháng này') +
      (over.length ? ' · <span class="neg">Vượt: ' + over.map(function(r){ return esc(r.name); }).join(', ') + '</span>' : '') + '</div></div>';
  }
  return h;
}

var spMonth = '', spYear = '', spView = 'month';
var spPending = Object.create(null), spConflicts = Object.create(null), spendWriteSeq = 0;
function spendConflictHtml(){
  return Object.keys(spConflicts).map(function(key){
    var c = spConflicts[key];
    return '<div class="note neg" role="alert">Chi thực tế đã thay đổi hoặc có dữ liệu trùng: ' + esc(c.month + ' · ' + c.name) +
      '. Chưa lưu thao tác của bạn (' + esc(c.raw === '' ? 'xóa số tiền' : c.raw + ' ₫') +
      '). Hãy giữ lại số tiền, tải lại trang và kiểm tra trước khi nhập lại. Nếu vẫn lỗi, hãy kiểm tra tính toàn vẹn dữ liệu.</div>';
  }).join('');
}
function spendRefreshBlocked(){
  var field = document.activeElement;
  return Object.keys(spPending).length > 0 ||
    !!(field && field.matches('.tab.on input, .tab.on select, .tab.on textarea'));
}
function spendKey(month, name){ return JSON.stringify([month, lowName(name)]); }
function currentSpendInput(key){
  return Array.from(document.querySelectorAll('#spBody .spamt')).find(function(el){ return el.dataset.spKey === key; }) || null;
}
function rSpend(){
  if (!spMonth) spMonth = S.today.slice(0, 7);
  if (!spYear) spYear = S.today.slice(0, 4);
  var h = '<div class="row"><h2>Kiểm soát chi tiêu</h2><div class="seg"><button data-sv="month" class="' + (spView === 'month' ? 'on' : '') + '">Theo tháng</button><button data-sv="year" class="' + (spView === 'year' ? 'on' : '') + '">Cả năm</button><button data-sv="years" class="' + (spView === 'years' ? 'on' : '') + '">Các năm</button></div></div>';
  h += '<div id="spBody"></div>';
  // quản lý ngân sách
  var bl = (S.expenses || []).slice().sort(function(a, b){ return lowName(a.name).localeCompare(lowName(b.name)) || String(b.from || '').localeCompare(String(a.from || '')); });
  h += '<div class="row" style="margin-top:24px"><h2>Ngân sách các khoản chi</h2><button class="btn" data-act="add" data-ent="expense">+ Thêm ngân sách</button></div>' +
    '<div class="note">Mỗi dòng là ngân sách mỗi tháng của một khoản, áp dụng từ tháng bắt đầu đến hết tháng kết thúc (trống = không giới hạn). Muốn đổi ngân sách giữa năm: thêm dòng mới cùng tên với "Áp dụng từ tháng" mới (dòng có tháng bắt đầu muộn hơn được ưu tiên), các tháng cũ giữ nguyên.</div>';
  if (!bl.length) h += '<div class="empty">Chưa có ngân sách nào. Thêm các khoản như Điện, nước, Internet, Con cái, Khác.</div>';
  else h += '<div class="scroll"><table><thead><tr><th>Khoản chi</th><th class="n">Ngân sách/tháng</th><th>Từ tháng</th><th>Đến hết tháng</th><th>Ghi chú</th><th></th></tr></thead><tbody>' +
    bl.map(function(x){
      var paused = x.status === 'paused';
      return '<tr' + (paused ? ' style="opacity:.55"' : '') + '><td><b>' + esc(x.name) + '</b>' + (paused ? ' <span class="badge x">Tạm dừng</span>' : '') + '</td><td class="n">' + vnd(Number(x.amount) || 0) + '</td><td>' + (x.from ? esc(x.from) : '<span class="sub">từ đầu</span>') + '</td><td>' + (x.to ? esc(x.to) : '<span class="sub">không giới hạn</span>') + '</td><td>' + esc(x.note || '') + '</td><td>' + acts('expense', x.id) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  $('t-spend').innerHTML = h;
  [].forEach.call($('t-spend').querySelectorAll('[data-sv]'), function(b){ b.onclick = function(){ spView = b.getAttribute('data-sv'); rSpend(); }; });
  drawSpendBody();
}
function drawSpendBody(){ if (spView === 'years') drawSpendYears(); else if (spView === 'year') drawSpendYear(); else drawSpendMonth(); }
// Màu theo khoản chi (cố định theo tên, không đổi khi lọc năm); quá 6 khoản thì gộp vào "Khác"
var SP_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300'], SP_OTHER = '#9ca3af';
function spCats(){
  var seen = {}, list = [];
  (S.expenses || []).concat(S.spends || []).forEach(function(x){ var k = lowName(x.name); if (k && !seen[k]){ seen[k] = 1; list.push(String(x.name).trim()); } });
  return list.sort(function(a, b){ return lowName(a).localeCompare(lowName(b)); });
}
// Biểu đồ cột chồng theo khoản chi; mỗi cột {label, full, parts:[{name,value}], budget}; vạch ngang đen = ngân sách
function stackChart(boxId, legendId, cols){
  var box = $(boxId), lg = $(legendId);
  var W = 760, H = 260, L = 46, R = 10, T0 = 18, B = 26, pw = W - L - R, ph = H - T0 - B, n = cols.length, slot = pw / n, bw = Math.min(30, slot * 0.6);
  var order = spCats(), mx = 0, used = {}, hasBudget = false;
  var ranks = Object.create(null);
  order.forEach(function(nm, i){ ranks[lowName(nm)] = i; });
  function rank(nm){ var k = lowName(nm); return k in ranks ? ranks[k] : -1; }
  function color(nm){ var i = rank(nm); return i >= 0 && i < SP_COLORS.length ? SP_COLORS[i] : SP_OTHER; }
  cols.forEach(function(c){ var t = c.parts.reduce(function(a, p){ return a + p.value; }, 0); c.total = t; mx = Math.max(mx, t, c.budget || 0); if (c.budget) hasBudget = true; c.parts.forEach(function(p){ used[lowName(p.name)] = p.name; }); });
  if (!(mx > 0)){ box.innerHTML = '<div class="empty">Chưa có dữ liệu chi thực tế để vẽ biểu đồ.</div>'; if (lg) lg.innerHTML = ''; return; }
  var top = niceMax(mx * 1.12), Y = function(v){ return T0 + ph - v / top * ph; };
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;overflow:visible" role="img" aria-label="Biểu đồ chi thực tế">';
  for (var t = 0; t <= 4; t++){ var v = top * t / 4, y = Y(v); svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e5e7eb"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#6b7280">' + trFmt(v) + '</text>'; }
  cols.forEach(function(c, i){
    var cx = L + slot * (i + 0.5), x = cx - bw / 2, acc = 0;
    var sorted = c.parts.slice().sort(function(a, b){ return rank(a.name) - rank(b.name); });
    sorted.forEach(function(p, k){
      var y1 = Y(acc), y0 = Y(acc + p.value), hh = y1 - y0, last = k === sorted.length - 1, r = Math.min(4, bw / 2, hh);
      var tip = '<title>' + esc(c.full) + ' · ' + esc(p.name) + ': ' + vnd(p.value) + '</title>';
      svg += last
        ? '<path d="M' + x + ' ' + y1 + 'V' + (y0 + r) + 'Q' + x + ' ' + y0 + ' ' + (x + r) + ' ' + y0 + 'H' + (x + bw - r) + 'Q' + (x + bw) + ' ' + y0 + ' ' + (x + bw) + ' ' + (y0 + r) + 'V' + y1 + 'Z" fill="' + color(p.name) + '" stroke="#fff" stroke-width="1">' + tip + '</path>'
        : '<rect x="' + x + '" y="' + y0 + '" width="' + bw + '" height="' + hh + '" fill="' + color(p.name) + '" stroke="#fff" stroke-width="1">' + tip + '</rect>';
      acc += p.value;
    });
    if (c.budget > 0) svg += '<line x1="' + (x - 4) + '" x2="' + (x + bw + 4) + '" y1="' + Y(c.budget) + '" y2="' + Y(c.budget) + '" stroke="#111827" stroke-width="2"><title>' + esc(c.full) + ' · ngân sách ' + vnd(c.budget) + '</title></line>';
    if (c.total > 0) svg += '<text x="' + cx + '" y="' + (Y(Math.max(c.total, c.budget || 0)) - 6) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#374151">' + trFmt(c.total) + '</text>';
    svg += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="#6b7280">' + esc(c.label) + '</text>';
    var tt = esc(c.full) + '&#10;' + sorted.map(function(p){ return esc(p.name) + ': ' + vnd(p.value); }).join('&#10;') + '&#10;Tổng: ' + vnd(c.total) + (c.budget ? '&#10;Ngân sách: ' + vnd(c.budget) : '');
    svg += '<rect x="' + (cx - slot / 2) + '" y="' + T0 + '" width="' + slot + '" height="' + ph + '" fill="transparent"><title>' + tt + '</title></rect>';
  });
  box.innerHTML = svg + '</svg>';
  if (lg) lg.innerHTML = '<div class="legend" style="margin-bottom:6px">' + order.filter(function(nm){ return used[lowName(nm)]; }).map(function(nm){
      return '<span><i class="dot" style="background:' + color(nm) + '"></i> ' + esc(nm) + '</span>'; }).join(' ') +
    (hasBudget ? ' <span><i style="display:inline-block;width:14px;height:0;border-top:2px solid #111827;vertical-align:middle;margin-right:4px"></i> Ngân sách tháng</span>' : '') + '</div>';
}
function drawSpendYears(){
  var box = $('spBody'), cur = S.today.slice(0, 7), ys = {};
  (S.spends || []).forEach(function(r){ ys[String(r.month).slice(0, 4)] = 1; });
  var years = Object.keys(ys).sort();
  if (!years.length){ box.innerHTML = '<div class="empty">Chưa có dữ liệu chi thực tế nào để so sánh giữa các năm.</div>'; return; }
  var rows = years.map(function(y){
    var parts = {}, mcount = 0, bud = 0, tot = 0;
    for (var m = 1; m <= 12; m++){
      var mm = y + '-' + ('0' + m).slice(-2), T = monthTotals(mm);
      if (!T.any) continue;
      mcount++; bud += T.budget; tot += T.actual;
      T.rows.forEach(function(r){ if (r.actual != null && r.actual > 0){ var k = lowName(r.name); parts[k] = parts[k] || {name: r.name, value: 0}; parts[k].value += r.actual; } });
    }
    return {year: y, parts: Object.keys(parts).map(function(k){ return parts[k]; }), months: mcount, budget: bud, total: tot, avg: mcount ? tot / mcount : 0};
  });
  var h = '<div class="card"><h3>Tổng chi thực tế theo năm và theo khoản chi</h3><div id="spLegend"></div><div id="spChart"></div></div>';
  h += '<div class="scroll" style="margin-top:14px"><table><thead><tr><th>Năm</th><th class="n">Tổng chi thực tế</th><th class="n">Số tháng đã nhập</th><th class="n">Trung bình/tháng</th><th class="n">So với năm trước</th><th class="n">Ngân sách (các tháng đã nhập)</th></tr></thead><tbody>' +
    rows.map(function(r, i){
      var pv = i > 0 ? rows[i - 1] : null, ch = pv && pv.avg > 0 ? (r.avg - pv.avg) / pv.avg * 100 : null;
      return '<tr><td><b>' + esc(r.year) + '</b></td><td class="n">' + vnd(r.total) + '</td><td class="n">' + r.months + '/12</td><td class="n">' + vnd(r.avg) + '</td><td class="n ' + (ch == null ? 'sub' : ch > 0 ? 'neg' : 'pos') + '">' + (ch == null ? '—' : (ch > 0 ? '▲ +' : '▼ ') + ch.toFixed(1).replace('.', ',') + '%') + '</td><td class="n">' + (r.budget > 0 ? vnd(r.budget) : '—') + '</td></tr>';
    }).join('') + '</tbody></table></div><div class="sub" style="margin-top:6px">"So với năm trước" so sánh trung bình mỗi tháng (đã nhập), nên năm chưa đủ 12 tháng vẫn so được. Chi nhiều hơn tô đỏ, ít hơn tô xanh. Vạch đen trên cột là ngân sách của các tháng đã nhập.</div>';
  box.innerHTML = h;
  stackChart('spChart', 'spLegend', rows.map(function(r){ return {label: r.year, full: 'Năm ' + r.year + ' (' + r.months + ' tháng đã nhập)', parts: r.parts, budget: r.budget}; }));
}


function spendRowDyn(r, i){
  var p = r.budget > 0 && r.actual != null ? r.actual / r.budget * 100 : null;
  var diff = r.actual == null ? null : r.budget - r.actual;
  return {
    diff: diff == null ? '—' : (diff >= 0 ? 'còn ' : 'vượt ') + vnd(Math.abs(diff)),
    diffCls: diff == null ? 'sub' : diff >= 0 ? 'pos' : 'neg',
    bar: p == null ? '' : '<div class="pbar"><i style="width:' + Math.min(100, p) + '%;background:' + spColor(p) + '"></i></div><div class="sub">' + spLabel(p) + ' · ' + p.toFixed(0) + '%</div>'
  };
}
function spendTotalsHtml(T){
  var p = T.budget > 0 ? T.actual / T.budget * 100 : 0, left = T.budget - T.actual;
  return '<div class="card"><h3>Ngân sách tháng</h3><div class="big">' + vnd(T.budget) + '</div></div>' +
    '<div class="card"><h3>Chi thực tế</h3><div class="big">' + vnd(T.actual) + '</div><div class="sub">' + (T.budget > 0 && T.any ? p.toFixed(0) + '% ngân sách' : 'Chưa nhập') + '</div></div>' +
    '<div class="card"><h3>' + (left >= 0 ? 'Còn lại' : 'Vượt ngân sách') + '</h3><div class="big ' + (T.any ? (left >= 0 ? 'pos' : 'neg') : '') + '">' + (T.any ? vnd(Math.abs(left)) : '—') + '</div></div>';
}
function drawSpendMonth(){
  var box = $('spBody'), month = spMonth, T = monthTotals(month), cur = S.today.slice(0, 7);
  var h = '<div class="pl"><div style="flex:0 0 auto"><button class="btn ghost" data-mv="-1" aria-label="Tháng trước">‹</button></div>' +
    '<div><input type="month" id="spM" value="' + esc(spMonth) + '"></div>' +
    '<div style="flex:0 0 auto"><button class="btn ghost" data-mv="1" aria-label="Tháng sau">›</button></div>' +
    (spMonth !== cur ? '<div style="flex:0 0 auto"><button class="btn ghost" data-mv="0">Về tháng này</button></div>' : '') + '</div>';
  h += '<div id="spConflicts">' + spendConflictHtml() + '</div>';
  h += '<div class="grid" id="spTot">' + spendTotalsHtml(T) + '</div>';
  if (!T.rows.length) h += '<div class="empty">Tháng ' + esc(spMonth) + ' chưa có khoản chi nào có ngân sách. Thêm ngân sách ở dưới.</div>';
  else {
    h += '<div class="scroll"><table><thead><tr><th>Khoản chi</th><th class="n">Ngân sách</th><th class="n">Chi thực tế (₫)</th><th class="n">Chênh lệch</th><th style="min-width:130px">Tiến độ</th></tr></thead><tbody>' +
      T.rows.map(function(r, i){
        var d = spendRowDyn(r, i);
        return '<tr><td><b>' + esc(r.name) + '</b>' + (r.noBudget ? ' <span class="badge x">chưa có ngân sách</span>' : '') + '</td><td class="n">' + (r.noBudget ? '—' : vnd(r.budget)) + '</td>' +
          '<td class="n"><input class="spamt" type="number" min="0" step="any" inputmode="numeric" data-i="' + i + '" data-sp-key="' + esc(spendKey(month, r.name)) + '"' + ((spPending[spendKey(month, r.name)] || spConflicts[spendKey(month, r.name)]) ? ' disabled' : '') + ' value="' + (r.actual == null ? '' : r.actual) + '" placeholder="nhập số tiền" aria-label="Chi thực tế ' + esc(r.name) + '"></td>' +
          '<td class="n ' + d.diffCls + '" id="sd' + i + '">' + d.diff + '</td><td id="sb' + i + '">' + d.bar + '</td></tr>';
      }).join('') + '</tbody></table></div><div class="sub" style="margin-top:6px">Nhập số tiền chi thực tế rồi bấm Enter hoặc chuyển sang ô khác để lưu. Xóa nội dung trong ô để bỏ số tiền đã nhập.</div>';
  }
  box.innerHTML = h;
  $('spM').onchange = function(){ if (/^\d{4}-\d{2}$/.test(this.value)) { spMonth = this.value; spYear = spMonth.slice(0, 4); drawSpendMonth(); } };
  [].forEach.call(box.querySelectorAll('[data-mv]'), function(b){
    b.onclick = function(){ var n = Number(b.getAttribute('data-mv')); spMonth = n === 0 ? cur : shiftMonth(spMonth, n); spYear = spMonth.slice(0, 4); drawSpendMonth(); };
  });
  [].forEach.call(box.querySelectorAll('.spamt'), function(inp){
    var i = Number(inp.getAttribute('data-i')), row = T.rows[i];
    inp.onkeydown = function(e){ if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); var nx = box.querySelector('.spamt[data-i="' + (i + 1) + '"]'); if (nx) nx.focus(); } };
    // A number field can expose an empty value while the user has typed invalid text.
    // Remember the last input state in case the browser sanitizes it before change.
    inp.oninput = function(){ inp._spBadInput = inp.validity.badInput; };
    inp.onchange = function(){ saveSpend(month, row.name, inp); };
    inp.onblur = function(){ if (inp._spBadInput || inp.validity.badInput) saveSpend(month, row.name, inp); };
  });
}
function saveSpend(month, name, inp){
  var key = spendKey(month, name), raw = String(inp.value).trim();
  // Resolve current record at the time of the edit, not when the table was rendered.
  var old = spendRec(month, name);
  var actual = old ? Number(old.amount) : null;
  if (spPending[key] || spConflicts[key]) return Promise.resolve();
  if (inp._spBadInput || (inp.validity && inp.validity.badInput)){
    inp._spBadInput = false;
    bad('Số tiền không hợp lệ. Chưa thay đổi chi thực tế.');
    inp.value = actual == null ? '' : actual;
    return Promise.resolve();
  }
  if (raw === '' && !old) return Promise.resolve();
  var v = raw === '' ? null : Number(raw);
  if (v !== null && (!Number.isFinite(v) || v < 0)){ bad('Số tiền không hợp lệ'); inp.value = actual == null ? '' : actual; return Promise.resolve(); }
  if (v === actual) return Promise.resolve();
  spPending[key] = true;
  spendWriteSeq++;
  inp.disabled = true;
  var expected = old ? {id: old.id, month: old.month, name: String(old.name), amount: Number(old.amount), note: String(old.note == null ? '' : old.note)} : null;
  var request = call('updateSpend', {month: month, name: name, amount: v, expected: expected}).then(function(result){
    if (result.conflict){
      spConflicts[key] = {month: month, name: name, raw: raw};
      bad('Chi thực tế đã thay đổi. Chưa lưu thao tác; hãy tải lại trang và kiểm tra.');
      return;
    }
    // Only update the logical month/category: a deleted ID can be reused elsewhere.
    var nextSpends = S.spends.filter(function(r){ return spendKey(r.month, r.name) !== key; });
    if (result.record) nextSpends.push(result.record);
    S.spends = nextSpends;
    ok(result.record ? 'Đã lưu chi thực tế: ' + name : 'Đã xóa số tiền chi thực tế');
  });
  return request.catch(function(e){ bad(e.message); }).finally(function(){
    delete spPending[key];
    // A month/tab change can replace the original input. Only update the matching current row.
    inp.disabled = false;
    afterSpendChange(month, name);
  });
}
// Update only the saved row: other inputs may contain an unsaved edit or be awaiting a response.
function afterSpendChange(month, name){
  var conflicts = $('spConflicts');
  if (conflicts) conflicts.innerHTML = spendConflictHtml();
  if (spView === 'month' && spMonth === month){
    var T = monthTotals(month), tot = $('spTot');
    if (tot) tot.innerHTML = spendTotalsHtml(T);
    var key = spendKey(month, name), inp = currentSpendInput(key);
    if (inp){
      var r = T.rows.find(function(row){ return lowName(row.name) === lowName(name); }) || {name: name, budget: 0, actual: null};
      var i = inp.dataset.i, d = spendRowDyn(r, i), a = $('sd' + i), b = $('sb' + i);
      if (a){ a.className = 'n ' + d.diffCls; a.textContent = d.diff; }
      if (b) b.innerHTML = d.bar;
      inp.disabled = !!(spPending[key] || spConflicts[key]);
      inp.value = r.actual == null ? '' : r.actual;
    }
  } else if (spView !== 'month') {
    drawSpendBody();
  }
  invalidateTabs(['dash', 'sav']);
}
function drawSpendYear(){
  var box = $('spBody'), cur = S.today.slice(0, 7);
  var years = {}; years[S.today.slice(0, 4)] = 1; years[spYear] = 1;
  (S.spends || []).forEach(function(r){ years[String(r.month).slice(0, 4)] = 1; });
  (S.expenses || []).forEach(function(x){ if (x.from) years[String(x.from).slice(0, 4)] = 1; });
  var ys = Object.keys(years).sort().reverse();
  var months = []; for (var m = 1; m <= 12; m++) months.push(spYear + '-' + ('0' + m).slice(-2));
  var data = months.map(function(m){ return monthTotals(m); });
  var names = [], seen = {};
  data.forEach(function(T){ T.rows.forEach(function(r){ var k = lowName(r.name); if (!seen[k]){ seen[k] = 1; names.push(r.name); } }); });
  var ytdB = 0, ytdA = 0;
  var h = '<div class="pl"><div style="flex:0 0 160px"><label>Năm</label><select id="spY">' + ys.map(function(y){ return '<option' + (y === spYear ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></div></div>';
  if (!names.length){ box.innerHTML = h + '<div class="empty">Năm ' + esc(spYear) + ' chưa có ngân sách hoặc chi thực tế nào.</div>'; $('spY').onchange = function(){ spYear = this.value; spMonth = spYear + '-' + (spYear === S.today.slice(0, 4) ? S.today.slice(5, 7) : '01'); drawSpendYear(); }; return; }
  // bảng khoản chi x tháng; tổng lũy kế chỉ tính các tháng đã tới
  h += '<div class="scroll"><table class="ytbl"><thead><tr><th>Khoản chi</th>' + months.map(function(m){ return '<th class="n">' + m.slice(5) + '</th>'; }).join('') + '<th class="n">Chi thực tế lũy kế</th><th class="n">Lũy kế ngân sách</th></tr></thead><tbody>';
  names.forEach(function(nm){
    var sa = 0, sb = 0;
    h += '<tr><td><b>' + esc(nm) + '</b></td>' + months.map(function(m, mi){
      var r = data[mi].rows.filter(function(x){ return lowName(x.name) === lowName(nm); })[0];
      if (!r) return '<td class="n sub">·</td>';
      if (m <= cur && data[mi].any){ sb += r.budget; }   // chỉ so ngân sách của các tháng đã nhập chi thực tế
      if (r.actual == null) return '<td class="n sub" title="Ngân sách ' + vnd(r.budget) + '">' + (m <= cur ? '—' : '·') + '</td>';
      sa += r.actual;
      var over = r.budget > 0 && r.actual > r.budget;
      return '<td class="n ' + (over ? 'neg' : '') + '" title="Ngân sách ' + vnd(r.budget) + ', chi thực tế ' + vnd(r.actual) + '">' + (over ? '▲ ' : '') + trFmt(r.actual) + '</td>';
    }).join('') + '<td class="n"><b>' + vnd(sa) + '</b></td><td class="n">' + (sb > 0 ? vnd(sb) : '—') + '</td></tr>';
    ytdA += sa; ytdB += sb;
  });
  h += '<tr><td><b>Tổng</b></td>' + months.map(function(m, mi){ var T = data[mi]; return '<td class="n">' + (T.any ? trFmt(T.actual) : (m <= cur && T.budget > 0 ? '—' : '·')) + '</td>'; }).join('') +
    '<td class="n"><b>' + vnd(ytdA) + '</b></td><td class="n"><b>' + (ytdB > 0 ? vnd(ytdB) : '—') + '</b></td></tr></tbody></table></div>' +
    '<div class="sub" style="margin:6px 0 14px">▲ đỏ = vượt ngân sách tháng đó; di chuột để xem ngân sách và chi thực tế. Ngân sách lũy kế chỉ tính các tháng đã nhập chi thực tế (không tính tháng chưa tới hay chưa nhập).</div>';
  var dl = ytdB - ytdA;
  h += '<div class="grid"><div class="card"><h3>Chi thực tế lũy kế ' + esc(spYear) + '</h3><div class="big">' + vnd(ytdA) + '</div></div><div class="card"><h3>' + (ytdB <= 0 ? 'So với ngân sách' : dl >= 0 ? 'Còn trong ngân sách' : 'Đã vượt ngân sách') + '</h3><div class="big ' + (ytdB <= 0 ? '' : dl >= 0 ? 'pos' : 'neg') + '">' + (ytdB <= 0 ? '—' : vnd(Math.abs(dl))) + '</div><div class="sub">' + (ytdB <= 0 ? 'Chưa có ngân sách cho các tháng đã nhập' : 'So với ngân sách lũy kế ' + vnd(ytdB)) + '</div></div></div>';
  h += '<div class="card" style="margin-top:14px"><h3>Chi thực tế theo tháng và theo khoản chi, năm ' + esc(spYear) + '</h3><div id="spLegend"></div><div id="spChart"></div></div>';
  box.innerHTML = h;
  $('spY').onchange = function(){ spYear = this.value; spMonth = spYear + '-' + (spYear === S.today.slice(0, 4) ? S.today.slice(5, 7) : '01'); drawSpendYear(); };
  stackChart('spChart', 'spLegend', months.map(function(m, mi){
    var T = data[mi], parts = [];
    T.rows.forEach(function(r){ if (r.actual != null && r.actual > 0) parts.push({name: r.name, value: r.actual}); });
    return {label: m.slice(5), full: 'Tháng ' + m, parts: parts, budget: T.any ? T.budget : 0};
  }));
}

