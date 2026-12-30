function openBalance(id){
  var s = S.savings.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!s || s.type !== 'DEMAND' || s.status !== 'active'){ bad('Không tìm thấy tài khoản này, hãy tải lại trang'); return; }
  var cur = Number(s.principal);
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
  function prev(){ var t = target(); $('bprev').textContent = (t === null || !Number.isFinite(t)) ? '' : 'Số dư sau cập nhật: ' + vnd(t); }
  $('bnew').oninput = function(){ if (this.value !== '') $('bdelta').value = ''; prev(); };
  $('bdelta').oninput = function(){ if (this.value !== '') $('bnew').value = ''; prev(); };
  $('bc').onclick = function(){ $('dlg').close(); };
  $('bf').onsubmit = function(ev){
    ev.preventDefault();
    var t = target(); $('berr').textContent = '';
    if (t === null || !Number.isFinite(t)){ $('berr').textContent = 'Nhập số dư mới hoặc số tiền nạp/rút.'; return; }
    if (t < 0){ $('berr').textContent = 'Số dư không thể âm'; return; }
    var payload = {id: String(s.id), expectedName: String(s.name), expectedDate: String(s.startDate),
      expectedBalance: cur, balance: Math.round(t * 100) / 100};
    busy([$('bsave'), $('bc')], 'Đang lưu...', call('updateDemandBalance', payload).then(function(){ $('dlg').close(); ok('Đã cập nhật số dư'); return load(); }))
      .catch(function(e){ $('berr').textContent = e.message; bad(e.message); });
  };
  $('dlg').showModal();
  $('bnew').focus();
}
