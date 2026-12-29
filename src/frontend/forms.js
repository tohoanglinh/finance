// ---------- biểu mẫu dùng chung ----------
var FORMS = {
  savings: { title: 'Sổ tiết kiệm', fields: [
    {k:'name', l:'Ngân hàng / tên tài khoản hoặc sổ', t:'text'},
    {k:'type', l:'Loại tiền gửi', t:'select', o: TYPE_LABEL},
    {k:'principal', l:function(r){ return r.type === 'DEMAND' ? 'Số dư hiện tại (₫)' : 'Số tiền gốc (₫)'; }, t:'number'},
    {k:'rate', l:function(r){ return r.type === 'DEMAND' ? 'Lãi suất (%/năm, tùy chọn; chỉ ước tính, chưa cộng vào số dư)' : 'Lãi suất (%/năm)'; }, t:'number', step:'0.01'},
    {k:'startDate', l:function(r){ return r.type === 'DEMAND' ? 'Ngày cập nhật số dư' : 'Ngày gửi'; }, t:'date'},
    {k:'termMonths', l:'Kỳ hạn (tháng)', t:'number', hideIf:function(r){ return r.type === 'DEMAND'; }},
    {k:'schedule', l:'Lịch thanh toán theo ngân hàng (tùy chọn). Mỗi dòng: một ngày, sau đó một số tiền nguyên VND (ví dụ 02/04/2026 6.575.342). Không thêm số thứ tự, cột khác hoặc phần thập phân. Ngày cuối là ngày đáo hạn; số tiền có thể gồm cả gốc. Nếu chỉ nhập ngày, lãi được ước tính theo số ngày. Để trống để tính lãi hằng tháng theo công thức gốc × lãi suất / 12.', t:'textarea', hideIf:function(r){ return r.type !== 'TERM_MONTHLY'; }},
    {k:'status', l:'Trạng thái', t:'select', o:{active:'Đang gửi', closed:'Đã tất toán'}},
    {k:'note', l:'Ghi chú', t:'text'} ],
    def: function(){ return {type:'TERM_END', status:'active', startDate:S.today, termMonths:12}; } },
  tx: { title: 'Giao dịch đầu tư', fields: [
    {k:'date', l:'Ngày giao dịch', t:'date'},
    {k:'symbol', l:'Mã tài sản (ví dụ: VNM, E1VFVN30, DCDS)', t:'text'},
    {k:'assetType', l:'Loại tài sản', t:'select', o: ASSET_LABEL},
    {k:'side', l:'Mua/Bán', t:'select', o:{BUY:'Mua', SELL:'Bán'}},
    {k:'qty', l:'Số lượng', t:'number', step:'any'},
    {k:'currency', l:'Đồng tiền giao dịch', t:'select', o: CUR_LABEL},
    {k:'fxRate', l:'Tỷ giá tại thời điểm giao dịch (₫ cho 1 đơn vị ngoại tệ)', t:'number', step:'any', hideIf:function(r){ return !r.currency || r.currency === 'VND'; }},
    {k:'price', l:'Giá mỗi đơn vị (theo tiền tệ đã chọn)', t:'number', step:'any'},
    {k:'fee', l:'Phí giao dịch (theo đồng tiền đã chọn); thuế bán được tính tự động', t:'number'},
    {k:'note', l:'Ghi chú', t:'text'} ],
    def: function(){ return {date:S.today, assetType:'STOCK', side:'BUY', currency:'VND', fee:0}; } },
  salary: { title: 'Lương tháng', fields: [
    {k:'month', l:'Tháng (hoặc từ tháng)', t:'month'},
    {k:'endMonth', l:'Đến hết tháng (để trống: một tháng). Dữ liệu của tháng đã có sẽ bị ghi đè; tiền thưởng được lặp lại trong mọi tháng đã chọn.', t:'month', hideIf:function(r){ return !!r.id; }},
    {k:'base', l:'Lương theo hợp đồng và phụ cấp tính đóng bảo hiểm (₫)', t:'number'},
    {k:'allowance', l:'Phụ cấp chịu thuế, không tính đóng bảo hiểm (₫)', t:'number'},
    {k:'bonus', l:'Thưởng (₫)', t:'number'},
    {k:'exempt', l:'Thu nhập miễn thuế (₫)', t:'number'},
    {k:'dependents', l:'Số người phụ thuộc', t:'number'},
    {k:'otherDeduction', l:'Giảm trừ khác (₫; ví dụ: từ thiện, hưu trí tự nguyện)', t:'number'},
    {k:'insBase', l:'Lương làm căn cứ đóng bảo hiểm (₫; để trống thì dùng lương theo hợp đồng và phụ cấp tính đóng bảo hiểm)', t:'number'},
    {k:'note', l:'Ghi chú', t:'text'} ],
    def: function(){
      // Có sẵn tháng trước thì điền sẵn số liệu của tháng gần nhất; tháng mặc định là tháng kế tiếp
      var last = S.salary && S.salary[0];
      if (last){
        var y = Number(last.month.slice(0,4)), m = Number(last.month.slice(5,7)) + 1;
        if (m > 12){ m = 1; y++; }
        return {month: y + '-' + (m < 10 ? '0' + m : m), base: last.base, allowance: last.allowance || 0, bonus: 0,
                exempt: last.exempt || 0, dependents: Number(last.dependents) || 0, otherDeduction: last.otherDeduction || 0,
                insBase: last.insBase || ''};
      }
      return {month:S.today.slice(0,7), allowance:0, bonus:0, exempt:0, otherDeduction:0, dependents:Number(S.config.defaultDependents)||0};
    } },
  period: { title: 'Giai đoạn áp dụng', fields: [
    {k:'from', l:'Áp dụng từ tháng', t:'month'},
    {k:'to', l:'Đến hết tháng (để trống: không giới hạn; giai đoạn mới hơn được ưu tiên)', t:'month'},
    {k:'key', l:'Tham số thay đổi', t:'select', o:function(){ var o = {}; S.configInfo.forEach(function(i){ o[i.key] = i.key + ' — ' + i.desc; }); return o; }},
    {k:'value', l:'Giá trị mới (tuân theo định dạng của tham số trong Cài đặt)', t:'text'},
    {k:'note', l:'Ghi chú', t:'text'} ],
    def: function(){ return {from: S.today.slice(0,7), key: S.configInfo[0].key}; } },
  expense: { title: 'Ngân sách khoản chi', fields: [
    {k:'name', l:'Tên khoản chi (ví dụ: Điện, nước, Con cái, Khác)', t:'text'},
    {k:'amount', l:'Ngân sách hằng tháng (₫)', t:'number', step:'any'},
    {k:'from', l:'Áp dụng từ tháng (để trống: từ đầu)', t:'month'},
    {k:'to', l:'Đến hết tháng (để trống: không giới hạn)', t:'month'},
    {k:'status', l:'Trạng thái', t:'select', o:{active:'Đang áp dụng', paused:'Tạm dừng'}},
    {k:'note', l:'Ghi chú (ví dụ: điện, nước, Internet)', t:'text'} ],
    def: function(){ return {status:'active', from: S.today.slice(0, 4) + '-01'}; } },
  price: { title: 'Giá hiện tại', fields: [
    {k:'symbol', l:'Mã tài sản', t:'text'},
    {k:'price', l:'Giá hiện tại nhập thủ công (₫). Có thể để trống nếu dùng nguồn giá tự động.', t:'number', step:'any'},
    {k:'auto', l:'Mã Google Finance (ví dụ: NASDAQ:NXPI). Để trống nếu nhập giá thủ công. Nếu nguồn không hỗ trợ mã tài sản, hãy nhập giá thủ công.', t:'text'},
    {k:'fx', l:'Đồng tiền gốc (ví dụ: USD). Giá tự động được quy đổi sang VND theo tỷ giá Google Finance; bảng Đầu tư hiển thị thêm giá bằng đồng tiền gốc.', t:'select', o:{'':'VND (không quy đổi)', USD:'USD', EUR:'EUR', JPY:'JPY', SGD:'SGD', GBP:'GBP', HKD:'HKD', AUD:'AUD', CNY:'CNY', KRW:'KRW'}} ],
    def: function(){ return {fx:''}; } }
};

