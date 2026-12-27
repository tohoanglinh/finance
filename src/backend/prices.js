// ===================== GIÁ TỰ ĐỘNG (GOOGLEFINANCE) =====================
const AUTO_SHEET = 'GiaTuDong';

/**
 * Lấy giá hiện tại cho các mã có "Mã Google Finance" bằng hàm GOOGLEFINANCE của Google Sheets
 * (qua một sheet ẩn). Mã nước ngoài có tiền tệ gốc khác VND sẽ được nhân tỷ giá GOOGLEFINANCE("CURRENCY:USDVND").
 * Mã không lấy được giá thì giữ nguyên giá nhập tay.
 */
function refreshPrices_(onlySymbol, background, navSymbols) {
  const props = PropertiesService.getScriptProperties();
  // Tự lấy giá ở nền (mở app) chỉ chạy tối đa 1 lần / 30 phút, tránh chạy lặp khi Google không trả giá
  if (background) {
    const last = Number(props.getProperty('LAST_BG_REFRESH')) || 0;
    if (Date.now() - last < 30 * 60 * 1000) return { updated: 0, results: [], skipped: true };
  }
  // Khóa riêng của người dùng, KHÔNG phải khóa lưu dữ liệu: trong lúc chờ Google tính giá thì vẫn lưu/sửa/xóa bình thường
  const rl = LockService.getUserLock();
  if (!rl.tryLock(1000)) return { updated: 0, results: [], busy: true };
  try {
    if (background) {
      const last = Number(props.getProperty('LAST_BG_REFRESH')) || 0;
      if (Date.now() - last < 30 * 60 * 1000) return { updated: 0, results: [], skipped: true };
      props.setProperty('LAST_BG_REFRESH', String(Date.now()));
    }
    return refreshPricesRun_(onlySymbol, background ? [] : navSymbols);
  } finally { rl.releaseLock(); }
}

function refreshPricesRun_(onlySymbol, navSymbols) {
  const only = String(onlySymbol || '').toUpperCase().trim();
  const snapshot = readAll_('price');
  const symbols = new Set();
  (Array.isArray(navSymbols) ? navSymbols : []).forEach(function(x) {
    const s = fundNavSymbol_(x);
    if (s && (!only || only === s)) symbols.add(s);
  });
  snapshot.forEach(function(r) {
    const s = fundNavSymbol_(r.symbol);
    if (s && fundNavSource_(s,r.auto) && (!only || only === s)) symbols.add(s);
  });
  const candidates = [], rejected = [];
  snapshot.forEach(function(r) {
    const s = String(r.symbol || '').trim().toUpperCase();
    if ((only && only !== s) || !String(r.auto || '').trim()) return;
    if (isFundNavMarker_(r.auto)) {
      if (!fundNavSource_(r.symbol,r.auto)) rejected.push({symbol:r.symbol,ok:false,error:'Nguồn NAV không hợp lệ.'});
      return;
    }
    if (!symbols.has(s)) candidates.push(r);
  });
  // Hai luồng độc lập: lỗi Google Finance không làm mất kết quả NAV đã xác nhận.
  const nav = refreshFundNavs_(snapshot,Array.from(symbols),symbols.size ? today_() : '');
  let gf;
  try { gf = refreshGooglePricesRun_(candidates); }
  catch(e) {
    if (!symbols.size) throw e;
    gf = {updated:0,results:candidates.map(function(r){return {symbol:r.symbol,ok:false,error:'Không lấy được giá tự động từ Google Finance.'};})};
  }
  return {updated:nav.updated + gf.updated,results:rejected.concat(nav.results,gf.results)};
}

