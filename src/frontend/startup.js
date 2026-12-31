// Tự lấy giá ở nền khi mở app nếu có mã đặt giá tự động mà chưa cập nhật hôm nay (không chặn giao diện)
function autoRefreshIfStale(){
  if (!S || !S.prices) return;
  var stale = S.prices.some(function(x){ return String(x.auto || '').trim() && String(x.updated || '') !== S.today; });
  if (!stale) return;
  call('refreshPrices', {background: true}).then(function(r){ if (r.updated) { ok('Đã cập nhật giá tự động ' + r.updated + ' mã'); return load(true); } }).catch(function(){});
}
drawIntegrityPanel();
load().then(autoRefreshIfStale);
