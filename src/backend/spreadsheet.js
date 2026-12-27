// ===================== SHEETS =====================
var SS_CACHE_ = null;   // mỗi lần chạy chỉ mở bảng tính một lần
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (ss) return (SS_CACHE_ = ss);
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SS_ID');
  if (id) return (SS_CACHE_ = SpreadsheetApp.openById(id));
  ss = SpreadsheetApp.create('Tài chính cá nhân - dữ liệu');
  props.setProperty('SS_ID', ss.getId());
  return (SS_CACHE_ = ss);
}

/**
 * Kiểm tra/khởi tạo các sheet tốn nhiều lệnh gọi Google Sheets, nên chỉ làm khi mở trang hoặc khi cấu trúc dữ liệu đổi.
 * Cờ nhớ trong 10 phút; chữ ký lấy từ cấu trúc nên bản mã mới (thêm cột/sheet) tự chạy lại.
 */
function schemaSig_() {
  const s = JSON.stringify(SCHEMA) + JSON.stringify(DEFAULT_CONFIG);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return 'SETUP_' + h;
}
function ensureSetup_(force) {
  const key = schemaSig_();
  let cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  const ready = function () { try { return cache && cache.get(key); } catch (e) { return false; } };
  if (!force && ready()) return;
  withLock_(function () {
    // Một yêu cầu khác có thể đã khởi tạo trong lúc chờ khóa.
    if (!force && ready()) return;
    setup_();
    SpreadsheetApp.flush();
    try { if (cache) cache.put(key, '1', 600); } catch (e) {}
  });
}

function setup_() {
  const ss = ss_();
  Object.keys(SCHEMA).forEach(function (ent) {
    const sc = SCHEMA[ent];
    let sh = ss.getSheetByName(sc.sheet);
    if (!sh) {
      sh = ss.insertSheet(sc.sheet);
      sh.getRange(1, 1, 1, sc.cols.length).setValues([sc.cols.map(function (c) { return c[1]; })])
        .setFontWeight('bold').setBackground('#e8f0fe');
      sh.setFrozenRows(1);
      (sc.text || []).forEach(function (k) {
        const idx = sc.cols.findIndex(function (c) { return c[0] === k; }) + 1;
        sh.getRange(2, idx, sh.getMaxRows() - 1, 1).setNumberFormat('@');
      });
      if (ent === 'period') {
        const seed = DEFAULT_PERIODS.map(function (p) { return [Utilities.getUuid().slice(0, 8), p[0], p[1], p[2], p[3]]; });
        sh.getRange(2, 1, seed.length, 5).setValues(seed);
      }
    } else if (sh.getLastColumn() < sc.cols.length) {
      // Sheet tạo từ phiên bản cũ: bổ sung tiêu đề cho các cột mới
      const from = sh.getLastColumn() + 1;
      sh.getRange(1, from, 1, sc.cols.length - from + 1)
        .setValues([sc.cols.slice(from - 1).map(function (c) { return c[1]; })])
        .setFontWeight('bold').setBackground('#e8f0fe');
      (sc.text || []).forEach(function (k) {
        const idx = sc.cols.findIndex(function (c) { return c[0] === k; }) + 1;
        if (idx >= from) sh.getRange(2, idx, sh.getMaxRows() - 1, 1).setNumberFormat('@');
      });
    }
  });
  let cs = ss.getSheetByName(CONFIG_SHEET);
  if (!cs) {
    cs = ss.insertSheet(CONFIG_SHEET);
    cs.getRange(1, 1, 1, 3).setValues([['Khóa', 'Giá trị', 'Mô tả']]).setFontWeight('bold').setBackground('#e8f0fe');
    cs.getRange(2, 2, DEFAULT_CONFIG.length + 50, 1).setNumberFormat('@');
    cs.getRange(2, 1, DEFAULT_CONFIG.length, 3).setValues(DEFAULT_CONFIG);
    cs.setFrozenRows(1);
    cs.setColumnWidth(2, 320); cs.setColumnWidth(3, 480);
  }
  // Bổ sung các tham số mới (nếu sheet CauHinh được tạo từ phiên bản cũ)
  const cLast = cs.getLastRow();
  const have = cLast >= 2 ? cs.getRange(2, 1, cLast - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const missing = DEFAULT_CONFIG.filter(function (d) { return have.indexOf(d[0]) < 0; });
  if (missing.length) {
    const r0 = cs.getLastRow() + 1;
    cs.getRange(r0, 2, missing.length, 1).setNumberFormat('@');
    cs.getRange(r0, 1, missing.length, 3).setValues(missing);
  }
  const def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
}

var TZ_CACHE_ = null;
function tz_() { return TZ_CACHE_ || (TZ_CACHE_ = ss_().getSpreadsheetTimeZone() || 'Asia/Ho_Chi_Minh'); }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }

function norm_(key, v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, tz_(), (key === 'month' || key === 'from' || key === 'to') ? 'yyyy-MM' : 'yyyy-MM-dd');
  }
  return v;
}