$('dlg').addEventListener('click', function(e){ if (e.target === $('dlg')) $('dlg').close(); });
function listOf(ent){ return ent === 'expense' ? S.expenses : ent === 'savings' ? S.savings : ent === 'tx' ? S.tx : ent === 'salary' ? S.salary : ent === 'period' ? S.periods : S.prices; }
// Ô Mã dạng combobox: bấm vào ô hoặc nút ▾ để xổ danh sách mã đã có, gõ để lọc, vẫn nhập được mã mới
// Hiển thị tên chính thức của chứng chỉ quỹ, giữ nguyên mã lưu để không tách danh mục hay giá vốn.
function normalizedAssetSymbol(symbol){return String(symbol || '').trim().toUpperCase();}
function hasVcbfLegacyFund(){
  return !!S && ((S.tx || []).some(function(t){return normalizedAssetSymbol(t.symbol)==='VCBF' && t.assetType==='FUND';}) ||
    (S.prices || []).some(function(r){return normalizedAssetSymbol(r.symbol)==='VCBF' && r.auto==='NAV:VCBF-BCF';}));
}
function hasVcbfCanonicalSymbol(){
  return !!S && (S.tx || []).concat(S.prices || []).some(function(t){return normalizedAssetSymbol(t.symbol)==='VCBF-BCF';});
}
function displayAssetSymbol(symbol, assetType){
  return normalizedAssetSymbol(symbol)==='VCBF' && (assetType==='FUND' || (assetType==null && hasVcbfLegacyFund())) ? 'VCBF-BCF' : symbol;
}
function assetSymbolListLabel(symbol){
  var label = displayAssetSymbol(symbol);
  return label !== symbol && hasVcbfCanonicalSymbol() ? label + ' (mã lưu VCBF)' : label;
}
function resolveAssetSymbolInput(symbol, ent, assetType, prior, selected){
  var s=normalizedAssetSymbol(symbol);
  if (s !== 'VCBF-BCF' || (ent==='tx' && assetType!=='FUND')) return s;
  if (selected==='VCBF' || selected==='VCBF-BCF') return selected;
  if (normalizedAssetSymbol(prior)==='VCBF' && hasVcbfLegacyFund()) return 'VCBF';
  return hasVcbfLegacyFund() && !hasVcbfCanonicalSymbol() ? 'VCBF' : s;
}
function initSymbolCombo(form){
  var cb = form.querySelector('.cb'); if (!cb) return;
  var inp = cb.querySelector('input'), list = cb.querySelector('.cbl'), btn = cb.querySelector('.cbtn');
  var syms = knownSymbols();
  function draw(filter){
    var f = String(filter || '').toUpperCase().trim();
    var items = syms.filter(function(x){ return !f || x.indexOf(f) >= 0 || normalizedAssetSymbol(displayAssetSymbol(x)).indexOf(f) >= 0; });
    list.innerHTML = items.length ? items.map(function(x){ return '<div class="cbi" data-v="' + esc(x) + '">' + esc(assetSymbolListLabel(x)) + '</div>'; }).join('')
      : '<div class="cbe">' + (syms.length ? 'Không tìm thấy mã phù hợp. Nhập mã mới nếu cần.' : 'Chưa có mã tài sản. Nhập mã mới.') + '</div>';
  }
  function open(filter){ draw(filter); list.hidden = false; }
  function close(){ list.hidden = true; }
  inp.addEventListener('focus', function(){ open(''); });
  inp.addEventListener('click', function(){ if (list.hidden) open(''); });
  inp.addEventListener('input', function(){ delete inp.dataset.selectedSymbol; open(inp.value); });
  inp.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !list.hidden){ e.stopPropagation(); e.preventDefault(); close(); } });
  btn.addEventListener('click', function(){ if (list.hidden){ open(''); inp.focus(); } else close(); });
  list.addEventListener('mousedown', function(e){ e.preventDefault(); });
  list.addEventListener('click', function(e){
    var it = e.target.closest('.cbi'); if (!it) return;
    inp.dataset.selectedSymbol = it.getAttribute('data-v'); inp.value = displayAssetSymbol(inp.dataset.selectedSymbol); close();
    inp.dispatchEvent(new Event('change', {bubbles: true}));
  });
  document.addEventListener('mousedown', function h(e){
    if (!document.body.contains(cb)) { document.removeEventListener('mousedown', h); return; }
    if (!cb.contains(e.target)) close();
  });
}
function keyOf(ent){ return ent === 'price' ? 'symbol' : 'id'; }
// Các mã đã từng nhập (giao dịch + bảng giá), duy nhất, sắp theo A-Z
function knownSymbols(){
  var seen = {}, out = [];
  (S.tx || []).concat(S.prices || []).forEach(function(r){
    var s = String(r.symbol || '').toUpperCase().trim();
    if (s && !seen[s]) { seen[s] = 1; out.push(s); }
  });
  return out.sort();
}

