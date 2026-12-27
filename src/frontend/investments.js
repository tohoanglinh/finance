// Ô tỷ giá: mỗi ngoại tệ đang nắm giữ một dòng, ưu tiên tỷ giá tự động từ Google Finance
function fxCard(P){
  var by = {};
  P.positions.forEach(function(p){
    if (!p.currency || !p.fxRate) return;
    var o = by[p.currency];
    if (!o || (p.fxSource === 'auto' && o.src !== 'auto')) by[p.currency] = {rate: p.fxRate, src: p.fxSource, upd: p.fxUpdated};
  });
  var ks = Object.keys(by);
  if (!ks.length) return '';
  var body = '', stale = false, upd = '';
  ks.forEach(function(c){
    var o = by[c];
    body += '<div class="big"' + (ks.length > 1 ? ' style="font-size:17px"' : '') + '>1 ' + esc(c) + ' = ' + num(o.rate, 0) + ' ₫' + (o.src === 'auto' ? ' <span class="badge g" title="Tỷ giá tự động từ Google Finance">⚡</span>' : ' <span class="badge o" title="Chưa có tỷ giá tự động; đang dùng tỷ giá của giao dịch gần nhất">*</span>') + '</div>';
    if (o.src !== 'auto') stale = true; else if (o.upd && o.upd > upd) upd = o.upd;
  });
  return '<div class="card"><h3>Tỷ giá hiện tại</h3>' + body + '<div class="sub">' + (stale ? '* Chưa có tỷ giá tự động, bấm "⚡ Lấy giá tự động". Đang dùng tỷ giá của giao dịch gần nhất.' : 'Google Finance' + (upd ? ', cập nhật ' + esc(upd) : '')) + '</div></div>';
}
function curMoney(v, c){ var d = (c === 'JPY' || c === 'KRW') ? 0 : 2; return num(v, d) + ' ' + esc(c); }
// Ô tiền của vị thế: ngoại tệ là số chính, ₫ quy đổi ghi nhỏ bên dưới
function posMoney(p, nat, vndVal){
  if (p.currency && nat != null) return curMoney(nat, p.currency) + '<div class="sub">≈ ' + vnd(vndVal) + '</div>';
  return vnd(vndVal);
}
function txRate(x){ var c = String(x.currency || '').toUpperCase(); return (c && c !== 'VND') ? (Number(x.fxRate) || 1) : 1; }
// Số tiền của giao dịch: ngoại tệ hiện kèm quy đổi sang ₫
function txMoney(x, v){
  var c = String(x.currency || '').toUpperCase();
  if (!c || c === 'VND') return vnd(v);
  return num(v, 4) + ' ' + esc(c) + '<div class="sub">≈ ' + vnd(v * txRate(x)) + ' (tỷ giá ' + num(x.fxRate, 2) + ')</div>';
}
function rInv(){
  var P = S.portfolio, t = P.totals;
  var h = '<div class="grid">' + fxCard(P) + card('Giá trị danh mục', vnd(t.value), 'Giá vốn ' + vnd(t.cost) + (t.excludedValue > 0 ? '<br>Chưa gồm ' + vnd(t.excludedValue) + ' (mã được loại trừ, ví dụ: RSU)' : '')) +
    card('Lãi/lỗ chưa thực hiện', '<span class="' + cls(t.unrealized) + '">' + vnd(t.unrealized) + '</span>', pct(t.unrealizedPct)) +
    card('Lãi/lỗ đã thực hiện', '<span class="' + cls(t.realized) + '">' + vnd(t.realized) + '</span>', 'Sau phí giao dịch và thuế bán') + '</div>';
  h += '<div class="row"><h2>Tài sản đang nắm giữ</h2><span><button class="btn ghost" data-act="refresh">⚡ Lấy giá tự động</button> <button class="btn ghost" data-act="add" data-ent="price">Cập nhật giá</button> <button class="btn" data-act="add" data-ent="tx">+ Giao dịch</button></span></div>';
  if (!P.positions.length) h += '<div class="empty">Chưa có tài sản đang nắm giữ. Thêm giao dịch mua để bắt đầu.</div>';
  else {
    h += '<div class="scroll"><table><thead><tr><th>Mã</th><th>Loại</th><th class="n">Số lượng</th><th class="n">Giá vốn bình quân</th><th class="n">Giá hiện tại</th><th class="n">Giá trị</th><th class="n">Lãi/lỗ</th><th class="n">%</th><th></th></tr></thead><tbody>';
    P.positions.forEach(function(p){
      var pr = S.prices.filter(function(x){ return String(x.symbol).trim().toUpperCase() === p.symbol; })[0];
      var navHtml = p.priceSource === 'nav' ? num(p.price,2) + ' ₫<div class="sub">NAV ' + esc(p.priceUpdated) + ' · ' + esc(p.navSource) + '</div>' : '';
      var navBtn = isSupportedFundNav(p) ? '<button class="lnk" data-act="navprice" data-key="' + esc(p.symbol) + '">NAV</button>' : '';
      h += '<tr><td><b>' + esc(displayAssetSymbol(p.symbol,p.assetType)) + '</b>' + (p.excluded ? ' <span class="badge x" title="Mã này không được cộng vào giá trị danh mục hoặc tổng tài sản (cấu hình excludeSymbols)">Không tính vào tổng</span>' : '') + (p.mixedCurrency ? ' <span class="badge o" title="Mã này có giao dịch bằng nhiều loại tiền nên giá vốn và lãi/lỗ chỉ hiển thị bằng ₫">nhiều loại tiền</span>' : '') + '</td><td>' + esc(ASSET_LABEL[p.assetType] || p.assetType) + '</td><td class="n">' + num(p.qty, 4) + '</td><td class="n">' + posMoney(p, p.avgCostN, p.avgCost) + '</td><td class="n">' + (navHtml || posMoney(p, p.priceN, p.price)) + (p.priceSource === 'lastTrade' ? ' <span class="badge o" title="Chưa nhập giá hiện tại, đang dùng giá giao dịch gần nhất">*</span>' : (p.priceSource === 'auto' ? ' <span class="badge g" title="Giá tự động từ Google Finance' + (p.priceUpdated ? ', cập nhật ' + esc(p.priceUpdated) : '') + '">⚡</span>' : '')) + '</td><td class="n">' + posMoney(p, p.priceN != null ? p.valueN : null, p.value) + '</td><td class="n ' + cls(p.unrealized) + '">' + posMoney(p, p.unrealizedN, p.unrealized) + '</td><td class="n ' + cls(p.unrealizedPct) + '">' + pct(p.unrealizedPct) + '</td><td>' + navBtn + (pr ? '<button class="lnk" data-act="edit" data-ent="price" data-key="' + esc(pr.symbol) + '">Sửa giá</button><button class="lnk del" data-act="del" data-ent="price" data-key="' + esc(pr.symbol) + '">Xóa giá</button>' : navBtn ? '' : '<button class="lnk" data-act="autoprice" data-key="' + esc(p.symbol) + '">Giá tự động</button>') + '</td></tr>';
    });
    h += '</tbody></table></div><div class="sub" style="margin:6px 0 0">* Chưa nhập giá hiện tại, đang dùng giá giao dịch gần nhất. ⚡ = giá tự động từ Google Finance (chậm khoảng 15-20 phút). NAV = giá trị tài sản ròng mỗi chứng chỉ quỹ theo kỳ định giá công bố, không phải giá khớp lệnh tức thời. Bấm Lấy giá tự động hoặc NAV để lấy giá DCDE/VCBF-BCF (mã VCBF cũ được giữ nguyên trong dữ liệu); khi lỗi giữ nguyên giá cũ. Giá vốn bình quân gia quyền đã gồm phí mua.' + (P.positions.some(function(p){ return p.excluded; }) ? ' Các mã gắn nhãn "Không tính vào tổng" (đổi ở tham số excludeSymbols) vẫn hiện ở bảng này nhưng không cộng vào giá trị danh mục, lãi/lỗ và tổng tài sản.' : '') + '</div>';
  }
  h += '<div class="row" style="margin-top:20px"><h2>Lịch sử giao dịch</h2></div>';
  if (!S.tx.length) h += '<div class="empty">Chưa có giao dịch.</div>';
  else {
    h += '<div class="scroll"><table><thead><tr><th>Ngày</th><th>Mã</th><th>Loại</th><th>Mua/Bán</th><th class="n">Số lượng</th><th class="n">Giá</th><th class="n">Giá trị</th><th class="n">Phí</th><th></th></tr></thead><tbody>';
    S.tx.forEach(function(x){
      h += '<tr><td>' + esc(x.date) + '</td><td><b>' + esc(x.symbol) + '</b></td><td>' + esc(ASSET_LABEL[x.assetType] || x.assetType) + '</td><td><span class="badge ' + (x.side === 'BUY' ? 'g' : 'o') + '">' + (x.side === 'BUY' ? 'Mua' : 'Bán') + '</span></td><td class="n">' + num(x.qty, 4) + '</td><td class="n">' + txMoney(x, x.price) + '</td><td class="n">' + vnd(x.qty * x.price * txRate(x)) + '</td><td class="n">' + txMoney(x, x.fee) + '</td><td>' + acts('tx', x.id) + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  $('t-inv').innerHTML = h;
}

