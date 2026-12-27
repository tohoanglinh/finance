// NAV quỹ mở: chỉ hai mã đã xác định, nguồn cố định, không gửi danh mục hay khóa AI.
const FUND_NAV_SOURCES = {
  DCDE: {ticker:'DCDE',url:'https://dautu.dragoncapital.com.vn/bang-gia-chung-chi-quy', name:'Dragon Capital'},
  'VCBF-BCF': {ticker:'VCBF-BCF',url:'https://cafef.vn/du-lieu/chung-chi-quy/vcbf-bcf.chn', name:'CafeF'}
};
// Mã lưu cũ VCBF đã được xác nhận là VCBF-BCF. Không đổi mã giao dịch hay gộp bản ghi.
FUND_NAV_SOURCES.VCBF = FUND_NAV_SOURCES['VCBF-BCF'];
function fundNavSymbol_(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(FUND_NAV_SOURCES, s) ? s : '';
}
function isFundNavMarker_(auto) { return /^NAV:/i.test(String(auto || '').trim()); }
function fundNavMarker_(symbol) { return 'NAV:' + FUND_NAV_SOURCES[symbol].ticker; }
function fundNavSource_(symbol, auto) {
  const s = fundNavSymbol_(symbol);
  return s && String(auto || '').trim() === fundNavMarker_(s) ? FUND_NAV_SOURCES[s] : null;
}

