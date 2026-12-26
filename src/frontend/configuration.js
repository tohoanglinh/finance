// Giá trị tham số đang hiệu lực tại một tháng (bản sao phía trình duyệt của cfgFor_ trong Code.gs, dùng để điền sẵn form)
function cfgAt(month){
  var out = {};
  Object.keys(S.config).forEach(function(k){ out[k] = S.config[k]; });
  S.periods.filter(function(p){ return p.key && String(p.from) <= month && (!p.to || month <= String(p.to)); })
    .sort(function(a, b){ return String(a.from).localeCompare(String(b.from)); })
    .forEach(function(p){ out[p.key] = String(p.value); });
  return out;
}
function sameCfgVal(k, a, b){
  a = String(a == null ? '' : a).trim(); b = String(b == null ? '' : b).trim();
  if (a === b) return true;
  if (k === 'taxBrackets' || k === 'regionMin' || k === 'sellTaxTypes') return false;
  return a !== '' && b !== '' && !isNaN(Number(a)) && !isNaN(Number(b)) && Number(a) === Number(b);
}
function prevMonth(m){
  var y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)) - 1;
  if (mo < 1){ mo = 12; y--; }
  return y + '-' + (mo < 10 ? '0' : '') + mo;
}
// Thêm giai đoạn: điền sẵn giá trị của THÁNG TRƯỚC gần nhất so với tháng bắt đầu để tham khảo;
// chỉ tham số khác với giá trị đang hiệu lực tại tháng bắt đầu mới được lưu (khớp savePeriodBatch_ trong Code.gs)
function openPeriodBatch(){
  var from = S.today.slice(0, 7), base = cfgAt(from), ref = cfgAt(prevMonth(from)), touched = {};
  var h = '<h2>Thêm giai đoạn áp dụng</h2><form id="pf">' +
    '<div class="note" style="margin:0">Các ô bên dưới hiển thị sẵn giá trị của <b id="prefm"></b> (tháng liền trước tháng bắt đầu) để bạn tham khảo. Chỉ những ô khác với giá trị đang áp dụng tại tháng bắt đầu mới được lưu cho giai đoạn này (ô đã thay đổi được tô vàng). Khi đổi tháng bắt đầu, các ô chưa chỉnh sửa được cập nhật theo tháng liền trước.</div>' +
    '<div class="two"><div><label>Áp dụng từ tháng</label><input id="pfrom" type="month" value="' + esc(from) + '"></div>' +
    '<div><label>Đến hết tháng (trống = không giới hạn)</label><input id="pto" type="month"></div></div>' +
    '<label>Ghi chú</label><input id="pnote" type="text" placeholder="VD: Quy định 2024-2025">';
  S.configInfo.forEach(function(i){
    h += '<label>' + esc(i.key) + ' <span style="font-weight:400">— ' + esc(i.desc) + '</span></label><input data-pk="' + esc(i.key) + '" value="' + esc(ref[i.key]) + '">';
  });
  h += '<div class="sub" id="pcount" style="margin-top:10px"></div><div class="err" id="perr"></div>' +
    '<div class="acts"><button type="button" class="btn ghost" id="pc">Hủy</button><button type="submit" class="btn" id="ps">Lưu giai đoạn</button></div></form>';
  $('dlgBody').innerHTML = h;
  var inputs = [].slice.call(document.querySelectorAll('#pf [data-pk]'));
  function refresh(){
    $('prefm').textContent = 'tháng ' + prevMonth($('pfrom').value || from);
    var changed = [];
    inputs.forEach(function(el){
      var k = el.dataset.pk, diff = !sameCfgVal(k, el.value, base[k]) && String(el.value).trim() !== '';
      el.classList.toggle('chg', diff);
      if (diff) changed.push(k);
    });
    $('pcount').textContent = changed.length ? 'Sẽ lưu ' + changed.length + ' tham số thay đổi: ' + changed.join(', ') : 'Chưa sửa tham số nào.';
  }
  $('pf').addEventListener('input', function(e){
    var k = e.target.dataset && e.target.dataset.pk;
    if (k){ touched[k] = true; refresh(); }
  });
  $('pfrom').addEventListener('change', function(){
    if (!/^\d{4}-\d{2}$/.test(this.value)) return;
    base = cfgAt(this.value); ref = cfgAt(prevMonth(this.value));
    inputs.forEach(function(el){ if (!touched[el.dataset.pk]) el.value = ref[el.dataset.pk]; });
    refresh();
  });
  $('pc').onclick = function(){ $('dlg').close(); toast('Đã hủy. Không lưu thay đổi.', 'info'); };
  $('pf').onsubmit = function(ev){
    ev.preventDefault();
    $('perr').textContent = '';
    var values = {};
    inputs.forEach(function(el){ values[el.dataset.pk] = el.value.trim(); });
    var payload = {from: $('pfrom').value, to: $('pto').value, note: $('pnote').value, values: values};
    busy([$('ps'), $('pc')], 'Đang lưu...', call('savePeriodBatch', payload).then(function(r){
      $('dlg').close(); ok('Đã lưu giai đoạn: ' + r.created + ' tham số (' + r.keys.join(', ') + ')'); return load();
    })).catch(function(e){ $('perr').textContent = e.message; bad(e.message); });
  };
  refresh();
  $('dlg').showModal();
}