// Giữ số hàng thật để cập nhật theo lô mà không đụng các hàng trống/cột ngoài schema.
function readRows_(ent, sh, last) {
  const sc = SCHEMA[ent];
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, sc.cols.length).getValues();
  const out = [];
  vals.forEach(function (r, idx) {
    if (!r.some(function (c) { return c !== ''; })) return;
    const o = {};
    sc.cols.forEach(function (c, i) { o[c[0]] = c[0] === 'id' ? String(r[i]) : norm_(c[0], r[i]); });
    out.push({ row: idx + 2, record: o });
  });
  return out;
}
function readAll_(ent) {
  const sh = ss_().getSheetByName(SCHEMA[ent].sheet);
  return readRows_(ent, sh, sh.getLastRow()).map(function (r) { return r.record; });
}

// Kế hoạch đã kiểm tra hợp lệ, chỉ ghi những hàng mục tiêu; gộp các hàng liền nhau.
function writeRows_(ent, sh, writes) {
  if (!writes.length) return;
  const sc = SCHEMA[ent], numeric = NUMERIC[ent] || [];
  const ordered = writes.slice().sort(function (a, b) { return a.row - b.row; });
  ordered.forEach(function (w) { rejectRecordFormula_(ent, w.record); });
  const max = ordered[ordered.length - 1].row, capacity = sh.getMaxRows();
  if (max > capacity) sh.insertRowsAfter(capacity, max - capacity);
  const groups = [];
  ordered.forEach(function (w) {
    let g = groups[groups.length - 1];
    if (!g || g.row + g.values.length !== w.row) { g = {row: w.row, values: []}; groups.push(g); }
    g.values.push(sc.cols.map(function (c) {
      const v = w.record[c[0]];
      if (v === undefined || v === null) return '';
      return numeric.indexOf(c[0]) >= 0 && v !== '' && !isNaN(Number(v)) ? Number(v) : v;
    }));
  });
  groups.forEach(function (g) {
    (sc.text || []).concat(numeric).forEach(function (k) {
      const ci = sc.cols.findIndex(function (c) { return c[0] === k; }) + 1;
      sh.getRange(g.row, ci, g.values.length, 1).setNumberFormat(numeric.indexOf(k) >= 0 ? '0.########' : '@');
    });
    sh.getRange(g.row, 1, g.values.length, sc.cols.length).setValues(g.values);
  });
}
function maxId_(ent, rows) {
  const re = new RegExp('^' + ID_PREFIX[ent] + '-(\\d+)$', 'i');
  return rows.reduce(function (max, r) {
    const m = re.exec(String(r.record.id));
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
}

function withLock_(fn, readOnly) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Hệ thống đang bận, hãy thử lại sau vài giây');
  try { return fn(); }
  finally {
    try { if (!readOnly) SpreadsheetApp.flush(); }
    finally {
      // Bỏ cache AI ngay trong khóa ghi, kể cả khi ghi một phần rồi lỗi.
      try { if (!readOnly) CacheService.getScriptCache().remove(AI_SUM_KEY); } catch (e) {}
      lock.releaseLock();
    }
  }
}

function findRow_(sh, sc, keyName, keyVal) {
  const kIdx = sc.cols.findIndex(function (c) { return c[0] === keyName; });
  const last = sh.getLastRow();
  if (last < 2) return -1;
  const keys = sh.getRange(2, kIdx + 1, last - 1, 1).getValues();
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]).toUpperCase() === String(keyVal).toUpperCase()) return i + 2;
  }
  return -1;
}

