// Trang Lương & Thuế: mỗi trang là một năm
var SALV = { year: '', calcOpen: false };
function drawSalTable(){
  var box = $('salTbl'); if (!box) return;
  if (!S.salary.length){ box.innerHTML = '<div class="empty">Chưa có dữ liệu lương.</div>'; return; }
  var years = [];
  S.salary.forEach(function(s){ var y = String(s.month).slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
  years.sort();
  if (years.indexOf(SALV.year) < 0){
    var cy = S.today.slice(0, 4);
    SALV.year = years.indexOf(cy) >= 0 ? cy : years[years.length - 1];
  }
  var idx = years.indexOf(SALV.year);
  var rows = S.salary.filter(function(s){ return String(s.month).slice(0, 4) === SALV.year; });
  var h = '<div class="pager" style="margin:0 0 12px;justify-content:flex-start"><button type="button" title="Năm trước" data-yr="' + (years[idx - 1] || '') + '"' + (idx <= 0 ? ' disabled' : '') + '>‹</button>' +
    '<button type="button" class="on" data-yr="' + SALV.year + '">' + SALV.year + '</button>' +
    '<button type="button" title="Năm sau" data-yr="' + (years[idx + 1] || '') + '"' + (idx >= years.length - 1 ? ' disabled' : '') + '>›</button></div>';
  h += '<div class="scroll"><table><thead><tr><th>Tháng</th><th class="n">Trước thuế, bảo hiểm</th><th class="n">Bảo hiểm</th><th class="n">Thu nhập tính thuế</th><th class="n">Thuế TNCN</th><th class="n">Thực nhận</th><th></th></tr></thead><tbody>';
  var tg = 0, ti = 0, tt = 0, tn = 0;
  rows.forEach(function(s){
    var c = s.calc;
    tg += c.gross || 0; ti += c.insurance || 0; tt += c.tax || 0; tn += c.net || 0;
    h += '<tr><td><b>' + esc(s.month) + '</b></td><td class="n">' + vnd(c.gross) + '</td><td class="n">' + vnd(c.insurance) + '</td><td class="n">' + vnd(c.taxBase) + '</td><td class="n neg">' + vnd(c.tax) + '</td><td class="n pos"><b>' + vnd(c.net) + '</b></td><td><button class="lnk" data-act="detail" data-key="' + esc(s.id) + '">Chi tiết</button>' + acts('salary', s.id) + '</td></tr>';
  });
  h += '</tbody></table></div><div class="sub" style="margin-top:8px">Năm ' + esc(SALV.year) + ': ' + rows.length + ' tháng · trước thuế, bảo hiểm ' + vnd(tg) + ' · bảo hiểm ' + vnd(ti) + ' · thuế TNCN ' + vnd(tt) + ' · thực nhận ' + vnd(tn) + '</div>';
  box.innerHTML = h;
}

// ---- Biểu đồ lương: theo dõi các lần tăng lương gross (không tính thưởng) ----
function salaryRaises(rows){
  // rows: tăng dần theo tháng, mỗi dòng {month, fixed}
  var out = [];
  for (var i = 1; i < rows.length; i++){
    var d = rows[i].fixed - rows[i - 1].fixed;
    if (d > 0.5) out.push({month: rows[i].month, from: rows[i - 1].fixed, to: rows[i].fixed, diff: d, pct: rows[i - 1].fixed > 0 ? d / rows[i - 1].fixed : null, i: i});
  }
  return out;
}
function salChartRows(){
  var cur = S.today.slice(0, 7);
  return S.salary.filter(function(x){ return String(x.month) <= cur && x.calc; }).map(function(x){
    var g = Number(x.calc.gross) || 0, b = Number(x.bonus) || 0;
    return {month: String(x.month), gross: g, bonus: b, fixed: g - b};
  }).sort(function(a, b){ return a.month < b.month ? -1 : a.month > b.month ? 1 : 0; });
}
function niceMax(v){
  if (!(v > 0)) return 1;
  var e = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), f = v / e;
  var n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return n * e;
}
function trFmt(v){ var m = v / 1e6; return (Math.round(m * 10) / 10).toString().replace('.', ',') + ' tr'; }
function drawSalChart(){
  var box = $('salChart'); if (!box) return;
  var rows = salChartRows();
  if (rows.length < 1){ box.innerHTML = '<div class="empty">Chưa có dữ liệu lương để vẽ biểu đồ.</div>'; return; }
  var raises = salaryRaises(rows);
  var first = rows[0], last = rows[rows.length - 1];
  var since = first.fixed > 0 ? (last.fixed - first.fixed) / first.fixed : null;
  var lastR = raises.length ? raises[raises.length - 1] : null;

  var h = '<div class="sc-stats">' +
    '<div><div class="sub">Thu nhập không gồm thưởng hiện tại</div><div class="v">' + vnd(last.fixed) + '</div></div>' +
    '<div><div class="sub">Tăng từ ' + esc(first.month) + '</div><div class="v ' + (since > 0 ? 'pos' : '') + '">' + (since == null ? '—' : (since > 0 ? '+' : '') + (since * 100).toFixed(1).replace('.', ',') + '%') + '</div></div>' +
    '<div><div class="sub">Số lần tăng lương</div><div class="v">' + raises.length + '</div></div>' +
    '<div><div class="sub">Lần tăng gần nhất</div><div class="v">' + (lastR ? esc(lastR.month) : '—') + '</div></div></div>';

  // hình học
  var W = 760, H = 280, L = 44, R = 12, T = 22, B = 30, pw = W - L - R, ph = H - T - B;
  var maxV = 0; rows.forEach(function(r){ if (r.gross > maxV) maxV = r.gross; });
  var top = niceMax(maxV * 1.08), n = rows.length, slot = pw / n, bw = Math.min(24, slot * 0.62);
  function X(i){ return L + slot * (i + 0.5); }
  function Y(v){ return T + ph - (v / top) * ph; }
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Biểu đồ thu nhập trước thuế, bảo hiểm theo tháng và các lần tăng thu nhập">';
  var ticks = 4;
  for (var t = 0; t <= ticks; t++){
    var v = top * t / ticks, y = Y(v);
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e5e7eb" stroke-width="1"/>' +
      '<text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#6b7280">' + trFmt(v) + '</text>';
  }
  // cột: tổng gross (có thưởng) - nhạt
  rows.forEach(function(r, i){
    var y = Y(r.gross), hh = T + ph - y, x = X(i) - bw / 2, rad = Math.min(4, bw / 2, hh);
    if (hh <= 0) return;
    svg += '<path d="M' + x + ' ' + (T + ph) + 'V' + (y + rad) + 'Q' + x + ' ' + y + ' ' + (x + rad) + ' ' + y + 'H' + (x + bw - rad) + 'Q' + (x + bw) + ' ' + y + ' ' + (x + bw) + ' ' + (y + rad) + 'V' + (T + ph) + 'Z" fill="#bfd3f5"/>';
  });
  // đường bậc thang: gross cố định
  var d = '';
  rows.forEach(function(r, i){
    var x = X(i), y = Y(r.fixed);
    d += (i === 0 ? 'M' + x + ' ' + y : 'H' + x + 'V' + y);
  });
  svg += '<path d="' + d + '" fill="none" stroke="#2563eb" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
  // nhãn trục X thưa
  var every = Math.max(1, Math.ceil(n / 12));
  rows.forEach(function(r, i){
    if (i % every === 0 || i === n - 1) {
      if (i !== n - 1 && n - 1 - i < every * 0.6) return;
      svg += '<text x="' + X(i) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="#6b7280">' + esc(r.month.slice(2)) + '</text>';
    }
  });
  // mốc tăng lương
  raises.forEach(function(rz){
    var x = X(rz.i), y = Y(rz.to);
    svg += '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#16a34a" stroke="#fff" stroke-width="2"/>' +
      '<text x="' + x + '" y="' + Math.max(12, y - 11) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#1f2937">' + (rz.pct == null ? '' : '+' + (rz.pct * 100).toFixed(0) + '%') + '</text>';
  });
  // vùng hover theo từng tháng (rộng ≥ 24px)
  rows.forEach(function(r, i){
    svg += '<rect class="sc-hit" data-i="' + i + '" x="' + (X(i) - Math.max(12, slot / 2)) + '" y="' + T + '" width="' + Math.max(24, slot) + '" height="' + ph + '" tabindex="0"/>';
  });
  svg += '</svg>';

  h += '<div class="legend" style="margin-bottom:6px"><span><i class="dot" style="background:#bfd3f5"></i> Tổng thu nhập (gồm thưởng)</span> ' +
    '<span><i class="dot" style="background:#2563eb"></i> Thu nhập không gồm thưởng</span> ' +
    '<span><i class="dot" style="background:#16a34a"></i> Lần tăng lương</span></div>' +
    '<div class="sc-wrap chart-scroll" role="region" aria-label="Biểu đồ lương, cuộn ngang để xem thêm" tabindex="0">' + svg + '<div class="sc-tip" id="scTip"></div></div>';

  // bảng các lần tăng
  h += '<h3 style="margin:16px 0 8px">Các lần tăng lương</h3>';
  if (!raises.length) h += '<div class="sub">Chưa có lần tăng nào trong dữ liệu (so sánh thu nhập trước thuế, bảo hiểm không gồm thưởng giữa các tháng liên tiếp).</div>';
  else {
    h += '<div class="scroll"><table><thead><tr><th>Từ tháng</th><th class="n">Trước</th><th class="n">Sau</th><th class="n">Tăng thêm</th><th class="n">%</th></tr></thead><tbody>';
    raises.slice().reverse().forEach(function(rz){
      h += '<tr><td><b>' + esc(rz.month) + '</b></td><td class="n">' + vnd(rz.from) + '</td><td class="n">' + vnd(rz.to) + '</td><td class="n pos">+' + vnd(rz.diff) + '</td><td class="n pos">' + (rz.pct == null ? '—' : '+' + (rz.pct * 100).toFixed(1).replace('.', ',') + '%') + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '<div class="sub" style="margin-top:8px">Lần tăng được ghi nhận khi thu nhập không gồm thưởng cao hơn tháng liền trước. Tiền thưởng không được tính là tăng thu nhập. Chỉ hiển thị đến tháng hiện tại.</div>';
  box.innerHTML = h;

  var tip = $('scTip'), wrap = box.querySelector('.sc-wrap');
  function show(i, ev){
    var r = rows[i], rz = raises.filter(function(x){ return x.i === i; })[0];
    tip.textContent = '';
    function line(txt, strong){ var e = document.createElement(strong ? 'b' : 'div'); e.textContent = txt; tip.appendChild(e); if (strong) tip.appendChild(document.createElement('br')); }
    line(vnd(r.fixed), true);
    line('Thu nhập không gồm thưởng · ' + r.month);
    if (r.bonus) line('Thưởng ' + vnd(r.bonus) + ' → tổng ' + vnd(r.gross));
    if (rz) line('Tăng ' + vnd(rz.diff) + (rz.pct == null ? '' : ' (+' + (rz.pct * 100).toFixed(1).replace('.', ',') + '%)'));
    tip.style.display = 'block';
    var wr = wrap.getBoundingClientRect(), tr = ev.target.getBoundingClientRect();
    var cx = tr.left + tr.width / 2 - wr.left, tw = tip.offsetWidth;
    tip.style.left = wrap.scrollLeft + Math.max(0, Math.min(wr.width - tw, cx - tw / 2)) + 'px';
    tip.style.top = Math.round(wr.height * 0.58) + 'px';
  }
  function hide(){ tip.style.display = 'none'; }
  box.querySelectorAll('.sc-hit').forEach(function(el){
    var i = Number(el.getAttribute('data-i'));
    el.addEventListener('pointerenter', function(e){ show(i, e); });
    el.addEventListener('pointermove', function(e){ show(i, e); });
    el.addEventListener('focus', function(e){ show(i, e); });
    el.addEventListener('pointerleave', hide);
    el.addEventListener('blur', hide);
  });
}
function rSal(){
  var h = '<div class="note">Thuế thu nhập cá nhân (TNCN) và bảo hiểm bắt buộc được ước tính theo các tham số có hiệu lực trong tháng. Có thể điều chỉnh mức giảm trừ, tỷ lệ bảo hiểm, mức trần và biểu thuế trong Cài đặt. Ứng dụng chỉ mang tính tham khảo; số liệu quyết toán thực tế theo chứng từ của đơn vị chi trả.</div>';
  h += '<div class="card" style="margin-bottom:20px"><h3 style="margin-top:0">Biểu đồ thu nhập và các lần tăng</h3><div id="salChart"></div></div>';
  h += '<div class="row"><h2>Lương theo tháng</h2><button class="btn" data-act="add" data-ent="salary">+ Thêm tháng</button></div><div id="salTbl"></div>';
  h += '<div class="row" style="margin-top:20px"><h2>Máy tính nhanh</h2><button class="btn ghost" id="qtoggle" aria-expanded="' + (SALV.calcOpen ? 'true' : 'false') + '">' + (SALV.calcOpen ? 'Ẩn máy tính ▴' : 'Hiện máy tính ▾') + '</button></div>';
  h += '<div class="grid" id="qwrap"' + (SALV.calcOpen ? '' : ' hidden') + '><div class="card"><h3>Máy tính nhanh</h3>' +
    '<label>Thu nhập trước thuế, bảo hiểm (gross/tháng, ₫)</label><input id="qg" type="number" placeholder="VD: 30000000">' +
    '<label>Hoặc thu nhập thực nhận (net/tháng, ₫)</label><input id="qn" type="number" placeholder="VD: 25000000">' +
    '<label>Số người phụ thuộc</label><input id="qd" type="number" value="' + (Number(S.config.defaultDependents) || 0) + '">' +
    '<label>Tính theo quy định của tháng</label><input id="qm" type="month" value="' + S.today.slice(0,7) + '">' +
    '<div class="acts"><button class="btn ghost" id="qbn">Tính trước thuế</button><button class="btn" id="qbg">Tính thực nhận</button></div><div class="err" id="qe"></div></div>' +
    '<div class="card" id="qres"><h3>Kết quả</h3><div class="sub">Nhập số liệu và bấm tính.</div></div></div>';
  $('t-sal').innerHTML = h;
  $('qtoggle').onclick = function(){
    SALV.calcOpen = !SALV.calcOpen;
    $('qwrap').hidden = !SALV.calcOpen;
    this.textContent = SALV.calcOpen ? 'Ẩn máy tính ▴' : 'Hiện máy tính ▾';
    this.setAttribute('aria-expanded', SALV.calcOpen ? 'true' : 'false');
  };
  drawSalChart();
  drawSalTable();
  $('salTbl').onclick = function(e){
    var b = e.target.closest('[data-yr]'); if (!b || b.disabled) return;
    SALV.year = b.dataset.yr; drawSalTable();
  };
  function showRes(c, extra){
    $('qres').innerHTML = '<h3>Kết quả</h3>' + (extra || '') + breakdown(c);
  }
  $('qbg').onclick = function(){
    var g = Number($('qg').value); $('qe').textContent = '';
    if (!(g > 0)) { $('qe').textContent = 'Nhập thu nhập trước thuế, bảo hiểm lớn hơn 0.'; toast('Nhập thu nhập trước thuế, bảo hiểm lớn hơn 0.', 'warn'); return; }
    busy($('qbg'), 'Đang tính...', call('calcSalary', {base: g, dependents: $('qd').value, month: $('qm').value || S.today.slice(0,7)}).then(function(c){ showRes(c); })).catch(function(e){ $('qe').textContent = e.message; bad(e.message); });
  };
  $('qbn').onclick = function(){
    var n = Number($('qn').value); $('qe').textContent = '';
    if (!(n > 0)) { $('qe').textContent = 'Nhập thu nhập thực nhận lớn hơn 0.'; toast('Nhập thu nhập thực nhận lớn hơn 0.', 'warn'); return; }
    busy($('qbn'), 'Đang tính...', call('grossFromNet', {net: n, dependents: $('qd').value, month: $('qm').value || S.today.slice(0,7)})).then(function(r){
      showRes(r.calc, '<div class="big" style="margin-bottom:8px">Thu nhập trước thuế, bảo hiểm ≈ ' + vnd(r.gross) + '</div><div class="sub" style="margin-bottom:8px">Giả định toàn bộ thu nhập trước thuế, bảo hiểm là lương làm căn cứ đóng bảo hiểm.</div>');
    }).catch(function(e){ $('qe').textContent = e.message; bad(e.message); });
  };
}