// ---- Giai đoạn áp dụng: phân trang 10 dòng + tra cứu nhanh ----
var PER_PAGE = 10, perPage = 1, perFilter = '', perMonth = '', perOnlyChanged = true;
function periodKeyOf(p){ return String(p.from) + '|' + String(p.to || ''); }
function periodLabel(from, to){ return from + ' → ' + (to ? to : 'không giới hạn'); }
function cfgSourceAt(month){
  var out = {};
  Object.keys(S.config).forEach(function(k){ out[k] = {value: String(S.config[k]), src: null}; });
  S.periods.filter(function(p){ return p.key && String(p.from) <= month && (!p.to || month <= String(p.to)); })
    .sort(function(a, b){ return String(a.from).localeCompare(String(b.from)); })
    .forEach(function(p){ out[p.key] = {value: String(p.value), src: p}; });
  return out;
}
function lookupHtml(){
  if (!/^\d{4}-\d{2}$/.test(perMonth)) return '';
  var src = cfgSourceAt(perMonth), keys = S.configInfo.map(function(i){ return i.key; });
  var desc = {}; S.configInfo.forEach(function(i){ desc[i.key] = i.desc; });
  var changed = keys.filter(function(k){ return src[k] && src[k].src; });
  var show = perOnlyChanged ? changed : keys;
  var h = '<div class="lk"><div class="row" style="margin:0 0 8px"><b>Cài đặt áp dụng tại tháng ' + esc(perMonth) + '</b><span class="sub">' + changed.length + '/' + keys.length + ' tham số do giai đoạn thay đổi</span></div>';
  if (!show.length) h += '<div class="sub">Tháng này không có giai đoạn nào thay đổi tham số, đang dùng toàn bộ giá trị gốc.</div>';
  else {
    h += '<div class="scroll"><table><thead><tr><th>Tham số</th><th>Giá trị</th><th>Nguồn</th></tr></thead><tbody>' + show.map(function(k){
      var o = src[k];
      return '<tr class="' + (o.src ? 'ov' : '') + '"><td><b>' + esc(k) + '</b><div class="sub">' + esc(desc[k] || '') + '</div></td><td class="v">' + esc(o.value) + '</td><td>' +
        (o.src ? '<span class="badge o">Giai đoạn ' + esc(periodLabel(o.src.from, o.src.to)) + '</span>' : '<span class="sub">Giá trị gốc</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  return h + '</div>';
}
function drawPeriods(){
  var box = $('perBox'); if (!box) return;
  if (!S.periods.length){ box.innerHTML = '<div class="empty">Chưa có giai đoạn nào.</div>'; return; }
  // các khoảng thời gian khác nhau, mới nhất trước
  var seen = {}, groups = [];
  S.periods.forEach(function(p){ var k = periodKeyOf(p); if (!seen[k]){ seen[k] = 1; groups.push({k: k, from: String(p.from), to: String(p.to || '')}); } });
  groups.sort(function(a, b){ return b.from.localeCompare(a.from) || (b.to || '9999').localeCompare(a.to || '9999'); });
  if (perFilter && !seen[perFilter]) perFilter = '';
  var rows = S.periods.filter(function(p){ return !perFilter || periodKeyOf(p) === perFilter; })
    .sort(function(a, b){ return String(b.from).localeCompare(String(a.from)) || String(a.key).localeCompare(String(b.key)); });
  var pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  if (perPage > pages) perPage = pages; if (perPage < 1) perPage = 1;
  var from = (perPage - 1) * PER_PAGE, slice = rows.slice(from, from + PER_PAGE);

  var h = '<div class="pl"><div><label>Tra cứu nhanh theo giai đoạn</label><select id="perSel"><option value="">— Chọn giai đoạn —</option>' +
    groups.map(function(g){ return '<option value="' + esc(g.k) + '"' + (g.k === perFilter ? ' selected' : '') + '>' + esc(periodLabel(g.from, g.to)) + '</option>'; }).join('') + '</select></div>' +
    '<div><label>Hoặc xem cài đặt tại tháng</label><input type="month" id="perMonth" value="' + esc(perMonth) + '" placeholder="yyyy-mm"></div>' +
    '<div style="flex:0 0 auto"><label style="display:flex;gap:6px;align-items:center;margin:0 0 10px"><input type="checkbox" id="perOnly"' + (perOnlyChanged ? ' checked' : '') + ' style="width:auto"> Chỉ hiện tham số có hiệu lực theo giai đoạn</label></div>' +
    (perFilter || perMonth ? '<div style="flex:0 0 auto"><button class="btn ghost" id="perClear" type="button">Xóa bộ lọc</button></div>' : '') + '</div>';
  h += lookupHtml();
  h += '<div class="scroll"><table><thead><tr><th>Từ tháng</th><th>Đến hết tháng</th><th>Tham số</th><th>Giá trị mới</th><th>Ghi chú</th><th></th></tr></thead><tbody>' +
    slice.map(function(p){
      return '<tr><td><b>' + esc(p.from) + '</b></td><td>' + (p.to ? '<b>' + esc(p.to) + '</b>' : '<span class="sub">không giới hạn</span>') + '</td><td>' + esc(p.key) + '</td><td style="word-break:break-all">' + esc(p.value) + '</td><td>' + esc(p.note) + '</td><td>' + acts('period', p.id) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  h += '<div class="sub">Dòng ' + (rows.length ? from + 1 : 0) + '–' + (from + slice.length) + ' / ' + rows.length + (perFilter ? ' (đang lọc giai đoạn ' + esc(periodLabel.apply(null, perFilter.split('|'))) + ')' : '') + ' · mới nhất trước</div>';
  if (pages > 1) h += pagerHtml(perPage, pages);
  box.innerHTML = h;

  $('perSel').onchange = function(){
    perFilter = this.value; perPage = 1;
    if (perFilter) perMonth = perFilter.split('|')[0];
    drawPeriods();
  };
  $('perMonth').onchange = function(){
    perMonth = this.value;
    if (perFilter && perFilter.split('|')[0] !== perMonth) perFilter = '';
    perPage = 1; drawPeriods();
  };
  $('perOnly').onchange = function(){ perOnlyChanged = this.checked; drawPeriods(); };
  var clr = $('perClear'); if (clr) clr.onclick = function(){ perFilter = ''; perMonth = ''; perPage = 1; drawPeriods(); };
  [].forEach.call(box.querySelectorAll('[data-pg]'), function(b){
    b.onclick = function(){ perPage = Number(b.getAttribute('data-pg')); drawPeriods(); };
  });
}
function rCfg(){
  var h = '<div class="row"><h2>Giai đoạn áp dụng</h2><button class="btn" data-act="addPeriod">+ Thêm giai đoạn</button></div>';
  h += '<div class="note">Dùng để quản lý tham số theo từng khoảng thời gian, chẳng hạn mức trần đóng bảo hiểm hoặc biểu thuế. Chọn tháng bắt đầu và tháng kết thúc (tùy chọn); chỉ lưu các tham số khác với giá trị đang áp dụng tại tháng bắt đầu. Giai đoạn bắt đầu muộn hơn được ưu tiên. Kết quả của mỗi tháng phụ thuộc vào tham số có hiệu lực trong tháng đó; thay đổi giai đoạn có thể ảnh hưởng các tháng thuộc phạm vi áp dụng. Khi không có giai đoạn phù hợp, ứng dụng dùng giá trị gốc trong trang tính CauHinh.</div>';
  h += '<div id="perBox"></div><div id="integrityPanel"></div>';
  $('t-cfg').innerHTML = h;
  drawPeriods();
  drawIntegrityPanel();
}



// Kết quả chỉ giữ trong trang hiện tại; không đưa thông tin dòng hoặc số liệu vào AI.
var INTEGRITY_REPORT = null, INTEGRITY_BUSY = false, INTEGRITY_ERROR = '';
function drawIntegrityPanel(){
  var box = $('integrityPanel'); if (!box) return;
  var h = '<div class="card" style="margin-top:20px"><div class="row" style="margin:0 0 8px"><h3>Kiểm tra tính toàn vẹn dữ liệu</h3><button class="btn ghost" type="button" data-act="integrity"' +
    (INTEGRITY_BUSY ? ' disabled' : '') + '>' + (INTEGRITY_BUSY ? 'Đang kiểm tra…' : 'Kiểm tra dữ liệu') + '</button></div>' +
    '<div class="sub">Kiểm tra các trang tính, dữ liệu không hợp lệ, bản ghi trùng, công thức và lịch sử giao dịch. Chỉ đọc; không tự sửa, không gửi dữ liệu cho AI.</div><div role="status" aria-live="polite">';
  if (INTEGRITY_ERROR) h += '<div class="neg" style="margin-top:10px">' + esc(INTEGRITY_ERROR) + '</div>';
  if (INTEGRITY_REPORT) {
    var r = INTEGRITY_REPORT;
    h += '<div style="margin-top:10px"><b>' + (r.errors ? 'Phát hiện lỗi cần kiểm tra' : r.warnings ? 'Có cảnh báo cần xem lại' : r.complete ? 'Không phát hiện vấn đề trong phạm vi kiểm tra' : 'Chưa kiểm tra toàn bộ dữ liệu') + '</b></div>' +
      '<div class="sub">' + num(r.sheets,0) + ' trang tính · ' + num(r.rows,0) + ' dòng · ' + num(r.errors,0) + ' lỗi · ' + num(r.warnings,0) + ' cảnh báo</div>' +
      '<div class="sub">Thời điểm kiểm tra: ' + esc(new Date(r.checkedAt).toLocaleString('vi-VN')) + '</div>';
    if (!r.complete) h += '<div class="warn">Kết quả chưa đầy đủ do giới hạn số dòng.</div>';
    if (r.findings.length) h += '<div class="scroll" style="margin-top:8px"><table><thead><tr><th>Mức độ</th><th>Trang tính</th><th>Dòng</th><th>Vấn đề</th></tr></thead><tbody>' +
      r.findings.map(function(f){ return '<tr><td class="' + (f.level === 'error' ? 'neg' : 'warn') + '">' + (f.level === 'error' ? 'Lỗi' : 'Cảnh báo') + '</td><td>' + esc(f.sheet) + '</td><td>' + (f.row ? esc(f.row) : '—') + '</td><td style="white-space:normal;min-width:170px">' + esc(f.message) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    if (r.omitted) h += '<div class="sub">Còn ' + num(r.omitted,0) + ' vấn đề không hiển thị; chỉ hiện tối đa 200 kết quả.</div>';
    h += '<div class="sub" style="margin-top:8px">Đối chiếu dòng tương ứng trong Google Sheets trước khi chỉnh sửa. Kết quả chỉ phản ánh thời điểm kiểm tra.</div>';
  }
  box.innerHTML = h + '</div></div>';
}
function runIntegrityCheck(){
  if (INTEGRITY_BUSY) return;
  INTEGRITY_BUSY = true; INTEGRITY_REPORT = null; INTEGRITY_ERROR = ''; drawIntegrityPanel();
  call('integrityCheck').then(function(r){ INTEGRITY_REPORT = r; })
    .catch(function(){ INTEGRITY_ERROR = 'Không thể kiểm tra dữ liệu. Hãy thử lại sau.'; })
    .then(function(){ INTEGRITY_BUSY = false; drawIntegrityPanel(); });
}
