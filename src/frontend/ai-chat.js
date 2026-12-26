// ---- Chat với AI ----
var CHAT = [], chatBusy = false, chatDraft = '';
var CHAT_SUGGEST = ['Tiền gửi không kỳ hạn đủ chi trả khoảng bao nhiêu tháng?', 'Tháng này tôi vượt ngân sách ở khoản nào?', 'Tôi nên làm gì với các sổ sắp đáo hạn?', 'Danh mục của tôi có đang quá tập trung không?'];
function drawChat(){
  var box = $('chatBox'); if (!box) return;
  var ready = !!(S && S.aiReady);
  var h = '<div class="row" style="margin:0"><h3 style="margin:0">Hỏi đáp với AI</h3>' + (CHAT.length ? '<button class="btn ghost" id="chatClear" type="button">Xóa cuộc trò chuyện</button>' : '') + '</div>' +
    '<div class="sub" style="margin-top:4px">Hỏi về tài sản, tiết kiệm, đầu tư, thu nhập và chi tiêu. Nội dung câu hỏi, tối đa 12 tin nhắn gần nhất và số liệu tổng hợp (có thể gồm tên khoản chi) được gửi cho AI. Lịch sử trên trang sẽ mất khi tải lại, không đồng nghĩa với xóa dữ liệu ở nhà cung cấp. Không nhập khóa API, mật khẩu hoặc thông tin định danh nhạy cảm.</div>';
  if (!ready) h += '<div class="note" style="margin-top:8px">Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README để bật tính năng này.</div>';
  if (!CHAT.length && ready) h += '<div class="chips">' + CHAT_SUGGEST.map(function(q, i){ return '<button type="button" data-q="' + i + '">' + esc(q) + '</button>'; }).join('') + '</div>';
  if (CHAT.length || chatBusy){
    h += '<div class="chat" id="chatList" aria-live="polite">' + CHAT.map(function(m){
      return m.role === 'user' ? '<div class="msg u">' + esc(m.text) + '</div>' : '<div class="msg a aitext">' + mdLite(m.text) + '</div>';
    }).join('') + (chatBusy ? '<div class="msg a typing"><span class="sub">AI đang trả lời<span class="dots"></span></span></div>' : '') + '</div>';
  }
  h += '<div class="chatform"><textarea id="chatIn" rows="1" placeholder="Nhập câu hỏi… (Enter để gửi, Shift+Enter để xuống dòng)"' + (ready ? '' : ' disabled') + '>' + esc(chatDraft) + '</textarea>' +
    '<button class="btn" id="chatSend" type="button"' + (ready && !chatBusy ? '' : ' disabled') + '>Gửi</button></div>' +
    '<div class="sub" style="margin-top:6px">Câu trả lời của AI chỉ mang tính tham khảo, không phải tư vấn tài chính chuyên nghiệp.</div>';
  box.innerHTML = h;
  var list = $('chatList'); if (list) list.scrollTop = list.scrollHeight;
  var inp = $('chatIn');
  inp.oninput = function(){ chatDraft = inp.value; };
  inp.onkeydown = function(e){
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229){ e.preventDefault(); sendChat(); }
  };
  $('chatSend').onclick = function(){ sendChat(); };
  var clr = $('chatClear'); if (clr) clr.onclick = function(){ if (!chatBusy){ CHAT = []; drawChat(); } };
  [].forEach.call(box.querySelectorAll('[data-q]'), function(b){ b.onclick = function(){ chatDraft = CHAT_SUGGEST[Number(b.getAttribute('data-q'))]; sendChat(); }; });
}
function sendChat(){
  var text = String(chatDraft || '').trim();
  if (!text || chatBusy || !(S && S.aiReady)) return;
  if (text.length > 2000){ bad('Câu hỏi quá dài (tối đa 2000 ký tự)'); return; }
  CHAT.push({role: 'user', text: text}); chatDraft = ''; chatBusy = true; drawChat();
  call('aiChat', {messages: CHAT.slice(-12)}).then(function(r){
    CHAT.push({role: 'assistant', text: r.text});
  }).catch(function(e){
    CHAT.pop(); chatDraft = text; bad(e.message);   // trả câu hỏi về ô nhập để gửi lại
  }).then(function(){ chatBusy = false; drawChat(); var i = $('chatIn'); if (i) i.focus(); });
}
function runAi(btn){
  busy(btn, 'Đang phân tích...', call('aiAnalyze')).then(function(r){
    AIR = {text: r.text, summary: r.summary, provider: r.provider, model: r.model, at: new Date().toLocaleString('vi-VN')};
    drawAi();
  }).catch(function(e){ bad(e.message); });
}