// Chỉ đọc JSON có cấu trúc do trang công bố; không thực thi HTML/JS của nguồn.
function navJsonScript_(html, attribute) {
  const scripts = [], re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (attribute.test(m[1])) scripts.push(JSON.parse(m[2]));
  }
  if (scripts.length !== 1) throw new Error('Không tìm thấy dữ liệu NAV duy nhất.');
  return scripts[0];
}
function parseDragonNav_(html, symbol) {
  const doc = navJsonScript_(html, /\bdata-dc-nav-schema\s*=\s*["']true["']/i);
  const rows = Array.isArray(doc['@graph']) ? doc['@graph'].filter(function(x) {
    return x['@type'] === 'InvestmentFund' && x.tickerSymbol === symbol &&
      x.provider && x.provider['@id'] === 'https://dautu.dragoncapital.com.vn/#organization';
  }) : [];
  if (rows.length !== 1 || rows[0].priceCurrency !== 'VND') throw new Error('Không xác nhận được mã quỹ hoặc tiền tệ.');
  return {price:rows[0].price, date:rows[0].dateModified};
}
function parseCafeFundNav_(html, symbol) {
  const state = navJsonScript_(html, /\bid\s*=\s*["']ng-state["']/i);
  const prefix = 'https://apiweb.cafef.vn/cafefdata/api/v1/fund/';
  const endpoint = function(name) {
    const entries = Object.keys(state).map(function(k){return state[k];}).filter(function(x) {
      return x && x.u === prefix + name && x.s === 200 && x.b && x.b.success === true;
    });
    if (entries.length !== 1 || !entries[0].b.data) throw new Error('Dữ liệu NAV không đầy đủ.');
    return entries[0].b.data;
  };
  const info = endpoint('information'), nav = endpoint('nav-intro'), chart = endpoint('price-chart');
  if (String(info.symbol || '').toUpperCase() !== symbol || chart.unit !== 'VND' ||
      !info.price || info.price.price !== nav.price || chart.price !== nav.price) throw new Error('Không xác nhận được mã quỹ, tiền tệ hoặc giá NAV.');
  // nav-intro.date là ngày định giá; không dùng information.price.date (ngày tải trang).
  const d = String(nav.date || '').match(/^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/);
  if (!d) throw new Error('Không xác nhận được ngày định giá.');
  return {price:nav.price, date:d[1]};
}
function validateFundNavQuote_(quote, today) {
  if (!quote || typeof quote.price !== 'number' || !Number.isFinite(quote.price) || quote.price <= 0 ||
      typeof quote.date !== 'string' || !validDate_(quote.date) || quote.date > today ||
      daysBetween_(parseDate_(quote.date), parseDate_(today)) > 14) {
    throw new Error('NAV hoặc ngày định giá không hợp lệ / quá cũ.');
  }
  return quote;
}
function fetchFundNav_(symbol, today) {
  const s = fundNavSymbol_(symbol);
  if (!s) throw new Error('Mã quỹ chưa được hỗ trợ.');
  const source = FUND_NAV_SOURCES[s];
  let response;
  try {
    response = UrlFetchApp.fetch(source.url, {method:'get', muteHttpExceptions:true, followRedirects:false});
    if (response.getResponseCode() !== 200) throw new Error('HTTP');
    const html = response.getContentText();
    if (html.length > 2000000) throw new Error('size');
    const quote = s === 'DCDE' ? parseDragonNav_(html, s) : parseCafeFundNav_(html, source.ticker);
    return validateFundNavQuote_(quote, today);
  } catch (e) {
    // Không trả nội dung HTML, raw lỗi mạng hoặc dữ liệu không xác nhận.
    throw new Error('Không xác nhận được NAV mới từ ' + source.name + '.');
  }
}

function refreshFundNavs_(snapshot, symbols, today) {
  if (!symbols.length) return {updated:0, results:[]};
  const results = [], quotes = [];
  symbols.forEach(function(symbol) {
    const old = snapshot.filter(function(r){ return fundNavSymbol_(r.symbol) === symbol; });
    if (old.length > 1) {
      results.push({symbol:symbol,ok:false,error:'Có nhiều dòng giá cùng mã; kiểm tra GiaHienTai.'}); return;
    }
    try { quotes.push({symbol:symbol, before:old[0] || null, quote:fetchFundNav_(symbol,today)}); }
    catch(e) { results.push({symbol:symbol,ok:false,error:'Không xác nhận được NAV mới từ ' + FUND_NAV_SOURCES[symbol].name + '.'}); }
  });
  if (!quotes.length) return {updated:0, results:results};
  let updated = 0;
  withLock_(function() {
    const sh = ss_().getSheetByName(SCHEMA.price.sheet), last = sh.getLastRow();
    const rows = readRows_('price', sh, last), writes = [];
    let next = last + 1;
    quotes.forEach(function(x) {
      const current = rows.filter(function(r){return fundNavSymbol_(r.record.symbol) === x.symbol;});
      const hit = current[0], old = x.before, q = x.quote;
      // Không ghi đè chỉnh sửa hoặc xóa xảy ra khi đang lấy dữ liệu.
      if (current.length > 1 || (!!hit !== !!old) || (hit && SCHEMA.price.cols.some(function(c){return hit.record[c[0]] !== old[c[0]];}))) {
        results.push({symbol:x.symbol,ok:false,error:'Dữ liệu giá đã thay đổi trong lúc cập nhật; giữ nguyên dữ liệu mới.'}); return;
      }
      const alreadyNav = old && fundNavSource_(old.symbol, old.auto);
      if (alreadyNav && validDate_(old.updated) && q.date < old.updated) {
        results.push({symbol:x.symbol,ok:false,error:'Ngày NAV nguồn cũ hơn dữ liệu đã lưu.'}); return;
      }
      if (alreadyNav && q.date === old.updated && q.price === Number(old.price)) {
        results.push({symbol:x.symbol,ok:true,unchanged:true,date:q.date,price:q.price,source:FUND_NAV_SOURCES[x.symbol].name});return;
      }
      // Lưu ngày định giá gốc và giá có phần thập phân; chỉ đặt nguồn sau khi xác nhận thành công.
      const record = {symbol:old ? old.symbol : x.symbol, price:q.price, updated:q.date, auto:fundNavMarker_(x.symbol), fx:'', fxNow:''};
      writes.push({row:hit ? hit.row : next++,record:record});
      updated++;
      results.push({symbol:x.symbol,ok:true,price:q.price,date:q.date,source:FUND_NAV_SOURCES[x.symbol].name});
    });
    writeRows_('price',sh,writes);
  });
  return {updated:updated,results:results};
}
