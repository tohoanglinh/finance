/** Danh mục đầu tư: giá vốn bình quân gia quyền, lãi/lỗ đã chốt và chưa chốt */
function calcPortfolio_(txs, prices, cfg) {
  const sorted = txs.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  const sellTax = (Number(cfg.sellTaxRate) || 0) / 100;
  const taxed = String(cfg.sellTaxTypes || '').split(',').map(function (x) { return x.trim().toUpperCase(); });
  const pos = {};
  sorted.forEach(function (t) {
    const sym = String(t.symbol || '').toUpperCase().trim();
    if (!sym) return;
    const p = pos[sym] || (pos[sym] = { symbol: sym, assetType: t.assetType || 'STOCK', qty: 0, cost: 0, costN: 0, realized: 0, lastPrice: 0, lastPriceN: 0, lastRate: 1, curs: {}, fees: 0 });
    // Giao dịch bằng ngoại tệ: quy đổi giá và phí sang VND theo tỷ giá nhập tại thời điểm giao dịch
    const cur = String(t.currency || '').toUpperCase().trim();
    const rate = (cur && cur !== 'VND') ? (Number(t.fxRate) || 1) : 1;
    const q = Number(t.qty) || 0, pr = (Number(t.price) || 0) * rate, fee = (Number(t.fee) || 0) * rate;
    p.assetType = t.assetType || p.assetType;
    p.lastPrice = pr;
    const curKey = cur || 'VND';
    p.curs[curKey] = true; p.cur = curKey; p.lastRate = rate; p.lastPriceN = Number(t.price) || 0;
    const prN = Number(t.price) || 0, feeN = Number(t.fee) || 0;
    if (t.side === 'SELL') {
      const sq = Math.min(q, p.qty);
      const avg = p.qty > 0 ? p.cost / p.qty : 0;
      const tax = taxed.indexOf(String(p.assetType).toUpperCase()) >= 0 ? sq * pr * sellTax : 0;
      p.realized += sq * pr - fee - tax - avg * sq;
      p.fees += fee + tax;
      const avgN = p.qty > 0 ? p.costN / p.qty : 0;
      p.costN -= avgN * sq;
      p.cost -= avg * sq;
      p.qty -= sq;
    } else {
      p.qty += q; p.cost += q * pr + fee; p.costN += q * prN + feeN; p.fees += fee;
    }
  });
  const pmap = {}, amap = {}, umap = {}, fmap = {}, nmap = {}, navmap = {};
  (prices || []).forEach(function (x) {
    const k = String(x.symbol).trim().toUpperCase();
    if (x.price === '' || x.price === null || x.price === undefined || isNaN(Number(x.price))) return;   // chưa có giá: dùng giá giao dịch gần nhất
    pmap[k] = Number(x.price);
    const nav = fundNavSource_(k,x.auto);
    navmap[k] = nav ? nav.name : '';
    amap[k] = String(x.auto || '').trim() !== '' && !isFundNavMarker_(x.auto);
    umap[k] = String(x.updated || '');
    fmap[k] = String(x.fx || '').toUpperCase().trim();
    nmap[k] = Number(x.fxNow) > 0 ? Number(x.fxNow) : 0;
  });
  const positions = [];
  let tCost = 0, tValue = 0, tRealized = 0, exValue = 0, exCost = 0;
  const exSet = {};
  String(cfg.excludeSymbols || '').split(',').forEach(function (x) { x = x.trim().toUpperCase(); if (x) exSet[x] = true; });
  Object.keys(pos).forEach(function (sym) {
    const p = pos[sym];
    const isEx = !!exSet[sym];   // mã loại trừ (VD RSU): vẫn hiện trong danh mục nhưng không cộng vào các tổng
    if (!isEx) tRealized += p.realized;
    if (p.qty > 1e-9) {
      const hasPrice = pmap[sym] !== undefined && !isNaN(pmap[sym]);
      const price = hasPrice ? pmap[sym] : p.lastPrice;
      const value = p.qty * price;
      positions.push({
        symbol: sym, assetType: p.assetType, qty: p.qty, avgCost: p.cost / p.qty, cost: p.cost,
        price: price, priceSource: hasPrice ? (navmap[sym] ? 'nav' : amap[sym] ? 'auto' : 'manual') : 'lastTrade', navSource: hasPrice ? navmap[sym] || '' : '', priceUpdated: hasPrice ? umap[sym] : '', value: value,
        unrealized: value - p.cost, unrealizedPct: p.cost > 0 ? (value - p.cost) / p.cost * 100 : 0,
        realized: p.realized
      });
      // Hiển thị theo tiền tệ gốc (USD...) nếu cổ phiếu được giao dịch/định giá bằng ngoại tệ
      const pc = positions[positions.length - 1];
      pc.excluded = isEx;
      const curOut = (fmap[sym] && fmap[sym] !== 'VND') ? fmap[sym] : (p.cur && p.cur !== 'VND' ? p.cur : '');
      if (curOut) {
        // Tỷ giá dự phòng (lần giao dịch gần nhất) chỉ dùng được khi giao dịch đó cùng loại tiền với tiền hiển thị
        const rate = (hasPrice && nmap[sym] > 0) ? nmap[sym] : (p.cur === curOut && p.lastRate > 1 ? p.lastRate : 0);
        const sameCur = Object.keys(p.curs).length === 1 && p.curs[curOut];
        pc.mixedCurrency = !sameCur;
        pc.currency = curOut;
        if (rate > 0) {
          pc.fxRate = rate;
          pc.fxSource = (hasPrice && nmap[sym] > 0) ? 'auto' : 'trade';
          pc.fxUpdated = (hasPrice && nmap[sym] > 0) ? umap[sym] : '';
          pc.priceN = hasPrice ? price / rate : (p.cur === curOut ? p.lastPriceN : price / rate);
          pc.valueN = p.qty * pc.priceN;
          if (sameCur) { pc.avgCostN = p.costN / p.qty; pc.costN = p.costN; pc.unrealizedN = pc.valueN - p.costN; }
        }
      }
      if (isEx) { exCost += p.cost; exValue += value; } else { tCost += p.cost; tValue += value; }
    }
  });
  positions.sort(function (a, b) { return b.value - a.value; });
  return { positions: positions,
           totals: { cost: tCost, value: tValue, unrealized: tValue - tCost, realized: tRealized,
                     unrealizedPct: tCost > 0 ? (tValue - tCost) / tCost * 100 : 0,
                     excludedValue: exValue, excludedCost: exCost } };
}

