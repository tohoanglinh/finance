function openBalance(id){
  var s = S.savings.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!s){ bad('Không tìm thấy tài khoản này, hãy tải lại trang'); return; }
  var cur = Number(s.principal) || 0;
  $('dlgBody').innerHTML = '<h2>Cập nhật số dư – ' + esc(s.name) + '</h2><form id="bf">' +
    '<div class="kv"><span>Số dư hiện tại</span><b>' + vnd(cur) + '</b></div>' +
    '<label>Số dư mới (₫)</label><input id="bnew" type="number" step="any" min="0" placeholder="Nhập số dư thực tế">' +
    '<label>Hoặc số tiền nạp / rút (₫): số dương = nạp thêm, số âm = rút ra</label><input id="bdelta" type="number" step="any" placeholder="VD: 2000000 hoặc -500000">' +
    '<div class="sub" id="bprev" style="margin-top:8px;min-height:16px"></div><div class="err" id="berr"></div>' +
    '<div class="acts"><button type="button" class="btn ghost" id="bc">Hủy</button><button type="submit" class="btn" id="bsave">Lưu</button></div></form>';
  function target(){
    var n = $('bnew').value, d = $('bdelta').value;
    if (n !== '') return Number(n);
    if (d !== '') return cur + Number(d);
    return null;
  }
  function prev(){ var t = target(); $('bprev').textContent = (t === null || isNaN(t)) ? '' : 'Số dư sau cập nhật: ' + vnd(t); }
  $('bnew').oninput = function(){ if (this.value !== '') $('bdelta').value = ''; prev(); };
  $('bdelta').oninput = function(){ if (this.value !== '') $('bnew').value = ''; prev(); };
  $('bc').onclick = function(){ $('dlg').close(); };
  $('bf').onsubmit = function(ev){
    ev.preventDefault();
    var t = target(); $('berr').textContent = '';
    if (t === null || isNaN(t)){ $('berr').textContent = 'Nhập số dư mới hoặc số tiền nạp/rút.'; return; }
    if (t < 0){ $('berr').textContent = 'Số dư không thể âm'; return; }
    var rec = JSON.parse(JSON.stringify(s)); delete rec.calc;
    rec.principal = Math.round(t * 100) / 100; rec.startDate = S.today;
    busy([$('bsave'), $('bc')], 'Đang lưu...', call('save', {entity: 'savings', record: rec}).then(function(){ $('dlg').close(); ok('Đã cập nhật số dư'); return load(); }))
      .catch(function(e){ $('berr').textContent = e.message; bad(e.message); });
  };
  $('dlg').showModal();
  $('bnew').focus();
}