function refreshGooglePricesRun_(candidates) {
  return (function () {
    const rejected = [];
    const rows = candidates.filter(function (r) {
      const auto = String(r.auto || '').trim(), fx = String(r.fx || '').trim();
      const ok = !/^\s*=/.test(String(r.symbol || '')) && /^[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)?$/.test(auto) && (!fx || /^[A-Za-z]{3}$/.test(fx));
      if (!ok) rejected.push({symbol: r.symbol, ok: false, error: 'Nguồn giá hoặc mã tiền tệ không hợp lệ.'});
      return ok;
    });
    if (!rows.length) return { updated: 0, results: rejected };
    const ss = ss_();
    let tmp = ss.getSheetByName(AUTO_SHEET);
    if (!tmp) tmp = ss.insertSheet(AUTO_SHEET);
    try { if (tmp.isSheetHidden()) tmp.showSheet(); } catch (e) {}
    tmp.clear();
    const n = rows.length;
    // Sheet này để Google tính công thức; để hiện sẵn cho bạn xem Google trả về gì (cột Giá, Tỷ giá)
    tmp.getRange(1, 1, 1, 4).setValues([['Mã', 'Mã Google Finance', 'Giá (tiền tệ gốc)', 'Tỷ giá sang VND']])
      .setFontWeight('bold').setBackground('#e8f0fe');
    const labels = rows.map(function (r) { return [r.symbol, String(r.auto).trim()]; });
    tmp.getRange(2, 1, n, 2).setNumberFormat('@').setValues(labels);
    const formulas = rows.map(function (r) {
      const tk = String(r.auto).trim().replace(/"/g, '');
      const cur = String(r.fx || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
      return ['=GOOGLEFINANCE("' + tk + '")',
              (cur && cur !== 'VND') ? '=GOOGLEFINANCE("CURRENCY:' + cur + 'VND")' : '=1'];
    });
    tmp.getRange(2, 3, n, 2).setFormulas(formulas);
    let vals = [];
    // GOOGLEFINANCE trả "Loading..." một lúc rồi mới có số: chờ tối đa ~12 giây
    for (let k = 0; k < 6; k++) {
      Utilities.sleep(k === 0 ? 1000 : 2000);
      SpreadsheetApp.flush();
      vals = tmp.getRange(2, 3, n, 2).getValues();
      const loading = vals.some(function (v) { return String(v[0]) === 'Loading...' || String(v[1]) === 'Loading...' || v[0] === '' || v[1] === ''; });
      if (!loading) break;
    }
    const sc = SCHEMA.price;
    const sh = ss.getSheetByName(sc.sheet);
    const colOf = function (key) { return sc.cols.findIndex(function (c) { return c[0] === key; }) + 1; };
    const today = today_();
    const results = rejected;
    let updated = 0;
    withLock_(function () {   // chỉ giữ khóa lưu dữ liệu trong lúc ghi kết quả (rất nhanh)
    const current = new Map();
    readRows_('price', sh, sh.getLastRow()).forEach(function (x) {
      const sym = String(x.record.symbol).toUpperCase();
      if (!current.has(sym)) current.set(sym, x);
    });
    rows.forEach(function (r, i) {
      const px = vals[i][0], fx = vals[i][1];
      const hit = current.get(String(r.symbol).toUpperCase());
      // Không áp kết quả cũ lên dòng đã sửa/xóa trong lúc GOOGLEFINANCE tính.
      if (!hit || ['auto','fx','price','updated','fxNow'].some(function (k) { return hit.record[k] !== r[k]; })) {
        results.push({ symbol: r.symbol, ok: false, error: 'Dữ liệu giá đã thay đổi trong lúc cập nhật; giữ nguyên dữ liệu mới.' });
        return;
      }
      if (typeof px === 'number' && Number.isFinite(px) && px > 0 && typeof fx === 'number' && Number.isFinite(fx) && fx > 0 && Number.isFinite(px * fx)) {
        const vnd = Math.round(px * fx);
        const idx = hit.row;
        sh.getRange(idx, colOf('price')).setNumberFormat('0.########');
        sh.getRange(idx, colOf('updated')).setNumberFormat('@');
        sh.getRange(idx, colOf('price'), 1, 2).setValues([[vnd, today]]);
        sh.getRange(idx, colOf('fxNow')).setNumberFormat('0.########').setValue(fx === 1 ? '' : fx);
        updated++;
        results.push({ symbol: r.symbol, ok: true, price: vnd });
      } else {
        const why = (typeof px !== 'number' || !(px > 0)) ? 'giá: ' + String(px === '' ? '(trống)' : px) : 'tỷ giá ' + String(r.fx) + '/VND: ' + String(fx === '' ? '(trống)' : fx);
        results.push({ symbol: r.symbol, ok: false, error: 'Google Finance không trả về giá cho "' + r.auto + '" (' + why + ')' });
      }
    });
    });
    return { updated: updated, results: results };
  })();
}