function openForm(ent, key, preset){
  var f = FORMS[ent];
  var rec = key ? JSON.parse(JSON.stringify(listOf(ent).filter(function(r){ return String(r[keyOf(ent)]) === String(key); })[0])) : f.def();
  if (preset) Object.keys(preset).forEach(function(k){ rec[k] = preset[k]; });
  delete rec.calc;
  // NAV đã xác nhận do chức năng cập nhật tự động lưu, không gắn nhãn NAV cho giá nhập tay.
  var editingNav = ent === 'price' && /^NAV:/i.test(String(rec.auto || ''));
  if (editingNav) { rec.auto = ''; rec.fx = ''; rec.fxNow = ''; }
  function build(){
    var h = '<h2>' + (key ? 'Sửa' : 'Thêm') + ' ' + esc(f.title.toLowerCase()) + '</h2><form id="f">' + (editingNav ? '<div class="note">Lưu ở đây sẽ chuyển sang giá nhập tay. Để lấy lại NAV đã công bố, bấm Lấy giá tự động hoặc NAV ở bảng Đầu tư.</div>' : '');
    f.fields.forEach(function(x){
      if (x.hideIf && x.hideIf(rec)) return;
      var v = rec[x.k] == null ? '' : rec[x.k];
      if (x.k === 'symbol' && (ent === 'tx' || ent === 'price')) v = displayAssetSymbol(v, ent==='tx' ? rec.assetType : null);
      h += '<label for="field-' + x.k + '">' + esc(typeof x.l === 'function' ? x.l(rec) : x.l) + '</label>';
      if (x.t === 'select'){
        var oo = typeof x.o === 'function' ? x.o() : x.o;
        h += '<select id="field-' + x.k + '" data-k="' + x.k + '">' + Object.keys(oo).map(function(o){ return '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(oo[o]) + '</option>'; }).join('') + '</select>';
      } else if (x.t === 'textarea') {
        h += '<textarea id="field-' + x.k + '" data-k="' + x.k + '" rows="8" placeholder="02/04/2026 6.575.342&#10;05/05/2026 7.232.877&#10;...&#10;16/03/2027 803.068.493">' + esc(v) + '</textarea>';
      } else if (x.k === 'symbol' && (ent === 'tx' || ent === 'price') && !(ent === 'price' && key)) {
        // Ô Mã: chọn từ các mã đã có (giao dịch + bảng giá) hoặc gõ mã mới
        h += '<div class="cb"><input id="field-symbol" data-k="symbol" type="text" autocomplete="off" placeholder="Chọn mã đã có hoặc gõ mã mới" value="' + esc(v) + '">' +
          '<button type="button" class="cbtn" tabindex="-1" aria-label="Mở danh sách mã tài sản">▾</button><div class="cbl" hidden></div></div>';
      } else {
        h += '<input id="field-' + x.k + '" data-k="' + x.k + '" type="' + x.t + '"' + (x.step ? ' step="' + x.step + '"' : '') + (ent === 'price' && x.k === 'symbol' && key ? ' readonly' : '') + ' value="' + esc(v) + '">';
      }
    });
    h += '<div class="err" id="ferr" role="alert"></div><div class="acts"><button type="button" class="btn ghost" id="fc">Hủy</button><button type="submit" class="btn">Lưu</button></div></form>';
    $('dlgBody').innerHTML = h;
    var form = $('f');
    initSymbolCombo(form);
    form.addEventListener('change', function(e){
      if (e.target.dataset.k === 'type' || e.target.dataset.k === 'currency'){ collect(); build(); }
    });
    $('fc').onclick = function(){ $('dlg').close(); toast('Đã hủy. Không lưu thay đổi.', 'info'); };
    form.onsubmit = function(ev){
      ev.preventDefault(); collect();
      $('ferr').textContent = '';
      var p;
      if (ent === 'salary' && !rec.id && rec.endMonth) {
        var end = rec.endMonth; delete rec.endMonth;
        p = call('saveSalaryRange', {record: rec, endMonth: end}).then(function(r){
          ok('Đã lưu ' + r.total + ' tháng (' + r.created + ' tháng mới, ' + r.updated + ' tháng được cập nhật)');
        });
      } else {
        delete rec.endMonth;
        p = call('save', {entity: ent, record: rec}).then(function(){
          ok(key ? 'Đã cập nhật ' + f.title.toLowerCase() : 'Đã thêm ' + f.title.toLowerCase());
        });
      }
      var save = form.querySelector('button[type=submit]'), cancel = $('fc');
      busy([save, cancel], 'Đang lưu...', p.then(function(){ $('dlg').close(); return load(); }))
        .then(function(){
          // Lấy giá tự động chạy riêng sau khi đã lưu xong, không giữ form lại
          if (ent === 'price' && String(rec.auto || '').trim()) {
            toast('Đang cập nhật giá ' + rec.symbol + ' từ Google Finance (có thể mất vài giây)...', 'info');
            return call('refreshPrices', {symbol: rec.symbol}).then(function(r){ reportRefresh(r); return load(); })
              .catch(function(e){ bad('Không lấy được giá tự động: ' + e.message); });
          }
        })
        .catch(function(e){ $('ferr').textContent = e.message; bad(e.message); });
    };
  }
  function collect(){
    var priorSymbol=rec.symbol, selected='';
    [].forEach.call(document.querySelectorAll('#f [data-k]'), function(el){
      rec[el.dataset.k] = el.value;
      if (el.dataset.k==='symbol') selected=el.dataset.selectedSymbol || '';
    });
    if (ent==='tx' || ent==='price') rec.symbol=resolveAssetSymbolInput(rec.symbol,ent,rec.assetType,priorSymbol,selected);
  }
  build();
  $('dlg').showModal();
}

function reportRefresh(r){
  var fail = (r.results || []).filter(function(x){ return !x.ok; });
  if (r.updated) ok('Đã cập nhật giá tự động ' + r.updated + ' mã');
  if (fail.length) toast('Không lấy được giá tự động: ' + fail.map(function(x){ return displayAssetSymbol(x.symbol) + ' — ' + (x.error || ''); }).join('; ') + '. Giá hiện có được giữ nguyên.', 'warn');
  if (r.busy) { toast('Đang cập nhật giá tự động. Hãy thử lại sau vài giây.', 'info'); return; }
  if (!r.updated && !fail.length) {
    if ((r.results || []).some(function(x){return x.unchanged;})) toast('NAV đã lưu là kỳ định giá mới nhất từ nguồn.', 'info');
    else toast('Chưa thiết lập nguồn giá tự động cho mã nào. Bấm "Sửa giá" hoặc "Giá tự động" ở dòng tài sản để thiết lập.', 'info');
  }
}
function isSupportedFundNav(p){
  return p && p.assetType === 'FUND' && ['DCDE','VCBF-BCF','VCBF'].indexOf(String(p.symbol).trim().toUpperCase()) >= 0;
}
function refreshPricesUi(btn,navSymbol){
  var syms = (S.portfolio.positions || []).filter(isSupportedFundNav).map(function(p){return p.symbol;});
  var payload = navSymbol ? {symbol:navSymbol,navSymbols:[navSymbol]} : {navSymbols:syms};
  busy(btn, 'Đang cập nhật giá...', call('refreshPrices', payload).then(function(r){ reportRefresh(r); return load(); }))
    .catch(function(e){ bad(e.message); });
}

function del(ent, key){
  askConfirm('Bản ghi này sẽ bị xóa vĩnh viễn khỏi bảng tính Google Sheets. Bạn có muốn tiếp tục không?', 'Xóa', 'Xóa bản ghi?').then(function(yes){
    if (!yes) return;
    toast('Đang xóa...', 'info');
    call('remove', {entity: ent, key: key}).then(function(){ ok('Đã xóa bản ghi'); return load(); }).catch(function(e){ bad(e.message); });
  });
}

document.addEventListener('click', function(e){
  var b = e.target.closest('[data-act]'); if (!b) return;
  var a = b.dataset.act, ent = b.dataset.ent, key = b.dataset.key;
  if (a === 'add') openForm(ent);
  else if (a === 'edit') openForm(ent, key);
  else if (a === 'del') del(ent, key);
  else if (a === 'detail') salaryDetail(key);
  else if (a === 'sched') schedDetail(key);
  else if (a === 'addDemand') openForm('savings', null, {type: 'DEMAND'});
  else if (a === 'bal') openBalance(key);
  else if (a === 'ai') runAi(b);
  else if (a === 'autoprice') openForm('price', null, {symbol: key});
  else if (a === 'refresh') refreshPricesUi(b);
  else if (a === 'navprice') refreshPricesUi(b,key);
  else if (a === 'addPeriod') openPeriodBatch();
  else if (a === 'integrity') runIntegrityCheck();
});

