function breakdown(c){
  var h = '<div class="kv"><span>Tổng thu nhập trước thuế, bảo hiểm (gross)</span><b>' + vnd(c.gross) + '</b></div>' +
    '<div class="kv"><span>Bảo hiểm bắt buộc (BHXH + BHYT + BHTN)</span><span>- ' + vnd(c.insurance) + '</span></div>' +
    '<div class="kv"><span class="sub">BHXH ' + vnd(c.bhxh) + ' · BHYT ' + vnd(c.bhyt) + ' · BHTN ' + vnd(c.bhtn) + ' (lương làm căn cứ đóng bảo hiểm ' + vnd(c.insBase) + ')</span><span></span></div>' +
    '<div class="kv"><span>Thu nhập chịu thuế</span><span>' + vnd(c.taxableIncome) + '</span></div>' +
    '<div class="kv"><span>Giảm trừ gia cảnh bản thân</span><span>- ' + vnd(c.personal) + '</span></div>' +
    '<div class="kv"><span>Giảm trừ gia cảnh người phụ thuộc</span><span>- ' + vnd(c.depDed) + '</span></div>' +
    (c.other ? '<div class="kv"><span>Giảm trừ khác</span><span>- ' + vnd(c.other) + '</span></div>' : '') +
    '<div class="kv"><span>Thu nhập tính thuế</span><b>' + vnd(c.taxBase) + '</b></div>';
  if (c.detail.length){
    h += '<table style="margin:8px 0"><thead><tr><th>Bậc</th><th class="n">Phần thu nhập</th><th class="n">Thuế suất</th><th class="n">Thuế</th></tr></thead><tbody>' +
      c.detail.map(function(d){ return '<tr><td>' + d.level + '</td><td class="n">' + vnd(d.income) + '</td><td class="n">' + num(d.rate * 100, 0) + '%</td><td class="n">' + vnd(d.tax) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  h += '<div class="kv"><span>Thuế TNCN</span><b class="neg">- ' + vnd(c.tax) + '</b></div>' +
    '<div class="kv t"><span>Thu nhập thực nhận (net)</span><span class="pos">' + vnd(c.net) + '</span></div>' +
    '<div class="sub">Tỷ lệ thuế TNCN trên tổng thu nhập: ' + pct(c.effectiveRate) + '</div>';
  return h;
}

function salaryDetail(id){
  var s = S.salary.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!s) { bad('Không tìm thấy bản ghi lương này. Hãy tải lại trang.'); return; }
  var comp = '<div class="kv"><span>Lương theo hợp đồng và phụ cấp tính đóng bảo hiểm</span><span>' + vnd(Number(s.base) || 0) + '</span></div>' +
    '<div class="kv"><span>Phụ cấp chịu thuế, không đóng bảo hiểm</span><span>' + vnd(Number(s.allowance) || 0) + '</span></div>' +
    '<div class="kv"><span>Thưởng</span><b' + ((Number(s.bonus) || 0) > 0 ? ' class="pos"' : '') + '>' + vnd(Number(s.bonus) || 0) + '</b></div>' +
    ((Number(s.exempt) || 0) ? '<div class="kv"><span>Thu nhập miễn thuế</span><span>' + vnd(Number(s.exempt)) + '</span></div>' : '') +
    '<hr style="border:0;border-top:1px solid var(--line);margin:8px 0">';
  $('dlgBody').innerHTML = '<h2>Chi tiết lương tháng ' + esc(s.month) + '</h2>' + comp + breakdown(s.calc) + '<div class="acts"><button class="btn" id="dc">Đóng</button></div>';
  $('dc').onclick = function(){ $('dlg').close(); };
  $('dlg').showModal();
}