function save_(ent, rec) {
  const sc = SCHEMA[ent];
  if (!Object.prototype.hasOwnProperty.call(SCHEMA, ent)) throw new Error('Thực thể không hợp lệ');
  rejectRecordFormula_(ent, rec);
  return withLock_(function () {
    const sh = ss_().getSheetByName(sc.sheet);
    const keyName = sc.key || 'id';
    if (ent === 'price') {
      rec.symbol = String(rec.symbol || '').toUpperCase().trim();
      rec.auto = String(rec.auto || '').trim();
      if (isFundNavMarker_(rec.auto)) throw new Error('Dùng chức năng Lấy giá tự động để cập nhật NAV đã xác nhận; hoặc để trống nguồn để nhập tay.');
      rec.fx = String(rec.fx || '').trim().toUpperCase();
      rec.updated = (rec.price === '' || rec.price === null || rec.price === undefined) ? '' : today_();
    }
    if (ent === 'tx') {
      rec.symbol = String(rec.symbol || '').toUpperCase().trim();
      rec.currency = String(rec.currency || 'VND').toUpperCase().trim();
      if (rec.currency === 'VND') { rec.currency = ''; rec.fxRate = ''; }
    }
    // Thực chi: mỗi khoản mỗi tháng chỉ có 1 dòng, nhập lại thì ghi đè
    if (ent === 'spend') {
      rec.name = String(rec.name || '').trim();
      const low = function (x) { return String(x).trim().toLowerCase(); };
      const ex = readAll_('spend').filter(function (r) { return r.month === rec.month && low(r.name) === low(rec.name); })[0];
      if (ex) rec.id = ex.id;
    }
    // Lương: mỗi tháng chỉ có 1 dòng. Nhập lại cùng tháng thì ghi đè dòng cũ.
    if (ent === 'salary') {
      const all = readAll_('salary');
      if (!rec.id) {
        const ex = all.filter(function (r) { return r.month === rec.month; })[0];
        if (ex) rec.id = ex.id;
      } else {
        // Đang sửa một dòng: không cho đổi sang tháng đã có dòng khác (tránh hai dòng cùng tháng, Tổng quan sẽ đếm đôi)
        const same = function (a, b) { return String(a).toUpperCase() === String(b).toUpperCase(); };
        const cur = all.filter(function (r) { return same(r.id, rec.id); })[0];
        if (!cur || cur.month !== rec.month) {
          const dup = all.filter(function (r) { return r.month === rec.month && !same(r.id, rec.id); })[0];
          if (dup) throw new Error('Tháng ' + rec.month + ' đã có dữ liệu lương (' + dup.id + '). Hãy sửa dòng của tháng đó, hoặc xóa nó trước rồi đổi tháng.');
        }
      }
    }
    if (!rec[keyName]) {
      if (keyName === 'id') rec.id = nextId_(ent, sh);
      else throw new Error('Thiếu ' + keyName);
    }
    validate_(ent, rec);
    if (ent === 'tx') {
      const before = readAll_('tx');
      const same = function (a, b) { return String(a).toUpperCase() === String(b).toUpperCase(); };
      const old = before.filter(function (r) { return same(r.id, rec.id); })[0];
      const after = old ? before.map(function (r) { return same(r.id, rec.id) ? rec : r; }) : before.concat([rec]);
      const syms = [rec.symbol];
      if (old && txSym_(old) !== rec.symbol) syms.push(txSym_(old));   // đổi mã: kiểm tra cả mã cũ
      checkTxOversell_(before, after, syms, '');
    }
    const numCols = NUMERIC[ent] || [];
    const row = sc.cols.map(function (c) {
      const v = rec[c[0]];
      if (v === undefined || v === null) return '';
      if (numCols.indexOf(c[0]) >= 0 && v !== '' && !isNaN(Number(v))) return Number(v);
      return v;
    });
    const idx = findRow_(sh, sc, keyName, rec[keyName]);
    const target = idx > 0 ? idx : sh.getLastRow() + 1;
    // Đặt định dạng TRƯỚC khi ghi để Sheets không tự biến "4.7" thành ngày
    (sc.text || []).forEach(function (k) {
      const ci = sc.cols.findIndex(function (c) { return c[0] === k; }) + 1;
      sh.getRange(target, ci).setNumberFormat('@');
    });
    numCols.forEach(function (k) {
      const ci = sc.cols.findIndex(function (c) { return c[0] === k; }) + 1;
      sh.getRange(target, ci).setNumberFormat('0.########');
    });
    sh.getRange(target, 1, 1, row.length).setValues([row]);
    return rec;
  });
}

function idFmt_(pre, n) { return pre + '-' + (n < 10 ? '00' + n : (n < 100 ? '0' + n : String(n))); }

/** ID kế tiếp = số lớn nhất đang có theo dạng TIỀN_TỐ-số, cộng 1 (ID cũ kiểu ngẫu nhiên được bỏ qua) */
function nextId_(ent, sh) {
  const pre = ID_PREFIX[ent];
  const re = new RegExp('^' + pre + '-(\\d+)$', 'i');
  const last = sh.getLastRow();
  let max = 0;
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      const m = re.exec(String(r[0]));
      if (m) max = Math.max(max, Number(m[1]));
    });
  }
  return idFmt_(pre, max + 1);
}

/**
 * Đổi các ID cũ (ngẫu nhiên) sang dạng dễ đọc, giữ nguyên ID đã đúng dạng.
 * Không còn menu trong Google Sheet: nếu cần, mở Apps Script, chọn hàm migrateIds rồi bấm Chạy (ứng dụng vẫn hoạt động bình thường với ID cũ).
 */
function migrateIds() {
  return withLock_(function () {
    const result = {};
    Object.keys(ID_PREFIX).forEach(function (ent) {
      const pre = ID_PREFIX[ent];
      const re = new RegExp('^' + pre + '-(\\d+)$');
      const sh = ss_().getSheetByName(SCHEMA[ent].sheet);
      const last = sh.getLastRow();
      result[ent] = 0;
      if (last < 2) return;
      const rng = sh.getRange(2, 1, last - 1, 1);
      const ids = rng.getValues().map(function (r) { return String(r[0]); });
      let max = 0;
      ids.forEach(function (id) { const m = re.exec(id); if (m) max = Math.max(max, Number(m[1])); });
      const out = ids.map(function (id) {
        if (id === '' || re.test(id)) return [id];
        max++; result[ent]++;
        return [idFmt_(pre, max)];
      });
      rng.setNumberFormat('@');
      rng.setValues(out);
    });
    return result;
  });
}

