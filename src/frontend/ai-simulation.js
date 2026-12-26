// ---- Mô phỏng "nếu…" (AI hiểu câu mô tả, app tính dòng tiền, AI diễn giải) ----
var SIM = { text: '', busy: false, res: null };
var SIM_EG = ['Nếu tôi nghỉ việc 6 tháng, tiền không kỳ hạn của tôi chịu được bao lâu?',
  'Nếu tháng sau tôi được tăng lương 20% thì sau 12 tháng tôi có thêm bao nhiêu tiền?',
  'Nếu 3 tháng nữa tôi chi 300 triệu mua xe thì sao?',
  'Nếu tháng sau gửi thêm 200 triệu vào sổ 12 tháng lãi 5,5% thì sao?'];
function simChart(r){
  var W = 760, H = 260, L = 54, R = 14, T = 16, B = 28, pw = W - L - R, ph = H - T - B, n = r.months.length;
  var all = r.base.concat(r.scn), mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
  var hi = mx > 0 ? niceMax(mx * 1.08) : 0, lo = mn < 0 ? -niceMax(-mn * 1.08) : 0;
  if (hi === lo) hi = lo + 1;
  function X(i){ return n > 1 ? L + pw * i / (n - 1) : L + pw / 2; }
  function Y(v){ return T + ph - (v - lo) / (hi - lo) * ph; }
  function path(a){ return a.map(function(v, i){ return (i ? 'L' : 'M') + X(i) + ' ' + Y(v); }).join(''); }
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;overflow:visible" role="img" aria-label="Số dư tiền khả dụng theo tháng: giữ nguyên so với kịch bản">';
  for (var t = 0; t <= 4; t++){
    var v = lo + (hi - lo) * t / 4, y = Y(v);
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e5e7eb"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#6b7280">' + trFmt(v) + '</text>';
  }
  if (lo < 0) svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4 3"/>';
  svg += '<path d="' + path(r.base) + '" fill="none" stroke="#6b7280" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/>';
  svg += '<path d="' + path(r.scn) + '" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
  var neg = -1; r.scn.forEach(function(v2, i){ if (neg < 0 && v2 < 0) neg = i; });
  if (neg >= 0) svg += '<circle cx="' + X(neg) + '" cy="' + Y(r.scn[neg]) + '" r="5" fill="#dc2626" stroke="#fff" stroke-width="2"/>';
  var every = Math.max(1, Math.ceil(n / 12));
  r.months.forEach(function(m, i){
    if (i % every === 0 || i === n - 1) svg += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="#6b7280">' + esc(m.slice(5) + '/' + m.slice(2, 4)) + '</text>';
    var w = n > 1 ? pw / (n - 1) : pw;
    svg += '<rect x="' + (X(i) - w / 2) + '" y="' + T + '" width="' + w + '" height="' + ph + '" fill="transparent"><title>' + esc(m) + '&#10;Giữ nguyên: ' + vnd(r.base[i]) + '&#10;Kịch bản: ' + vnd(r.scn[i]) + '</title></rect>';
  });
  return '<div class="legend" style="margin:8px 0 4px"><span><i class="dot" style="background:#6b7280"></i> Giữ nguyên như hiện tại</span> <span><i class="dot" style="background:#2563eb"></i> Theo kịch bản</span>' +
    (lo < 0 ? ' <span><i class="dot" style="background:#dc2626"></i> Số dư âm</span>' : '') + '</div><div class="chart-scroll" role="region" aria-label="Biểu đồ dòng tiền, cuộn ngang để xem thêm" tabindex="0">' + svg + '</svg></div>';
}
function drawSim(){
  var box = $('simBox'); if (!box) return;
  var ready = !!(S && S.aiReady), R = SIM.res;
  var h = '<h3>Mô phỏng kịch bản tài chính bằng AI</h3>' +
    '<div class="sub" style="margin-bottom:10px">Mô tả tình huống muốn mô phỏng. Mô tả và kết quả tổng hợp được gửi cho dịch vụ AI bên ngoài. Không nhập khóa API, mật khẩu hoặc thông tin định danh nhạy cảm; các phép tính dòng tiền do ứng dụng thực hiện. Kiểm tra giả định trước khi sử dụng kết quả.</div>';
  if (!ready) h += '<div class="note">Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README để bật tính năng này.</div>';
  if (!R && ready) h += '<div class="chips">' + SIM_EG.map(function(q, i){ return '<button type="button" data-sq="' + i + '">' + esc(q) + '</button>'; }).join('') + '</div>';
  h += '<div class="chatform"><textarea id="simIn" rows="2" maxlength="600" placeholder="Ví dụ: nghỉ việc 6 tháng… (Enter để mô phỏng, Shift+Enter để xuống dòng)"' + (ready ? '' : ' disabled') + '>' + esc(SIM.text) + '</textarea>' +
    '<button class="btn" id="simGo" type="button"' + (ready && !SIM.busy ? '' : ' disabled') + '>' + (SIM.busy ? 'Đang tính...' : 'Mô phỏng') + '</button></div>';
  if (SIM.busy) h += '<div class="chat"><div class="msg a typing"><span class="sub">Đang phân tích kịch bản và tính toán<span class="dots"></span></span></div></div>';
  if (R && !SIM.busy){
    var st = R.result.stats, d = st.diffEnd;
    h += '<div style="margin-top:14px"><div class="sub" style="margin-bottom:6px">Kịch bản: <b>' + esc(R.question) + '</b></div>' +
      '<div class="sc-stats">' +
      '<div><div class="sub">Số dư tiền khả dụng hiện tại</div><div class="v">' + vnd(st.startCash) + '</div></div>' +
      '<div><div class="sub">Số dư cuối kỳ, giữ nguyên (' + esc(R.result.months[R.result.months.length - 1]) + ')</div><div class="v">' + vnd(st.endBase) + '</div></div>' +
      '<div><div class="sub">Số dư cuối kỳ, theo kịch bản</div><div class="v ' + cls(st.endScn) + '">' + vnd(st.endScn) + '</div><div class="sub ' + cls(d) + '">' + (d >= 0 ? '+' : '-') + vnd(Math.abs(d)) + ' so với giữ nguyên</div></div>' +
      '<div><div class="sub">Số dư thấp nhất theo kịch bản</div><div class="v ' + cls(st.minScn.value) + '">' + vnd(st.minScn.value) + '</div><div class="sub">tháng ' + esc(st.minScn.month) + '</div></div></div>';
    if (st.firstNegScn) h += '<div class="note" style="background:#fef2f2;border-color:#fecaca;color:#7f1d1d">Theo kịch bản này, số dư tiền khả dụng chuyển sang âm từ tháng <b>' + esc(st.firstNegScn) + '</b>' + (st.firstNegBase ? '' : ' (trong khi nếu giữ nguyên thì không)') + '.</div>';
    h += simChart(R.result);
    h += '<div class="aitext" style="margin-top:12px">' + mdLite(R.text) + '</div>' +
      '<details style="margin-top:10px"><summary class="sub" style="cursor:pointer">Giả định của kịch bản (kiểm tra trước khi sử dụng kết quả)</summary><ul class="aitext">' +
      R.assumptions.map(function(a){ return '<li><b>' + esc(a) + '</b></li>'; }).join('') + R.result.assumptions.map(function(a){ return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></details>' +
      '<div class="sub" style="margin-top:8px">Mô phỏng ' + esc(R.provider) + ' / ' + esc(R.model) + '. Chỉ mang tính tham khảo, không phải tư vấn tài chính chuyên nghiệp.</div></div>';
  }
  box.innerHTML = h;
  var inp = $('simIn');
  inp.oninput = function(){ SIM.text = inp.value; };
  inp.onkeydown = function(e){ if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229){ e.preventDefault(); runSim(); } };
  $('simGo').onclick = function(){ runSim(); };
  [].forEach.call(box.querySelectorAll('[data-sq]'), function(b){ b.onclick = function(){ SIM.text = SIM_EG[Number(b.getAttribute('data-sq'))]; runSim(); }; });
}
function runSim(){
  var text = String(SIM.text || '').trim();
  if (!text || SIM.busy || !(S && S.aiReady)) return;
  if (text.length > 600){ bad('Mô tả quá dài (tối đa 600 ký tự)'); return; }
  SIM.busy = true; drawSim();
  call('aiSimulate', {text: text}).then(function(r){
    r.question = text; SIM.res = r;
  }).catch(function(e){ bad(e.message); }).then(function(){ SIM.busy = false; drawSim(); });
}

