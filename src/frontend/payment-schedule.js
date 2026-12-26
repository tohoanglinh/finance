function schedDetail(id){
  var s = S.savings.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!s) { bad('Không tìm thấy sổ này, hãy tải lại trang'); return; }
  var c = s.calc;
  var h = '<h2>Lịch thanh toán – ' + esc(s.name) + '</h2>';
  if (c.warning) h += '<div class="note">⚠ ' + esc(c.warning) + '</div>';
  h += '<div class="kv"><span>Tiền gốc / lãi suất năm</span><span>' + vnd(s.principal) + ' · ' + num(s.rate) + '%/năm</span></div>' +
    '<div class="kv"><span>Tổng lãi dự kiến đến đáo hạn</span><b>' + vnd(c.totalInterest) + '</b></div>' +
    '<div class="kv"><span>Lãi ước tính đã nhận</span><span class="pos">' + vnd(c.received) + '</span></div>' +
    '<table style="margin-top:10px"><thead><tr><th>Ngày</th><th class="n">Lãi</th><th>Trạng thái</th></tr></thead><tbody>' +
    c.schedule.map(function(x, i){
      var last = i === c.schedule.length - 1;
      return '<tr><td>' + esc(x.date) + '</td><td class="n">' + vnd(x.interest) + (last ? '<div class="sub">+ hoàn trả gốc ' + vnd(s.principal) + '</div>' : '') + '</td><td><span class="badge ' + (x.paid ? 'g' : 'o') + '">' + (x.paid ? 'Lãi ước tính đã nhận' : (x.date === S.today ? 'Đến kỳ hôm nay' : 'Dự kiến nhận')) + '</span></td></tr>';
    }).join('') + '</tbody></table><div class="acts"><button class="btn" id="dc">Đóng</button></div>';
  $('dlgBody').innerHTML = h;
  $('dc').onclick = function(){ $('dlg').close(); };
  $('dlg').showModal();
}

