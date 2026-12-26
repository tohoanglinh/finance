// Kiểm tra độc lập: không tạo bảng tính, không khởi tạo sheet, không sửa dữ liệu, không gọi AI.
function integrityCheck_() {
  return withLock_(function () {
    let ss = null;
    try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
    if (!ss) {
      const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
      if (id) ss = SpreadsheetApp.openById(id);
    }
    if (!ss) throw new Error('Không tìm thấy bảng tính dữ liệu hiện có.');
    return inspectIntegrity_(ss);
  }, true);
}

function inspectIntegrity_(ss) {
  const result = {checkedAt: new Date().toISOString(), sheets: 0, rows: 0, errors: 0, warnings: 0, complete: true, findings: []};
  const LIMIT = 10000, MAX_FINDINGS = 200;
  const report = function (sheet, row, level, code, message) {
    result[level === 'error' ? 'errors' : 'warnings']++;
    if (result.findings.length < MAX_FINDINGS) result.findings.push({sheet: sheet, row: row, level: level, code: code, message: message});
  };
  const clean = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  const duplicate = function (seen, key, sheet, row, code, label, level) {
    if (!key) return;
    if (seen.has(key)) report(sheet, row, level || 'error', code, label + ' (trùng dòng ' + seen.get(key) + ').');
    else seen.set(key, row);
  };
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Ho_Chi_Minh';
  const normalized = function (key, v) {
    return v instanceof Date ? Utilities.formatDate(v, tz, ['month','from','to'].indexOf(key) >= 0 ? 'yyyy-MM' : 'yyyy-MM-dd') : v;
  };
  const scan = function (name, cols, check) {
    const sh = ss.getSheetByName(name);
    if (!sh) { report(name, 0, 'error', 'MISSING_SHEET', 'Không tìm thấy trang tính.'); return; }
    result.sheets++;
    const last = sh.getLastRow(), width = Math.min(sh.getMaxColumns(), cols.length);
    if (last === 0 || width === 0) { report(name, 1, 'error', 'MISSING_HEADER', 'Thiếu hàng tiêu đề.'); return; }
    const n = Math.min(last, LIMIT + 1);
    if (n < last) { result.complete = false; report(name, 0, 'warning', 'SCAN_LIMIT', 'Chỉ kiểm tra 10.000 dòng đầu của trang tính.'); }
    const range = sh.getRange(1, 1, n, width), values = range.getValues(), formulas = range.getFormulas();
    cols.forEach(function (col, i) {
      if (i >= width || String(values[0][i]) !== col[1]) report(name, 1, 'error', 'HEADER_MISMATCH', 'Kiểm tra tiêu đề cột ' + (i + 1) + '.');
    });
    values.forEach(function (v, i) {
      const f = formulas[i] || [];
      if (f.some(function (x) { return !!x; })) report(name, i + 1, 'warning', 'FORMULA', 'Có công thức trong vùng dữ liệu; kiểm tra nếu không chủ ý.');
      if (i === 0 || (!v.some(function (x) { return x !== ''; }) && !f.some(function (x) { return !!x; }))) return;
      result.rows++;
      const rec = {};
      cols.forEach(function (col, j) { rec[col[0]] = normalized(col[0], j < width ? v[j] : ''); });
      check(rec, i + 1);
    });
    return n === last;
  };
  Object.keys(SCHEMA).forEach(function (ent) {
    const sc = SCHEMA[ent], name = sc.sheet, seen = new Map(), unique = new Map(), trades = new Map(), invalidTrades = new Set();
    const fullyScanned = scan(name, sc.cols, function (r, row) {
      const key = clean(r[sc.key || 'id']);
      if (!key) report(name, row, 'error', 'MISSING_KEY', 'Thiếu mã định danh.');
      else duplicate(seen, key, name, row, 'DUPLICATE_KEY', 'Mã định danh trùng');
      let valid = true;
      try { validate_(ent, r); } catch (e) {
        valid = false;
        report(name, row, 'error', 'INVALID_RECORD', 'Dữ liệu không đáp ứng quy tắc kiểm tra của ứng dụng.');
      }
      if (ent === 'salary' && validMonth_(r.month)) duplicate(unique, r.month, name, row, 'DUPLICATE_MONTH', 'Tháng lương trùng');
      if (ent === 'spend' && validMonth_(r.month) && clean(r.name)) duplicate(unique, JSON.stringify([r.month, clean(r.name)]), name, row, 'DUPLICATE_SPENDING', 'Khoản chi trong cùng tháng trùng');
      if (ent === 'period' && validMonth_(r.from) && r.key) duplicate(unique, JSON.stringify([r.from, r.key]), name, row, 'AMBIGUOUS_PERIOD', 'Cùng tham số và tháng bắt đầu', 'warning');
      if (ent === 'expense' && r.status !== 'paused' && clean(r.name)) duplicate(unique, JSON.stringify([clean(r.name), r.from || '']), name, row, 'AMBIGUOUS_BUDGET', 'Cùng khoản chi và tháng bắt đầu', 'warning');
      if (ent === 'tx') {
        const sym = txSym_(r);
        if (!valid) invalidTrades.add(sym);
        else {
          if (!trades.has(sym)) trades.set(sym, []);
          trades.get(sym).push({r: r, row: row});
        }
      }
    });
    // Không suy đoán số lượng nếu một mã có giao dịch không hợp lệ.
    trades.forEach(function (rows, sym) {
      if (!fullyScanned || invalidTrades.has(sym)) return;
      let held = 0;
      rows.sort(function (a, b) { return String(a.r.date).localeCompare(String(b.r.date)) || a.row - b.row; });
      for (let i = 0; i < rows.length; i++) {
        const t = rows[i];
        if (t.r.side === 'SELL') {
          if (Number(t.r.qty) > held + 1e-9) { report(name, t.row, 'error', 'OVERSELL', 'Giao dịch bán vượt số lượng đang nắm theo lịch sử nhập.'); break; }
          held -= Number(t.r.qty);
        } else held += Number(t.r.qty);
      }
    });
  });
  const known = new Set(DEFAULT_CONFIG.map(function (d) { return d[0]; })), keys = new Map();
  const cfg = Object.fromEntries(DEFAULT_CONFIG.map(function (d) { return [d[0], d[1]]; }));
  scan(CONFIG_SHEET, [['key','Khóa'],['value','Giá trị'],['desc','Mô tả']], function (r, row) {
    const k = String(r.key);
    if (!known.has(k)) { report(CONFIG_SHEET, row, 'warning', 'UNKNOWN_CONFIG', 'Khóa cấu hình không được ứng dụng nhận diện.'); return; }
    duplicate(keys, k, CONFIG_SHEET, row, 'DUPLICATE_CONFIG', 'Khóa cấu hình trùng');
    try {
      checkConfigValue_(k, r.value);
      if (!blank_(r.value)) cfg[k] = String(r.value).trim();
    } catch (e) { report(CONFIG_SHEET, row, 'error', 'INVALID_CONFIG', 'Giá trị cấu hình không hợp lệ.'); }
  });
  if (result.complete) known.forEach(function (k) {
    if (!keys.has(k)) report(CONFIG_SHEET, 0, 'warning', 'MISSING_CONFIG', 'Thiếu tham số ' + k + ' (ứng dụng dùng mặc định nếu có).');
  });
  const regions = new Set(String(cfg.regionMin).split(',').map(function (x) { return x.split(':')[0].trim(); }));
  if (!regions.has(String(cfg.region).trim())) report(CONFIG_SHEET, keys.get('region') || 0, 'error', 'INVALID_REGION', 'Vùng lương tối thiểu không có trong danh sách vùng.');
  result.omitted = result.errors + result.warnings - result.findings.length;
  return result;
}
