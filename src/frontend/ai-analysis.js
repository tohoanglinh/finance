// ---------- Phân tích bằng AI (khóa API nằm ở máy chủ, trình duyệt chỉ nhận kết quả) ----------
var AIR = null;
function mdLite(t){
  var out = [], inList = false;
  function inline(x){ return x.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  esc(t).split(/\r?\n/).forEach(function(l){
    var m = /^\s*[-*•]\s+(.*)$/.exec(l);
    if (m){ if (!inList){ out.push('<ul>'); inList = true; } out.push('<li>' + inline(m[1]) + '</li>'); return; }
    if (inList){ out.push('</ul>'); inList = false; }
    m = /^\s*#{1,4}\s+(.*)$/.exec(l);
    if (m) out.push('<h4>' + inline(m[1]) + '</h4>');
    else if (l.trim()) out.push('<p>' + inline(l.trim()) + '</p>');
  });
  if (inList) out.push('</ul>');
  return out.join('');
}
function drawAi(){
  var box = $('aiBox'); if (!box) return;
  var ready = !!(S && S.aiReady);
  var h = '<h3>Phân tích sức khỏe tài chính bằng AI</h3>' +
    '<div class="sub" style="margin-bottom:10px">AI phân tích số liệu tổng hợp về tài sản, thu nhập và chi tiêu. Dữ liệu gửi đi có thể gồm tên khoản chi và số tiền; không gồm tên sổ tiết kiệm, mã tài sản hoặc ghi chú từ bảng tính. Dữ liệu được gửi đến dịch vụ AI bên ngoài (Gemini hoặc Anthropic) khi bạn yêu cầu; chính sách lưu giữ của nhà cung cấp có thể khác với ứng dụng.</div>';
  if (!ready) h += '<div class="note">Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README để bật tính năng này.</div>';
  h += '<button class="btn" data-act="ai"' + (ready ? '' : ' disabled') + '>✨ ' + (AIR ? 'Phân tích lại' : 'Phân tích ngay') + '</button>';
  if (AIR){
    h += '<div class="aitext" style="margin-top:12px">' + mdLite(AIR.text) + '</div>' +
      '<div class="sub" style="margin-top:10px">Thời điểm phân tích: ' + esc(AIR.at) + ' · ' + esc(AIR.provider) + ' / ' + esc(AIR.model) + '. Nhận xét tham khảo từ AI, không phải tư vấn tài chính chuyên nghiệp.</div>' +
      '<details style="margin-top:8px"><summary class="sub" style="cursor:pointer">Dữ liệu đã gửi cho AI</summary><pre class="aipre">' + esc(JSON.stringify(AIR.summary, null, 1)) + '</pre></details>';
  }
  box.innerHTML = h;
}

