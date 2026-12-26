function demandSub(d){
  var a = d.demandAccounts || [];
  if (!a.length) return 'Chưa có tài khoản. Thêm trong Tiết kiệm.';
  var oldest = 0; a.forEach(function(x){ var n = daysAgo(x.updated); if (n !== null && n > oldest) oldest = n; });
  return a.length + ' tài khoản · ' + (oldest > 30 ? '<span class="warn">số dư cũ nhất cập nhật ' + oldest + ' ngày trước</span>' : (oldest <= 0 ? 'cập nhật hôm nay' : 'cập nhật cũ nhất ' + oldest + ' ngày trước'));
}
function rDash(){
  var d = S.dashboard, tot = d.totalAssets || 1;
  var colors = {DEMAND:'#38bdf8', TERM_END:'#2563eb', TERM_MONTHLY:'#6366f1', INV:'#14976b'};
  var parts = [['Tiền gửi không kỳ hạn', d.savingsByType.DEMAND, colors.DEMAND], ['Có kỳ hạn – lãi cuối kỳ', d.savingsByType.TERM_END, colors.TERM_END],
               ['Có kỳ hạn – lãi hằng tháng', d.savingsByType.TERM_MONTHLY, colors.TERM_MONTHLY], ['Đầu tư', d.investValue, colors.INV]];
  var invPct = d.investCost > 0 ? d.investUnrealized / d.investCost * 100 : 0;
  var h = '<div class="dash">' +
    '<div class="card hero"><h3>Tổng tài sản</h3><div class="big">' + vnd(d.totalAssets) + '</div><div class="sub">Tiết kiệm + đầu tư (giá trị hiện tại)</div><div class="hero-actions"><button class="btn ghost" data-go="sav">Xem tiết kiệm</button><button class="btn ghost" data-go="inv">Xem đầu tư</button></div></div>' +
    '<div class="card allocation"><h3>Phân bổ tài sản</h3><div class="stack" role="img" aria-label="Tỷ trọng các loại tài sản">' +
    parts.map(function(p){ return '<div style="width:' + (p[1] / tot * 100) + '%;background:' + p[2] + '" title="' + esc(p[0]) + '"></div>'; }).join('') + '</div><div class="allocation-list">' +
    parts.map(function(p){ return '<div class="allocation-item"><span><i class="dot" style="background:' + p[2] + '"></i>' + esc(p[0]) + '</span><b>' + vnd(p[1]) + ' <span class="sub">(' + (p[1] / tot * 100).toFixed(1) + '%)</span></b></div>'; }).join('') + '</div></div>' +
    card('Tiền gửi không kỳ hạn', vnd(d.demandBalance), demandSub(d)) +
    card('Tiền gửi có kỳ hạn', vnd(d.termValue), 'Gốc ' + vnd(d.termPrincipal) + ' · lãi tích lũy ước tính ' + vnd(d.termValue - d.termPrincipal)) +
    runwayCard() +
    '<div class="card span2"><h3>Đầu tư</h3><div class="invrow"><div><div class="big">' + vnd(d.investValue) + '</div><div class="sub">Giá vốn ' + vnd(d.investCost) + '</div></div>' +
    '<div class="invstats"><div><div class="sub">Lãi/lỗ chưa thực hiện</div><div class="mid ' + cls(d.investUnrealized) + '">' + (d.investUnrealized >= 0 ? '+' : '') + vnd(d.investUnrealized) + ' <span class="sub">(' + (invPct >= 0 ? '+' : '') + pct(invPct) + ')</span></div></div>' +
    '<div><div class="sub">Lãi/lỗ đã thực hiện</div><div class="mid ' + cls(d.investRealized) + '">' + vnd(d.investRealized) + '</div></div></div></div></div>' +
    '</div>';
  h += incomingCard();
  h += '<div class="grid">';
  h += card('Thu nhập thực nhận lũy kế năm ' + S.today.slice(0,4) + ' (đến tháng ' + S.today.slice(5,7) + ')', vnd(d.ytd.net),
    'Trước thuế, bảo hiểm: ' + vnd(d.ytd.gross) + ' · bảo hiểm ' + vnd(d.ytd.ins) + ' · thuế ' + vnd(d.ytd.tax) +
    (d.yearPlan.future > 0 ? '<br>Dự kiến cả năm (thêm ' + d.yearPlan.future + ' tháng chưa tới): ' + vnd(d.yearPlan.net) + ' thực nhận' : ''));
  h += '<div class="card"><h3>Lương 12 tháng gần nhất</h3>';
  if (!d.salarySeries.length) h += '<div class="sub">Chưa có dữ liệu lương.</div>';
  else {
    var mx = Math.max.apply(null, d.salarySeries.map(function(s){ return s.net + s.tax + s.ins; })) || 1;
    h += '<div class="bars">' + d.salarySeries.map(function(s){
      var H = function(v){ return (v / mx * 100) + '%'; };
      return '<div class="b"><div class="col" style="height:100%;justify-content:flex-end"><div style="height:' + H(s.tax) + ';background:#dc2626" title="Thuế ' + vnd(s.tax) + '"></div><div style="height:' + H(s.ins) + ';background:#f59e0b" title="Bảo hiểm ' + vnd(s.ins) + '"></div><div style="height:' + H(s.net) + ';background:#16a34a" title="Thực nhận ' + vnd(s.net) + '"></div></div>' + esc(s.month.slice(5)) + '</div>';
    }).join('') + '</div><div class="legend"><span><i class="dot" style="background:#16a34a"></i>Thực nhận</span><span><i class="dot" style="background:#f59e0b"></i>Bảo hiểm</span><span><i class="dot" style="background:#dc2626"></i>Thuế</span></div>';
  }
  h += '</div></div>';
  $('t-dash').innerHTML = h;
  drawIncoming();
}
// Tab AI: phân tích sức khỏe tài chính, hỏi đáp, mô phỏng "nếu…" (trạng thái nằm trong biến nên không mất khi dữ liệu được vẽ lại)
function rAi(){
  $('t-ai').innerHTML = '<div class="card" id="aiBox" style="margin-bottom:16px"></div>' +
    '<div class="card" id="chatBox" style="margin-bottom:16px"></div>' +
    '<div class="card" id="simBox" style="margin-bottom:16px"></div>';
  drawAi(); drawChat(); drawSim();
}
