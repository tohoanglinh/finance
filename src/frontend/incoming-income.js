// Ô gộp: tiền sắp nhận (lương net + lãi tiết kiệm sau thuế + gốc hoàn lại khi đáo hạn)
// Người dùng chọn: trong vòng N ngày, hoặc đến hết một ngày cụ thể. Server gửi sẵn các khoản trong 365 ngày, lọc ở trình duyệt.
var INC = {mode: 'days', days: 30, date: ''};
function isoPlus(n){ return new Date(Date.parse(S.today) + n * 86400000).toISOString().slice(0, 10); }
function incLimit(){
  var max = S.dashboard.incoming.horizon, n;
  if (INC.mode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(INC.date)) n = Math.round((Date.parse(INC.date) - Date.parse(S.today)) / 86400000);
  else n = Number(INC.days);
  if (isNaN(n)) n = 60;
  return Math.max(0, Math.min(max, Math.floor(n)));
}
function incomingCard(){
  return '<div class="card" style="margin-bottom:16px" id="incBox"></div>';
}
function drawIncoming(){
  var box = $('incBox'); if (!box) return;
  var inc = S.dashboard.incoming, max = inc.horizon;
  var h = '<div class="row" style="margin:0 0 8px"><h3 id="incTitle" style="margin:0"></h3><div class="seg">' +
    '<button type="button" data-im="days" class="' + (INC.mode === 'days' ? 'on' : '') + '">Theo số ngày</button>' +
    '<button type="button" data-im="date" class="' + (INC.mode === 'date' ? 'on' : '') + '">Đến ngày</button></div></div>';
  h += '<div class="pl" style="margin:0 0 6px">';
  if (INC.mode === 'date')
    h += '<div style="flex:0 1 220px"><label>Từ hôm nay đến hết ngày</label><input type="date" id="incDate" min="' + esc(S.today) + '" max="' + esc(isoPlus(max)) + '" value="' + esc(INC.date) + '"></div>';
  else
    h += '<div style="flex:0 1 160px"><label>Số ngày tới (1-' + max + ')</label><input type="number" id="incDays" min="1" max="' + max + '" step="1" value="' + esc(INC.days) + '"></div>' +
      '<div style="flex:1 1 auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px">' + [30, 60, 90, 180, 365].map(function(d){
        return '<button type="button" class="btn ghost" data-id="' + d + '" style="padding:6px 10px">' + d + ' ngày</button>'; }).join('') + '</div>';
  h += '</div><div id="incBody"></div>';
  box.innerHTML = h;
  [].forEach.call(box.querySelectorAll('[data-im]'), function(b){
    b.onclick = function(){
      var m = b.getAttribute('data-im'); if (m === INC.mode) return;
      INC.mode = m;
      if (m === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(INC.date)) INC.date = isoPlus(incLimit());
      if (m === 'days') INC.days = Math.max(1, incLimit());
      drawIncoming();
    };
  });
  [].forEach.call(box.querySelectorAll('[data-id]'), function(b){
    b.onclick = function(){ INC.days = Number(b.getAttribute('data-id')); $('incDays').value = INC.days; drawIncomingBody(); };
  });
  var di = $('incDays'); if (di) di.oninput = function(){ INC.days = this.value; drawIncomingBody(); };
  var dd = $('incDate'); if (dd) dd.onchange = function(){ INC.date = this.value; drawIncomingBody(); };
  drawIncomingBody();
}
function drawIncomingBody(){
  var box = $('incBody'); if (!box) return;
  var inc = S.dashboard.incoming, n = incLimit(), until = isoPlus(n);
  var ev = inc.events.filter(function(e){ return e.days <= n; });
  var title = INC.mode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(INC.date) ? 'Tiền dự kiến nhận đến hết ngày ' + INC.date : 'Tiền dự kiến nhận trong ' + n + ' ngày tới';
  $('incTitle').textContent = title;
  if (!ev.length){ box.innerHTML = '<div class="sub">Không có khoản nào sắp nhận trong khoảng này (cần có sổ có kỳ hạn hoặc dữ liệu lương).</div>'; return; }
  var T = {salary: 0, interest: 0, principal: 0};
  ev.forEach(function(e){ if (e.kind === 'salary') T.salary += e.net; else { T.interest += e.interest; T.principal += e.principal; } });
  var all = T.salary + T.interest + T.principal;
  var rateLabel = payoutTaxLabel(ev.filter(function(e){ return e.kind !== 'salary'; }).map(function(e){ return e.taxRate; }), inc.taxRate);
  var h = '<div class="big">' + vnd(all) + '</div><div class="sub">Từ hôm nay đến ' + esc(until) + ' (' + n + ' ngày) · ' + ev.length + ' khoản</div>' +
    '<div class="sc-stats" style="margin:12px 0">' +
    '<div><div class="sub">Thu nhập thực nhận</div><div class="v">' + vnd(T.salary) + '</div></div>' +
    '<div><div class="sub">Lãi tiết kiệm (sau khấu trừ ' + rateLabel + ')</div><div class="v">' + vnd(T.interest) + '</div></div>' +
    '<div><div class="sub">Gốc hoàn trả khi đáo hạn</div><div class="v">' + vnd(T.principal) + '</div></div></div>';
  // Gom các khoản trùng ngày thành một hàng; bấm vào hàng để xem chi tiết từng khoản
  var groups = [], byDate = {};
  ev.forEach(function(e){
    if (!byDate[e.date]){ byDate[e.date] = {date: e.date, days: e.days, items: [], amt: 0}; groups.push(byDate[e.date]); }
    var g = byDate[e.date];
    g.items.push(e);
    g.amt += e.kind === 'salary' ? e.net : e.principal + e.interest;
  });
  function itemLabel(e){
    if (e.kind === 'salary') return 'Thu nhập tháng ' + esc(e.month) + ' (thực nhận)' + (e.estimated ? ' <span class="badge o" title="Chưa có dữ liệu lương tháng này; ước tính theo tháng gần nhất, không gồm thưởng">ước tính</span>' : '');
    if (e.kind === 'maturity') return esc(e.name) + ' <span class="sub">đáo hạn: gốc ' + vnd(e.principal) + ' + lãi ' + vnd(e.interest) + '</span>';
    return esc(e.name) + ' <span class="sub">lãi</span>';
  }
  function itemAmt(e){ return e.kind === 'salary' ? e.net : e.principal + e.interest; }
  h += groups.map(function(g){
    var when = g.days === 0 ? 'hôm nay' : 'còn ' + g.days + ' ngày';
    var head = '<b>' + esc(g.date) + '</b> <span class="sub">' + when + '</span> · ';
    if (g.items.length === 1)
      return '<div class="kv"><span>' + head + itemLabel(g.items[0]) + '</span><span>' + vnd(g.amt) + '</span></div>';
    var sal = g.items.filter(function(e){ return e.kind === 'salary'; }), itr = g.items.filter(function(e){ return e.kind === 'interest'; }), mat = g.items.filter(function(e){ return e.kind === 'maturity'; });
    var parts = [];
    if (sal.length) parts.push('Thu nhập tháng ' + esc(sal[0].month) + ' (thực nhận)' + (sal[0].estimated ? ' <span class="badge o">ước tính</span>' : ''));
    if (itr.length) parts.push('Lãi ' + itr.length + ' sổ');
    if (mat.length) parts.push('Đáo hạn ' + mat.length + ' sổ (gốc + lãi)');
    return '<details class="incd"><summary class="kv"><span><span class="car">▸</span> ' + head + parts.join(' + ') + ' <span class="sub">(' + g.items.length + ' khoản)</span></span><span>' + vnd(g.amt) + '</span></summary>' +
      '<div class="incs">' + g.items.map(function(e){ return '<div class="kv"><span>' + itemLabel(e) + '</span><span>' + vnd(itemAmt(e)) + '</span></div>'; }).join('') + '</div></details>';
  }).join('');
  box.innerHTML = h + '<div class="sub" style="margin-top:8px">Lãi tiết kiệm đã trừ khoản khấu trừ theo cấu hình của tháng nhận; tiền gốc không bị khấu trừ. Lương nhận vào ngày cuối tháng (nếu rơi vào thứ Bảy hoặc Chủ nhật thì lùi về thứ Sáu, chưa tính ngày lễ). Xem được tối đa ' + inc.horizon + ' ngày.</div>';
}
function card(t, big, sub){ return '<div class="card"><h3>' + t + '</h3><div class="big">' + big + '</div><div class="sub">' + sub + '</div></div>'; }
function acts(ent, key){ return '<button class="lnk" data-act="edit" data-ent="' + ent + '" data-key="' + esc(key) + '">Sửa</button><button class="lnk del" data-act="del" data-ent="' + ent + '" data-key="' + esc(key) + '">Xóa</button>'; }

