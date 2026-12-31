/**
 * QUẢN LÝ TÀI CHÍNH CÁ NHÂN - Google Apps Script
 * - Tiết kiệm: không kỳ hạn / có kỳ hạn lãi cuối kỳ / có kỳ hạn lãi hàng tháng
 * - Đầu tư: cổ phiếu, chứng chỉ quỹ, ETF, khác (giá vốn bình quân gia quyền)
 * - Lương: gross -> net, bảo hiểm, thuế TNCN lũy tiến từng phần (5 bậc)
 * Dữ liệu lưu trong Google Sheets (tự tạo khi chạy lần đầu).
 */

// ===================== CẤU TRÚC DỮ LIỆU =====================
const SCHEMA = {
  savings: {
    sheet: 'TietKiem',
    cols: [['id', 'ID'], ['name', 'Ngân hàng / Tên sổ'], ['type', 'Loại'], ['principal', 'Số tiền gốc'],
           ['rate', 'Lãi suất %/năm'], ['startDate', 'Ngày gửi'], ['termMonths', 'Kỳ hạn (tháng)'],
           ['status', 'Trạng thái'], ['note', 'Ghi chú'], ['schedule', 'Lịch trả lãi thực tế']],
    text: ['id', 'startDate', 'schedule']
  },
  tx: {
    sheet: 'GiaoDichDauTu',
    cols: [['id', 'ID'], ['date', 'Ngày'], ['symbol', 'Mã'], ['assetType', 'Loại tài sản'], ['side', 'Mua/Bán'],
           ['qty', 'Số lượng'], ['price', 'Giá'], ['fee', 'Phí'], ['note', 'Ghi chú'],
           ['currency', 'Tiền tệ (trống = VND)'], ['fxRate', 'Tỷ giá sang VND']],
    text: ['id', 'date', 'currency']
  },
  price: {
    sheet: 'GiaHienTai',
    cols: [['symbol', 'Mã'], ['price', 'Giá hiện tại'], ['updated', 'Cập nhật'],
           ['auto', 'Mã Google Finance (trống = nhập tay)'], ['fx', 'Tiền tệ gốc (trống = VND)'],
           ['fxNow', 'Tỷ giá hiện tại sang VND (tự động)']],
    key: 'symbol',
    text: ['updated', 'auto', 'fx']
  },
  salary: {
    sheet: 'Luong',
    cols: [['id', 'ID'], ['month', 'Tháng'], ['base', 'Lương HĐ (+PC tính BH)'], ['allowance', 'Phụ cấp chịu thuế'],
           ['bonus', 'Thưởng'], ['exempt', 'Thu nhập miễn thuế'], ['dependents', 'Số người phụ thuộc'],
           ['otherDeduction', 'Giảm trừ khác'], ['insBase', 'Lương đóng BH (trống = lương HĐ)'], ['note', 'Ghi chú']],
    text: ['id', 'month']
  },
  // Chi tiêu ước tính hàng tháng (đối chiếu với số dư tiết kiệm không kỳ hạn)
  expense: {
    sheet: 'ChiTieu',
    cols: [['id', 'ID'], ['name', 'Khoản chi'], ['amount', 'Ngân sách / tháng'], ['status', 'Trạng thái (active/paused)'], ['note', 'Ghi chú'],
           ['from', 'Áp dụng từ tháng (trống = từ đầu)'], ['to', 'Đến hết tháng (trống = không giới hạn)']],
    text: ['id', 'from', 'to']
  },
  // Chi tiêu thực tế: mỗi khoản mỗi tháng một dòng
  spend: {
    sheet: 'ThucChi',
    cols: [['id', 'ID'], ['month', 'Tháng'], ['name', 'Khoản chi'], ['amount', 'Thực chi'], ['note', 'Ghi chú']],
    text: ['id', 'month', 'name']
  },
  // Giai đoạn áp dụng: từ tháng "from" đến hết tháng "to" (trống = không giới hạn), tham số "key" (trong CauHinh) đổi sang "value"
  // Cột "to" đặt cuối cùng để sheet GiaiDoan tạo từ phiên bản cũ tự được bổ sung cột mới
  period: {
    sheet: 'GiaiDoan',
    cols: [['id', 'ID'], ['from', 'Áp dụng từ tháng'], ['key', 'Tham số'], ['value', 'Giá trị mới'], ['note', 'Ghi chú'],
           ['to', 'Đến hết tháng (trống = không giới hạn)']],
    text: ['id', 'from', 'key', 'value', 'to']
  }
};

// Các cột số: luôn ghi vào Sheet dưới dạng số (không để Sheets tự đoán theo locale)
const NUMERIC = {
  savings: ['principal', 'rate', 'termMonths'],
  tx: ['qty', 'price', 'fee', 'fxRate'],
  price: ['price', 'fxNow'],
  expense: ['amount'],
  spend: ['amount'],
  salary: ['base', 'allowance', 'bonus', 'exempt', 'dependents', 'otherDeduction', 'insBase']
};

// Giai đoạn mẫu tạo sẵn lần đầu: [từ tháng, tham số, giá trị, ghi chú]
const DEFAULT_PERIODS = [
  ['2026-07', 'capSocial', '50600000', 'Trần BHXH/BHYT từ 07/2026 (20 x mức tham chiếu 2,53 triệu)']
];
// Các tham số dạng chữ (không phải số)
const TEXT_KEYS = ['taxBrackets', 'regionMin', 'sellTaxTypes', 'excludeSymbols'];

// Tiền tố ID dễ đọc theo từng loại bản ghi: TK-001, DT-001, LG-001, AD-001
const ID_PREFIX = { savings: 'TK', tx: 'DT', salary: 'LG', period: 'AD', expense: 'CT', spend: 'TC' };

const CONFIG_SHEET = 'CauHinh';
// [key, value, mô tả]
const DEFAULT_CONFIG = [
  ['personalDeduction', '15500000', 'Giảm trừ gia cảnh bản thân (đ/tháng) - từ kỳ tính thuế 2026'],
  ['dependentDeduction', '6200000', 'Giảm trừ mỗi người phụ thuộc (đ/tháng) - từ kỳ tính thuế 2026'],
  ['defaultDependents', '0', 'Số người phụ thuộc mặc định khi nhập lương'],
  ['bhxhRate', '8', 'BHXH người lao động (%)'],
  ['bhytRate', '1.5', 'BHYT người lao động (%)'],
  ['bhtnRate', '1', 'BHTN người lao động (%)'],
  ['capSocial', '46800000', 'Trần lương đóng BHXH/BHYT gốc (20 x mức tham chiếu 2,34 triệu). Từ 07/2026 đã đổi bằng mục Giai đoạn áp dụng'],
  ['region', '1', 'Vùng lương tối thiểu (1-4) để tính trần BHTN'],
  ['regionMin', '1:5310000,2:4730000,3:4140000,4:3700000', 'Lương tối thiểu vùng 2026 (vùng:số tiền)'],
  ['unempCapMultiplier', '20', 'Trần BHTN = số lần lương tối thiểu vùng'],
  ['taxBrackets', '10000000:5,30000000:10,60000000:20,100000000:30,inf:35',
    'Biểu thuế lũy tiến THÁNG: giới hạn trên:thuế suất %. Phân tách bằng dấu phẩy'],
  ['sellTaxRate', '0.1', 'Thuế bán chứng khoán (% trên giá trị bán)'],
  ['sellTaxTypes', 'STOCK,ETF,FUND', 'Các loại tài sản chịu thuế bán (STOCK, ETF, FUND, OTHER)'],
  ['excludeSymbols', 'NXPI', 'Các mã KHÔNG tính vào giá trị danh mục / tổng tài sản (VD cổ phiếu RSU), cách nhau bằng dấu phẩy. Vẫn hiện trong bảng danh mục, chỉ không cộng vào các tổng'],
  ['savingsTaxRate', '5', 'Thuế khấu trừ (%) trên lãi tiết kiệm có kỳ hạn, dùng cho thẻ "Lãi tiết kiệm sắp nhận" ở Tổng quan']
];

// ===================== ĐIỂM VÀO WEB APP =====================
function doGet() {
  ensureSetup_(false);
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Tài chính cá nhân')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function api(action, p) {
  // Kiểm tra chỉ đọc chạy riêng, không gọi ensureSetup_ hay tự phục hồi schema.
  if (action === 'integrityCheck') {
    try { return { ok: true, data: integrityCheck_() }; }
    catch (e) { return { ok: false, error: 'Không thể kiểm tra dữ liệu. Kiểm tra quyền truy cập bảng tính hoặc thử lại sau.' }; }
  }
  const run = function () {
    switch (action) {
      case 'bootstrap': return { ok: true, data: bootstrap_() };
      case 'updateSpend': return { ok: true, data: updateSpend_(p) };
      case 'updateDemandBalance': return { ok: true, data: updateDemandBalance_(p) };
      case 'save': return { ok: true, data: save_(p.entity, p.record) };
      case 'saveSalaryRange': return { ok: true, data: saveSalaryRange_(p.record, p.endMonth) };
      case 'savePeriodBatch': return { ok: true, data: savePeriodBatch_(p) };
      case 'remove': return { ok: true, data: remove_(p.entity, p.key) };
      case 'refreshPrices': return { ok: true, data: refreshPrices_(p && p.symbol, p && p.background, p && p.navSymbols) };
      case 'saveConfig': return { ok: true, data: saveConfig_(p) };
      case 'aiAnalyze': return { ok: true, data: aiAnalyze_() };
      case 'aiChat': return { ok: true, data: aiChat_(p) };
      case 'aiSimulate': return { ok: true, data: aiSimulate_(p) };
      case 'calcSalary': return { ok: true, data: calcSalary_(p, cfgForMonth_(p.month)) };
      case 'grossFromNet': return { ok: true, data: grossFromNet_(p, cfgForMonth_(p.month)) };
      default: return { ok: false, error: 'Hành động không hợp lệ: ' + action };
    }
  };
  const MUTATING = { save: 1, updateSpend: 1, updateDemandBalance: 1, saveSalaryRange: 1, savePeriodBatch: 1, remove: 1, saveConfig: 1, refreshPrices: 1 };
  const dispatch = function () {
    try { return run(); }
    finally {
      // Dữ liệu có thể đã đổi (kể cả khi lỗi giữa chừng): bỏ tóm tắt AI đã nhớ
      if (MUTATING[action]) { try { CacheService.getScriptCache().remove(AI_SUM_KEY); } catch (e) { /* bỏ qua */ } }
    }
  };
  try {
    ensureSetup_(false);
    try {
      return dispatch();
    } catch (e) {
      // Có thể một sheet vừa bị xóa/đổi tên khi cờ khởi tạo còn hiệu lực: khởi tạo lại rồi thử lại đúng một lần
      if (/null|undefined/i.test(String(e && e.message)) && /Cannot read|reading|of null|of undefined/i.test(String(e && e.message))) {
        ensureSetup_(true);
        if (action === 'bootstrap' || action === 'calcSalary' || action === 'grossFromNet') return dispatch();
        // Không tự gửi lại thao tác ghi/gọi AI: yêu cầu trước có thể đã thực hiện một phần.
        throw new Error('Dữ liệu vừa được kiểm tra lại. Hãy tải lại trang, kiểm tra kết quả rồi thử lại nếu cần.');
      }
      throw e;
    }
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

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
  if (ent === 'spend') throw new Error('Hãy tải lại trang trước khi thay đổi chi thực tế.');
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
// Validate actual calendar dates and finite numeric input, not just their shape.
function validMonth_(v) {
  return /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(String(v || ''));
}
function validDate_(v) {
  const s = String(v || '');
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)) return false;
  return fmtDate_(parseDate_(s)) === s;
}
function blank_(v) { return v === undefined || v === null || (typeof v === 'string' && v.trim() === ''); }
function finiteNumber_(v) {
  return (typeof v === 'number' || typeof v === 'string') && !blank_(v) && Number.isFinite(Number(v));
}
function validate_(ent, r) {
  if (!r || typeof r !== 'object') throw new Error('Thiếu dữ liệu');
  const num = finiteNumber_;
  if (ent === 'expense') {
    if (!String(r.name || '').trim()) throw new Error('Nhập tên khoản chi.');
    if (!num(r.amount) || Number(r.amount) <= 0) throw new Error('Ngân sách hằng tháng phải lớn hơn 0.');
    if (r.status !== 'active' && r.status !== 'paused') throw new Error('Trạng thái không hợp lệ');
    if (String(r.from || '').trim() && !validMonth_(r.from)) throw new Error('"Áp dụng từ tháng" phải có dạng yyyy-MM');
    if (String(r.to || '').trim() && !validMonth_(r.to)) throw new Error('"Đến hết tháng" phải có dạng yyyy-MM');
    if (String(r.from || '').trim() && String(r.to || '').trim() && String(r.to) < String(r.from)) throw new Error('"Đến hết tháng" phải sau hoặc bằng "Áp dụng từ tháng"');
    return;
  }
  if (ent === 'spend') {
    if (!validMonth_(r.month)) throw new Error('Tháng phải có dạng yyyy-MM');
    if (!String(r.name || '').trim()) throw new Error('Thiếu tên khoản chi');
    if (!num(r.amount) || Number(r.amount) < 0) throw new Error('Số tiền chi thực tế phải là số không âm.');
    return;
  }
  if (ent === 'savings') {
    if (!String(r.name || '').trim()) throw new Error('Nhập tên ngân hàng, tài khoản hoặc sổ tiết kiệm.');
    if (['DEMAND', 'TERM_END', 'TERM_MONTHLY'].indexOf(r.type) < 0) throw new Error('Loại tiền gửi không hợp lệ.');
    if (['active', 'closed'].indexOf(r.status) < 0) throw new Error('Trạng thái tiết kiệm không hợp lệ');
    const demand = r.type === 'DEMAND';   // không kỳ hạn: "gốc" là số dư (được bằng 0), lãi suất tùy chọn
    if (!num(r.principal) || (demand ? Number(r.principal) < 0 : Number(r.principal) <= 0)) throw new Error(demand ? 'Số dư không hợp lệ' : 'Số tiền gốc không hợp lệ');
    if (!(demand && blank_(r.rate)) && (!num(r.rate) || Number(r.rate) < 0)) throw new Error('Lãi suất không hợp lệ');
    if (!validDate_(r.startDate)) throw new Error('Ngày gửi không hợp lệ');
    if (r.type !== 'DEMAND' && (!num(r.termMonths) || !Number.isInteger(Number(r.termMonths)) || Number(r.termMonths) < 1 || Number(r.termMonths) > 1200)) throw new Error('Kỳ hạn (tháng) không hợp lệ');
    if (r.type === 'TERM_MONTHLY' && String(r.schedule || '').trim()) parseSchedule_(r.schedule, r.startDate); // báo lỗi nếu dòng nào sai
  } else if (ent === 'tx') {
    if (!r.symbol) throw new Error('Nhập mã tài sản.');
    if (!validDate_(r.date)) throw new Error('Ngày không hợp lệ');
    if (!num(r.qty) || Number(r.qty) <= 0) throw new Error('Số lượng không hợp lệ');
    if (!num(r.price) || Number(r.price) < 0) throw new Error('Giá không hợp lệ');
    if (['BUY', 'SELL'].indexOf(r.side) < 0) throw new Error('Loại giao dịch không hợp lệ');
    if (['STOCK', 'FUND', 'ETF', 'OTHER'].indexOf(r.assetType) < 0) throw new Error('Loại tài sản không hợp lệ');
    if (!blank_(r.fee) && (!num(r.fee) || Number(r.fee) < 0)) throw new Error('Phí giao dịch không hợp lệ');
    if (String(r.currency || '').trim() && String(r.currency).toUpperCase() !== 'VND') {
      if (!/^[A-Za-z]{3}$/.test(String(r.currency).trim())) throw new Error('Mã đồng tiền phải gồm 3 chữ cái (ví dụ: USD).');
      if (!num(r.fxRate) || Number(r.fxRate) <= 0) throw new Error('Nhập tỷ giá sang VND (ví dụ: 1 USD = 26.000 ₫).');
    }
  } else if (ent === 'salary') {
    if (!validMonth_(r.month)) throw new Error('Tháng không hợp lệ (yyyy-MM)');
    if (!num(r.base) || Number(r.base) < 0) throw new Error('Lương theo hợp đồng và phụ cấp đóng bảo hiểm không hợp lệ.');
    ['allowance', 'bonus', 'exempt', 'otherDeduction', 'insBase', 'dependents'].forEach(function (key) {
      if (!blank_(r[key]) && (!num(r[key]) || Number(r[key]) < 0 || (key === 'dependents' && !Number.isInteger(Number(r[key]))))) {
        throw new Error('Giá trị không hợp lệ: ' + key);
      }
    });
  } else if (ent === 'period') {
    if (!validMonth_(r.from)) throw new Error('Tháng áp dụng không hợp lệ (yyyy-MM)');
    if (String(r.to || '').trim() !== '') {
      if (!validMonth_(r.to)) throw new Error('Tháng kết thúc không hợp lệ (yyyy-MM), hoặc để trống nếu không giới hạn');
      if (String(r.to) < String(r.from)) throw new Error('Tháng kết thúc phải sau hoặc bằng tháng bắt đầu');
    }
    const keys = DEFAULT_CONFIG.map(function (d) { return d[0]; });
    if (keys.indexOf(r.key) < 0) throw new Error('Tham số không hợp lệ');
    if (r.value === '' || r.value === undefined || r.value === null) throw new Error('Nhập giá trị mới');
    if (TEXT_KEYS.indexOf(r.key) < 0 && !num(r.value)) throw new Error('Giá trị phải là số');
    checkConfigValue_(r.key, r.value);
  } else if (ent === 'price') {
    if (isFundNavMarker_(r.auto)) {
      if (!fundNavSource_(r.symbol,r.auto) || !num(r.price) || Number(r.price) <= 0 || !validDate_(r.updated) || !blank_(r.fx) || !blank_(r.fxNow)) throw new Error('Dữ liệu NAV không hợp lệ.');
      return;
    }
    const hasAuto = String(r.auto || '').trim() !== '';
    const hasPrice = !(r.price === '' || r.price === null || r.price === undefined);
    if (!hasAuto && (!num(r.price) || Number(r.price) < 0)) throw new Error('Giá không hợp lệ');
    if (hasAuto && hasPrice && (!num(r.price) || Number(r.price) < 0)) throw new Error('Giá không hợp lệ');
    if (hasAuto && !/^[A-Za-z0-9_.\-]+:[A-Za-z0-9_.\-]+$|^[A-Za-z0-9_.\-]+$/.test(String(r.auto).trim())) throw new Error('Mã Google Finance không hợp lệ (VD: NASDAQ:NXPI)');
    if (String(r.fx || '').trim() && !/^[A-Za-z]{3}$/.test(String(r.fx).trim())) throw new Error('Mã đồng tiền gốc phải gồm 3 chữ cái (ví dụ: USD).');
  }
}

function txSym_(t) { return String(t.symbol || '').toUpperCase().trim(); }

/** Tìm giao dịch bán đầu tiên vượt số lượng đang nắm của mã `sym` (theo thứ tự ngày, cùng ngày theo thứ tự trong sheet, giống calcPortfolio_) */
function oversellAt_(txs, sym) {
  const list = txs.map(function (t, i) { return { t: t, i: i }; })
    .filter(function (x) { return txSym_(x.t) === sym; })
    .sort(function (a, b) { return String(a.t.date).localeCompare(String(b.t.date)) || a.i - b.i; });
  let held = 0;
  for (let k = 0; k < list.length; k++) {
    const t = list[k].t, q = Number(t.qty) || 0;
    if (t.side === 'SELL') {
      if (q > held + 1e-9) return { date: t.date, sell: q, held: held };
      held -= q;
    } else held += q;
  }
  return null;
}

/** Chỉ báo lỗi khi thay đổi MỚI gây ra bán quá số lượng (dữ liệu cũ đã sai sẵn thì không chặn các thay đổi khác) */
function checkTxOversell_(before, after, syms, prefix) {
  const r8 = function (x) { return String(Math.round(x * 1e8) / 1e8); };
  syms.forEach(function (sym) {
    const a = oversellAt_(after, sym);
    if (a && !oversellAt_(before, sym)) {
      throw new Error((prefix || '') + 'Giao dịch bán ' + sym + ' ngày ' + a.date + ': bán ' + r8(a.sell) + ' nhưng chỉ đang nắm ' + r8(a.held) +
        '. Kiểm tra lại số lượng, hoặc nhập giao dịch mua trước (cùng ngày thì mua phải được nhập trước bán).');
    }
  });
}


// Sheets diễn giải chuỗi bắt đầu bằng dấu bằng như công thức. Chỉ cho phép dữ liệu thuần.
function rejectFormula_(v) {
  if (typeof v === 'string' && /^\s*=/.test(v)) throw new Error('Không nhập công thức vào trường dữ liệu. Hãy nhập giá trị hoặc văn bản thuần.');
}
function rejectRecordFormula_(ent, rec) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) throw new Error('Thiếu dữ liệu hợp lệ.');
  SCHEMA[ent].cols.forEach(function (c) {
    const v = rec[c[0]];
    if (v !== null && v !== undefined && ['string','number','boolean'].indexOf(typeof v) < 0) throw new Error('Kiểu dữ liệu không hợp lệ.');
    rejectFormula_(v);
  });
}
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
/** Cập nhật nhanh số dư: chỉ sửa hai ô, không ghi lại bản ghi cũ từ trình duyệt. */
function updateDemandBalance_(p) {
  if (!p || typeof p.id !== 'string' || !p.id.trim() || typeof p.expectedName !== 'string' ||
      typeof p.expectedDate !== 'string' || !Number.isFinite(p.expectedBalance) || p.expectedBalance < 0 ||
      !Number.isFinite(p.balance) || p.balance < 0) throw new Error('Dữ liệu cập nhật số dư không hợp lệ.');
  const conflict = 'Tài khoản hoặc số dư đã thay đổi. Hãy giữ lại số tiền đã nhập, đóng hộp thoại và tải lại trang để kiểm tra trước khi cập nhật.';
  return withLock_(function () {
    const sc = SCHEMA.savings, sh = ss_().getSheetByName(sc.sheet);
    const rows = readRows_('savings', sh, sh.getLastRow()).filter(function (r) {
      return String(r.record.id).toUpperCase() === p.id.toUpperCase();
    });
    if (rows.length !== 1) throw new Error(conflict);
    const hit = rows[0], cur = hit.record;
    if (cur.type !== 'DEMAND' || cur.status !== 'active' ||
        String(cur.name) !== p.expectedName || String(cur.startDate) !== p.expectedDate ||
        !finiteNumber_(cur.principal) || Number(cur.principal) !== p.expectedBalance) throw new Error(conflict);
    const date = today_();
    const next = Object.assign({}, cur, {principal: p.balance, startDate: date});
    validate_('savings', next);
    const col = function (key) { return sc.cols.findIndex(function (c) { return c[0] === key; }) + 1; };
    const balanceCell = sh.getRange(hit.row, col('principal'));
    const dateCell = sh.getRange(hit.row, col('startDate'));
    balanceCell.setNumberFormat('0.########');
    dateCell.setNumberFormat('@');
    balanceCell.setValue(next.principal);
    dateCell.setValue(next.startDate);
    return {principal: next.principal, startDate: next.startDate};
  });
}

/** Chỉ lưu/xóa ThucChi nếu bản ghi vẫn khớp với dữ liệu người dùng đã thấy. */
function updateSpend_(p) {
  const low = function (x) { return String(x).trim().toLowerCase(); };
  if (!p || typeof p.month !== 'string' || !validMonth_(p.month) ||
      typeof p.name !== 'string' || !p.name.trim() ||
      (p.amount !== null && (!Number.isFinite(p.amount) || p.amount < 0))) throw new Error('Dữ liệu chi thực tế không hợp lệ.');
  const expected = p.expected;
  if (expected !== null && (!expected || typeof expected.id !== 'string' || !expected.id.trim() ||
      expected.month !== p.month || typeof expected.name !== 'string' || low(expected.name) !== low(p.name) ||
      !Number.isFinite(expected.amount) || expected.amount < 0 || typeof expected.note !== 'string')) {
    throw new Error('Hãy tải lại trang và kiểm tra dữ liệu chi thực tế.');
  }
  return withLock_(function () {
    const sc = SCHEMA.spend, sh = ss_().getSheetByName(sc.sheet), last = sh.getLastRow();
    const rows = readRows_('spend', sh, last);
    const matches = rows.filter(function (r) { return r.record.month === p.month && low(r.record.name) === low(p.name); });
    const conflict = function () { return {conflict: true}; };
    if (expected === null) {
      if (matches.length) return conflict();
      if (p.amount === null) return {record: null};
      const rec = {id: idFmt_(ID_PREFIX.spend, maxId_('spend', rows) + 1), month: p.month, name: p.name.trim(), amount: p.amount, note: ''};
      validate_('spend', rec);
      writeRows_('spend', sh, [{row: last + 1, record: rec}]);
      return {record: rec};
    }
    const ids = rows.filter(function (r) { return String(r.record.id).toUpperCase() === expected.id.toUpperCase(); });
    if (matches.length !== 1 || ids.length !== 1 || matches[0].row !== ids[0].row) return conflict();
    const hit = matches[0], cur = hit.record;
    if (cur.id !== expected.id || String(cur.name) !== expected.name ||
        !finiteNumber_(cur.amount) || Number(cur.amount) !== expected.amount ||
        String(cur.note == null ? '' : cur.note) !== expected.note) return conflict();
    if (p.amount === null) {
      sh.deleteRow(hit.row);
      return {record: null};
    }
    const next = Object.assign({}, cur, {amount: p.amount});
    validate_('spend', next);
    const cell = sh.getRange(hit.row, sc.cols.findIndex(function (c) { return c[0] === 'amount'; }) + 1);
    cell.setNumberFormat('0.########');
    cell.setValue(p.amount);
    return {record: next};
  });
}

function remove_(ent, keyVal) {
  if (!Object.prototype.hasOwnProperty.call(SCHEMA, ent)) throw new Error('Thực thể không hợp lệ');
  if (ent === 'spend') throw new Error('Hãy tải lại trang trước khi thay đổi chi thực tế.');
  const sc = SCHEMA[ent];
  return withLock_(function () {
    const sh = ss_().getSheetByName(sc.sheet);
    if (ent === 'tx') {
      // Xóa một giao dịch mua có thể làm các giao dịch bán sau đó vượt số lượng nắm giữ
      const before = readAll_('tx');
      const target = before.filter(function (r) { return String(r.id).toUpperCase() === String(keyVal).toUpperCase(); })[0];
      if (target) {
        const after = before.filter(function (r) { return r !== target; });
        checkTxOversell_(before, after, [txSym_(target)], 'Không thể xóa. ');
      }
    }
    const idx = findRow_(sh, sc, sc.key || 'id', keyVal);
    if (idx > 0) sh.deleteRow(idx);
    return true;
  });
}

/** Danh sách các tháng yyyy-MM từ a đến b (gồm cả hai đầu) */
function monthsBetween_(a, b) {
  const out = [];
  let y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7));
  const ey = Number(b.slice(0, 4)), em = Number(b.slice(5, 7));
  while ((y < ey || (y === ey && m <= em)) && out.length <= 120) {
    out.push(y + '-' + (m < 10 ? '0' + m : m));
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Áp dụng cùng một mức lương cho nhiều tháng liên tiếp (tháng đã có thì ghi đè) */
function saveSalaryRange_(rec, endMonth) {
  if (!validMonth_(rec.month)) throw new Error('Tháng bắt đầu không hợp lệ');
  if (!validMonth_(endMonth)) throw new Error('Tháng kết thúc không hợp lệ');
  if (String(endMonth) < String(rec.month)) throw new Error('Tháng kết thúc phải sau hoặc bằng tháng bắt đầu');
  validate_('salary', rec);
  const months = monthsBetween_(rec.month, endMonth);
  if (months.length > 120) throw new Error('Tối đa 120 tháng mỗi lần');
  return withLock_(function () {
    const sh = ss_().getSheetByName(SCHEMA.salary.sheet);
    const last = sh.getLastRow(), rows = readRows_('salary', sh, last);
    const byMonth = new Map(), byId = new Map();
    rows.forEach(function (x) {
      if (!byMonth.has(x.record.month)) byMonth.set(x.record.month, x);
      const id = String(x.record.id).toUpperCase();
      if (!byId.has(id)) byId.set(id, x);
    });
    let next = last + 1, max = maxId_('salary', rows), created = 0, updated = 0;
    const writes = months.map(function (mo) {
      const r = JSON.parse(JSON.stringify(rec));
      const old = byMonth.get(mo);
      r.month = mo;
      if (old) updated++; else created++;
      // Giữ ID cũ và cách xử lý ID trống như save_.
      r.id = old && old.record.id ? old.record.id : idFmt_(ID_PREFIX.salary, ++max);
      const hit = byId.get(String(r.id).toUpperCase());
      if (old && old.record.id && hit && hit.row !== old.row) throw new Error('Có ID lương trùng lặp. Hãy kiểm tra bảng Lương trước khi lưu nhiều tháng.');
      validate_('salary', r);
      return { row: hit ? hit.row : next++, record: r };
    });
    // ID trùng ở dữ liệu cũ có thể làm hai tháng trỏ cùng một hàng; không ghi đè mơ hồ.
    if (new Set(writes.map(function (w) { return w.row; })).size !== writes.length) throw new Error('Có ID lương trùng lặp. Hãy kiểm tra bảng Lương trước khi lưu nhiều tháng.');
    writeRows_('salary', sh, writes);
    return { created: created, updated: updated, total: months.length };
  });
}

/**
 * Thêm một giai đoạn cho NHIỀU tham số cùng lúc. Nhận {from, to, note, values: {tham số: giá trị}}.
 * Chỉ tham số có giá trị KHÁC giá trị đang hiệu lực tại tháng `from` mới được lưu (mỗi tham số một dòng trong GiaiDoan);
 * ô để trống = giữ nguyên. Kiểm tra toàn bộ trước khi ghi: một giá trị sai thì không lưu dòng nào.
 */
function savePeriodBatch_(p) {
  const from = String((p && p.from) || '').trim(), to = String((p && p.to) || '').trim();
  if (!validMonth_(from)) throw new Error('Tháng áp dụng không hợp lệ (yyyy-MM)');
  if (to !== '') {
    if (!validMonth_(to)) throw new Error('Tháng kết thúc không hợp lệ (yyyy-MM), hoặc để trống nếu không giới hạn');
    if (to < from) throw new Error('Tháng kết thúc phải sau hoặc bằng tháng bắt đầu');
  }
  return withLock_(function () {
    const known = DEFAULT_CONFIG.map(function (d) { return d[0]; });
    const sh = ss_().getSheetByName(SCHEMA.period.sheet);
    const last = sh.getLastRow(), rows = readRows_('period', sh, last);
    const base = cfgFor_(getConfig_(), rows.map(function (r) { return r.record; }), from);          // giá trị đang hiệu lực tại tháng bắt đầu
    const vals = (p && p.values) || {};
    const sameVal = function (k, a, b) {
      a = String(a === null || a === undefined ? '' : a).trim();
      b = String(b === null || b === undefined ? '' : b).trim();
      if (a === b) return true;
      if (TEXT_KEYS.indexOf(k) >= 0) return false;
      return a !== '' && b !== '' && !isNaN(Number(a)) && !isNaN(Number(b)) && Number(a) === Number(b);
    };
    const changes = [];
    known.forEach(function (k) {
      if (vals[k] === undefined || vals[k] === null) return;
      const v = String(vals[k]).trim();
      if (v === '') return;
      checkConfigValue_(k, v);
      if (!sameVal(k, v, base[k])) changes.push({ key: k, value: v });
    });
    if (!changes.length) throw new Error('Chưa có tham số nào khác với giá trị đang áp dụng tại tháng ' + from + '. Hãy sửa ít nhất một ô.');
    // Vùng lương tối thiểu phải nằm trong danh sách regionMin sau khi áp dụng các thay đổi
    const merged = {};
    Object.keys(base).forEach(function (k) { merged[k] = base[k]; });
    changes.forEach(function (c) { merged[c.key] = c.value; });
    const rm = {};
    String(merged.regionMin).split(',').forEach(function (x) { rm[x.split(':')[0].trim()] = true; });
    if (!rm[String(merged.region).trim()]) throw new Error('Vùng lương tối thiểu "' + merged.region + '" không có trong danh sách regionMin');
    let max = maxId_('period', rows);
    const writes = changes.map(function (c, i) {
      const r = { id: idFmt_(ID_PREFIX.period, ++max), from: from, to: to, key: c.key, value: c.value, note: String((p && p.note) || '').trim() };
      validate_('period', r);
      return { row: last + 1 + i, record: r };
    });
    writeRows_('period', sh, writes);
    return { created: changes.length, keys: changes.map(function (c) { return c.key; }) };
  });
}

// ===================== CẤU HÌNH =====================
function getConfig_() {
  const cs = ss_().getSheetByName(CONFIG_SHEET);
  const cfg = {};
  DEFAULT_CONFIG.forEach(function (d) { cfg[d[0]] = d[1]; });
  const last = cs.getLastRow();
  if (last >= 2) {
    cs.getRange(2, 1, last - 1, 2).getValues().forEach(function (r) {
      if (Object.prototype.hasOwnProperty.call(cfg, String(r[0]))) cfg[String(r[0])] = norm_('cfg', r[1]) === '' ? cfg[String(r[0])] : String(norm_('cfg', r[1]));
    });
  }
  return cfg;
}

/** Kiểm tra biểu thuế: "giới hạn:thuế suất%" phân tách bằng dấu phẩy, giới hạn tăng dần, bậc cuối là inf */
function checkBrackets_(str) {
  const parts = String(str).split(',');
  let prev = 0;
  parts.forEach(function (part, i) {
    const x = part.split(':');
    if (x.length !== 2) throw new Error('Biểu thuế: "' + part.trim() + '" phải có dạng giới hạn:thuế suất (VD 10000000:5). Các bậc cách nhau bằng dấu phẩy');
    const lim = x[0].trim().toLowerCase(), rs = x[1].trim(), rate = Number(rs);
    if (rs === '' || !Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error('Biểu thuế: thuế suất "' + rs + '" không hợp lệ (0-100)');
    const isInf = lim === 'inf' || lim === 'infinity';
    const limit = isInf ? Infinity : Number(lim);
    if (!isInf && (lim === '' || !Number.isFinite(limit) || limit <= 0)) throw new Error('Biểu thuế: giới hạn "' + x[0].trim() + '" không hợp lệ');
    if (limit <= prev) throw new Error('Biểu thuế: giới hạn các bậc phải tăng dần, và "inf" chỉ dùng cho bậc cuối');
    prev = limit;
    if (i === parts.length - 1 && !isInf) throw new Error('Biểu thuế: bậc cuối phải là "inf" (VD ...,inf:35), nếu không phần thu nhập vượt bậc cuối sẽ không bị tính thuế');
  });
}

/** Kiểm tra một giá trị tham số trước khi lưu vào CauHinh / GiaiDoan. Giá trị trống = dùng mặc định (chỉ CauHinh) */
function checkConfigValue_(key, value) {
  const v = String(value === null || value === undefined ? '' : value).trim();
  if (v === '') return;
  if (TEXT_KEYS.indexOf(key) < 0) {
    if (!finiteNumber_(v) || Number(v) < 0) {
      throw new Error('"' + key + '" phải là số không âm (đang nhập: ' + v + '). Số thập phân dùng dấu chấm (VD 1.5), không nhập ký hiệu % hay dấu phẩy ngăn cách nghìn');
    }
    if (['bhxhRate', 'bhytRate', 'bhtnRate', 'sellTaxRate', 'savingsTaxRate'].indexOf(key) >= 0 && Number(v) > 100) {
      throw new Error('"' + key + '" phải nằm trong khoảng 0–100%');
    }
    if (key === 'defaultDependents' && !Number.isInteger(Number(v))) throw new Error('Số người phụ thuộc phải là số nguyên');
  } else if (key === 'taxBrackets') {
    checkBrackets_(v);
  } else if (key === 'regionMin') {
    v.split(',').forEach(function (p) {
      const x = p.split(':');
      if (x.length !== 2 || x[0].trim() === '' || !finiteNumber_(x[1]) || Number(x[1]) <= 0) {
        throw new Error('Lương tối thiểu vùng: "' + p.trim() + '" phải có dạng vùng:số tiền (VD 1:5310000)');
      }
    });
  } else if (key === 'sellTaxTypes') {
    v.split(',').forEach(function (t) {
      if (['STOCK', 'ETF', 'FUND', 'OTHER'].indexOf(t.trim().toUpperCase()) < 0) throw new Error('Loại tài sản chịu thuế bán "' + t.trim() + '" không hợp lệ (chỉ STOCK, ETF, FUND, OTHER)');
    });
  }
}

function saveConfig_(obj) {
  // Kiểm tra TẤT CẢ trước khi ghi: một giá trị sai thì không lưu gì cả
  const known = DEFAULT_CONFIG.map(function (d) { return d[0]; });
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Cấu hình không hợp lệ.');
  Object.keys(obj).forEach(function (k) {
    if (known.indexOf(k) < 0) throw new Error('Tham số cấu hình không hợp lệ.');
    if (obj[k] !== null && obj[k] !== undefined && ['string','number','boolean'].indexOf(typeof obj[k]) < 0) throw new Error('Kiểu dữ liệu cấu hình không hợp lệ.');
    rejectFormula_(String(obj[k]));
    checkConfigValue_(k, obj[k]);
  });
  return withLock_(function () {
    const merged = getConfig_();
    Object.keys(obj).forEach(function (k) { if (known.indexOf(k) >= 0 && String(obj[k]).trim() !== '') merged[k] = String(obj[k]).trim(); });
    const rm = {};
    String(merged.regionMin).split(',').forEach(function (p) { rm[p.split(':')[0].trim()] = true; });
    if (!rm[String(merged.region).trim()]) throw new Error('Vùng lương tối thiểu "' + merged.region + '" không có trong danh sách regionMin');
    const cs = ss_().getSheetByName(CONFIG_SHEET);
    const last = cs.getLastRow();
    const keys = last >= 2 ? cs.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    Object.keys(obj).forEach(function (k) {
      const i = keys.indexOf(k);
      if (i >= 0) cs.getRange(i + 2, 2).setNumberFormat('@').setValue(String(obj[k]));
    });
    return getConfig_();
  });
}

// ===================== HÀM TÍNH TOÁN (thuần, không phụ thuộc Google) =====================
function parseDate_(s) {
  const p = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2]));
}
function fmtDate_(d) { return d.toISOString().slice(0, 10); }
function addMonths_(d, n) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, lastDay)));
}
function daysBetween_(a, b) { return Math.round((b - a) / 86400000); }

/**
 * Đọc lịch trả lãi thực tế. Mỗi dòng: một ngày (dd/mm/yyyy hoặc yyyy-mm-dd), có thể kèm số tiền
 * (số nguyên VND; dấu chấm hoặc phẩy phân nhóm hàng nghìn, hậu tố đ/₫/VND/VNĐ).
 * Chế độ legacy chỉ dùng để đọc dữ liệu đã lưu, không dùng khi kiểm tra trước khi lưu.
 */
function parseSchedule_(text, startDate, legacy) {
  const pad = function (n) { return n < 10 ? '0' + n : String(n); };
  const rows = [];
  String(text || '').split(/\r?\n/).forEach(function (line, idx) {
    const t = line.trim();
    if (!t) return;
    const dm = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!dm) throw new Error('Lịch trả lãi, dòng ' + (idx + 1) + ': không thấy ngày (dd/mm/yyyy hoặc yyyy-mm-dd)');
    const y = Number(dm[3] || dm[4]), m = Number(dm[2] || dm[5]), d = Number(dm[1] || dm[6]);
    const date = y + '-' + pad(m) + '-' + pad(d);
    if (!validDate_(date) || (startDate && date < startDate)) throw new Error('Lịch trả lãi, dòng ' + (idx + 1) + ': ngày không hợp lệ hoặc trước ngày gửi');
    let digits = '';
    if (legacy) {
      const rest = t.replace(dm[0], '');
      if (/-\d/.test(rest)) throw new Error('Lịch trả lãi, dòng ' + (idx + 1) + ': số tiền không được âm');
      digits = rest.replace(/[^\d]/g, '');
      if (digits && !Number.isFinite(Number(digits))) throw new Error('Lịch trả lãi, dòng ' + (idx + 1) + ': số tiền không hợp lệ');
    } else {
      const fail = function () { throw new Error('Lịch trả lãi, dòng ' + (idx + 1) + ': nhập một ngày trước, sau đó tối đa một số tiền nguyên VND (ví dụ 02/04/2026 101.918), không thêm cột hoặc phần thập phân'); };
      if (dm.index !== 0) fail();
      const rest = t.slice(dm[0].length);
      if (rest) {
        if (!/^\s/.test(rest)) fail();
        const money = rest.trim().replace(/\s*(?:VNĐ|VND|đ|₫)$/i, '');
        if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(money)) fail();
        digits = money.replace(/[.,]/g, '');
        if (!Number.isSafeInteger(Number(digits))) fail();
      }
    }
    rows.push({ date: date, amount: digits ? Number(digits) : null });
  });
  rows.sort(function (a, b) { return a.date.localeCompare(b.date); });
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].date === rows[i - 1].date) throw new Error('Lịch trả lãi: ngày bị trùng ' + rows[i].date);
  }
  return rows;
}

/** Tiết kiệm: trả về lãi đã tích lũy, lãi dự kiến, ngày đáo hạn... */
function calcSaving_(s, today) {
  const P = Number(s.principal) || 0;
  const r = (Number(s.rate) || 0) / 100;
  const term = Number(s.termMonths) || 0;
  const out = { maturityDate: '', daysToMaturity: null, accrued: 0, totalInterest: 0, received: 0,
                monthlyInterest: 0, nextPayout: '', nextPayoutAmount: 0, valueNow: P, matured: false,
                schedule: null, warning: '', scheduled: false };
  if (s.status === 'closed') { out.valueNow = 0; return out; }
  // Legacy rows edited in Sheets may be invalid. Do not let one row break the dashboard.
  if (!validDate_(s.startDate)) { out.warning = 'Ngày gửi/ngày cập nhật số dư không hợp lệ'; return out; }
  const start = parseDate_(s.startDate), t = parseDate_(today);
  out.scheduled = s.type !== 'DEMAND' && start > t;
  const elapsed = Math.max(0, daysBetween_(start, t));
  if (s.type === 'DEMAND') {
    // Không kỳ hạn: số dư do bạn cập nhật tay; lãi chỉ là ước tính từ lần cập nhật gần nhất, không cộng vào số dư
    out.accrued = Math.round(P * r * elapsed / 365);
    out.valueNow = P;
    return out;
  }
  // Lịch trả lãi thực tế (VD: sản phẩm trả lãi theo số ngày thực tế, ngày trả và ngày đáo hạn do ngân hàng ấn định)
  if (s.type === 'TERM_MONTHLY' && String(s.schedule || '').trim()) {
    let rows = null;
    try { rows = parseSchedule_(s.schedule, s.startDate); } catch (e) {
      // Không tự diễn giải lại hoặc thay đổi số liệu cũ; cảnh báo để người dùng kiểm tra.
      try {
        rows = parseSchedule_(s.schedule, s.startDate, true);
        out.warning = 'Kiểm tra định dạng lịch thanh toán đã lưu trước khi dùng số liệu dự kiến. ' + e.message;
      } catch (legacyError) { out.warning = legacyError.message; }
    }
    if (rows && rows.length) {
      let prev = start, mism = 0;
      out.schedule = rows.map(function (row, i) {
        const dt = parseDate_(row.date);
        const calc = Math.round(P * r * daysBetween_(prev, dt) / 365);
        let interest = calc;
        if (row.amount !== null) {
          // Dòng cuối thường gồm cả gốc: số tiền >= gốc thì tách gốc ra
          interest = (i === rows.length - 1 && row.amount >= P) ? row.amount - P : row.amount;
          if (Math.abs(interest - calc) > 2) mism++;
        }
        prev = dt;
        return { date: row.date, interest: interest, paid: dt < t };
      });
      const lastRow = out.schedule[out.schedule.length - 1];
      out.maturityDate = lastRow.date;
      out.daysToMaturity = daysBetween_(t, parseDate_(lastRow.date));
      out.matured = out.daysToMaturity <= 0;
      out.totalInterest = out.schedule.reduce(function (a, x) { return a + x.interest; }, 0);
      out.received = out.schedule.reduce(function (a, x) { return a + (x.paid ? x.interest : 0); }, 0);
      out.monthlyInterest = Math.round(out.totalInterest / out.schedule.length);
      const ni = out.schedule.findIndex(function (x) { return !x.paid; });
      if (ni >= 0) {
        const nx = out.schedule[ni];
        const pd = ni > 0 ? parseDate_(out.schedule[ni - 1].date) : start;
        const period = Math.max(1, daysBetween_(pd, parseDate_(nx.date)));
        out.nextPayout = nx.date;
        out.nextPayoutAmount = nx.interest;
        out.accrued = Math.round(nx.interest * Math.min(1, Math.max(0, daysBetween_(pd, t)) / period));
      }
      out.valueNow = P + out.accrued;
      if (mism) out.warning = (out.warning ? out.warning + ' ' : '') + 'Có ' + mism + ' dòng lịch lãi không khớp công thức gốc × lãi suất × số ngày / 365. Kiểm tra lại số tiền gốc và lãi suất.';
      return out;
    }
  }
  if (!Number.isInteger(term) || term < 1 || term > 1200) { out.warning = 'Kỳ hạn (tháng) không hợp lệ'; return out; }
  const mat = addMonths_(start, term);
  const termDays = Math.max(1, daysBetween_(start, mat));
  out.maturityDate = fmtDate_(mat);
  out.daysToMaturity = daysBetween_(t, mat);
  out.matured = out.daysToMaturity <= 0;
  if (s.type === 'TERM_END') {
    out.totalInterest = Math.round(P * r * term / 12);
    out.accrued = Math.round(out.totalInterest * Math.min(1, elapsed / termDays));
    out.valueNow = P + out.accrued;
  } else { // TERM_MONTHLY
    const mi = Math.round(P * r / 12);
    let k = 0;
    while (k < term && addMonths_(start, k + 1) < t) k++;
    out.monthlyInterest = mi;
    out.received = mi * k;
    out.totalInterest = mi * term;
    if (k < term) {
      const prev = addMonths_(start, k), next = addMonths_(start, k + 1);
      out.nextPayout = fmtDate_(next);
      out.nextPayoutAmount = mi;
      out.accrued = Math.round(mi * Math.min(1, Math.max(0, daysBetween_(prev, t)) / Math.max(1, daysBetween_(prev, next))));
    }
    out.valueNow = P + out.accrued;
  }
  return out;
}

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

function parseBrackets_(s) {
  return String(s).split(',').map(function (part) {
    const x = part.split(':');
    const lim = x[0].trim().toLowerCase();
    return { limit: (lim === 'inf' || lim === 'infinity') ? Infinity : Number(lim), rate: Number(x[1]) / 100 };
  });
}

function progressiveTax_(taxable, brackets) {
  let prev = 0, tax = 0;
  const detail = [];
  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i];
    if (taxable <= prev) break;
    const upper = Math.min(taxable, b.limit);
    const part = upper - prev;
    const t = part * b.rate;
    // Bậc cuối có giới hạn Infinity: không gửi được về trình duyệt qua google.script.run, nên đổi thành null
    detail.push({ level: i + 1, from: prev, to: isFinite(b.limit) ? b.limit : null, rate: b.rate, income: part, tax: Math.round(t) });
    tax += t;
    prev = b.limit;
  }
  return { tax: Math.round(tax), detail: detail };
}

function regionMin_(cfg) {
  const m = {};
  String(cfg.regionMin).split(',').forEach(function (p) { const x = p.split(':'); m[x[0].trim()] = Number(x[1]); });
  return m[String(cfg.region).trim()] || 0;
}

/**
 * Tham số có hiệu lực tại tháng `month`: cấu hình gốc, chồng thêm các giai đoạn có from <= month <= to
 * (to trống = không giới hạn; giai đoạn bắt đầu sau thắng). Không truyền month = tính tại thời điểm hiện tại, nên giai đoạn đã có "to" không áp dụng.
 */
function cfgFor_(cfg, periods, month) {
  const m = month || '9999-12';
  const out = {};
  Object.keys(cfg).forEach(function (k) { out[k] = cfg[k]; });
  (periods || [])
    .filter(function (p) { return p.key && String(p.from) <= m && (!String(p.to || '').trim() || m <= String(p.to)); })
    .sort(function (a, b) { return String(a.from).localeCompare(String(b.from)); })
    .forEach(function (p) { out[String(p.key)] = String(p.value); });
  return out;
}
function cfgForMonth_(month) { return cfgFor_(getConfig_(), readAll_('period'), month); }

/** Lương: gross -> bảo hiểm -> thuế TNCN -> net */
function calcSalary_(inp, cfg) {
  const n = function (v) { return Number(v) || 0; };
  const base = n(inp.base), allow = n(inp.allowance), bonus = n(inp.bonus), exempt = n(inp.exempt);
  const dep = Math.max(0, Math.floor(n(inp.dependents)));
  const other = n(inp.otherDeduction);
  const insBase = n(inp.insBase) > 0 ? n(inp.insBase) : base;
  const month = inp.month || '';
  const capS = n(cfg.capSocial);
  const capU = n(cfg.unempCapMultiplier) * regionMin_(cfg);
  const sBase = Math.min(insBase, capS), uBase = Math.min(insBase, capU || capS);
  const bhxh = Math.round(sBase * n(cfg.bhxhRate) / 100);
  const bhyt = Math.round(sBase * n(cfg.bhytRate) / 100);
  const bhtn = Math.round(uBase * n(cfg.bhtnRate) / 100);
  const insurance = bhxh + bhyt + bhtn;
  const gross = base + allow + bonus + exempt;
  const taxableIncome = gross - exempt;
  const personal = n(cfg.personalDeduction);
  const depDed = dep * n(cfg.dependentDeduction);
  const taxBase = Math.max(0, taxableIncome - insurance - personal - depDed - other);
  const pt = progressiveTax_(taxBase, parseBrackets_(cfg.taxBrackets));
  const net = gross - insurance - pt.tax;
  return { gross: gross, exempt: exempt, insBase: insBase, bhxh: bhxh, bhyt: bhyt, bhtn: bhtn, insurance: insurance,
           personal: personal, depDed: depDed, other: other, taxableIncome: taxableIncome, taxBase: taxBase,
           tax: pt.tax, detail: pt.detail, net: net,
           effectiveRate: gross > 0 ? pt.tax / gross * 100 : 0 };
}

/** Từ net mong muốn -> gross (giả định toàn bộ gross là lương đóng bảo hiểm) */
function grossFromNet_(inp, cfg) {
  const target = Number(inp.net) || 0;
  const mk = function (g) {
    return calcSalary_({ base: g, dependents: inp.dependents, otherDeduction: inp.otherDeduction, month: inp.month }, cfg);
  };
  let lo = target, hi = target * 3 + 10000000;
  for (let i = 0; i < 80 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (mk(mid).net >= target) hi = mid; else lo = mid;
  }
  const g = Math.ceil(hi);
  return { gross: g, calc: mk(g) };
}

// ===================== TỔNG HỢP =====================
function bootstrap_() {
  const cfg = getConfig_();
  const today = today_();
  const savings = readAll_('savings').map(function (s) { s.calc = calcSaving_(s, today); return s; });
  const tx = readAll_('tx').sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  const prices = readAll_('price');
  const portfolio = calcPortfolio_(tx, prices, cfg);
  const periods = readAll_('period').sort(function (a, b) { return String(a.from).localeCompare(String(b.from)); });
  const salary = readAll_('salary').sort(function (a, b) { return String(b.month).localeCompare(String(a.month)); })
    .map(function (s) { s.calc = calcSalary_(s, cfgFor_(cfg, periods, s.month)); return s; });
  return { today: today, aiReady: aiReady_(), config: cfg, periods: periods,
           configInfo: DEFAULT_CONFIG.map(function (d) { return { key: d[0], desc: d[2] }; }),
           savings: savings, tx: tx, prices: prices, portfolio: portfolio, salary: salary,
           expenses: readAll_('expense'), spends: readAll_('spend'),
           dashboard: buildDashboard_(savings, portfolio, salary, today, cfg, periods) };
}

/** Tỷ lệ khấu trừ ước tính theo tháng đến hạn nhận lãi, không thay đổi cấu hình gốc. */
function savingsPayoutTaxRate_(cfg, periods, date) {
  const rate = Number(cfgFor_(cfg || {}, periods || [], String(date).slice(0, 7)).savingsTaxRate);
  return isNaN(rate) ? 5 : rate;
}

/**
 * Kỳ nhận lãi tiết kiệm có kỳ hạn gần nhất (cả lãi hàng tháng lẫn lãi cuối kỳ).
 * Lãi sau khấu trừ theo cấu hình của tháng nhận (mặc định 5%). Gốc (nếu hoàn trả đúng ngày đó) không bị khấu trừ.
 */
function nextSavingsPayout_(active, today, cfg, periods) {
  const events = [];
  active.forEach(function (s) {
    const c = s.calc, P = Number(s.principal) || 0;
    let date = '', interest = 0;
    if (s.type === 'TERM_MONTHLY' && c.nextPayout) {
      date = c.nextPayout; interest = Number(c.nextPayoutAmount) || 0;
    } else if (s.type === 'TERM_END' && c.maturityDate && c.daysToMaturity !== null && c.daysToMaturity >= 0) {
      date = c.maturityDate; interest = Number(c.totalInterest) || 0;
    }
    if (!date) return;
    const taxRate = savingsPayoutTaxRate_(cfg, periods, date);
    events.push({ name: s.name, type: s.type, date: date, gross: interest, net: Math.round(interest * (1 - taxRate / 100)),
                  principal: date === c.maturityDate ? P : 0 });
  });
  if (!events.length) return null;
  events.sort(function (a, b) { return a.date.localeCompare(b.date); });
  const t = parseDate_(today);
  const byDate = {}, order = [];
  events.forEach(function (e) {
    if (!byDate[e.date]) { byDate[e.date] = { date: e.date, days: daysBetween_(t, parseDate_(e.date)), gross: 0, net: 0, principal: 0, items: [] }; order.push(e.date); }
    const g = byDate[e.date];
    g.gross += e.gross; g.net += e.net; g.principal += e.principal; g.items.push(e);
  });
  const first = byDate[order[0]];
  first.taxRate = savingsPayoutTaxRate_(cfg, periods, first.date);
  first.following = order.slice(1, 4).map(function (d) { return { date: d, days: byDate[d].days, net: byDate[d].net }; });
  return first;
}

/** Ngày nhận lương của một tháng: ngày cuối tháng; rơi vào thứ 7 / chủ nhật thì lùi về thứ 6 (chưa xét ngày lễ) */
function payDateOf_(month) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  let d = new Date(Date.UTC(y, m, 0));
  const w = d.getUTCDay();
  if (w === 6) d = new Date(d.getTime() - 86400000);
  else if (w === 0) d = new Date(d.getTime() - 2 * 86400000);
  return fmtDate_(d);
}

/**
 * Mọi khoản tiền sẽ nhận trong `horizon` ngày tới: lãi tiết kiệm (sau thuế khấu trừ), gốc hoàn lại khi đáo hạn, lương net.
 * Tháng chưa có dữ liệu lương được ước tính theo lương tháng gần nhất (bỏ thưởng).
 */
function upcomingIncome_(active, salary, today, cfg, horizon, periodRows) {
  const H = horizon || 365;
  const periods = periodRows || readAll_('period');
  const taxRate = savingsPayoutTaxRate_(cfg, [], today);  // tỷ lệ gốc, dự phòng khi chưa có khoản nhận
  const t = parseDate_(today);
  const events = [];
  const add = function (e) {
    const days = daysBetween_(t, parseDate_(e.date));
    if (days < 0 || days > H) return;
    if (e.kind !== 'salary') {
      e.taxRate = savingsPayoutTaxRate_(cfg, periods, e.date);
      e.interest = Math.round(e.interest * (1 - e.taxRate / 100));
    }
    e.days = days; events.push(e);
  };
  active.forEach(function (s) {
    if (s.type === 'DEMAND') return;
    const c = s.calc, P = Number(s.principal) || 0, r = (Number(s.rate) || 0) / 100, term = Number(s.termMonths) || 0;
    if (!validDate_(s.startDate)) return;
    if (s.type === 'TERM_MONTHLY') {
      if (c.schedule && c.schedule.length) {
        c.schedule.forEach(function (x, i) {
          const last = i === c.schedule.length - 1;
          add({ kind: last ? 'maturity' : 'interest', name: s.name, date: x.date, interest: x.interest, principal: last ? P : 0 });
        });
      } else {
        if (!Number.isInteger(term) || term < 1 || term > 1200) return;
        const start = parseDate_(s.startDate), mi = Math.round(P * r / 12);
        for (let k = 1; k <= term; k++) {
          const last = k === term;
          add({ kind: last ? 'maturity' : 'interest', name: s.name, date: fmtDate_(addMonths_(start, k)), interest: mi, principal: last ? P : 0 });
        }
      }
    } else if (s.type === 'TERM_END' && c.maturityDate) {
      add({ kind: 'maturity', name: s.name, date: c.maturityDate, interest: Number(c.totalInterest) || 0, principal: P });
    }
  });
  const byMonth = {};
  salary.forEach(function (s) { byMonth[s.month] = s; });
  const curM = today.slice(0, 7);
  const latest = salary.filter(function (s) { return String(s.month) <= curM; })[0] || salary[0];   // salary đã sắp giảm dần theo tháng
  const until = fmtDate_(new Date(t.getTime() + H * 86400000));
  monthsBetween_(curM, until.slice(0, 7)).forEach(function (m) {
    const rec = byMonth[m];
    let net = 0;
    if (rec) net = rec.calc.net;
    else if (latest) {
      const base = JSON.parse(JSON.stringify(latest)); delete base.calc; base.bonus = 0; base.month = m;
      net = calcSalary_(base, cfgFor_(cfg, periods, m)).net;
    } else return;
    add({ kind: 'salary', month: m, date: payDateOf_(m), net: net, estimated: !rec });
  });
  events.sort(function (a, b) { return a.date.localeCompare(b.date) || (a.kind === 'salary' ? -1 : 1); });
  const tot = { salary: 0, interest: 0, principal: 0 };
  events.forEach(function (e) {
    if (e.kind === 'salary') tot.salary += e.net; else { tot.interest += e.interest; tot.principal += e.principal; }
  });
  tot.all = tot.salary + tot.interest + tot.principal;
  return { horizon: H, untilDate: until, taxRate: taxRate, events: events, totals: tot };
}

/** Các khoản nhận từ sổ tiết kiệm có kỳ hạn trong 5 năm tới (lãi sau thuế khấu trừ, gốc khi đáo hạn): dữ liệu cho biểu đồ thang đáo hạn & lãi */
function ladderEvents_(active, today, cfg, periods) {
  periods = periods || readAll_('period');
  const r = upcomingIncome_(active, [], today, cfg, 1830, periods);   // không truyền lương nên chỉ còn các khoản từ sổ tiết kiệm
  const overdueRates = {};
  active.forEach(function (s) {
    if (s.type !== 'DEMAND' && s.calc.matured && s.calc.maturityDate) {
      const date = s.calc.maturityDate;
      overdueRates[date] = savingsPayoutTaxRate_(cfg, periods, date);
    }
  });
  return { taxRate: r.taxRate, overdueRates: overdueRates, events: r.events.map(function (e) { return { kind: e.kind, name: e.name, date: e.date, interest: e.interest, principal: e.principal, taxRate: e.taxRate }; }) };
}

function buildDashboard_(savings, portfolio, salary, today, cfg, periods) {
  const active = savings.filter(function (s) { return s.status !== 'closed'; });
  const sPrincipal = active.reduce(function (a, s) { return a + Number(s.principal); }, 0);
  const sValue = active.reduce(function (a, s) { return a + s.calc.valueNow; }, 0);
  const monthlyIncome = active.filter(function (s) { return s.type === 'TERM_MONTHLY' && !s.calc.matured && !s.calc.scheduled; })
    .reduce(function (a, s) { return a + s.calc.monthlyInterest; }, 0);
  const byType = { DEMAND: 0, TERM_END: 0, TERM_MONTHLY: 0 };
  active.forEach(function (s) { byType[s.type] = (byType[s.type] || 0) + s.calc.valueNow; });
  const termList = active.filter(function (s) { return s.type !== 'DEMAND'; });
  const demandList = active.filter(function (s) { return s.type === 'DEMAND'; });
  const termPrincipal = termList.reduce(function (a, s) { return a + Number(s.principal); }, 0);
  const termValue = termList.reduce(function (a, s) { return a + s.calc.valueNow; }, 0);
  const demandBalance = demandList.reduce(function (a, s) { return a + (Number(s.principal) || 0); }, 0);
  const demandAccounts = demandList.map(function (s) { return { name: s.name, balance: Number(s.principal) || 0, updated: s.startDate }; });
  const upcoming = active.filter(function (s) { return s.type !== 'DEMAND' && s.calc.daysToMaturity !== null && s.calc.daysToMaturity <= 60; })
    .sort(function (a, b) { return a.calc.daysToMaturity - b.calc.daysToMaturity; })
    .map(function (s) { return { name: s.name, maturityDate: s.calc.maturityDate, days: s.calc.daysToMaturity, amount: Number(s.principal) + (s.type === 'TERM_END' ? s.calc.totalInterest : 0) }; });
  // Chỉ tính các tháng đã tới (<= tháng hiện tại); các tháng nhập trước cho tương lai tách riêng thành "dự kiến cả năm"
  const tm = today.slice(0, 7), year = today.slice(0, 4);
  const inYear = function (s) { return String(s.month).slice(0, 4) === year; };
  const sum = function (list) {
    return list.reduce(function (a, s) { a.gross += s.calc.gross; a.net += s.calc.net; a.tax += s.calc.tax; a.ins += s.calc.insurance; return a; },
                       { gross: 0, net: 0, tax: 0, ins: 0 });
  };
  const past = salary.filter(function (s) { return String(s.month) <= tm; });   // salary đã sắp giảm dần theo tháng
  const ytd = sum(past.filter(inYear));
  const yearAll = salary.filter(inYear);
  const plan = sum(yearAll);
  plan.future = yearAll.length - past.filter(inYear).length;
  const series = past.slice(0, 12).reverse().map(function (s) { return { month: s.month, net: s.calc.net, tax: s.calc.tax, ins: s.calc.insurance }; });
  return { savingsPrincipal: sPrincipal, savingsValue: sValue, termPrincipal: termPrincipal, termValue: termValue,
           demandBalance: demandBalance, demandAccounts: demandAccounts, monthlyInterestIncome: monthlyIncome, savingsByType: byType,
           investValue: portfolio.totals.value, investCost: portfolio.totals.cost, investUnrealized: portfolio.totals.unrealized,
           investRealized: portfolio.totals.realized, totalAssets: sValue + portfolio.totals.value, upcoming: upcoming, nextSavingsPayout: nextSavingsPayout_(active, today, cfg, periods), incoming: upcomingIncome_(active, salary, today, cfg, 365, periods), ladder: ladderEvents_(active, today, cfg, periods),
           latestSalary: past.length ? { month: past[0].month, net: past[0].calc.net, gross: past[0].calc.gross, tax: past[0].calc.tax } : null,
           ytd: ytd, yearPlan: plan, salarySeries: series };
}


// ===================== PHÂN TÍCH SỨC KHỎE TÀI CHÍNH BẰNG AI =====================
// Khóa API và tên model nằm trong Thuộc tính tập lệnh (Script Properties), KHÔNG nằm trong code hay trình duyệt:
//   AI_PROVIDER    = gemini (mặc định) hoặc anthropic
//   GEMINI_API_KEY / ANTHROPIC_API_KEY = khóa tương ứng
//   AI_MODEL       = (tùy chọn) tên model, để trống thì dùng mặc định bên dưới
const AI_DEFAULT_MODEL = { gemini: 'gemini-3.5-flash-lite', anthropic: 'claude-haiku-5-5' };

const AI_SYSTEM = [
  'Bạn là chuyên gia phân tích tài chính cá nhân, trả lời bằng tiếng Việt, giọng thân thiện và thẳng thắn.',
  'Bạn được cung cấp số liệu TỔNG HỢP từ một ứng dụng quản lý tài chính cá nhân (VND). Chỉ dùng số liệu được cung cấp, tuyệt đối không bịa thêm số.',
  'Chi tiêu hằng tháng gồm ngân sách do người dùng đặt và số thực chi do người dùng tự nhập (nếu có trong số liệu), không phải dữ liệu ngân hàng. Ứng dụng KHÔNG có dữ liệu về nợ, bảo hiểm nhân thọ, tài sản khác (nhà, xe...). Nếu cần những thứ đó để kết luận thì nói rõ là chưa đủ dữ liệu, đừng đoán.',
  'Trình bày bằng Markdown đơn giản với đúng 4 phần (tiêu đề ##): "Đánh giá chung" (1 câu kết luận: Tốt / Ổn / Cần chú ý, kèm 2-3 câu lý do), "Điểm mạnh", "Rủi ro và điều cần lưu ý", "Gợi ý hành động" (3-5 gạch đầu dòng, cụ thể, có con số khi có thể).',
  'Các góc nhìn nên cân nhắc nếu có dữ liệu: mức tiền khả dụng so với thu nhập, mức độ tập trung (một sổ tiết kiệm hay một mã đầu tư chiếm tỷ trọng lớn), tỷ trọng đầu tư rủi ro, lãi suất bình quân, các khoản sắp đáo hạn cần quyết định tái tục, độ ổn định thu nhập.',
  'Không khuyên mua hoặc bán một mã cụ thể. Không cần lời chào hay lời rào đón dài. Tối đa khoảng 350 từ.'
].join('\n');

function aiConfig_() {
  const p = PropertiesService.getScriptProperties();
  const provider = String(p.getProperty('AI_PROVIDER') || 'gemini').trim().toLowerCase();
  if (provider !== 'gemini' && provider !== 'anthropic') throw new Error('AI_PROVIDER phải là "gemini" hoặc "anthropic".');
  const key = String(p.getProperty(provider === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY') || '').trim();
  const model = String(p.getProperty('AI_MODEL') || AI_DEFAULT_MODEL[provider]).trim();
  return { provider: provider, key: key, model: model };
}

function aiReady_() {
  try { return !!aiConfig_().key; } catch (e) { return false; }
}

/** Số liệu tổng hợp gửi cho AI: KHÔNG có tên sổ, mã cổ phiếu, ghi chú */
function aiSummaryBuild_() {
  const b = bootstrap_(), d = b.dashboard;
  const round = function (x) { return Math.round(Number(x) || 0); };
  const pctOf = function (v, t) { return t > 0 ? Math.round(v / t * 1000) / 10 : 0; };
  const total = d.totalAssets || 0;
  const active = b.savings.filter(function (s) { return s.status !== 'closed'; });
  const term = active.filter(function (s) { return s.type !== 'DEMAND'; });
  const termP = term.reduce(function (a, s) { return a + (Number(s.principal) || 0); }, 0);
  const wRate = termP > 0 ? term.reduce(function (a, s) { return a + (Number(s.principal) || 0) * (Number(s.rate) || 0); }, 0) / termP : 0;
  const maxTerm = term.reduce(function (m, s) { return Math.max(m, Number(s.principal) || 0); }, 0);
  const maturing = term.filter(function (s) { return s.calc.daysToMaturity !== null && s.calc.daysToMaturity <= 90; })
    .sort(function (x, y) { return x.calc.daysToMaturity - y.calc.daysToMaturity; }).slice(0, 8)
    .map(function (s) { return { con_ngay: s.calc.daysToMaturity, so_tien: round(Number(s.principal) + (s.type === 'TERM_END' ? s.calc.totalInterest : 0)) }; });
  const pos = b.portfolio.positions.filter(function (p) { return !p.excluded; }), invTotal = b.portfolio.totals.value || 0;
  const maxPos = pos.reduce(function (m, p) { return Math.max(m, p.value); }, 0);
  const series = (d.salarySeries || []).slice(-6);
  const avgNet = series.length ? series.reduce(function (a, s) { return a + s.net; }, 0) / series.length : 0;
  const ls = d.latestSalary;
  // Chi tiêu: ngân sách tháng này so với thực chi, và tổng thực chi các tháng gần đây
  const curM = b.today.slice(0, 7), lowN = function (x) { return String(x || '').trim().toLowerCase(); };
  const spendIn = function (m) { return (b.spends || []).filter(function (r) { return r.month === m; }); };
  const bm = effectiveBudget_(b.expenses, curM), spCur = spendIn(curM);
  const spend = bm.order.reduce(function (a, k) { return a + bm.out[k].amount; }, 0);
  const byKhoan = bm.order.map(function (k) {
    const r = spCur.filter(function (x) { return lowN(x.name) === k; })[0];
    return { khoan: bm.out[k].name, ngan_sach: round(bm.out[k].amount), thuc_chi: r ? round(r.amount) : null };
  });
  const recent = [1, 2, 3].map(function (i) {
    const d0 = new Date(Date.UTC(Number(curM.slice(0, 4)), Number(curM.slice(5, 7)) - 1 - i, 1));
    const m = d0.getUTCFullYear() + '-' + ('0' + (d0.getUTCMonth() + 1)).slice(-2), rows = spendIn(m);
    if (!rows.length) return null;
    return { thang: m, tong_thuc_chi: round(rows.reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0)),
             theo_khoan: rows.map(function (r) { return { khoan: String(r.name), so_tien: round(r.amount) }; }) };
  }).filter(function (x) { return x; });
  // Include actual-only categories in the AI breakdown, as in the spending table.
  spCur.forEach(function (r) {
    if (!byKhoan.some(function (x) { return lowN(x.khoan) === lowN(r.name); })) {
      byKhoan.push({ khoan: String(r.name || '').trim(), ngan_sach: 0, thuc_chi: round(r.amount) });
    }
  });
  const chiTieu = (byKhoan.length || recent.length) ? {
    thang_nay: { thang: curM, tong_ngan_sach: round(byKhoan.reduce(function (a, x) { return a + x.ngan_sach; }, 0)),
                 tong_thuc_chi_da_nhap: round(spCur.reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0)), theo_khoan: byKhoan },
    cac_thang_truoc: recent } : null;
  return {
    ngay: b.today,
    tong_tai_san: round(total),
    ty_trong_phan_bo_pct: { tien_khong_ky_han: pctOf(d.demandBalance, total), tiet_kiem_co_ky_han: pctOf(d.termValue, total), dau_tu: pctOf(d.investValue, total) },
    tien_khong_ky_han: { so_du: round(d.demandBalance), so_tai_khoan: (d.demandAccounts || []).length,
                         du_cho_bao_nhieu_thang_luong_net: avgNet > 0 ? Math.round(d.demandBalance / avgNet * 10) / 10 : null },
    tiet_kiem_co_ky_han: { gia_tri_hien_tai: round(d.termValue), tong_goc: round(d.termPrincipal), so_so: term.length,
                           lai_suat_binh_quan_theo_goc_pct: Math.round(wRate * 100) / 100,
                           so_lon_nhat_pct_tong_tai_san: pctOf(maxTerm, total),
                           lai_nhan_trung_binh_moi_thang: round(d.monthlyInterestIncome),
                           sap_den_han_trong_90_ngay: maturing },
    dau_tu: { gia_tri: round(d.investValue), von: round(d.investCost),
              lai_lo_chua_chot_pct: d.investCost > 0 ? Math.round(d.investUnrealized / d.investCost * 1000) / 10 : 0,
              lai_lo_da_chot: round(d.investRealized), so_ma_dang_giu: pos.length,
              ma_lon_nhat_pct_danh_muc: pctOf(maxPos, invTotal) },
    chi_tieu: chiTieu,
    chi_tieu_hang_thang_uoc_tinh: spend > 0 ? { tong: round(spend),
      tien_khong_ky_han_du_cho_bao_nhieu_thang_chi_tieu: Math.round(d.demandBalance / spend * 10) / 10 } : null,
    luong: ls ? { thang_gan_nhat: ls.month, net_gan_nhat: round(ls.net), gross_gan_nhat: round(ls.gross), thue_gan_nhat: round(ls.tax),
                  net_trung_binh_6_thang: round(avgNet), luy_ke_nam_net: round(d.ytd.net), luy_ke_nam_thue: round(d.ytd.tax) } : null,
    khong_co_trong_du_lieu: ['no / khoan vay', 'bao hiem nhan tho', 'tai san khac (nha, xe...)']
  };
}

const AI_SUM_KEY = 'AI_SUMMARY_V2';
/** Tóm tắt dùng chung cho phân tích và chat: nhớ 5 phút, tự xóa ngay khi có thay đổi dữ liệu (xem api) để khỏi tính lại mỗi tin nhắn */
function aiSummary_() {
  // Đọc/ghi cache trong cùng khóa với thao tác ghi dữ liệu; không giữ khóa khi gọi AI.
  return withLock_(function () {
    let cache = null;
    try {
      cache = CacheService.getScriptCache();
      const hit = cache.get(AI_SUM_KEY);
      if (hit) { const o = JSON.parse(hit); if (o && o.ngay === today_()) return o; }
    } catch (e) { /* cache hỏng: tính lại */ }
    const s = aiSummaryBuild_();
    try { if (cache) cache.put(AI_SUM_KEY, JSON.stringify(s), 300); } catch (e) {}
    return s;
  }, true);
}

function aiCall_(cfg, system, user, opts) {
  // user: một chuỗi (1 lượt) hoặc mảng [{role:'user'|'assistant', text}] (hội thoại)
  const msgs = typeof user === 'string' ? [{ role: 'user', text: user }] : user;
  let url, headers, payload;
  if (cfg.provider === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cfg.model) + ':generateContent';
    headers = { 'x-goog-api-key': cfg.key };
    payload = { systemInstruction: { parts: [{ text: system }] }, contents: msgs.map(function (m) { return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] }; }),
                generationConfig: Object.assign({ maxOutputTokens: 4000 }, opts && opts.json ? { responseMimeType: 'application/json' } : {}) };   // không đặt temperature: các model Gemini 3.x từ chối tham số này
  } else {
    url = 'https://api.anthropic.com/v1/messages';
    headers = { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' };
    payload = { model: cfg.model, max_tokens: 1500, system: system, messages: msgs.map(function (m) { return { role: m.role, content: m.text }; }) };
  }
  let res;
  try {
    res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(payload), muteHttpExceptions: true, followRedirects: false });
  } catch (e) { throw new Error('Không thể kết nối dịch vụ AI. Hãy thử lại sau.'); }
  const code = res.getResponseCode(), body = res.getContentText();
  let j = null;
  try { j = JSON.parse(body); } catch (e) { /* không phải JSON */ }
  if (code < 200 || code >= 300) {
    const hint = (code === 400 || code === 404) ? ' Kiểm tra lại khóa API và tên model (thuộc tính AI_MODEL).' : (code === 401 || code === 403) ? ' Khóa API không đúng hoặc chưa được cấp quyền.' : (code === 429 ? ' Đã vượt giới hạn gọi, thử lại sau.' : '');
    throw new Error('AI (' + cfg.provider + ') báo lỗi ' + code + '.' + hint);
  }
  let text = '', cut = false;
  if (cfg.provider === 'gemini') {
    const c = j && j.candidates && j.candidates[0];
    if (!c || !c.content || !c.content.parts) throw new Error('AI không trả về nội dung hoặc yêu cầu bị chặn.');
    text = c.content.parts.filter(function (x) { return x.text && !x.thought; }).map(function (x) { return x.text; }).join('');
    cut = c.finishReason === 'MAX_TOKENS';
  } else {
    text = ((j && j.content) || []).filter(function (x) { return x.type === 'text'; }).map(function (x) { return x.text; }).join('');
    cut = j && j.stop_reason === 'max_tokens';
  }
  text = text.trim();
  if (cfg.key) text = text.split(cfg.key).join('[đã ẩn khóa API]');
  if (!text) throw new Error('AI trả về nội dung trống, hãy thử lại');
  return cut ? text + '\n\n(Câu trả lời bị cắt do giới hạn độ dài.)' : text;
}

function aiAnalyze_() {
  const cfg = aiConfig_();
  if (!cfg.key) throw new Error('Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README (Cài đặt dự án → Thuộc tính tập lệnh).');
  // Chống bấm liên tục: mỗi lần gọi tốn tiền / hạn mức
  const cache = CacheService.getUserCache();
  if (cache.get('AI_BUSY')) throw new Error('Vừa gọi AI xong, hãy đợi khoảng 20 giây rồi thử lại');
  cache.put('AI_BUSY', '1', 20);
  try {
    const summary = aiSummary_();
    const user = 'Số liệu tài chính tổng hợp (JSON, đơn vị VND):\n' + JSON.stringify(summary, null, 1) + '\n\nHãy phân tích sức khỏe tài chính hiện tại theo đúng yêu cầu.';
    const text = aiCall_(cfg, AI_SYSTEM, user);
    return { text: text, summary: summary, provider: cfg.provider, model: cfg.model };
  } catch (e) {
    cache.remove('AI_BUSY');
    throw e;
  }
}


// ===================== CHAT VỚI AI =====================
const AI_CHAT_SYSTEM = [
  'Bạn là trợ lý tài chính cá nhân trong một ứng dụng quản lý tài chính (đơn vị VND), trả lời bằng tiếng Việt, ngắn gọn, thân thiện, thẳng thắn.',
  'Dưới đây là SỐ LIỆU TỔNG HỢP mới nhất của người dùng (JSON). Chỉ dùng số liệu này để trả lời về tình hình của họ; không bịa số. Nếu câu hỏi cần dữ liệu không có (nợ, bảo hiểm, tài sản khác, tên sổ, mã cổ phiếu cụ thể...) thì nói rõ là ứng dụng không có, và hỏi lại hoặc trả lời ở mức nguyên tắc chung.',
  'Có thể tính toán, so sánh, giải thích các khái niệm (lãi suất, thuế thu nhập cá nhân, quỹ dự phòng...). Khi trả lời có con số, nêu cách tính ngắn gọn.',
  'Không khuyên mua hoặc bán một mã cụ thể; với quyết định lớn, nhắc đây chỉ là tham khảo, không thay thế tư vấn chuyên nghiệp.',
  'Mặc định trả lời dưới 150 từ, dùng gạch đầu dòng khi liệt kê, có thể dùng **in đậm** cho ý chính. Không chào hỏi dài dòng.'
].join('\n');

/** p.messages: [{role:'user'|'assistant', text}] - lịch sử hội thoại do trình duyệt giữ, tối đa 12 lượt gần nhất */
function aiChat_(p) {
  const cfg = aiConfig_();
  if (!cfg.key) throw new Error('Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README (Cài đặt dự án → Thuộc tính tập lệnh).');
  let msgs = (p && p.messages ? p.messages : []).slice(-12).map(function (m) {
    return { role: m && m.role === 'assistant' ? 'assistant' : 'user', text: String(m && m.text || '').trim().slice(0, 2000) };
  }).filter(function (m) { return m.text; });
  // Hội thoại phải bắt đầu bằng lượt của người dùng, xen kẽ và kết thúc bằng câu hỏi
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const merged = [];
  msgs.forEach(function (m) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.text += '\n' + m.text; else merged.push({ role: m.role, text: m.text });
  });
  if (!merged.length || merged[merged.length - 1].role !== 'user') throw new Error('Hãy nhập câu hỏi');
  // Chống bấm gửi liên tiếp
  const cache = CacheService.getUserCache();
  if (cache.get('AI_CHAT_BUSY')) throw new Error('AI đang xử lý câu trước, đợi vài giây rồi gửi lại');
  cache.put('AI_CHAT_BUSY', '1', 4);
  try {
    const summary = aiSummary_();
    const system = AI_CHAT_SYSTEM + '\n\nSố liệu tổng hợp (JSON):\n' + JSON.stringify(summary);
    const text = aiCall_(cfg, system, merged);
    return { text: text, provider: cfg.provider, model: cfg.model };
  } finally {
    cache.remove('AI_CHAT_BUSY');
  }
}


// ===================== MÔ PHỎNG "NẾU..." BẰNG AI =====================
// AI chỉ làm 2 việc: (1) chuyển câu mô tả thành các giả định có cấu trúc (JSON), (2) diễn giải kết quả.
// Mọi con số do hàm simulate_ tính (cùng công thức với thẻ "Tiền sắp nhận"), không để AI tự tính.

function aiSimParseSystem_(today) {
  return [
    'Bạn chuyển một câu mô tả tình huống tài chính cá nhân (tiếng Việt) thành JSON giả định để một chương trình tính dòng tiền. CHỈ trả về một đối tượng JSON, không giải thích, không markdown.',
    'Hôm nay là ' + today + '. "offset" là số tháng tính từ tháng hiện tại: 0 = tháng ' + today.slice(0, 7) + ' (đang diễn ra), 1 = tháng sau, 2 = hai tháng sau...',
    'Tiền VND, viết thành số nguyên (1 triệu = 1000000, 1 tỷ = 1000000000, 100k = 100000). Số dương = tiền vào, số âm = tiền ra.',
    'Các trường (chỉ ghi trường nào kịch bản có thay đổi, bỏ qua trường còn lại):',
    '- months: số tháng mô phỏng (1-36). Mặc định 12; nếu kịch bản kéo dài hơn thì đặt dài hơn.',
    '- salaryChangePct: % thay đổi lương hợp đồng (tăng là số dương, giảm là số âm); salaryFromOffset: bắt đầu từ offset nào (mặc định 1).',
    '- incomeStop: {"fromOffset": số, "months": số tháng, hoặc null nếu kéo dài đến hết kỳ} khi mất toàn bộ thu nhập từ lương (nghỉ việc, nghỉ không lương...).',
    '- spendChangePct: % thay đổi chi tiêu hằng tháng so với hiện tại; spendFromOffset: từ offset nào (mặc định 1).',
    '- recurring: mảng khoản thu/chi lặp hằng tháng [{"label","amountPerMonth","fromOffset","months"(null = đến hết kỳ)}]. Ví dụ thêm thu nhập phụ 5 triệu/tháng: amountPerMonth 5000000; thêm tiền học của con 3 triệu/tháng: -3000000.',
    '- oneOffs: mảng khoản một lần [{"label","offset","amount"}]. Ví dụ mua xe 300 triệu sau 3 tháng: {"label":"mua xe","offset":3,"amount":-300000000}.',
    '- newTermDeposits: mảng gửi thêm sổ tiết kiệm có kỳ hạn, lãi cuối kỳ [{"offset","amount"(số dương),"ratePct","termMonths"}].',
    '- renewMaturities: true nếu các sổ tiết kiệm đáo hạn được tái tục (gốc không quay về tài khoản không kỳ hạn).',
    '- summary: 1 câu tóm tắt kịch bản bằng tiếng Việt.',
    'Nếu câu mô tả thiếu thông tin bắt buộc (ví dụ gửi tiết kiệm mà không nói lãi suất, kỳ hạn hoặc số tiền) hoặc không phải tình huống tài chính cá nhân, trả về {"error": "câu hỏi lại ngắn gọn bằng tiếng Việt"}.'
  ].join('\n');
}

const AI_SIM_EXPLAIN = [
  'Bạn là trợ lý tài chính cá nhân, trả lời bằng tiếng Việt, thẳng thắn, ngắn gọn.',
  'Bạn nhận được JSON gồm: câu hỏi gốc của người dùng, các giả định đã áp dụng, và KẾT QUẢ mô phỏng dòng tiền do chương trình tính (tiền khả dụng = số dư tiền không kỳ hạn, theo từng tháng, so giữa "giữ nguyên" và "theo kịch bản").',
  'Chỉ dùng số liệu trong JSON, không tự thêm số khác (chỉ cộng/trừ/chia đơn giản từ các số đã cho). Viết tiền dạng "x triệu" / "x tỷ" cho dễ đọc, tháng dạng yyyy-MM.',
  'Trình bày Markdown đơn giản đúng 3 phần (tiêu đề ##): "Kết luận" (trả lời thẳng câu hỏi trong 1-2 câu), "Điều đáng chú ý" (2-4 gạch đầu dòng: tháng thấp nhất, tháng bắt đầu âm nếu có, chênh lệch cuối kỳ), "Gợi ý" (2-3 gạch đầu dòng cụ thể).',
  'Nếu tien_khoa_them > 0: nói rõ khoản đó không mất đi mà chuyển sang sổ tiết kiệm/tái tục nên không nằm trong tiền khả dụng. Nếu chi tiêu cơ sở bằng 0 hoặc thiếu dữ liệu chi tiêu, nhắc kết quả sẽ lạc quan.',
  'Không khuyên mua hoặc bán mã cụ thể. Không chào hỏi dài dòng. Tối đa khoảng 220 từ.'
].join('\n');

function extractJson_(t) {
  const s = String(t || '').trim();
  const a = s.indexOf('{'), z = s.lastIndexOf('}');
  if (a < 0 || z <= a) throw new Error('AI không hiểu được tình huống, hãy diễn đạt lại rõ hơn');
  try { return JSON.parse(s.slice(a, z + 1)); } catch (e) { throw new Error('AI trả về kết quả không đọc được, hãy thử lại hoặc diễn đạt lại'); }
}

function simNum_(v, lo, hi, dflt) {
  if (v === null || v === undefined || v === '') return dflt;
  const n = Number(v);
  if (!isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}
function simOff_(v, dflt, N) { return Math.round(simNum_(v, 0, N, dflt)); }
function simMonthsOrNull_(v) { return (v === null || v === undefined || v === '') ? null : Math.round(simNum_(v, 1, 36, 1)); }

/** Làm sạch JSON do AI trả về: ép kiểu, giới hạn khoảng giá trị, bỏ phần thừa. Ném lỗi nếu không có thay đổi nào. */
function simSanitize_(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  if (r.error) throw new Error(String(r.error).slice(0, 300));
  const N = Math.round(simNum_(r.months, 1, 36, 12));
  const sc = { months: N, summary: String(r.summary || '').slice(0, 300), renewMaturities: r.renewMaturities === true,
    salaryChangePct: simNum_(r.salaryChangePct, -100, 500, 0), salaryFromOffset: simOff_(r.salaryFromOffset, 1, N),
    spendChangePct: simNum_(r.spendChangePct, -100, 500, 0), spendFromOffset: simOff_(r.spendFromOffset, 1, N),
    incomeStop: null, recurring: [], oneOffs: [], newTermDeposits: [] };
  const st = r.incomeStop;
  if (st && typeof st === 'object') sc.incomeStop = { fromOffset: simOff_(st.fromOffset, 1, N), months: simMonthsOrNull_(st.months) };
  (Array.isArray(r.recurring) ? r.recurring : []).slice(0, 5).forEach(function (x) {
    const a = x ? Math.round(simNum_(x.amountPerMonth, -1e11, 1e11, 0)) : 0;
    if (!a) return;
    sc.recurring.push({ label: String(x.label || '').slice(0, 60), amountPerMonth: a, fromOffset: simOff_(x.fromOffset, 1, N), months: simMonthsOrNull_(x.months) });
  });
  (Array.isArray(r.oneOffs) ? r.oneOffs : []).slice(0, 8).forEach(function (x) {
    const a = x ? Math.round(simNum_(x.amount, -1e12, 1e12, 0)) : 0;
    if (!a) return;
    sc.oneOffs.push({ label: String(x.label || '').slice(0, 60), offset: simOff_(x.offset, 1, N), amount: a });
  });
  (Array.isArray(r.newTermDeposits) ? r.newTermDeposits : []).slice(0, 3).forEach(function (x) {
    const a = x ? Math.round(simNum_(x.amount, 0, 1e12, 0)) : 0;
    const term = x ? Math.round(simNum_(x.termMonths, 1, 120, 0)) : 0;
    const rate = x ? simNum_(x.ratePct, 0, 100, -1) : -1;
    if (!a || !term || rate < 0) return;
    sc.newTermDeposits.push({ offset: simOff_(x.offset, 1, N), amount: a, ratePct: rate, termMonths: term });
  });
  const changed = sc.salaryChangePct !== 0 || sc.spendChangePct !== 0 || sc.incomeStop || sc.recurring.length || sc.oneOffs.length || sc.newTermDeposits.length || sc.renewMaturities;
  if (!changed) throw new Error('Chưa nhận ra thay đổi cụ thể nào trong câu mô tả (số tiền, tỷ lệ %, thời điểm...). Hãy diễn đạt rõ hơn, ví dụ: "nếu tôi nghỉ việc 6 tháng".');
  return sc;
}

function fmtVnd_(n) {
  const x = Math.round(Number(n) || 0);
  return (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
}

function describeScenario_(sc, labels) {
  const L = function (k) { return labels[Math.min(k, labels.length - 1)]; };
  const dur = function (from, months) { return months === null ? 'từ tháng ' + L(from) + ' đến hết kỳ mô phỏng' : months + ' tháng từ tháng ' + L(from); };
  const out = ['Mô phỏng ' + sc.months + ' tháng, từ ' + labels[0] + ' đến ' + labels[labels.length - 1] + (sc.summary ? ' · ' + sc.summary : '')];
  if (sc.salaryChangePct) out.push('Lương hợp đồng ' + (sc.salaryChangePct > 0 ? 'tăng ' : 'giảm ') + Math.abs(sc.salaryChangePct) + '% từ tháng ' + L(sc.salaryFromOffset) + ' (thuế và bảo hiểm tính lại)');
  if (sc.incomeStop) out.push('Không có lương trong ' + dur(sc.incomeStop.fromOffset, sc.incomeStop.months));
  if (sc.spendChangePct) out.push('Chi tiêu hằng tháng ' + (sc.spendChangePct > 0 ? 'tăng ' : 'giảm ') + Math.abs(sc.spendChangePct) + '% từ tháng ' + L(sc.spendFromOffset));
  sc.recurring.forEach(function (x) { out.push((x.amountPerMonth > 0 ? 'Thu thêm ' : 'Chi thêm ') + fmtVnd_(Math.abs(x.amountPerMonth)) + '/tháng' + (x.label ? ' (' + x.label + ')' : '') + ', ' + dur(x.fromOffset, x.months)); });
  sc.oneOffs.forEach(function (x) { out.push((x.amount > 0 ? 'Nhận ' : 'Chi ') + fmtVnd_(Math.abs(x.amount)) + (x.label ? ' (' + x.label + ')' : '') + ' vào tháng ' + L(x.offset)); });
  sc.newTermDeposits.forEach(function (x) { out.push('Gửi thêm sổ ' + fmtVnd_(x.amount) + ' vào tháng ' + L(x.offset) + ', kỳ hạn ' + x.termMonths + ' tháng, lãi ' + x.ratePct + '%/năm (lãi cuối kỳ)'); });
  if (sc.renewMaturities) out.push('Các sổ tiết kiệm đáo hạn được tái tục: gốc không quay về tiền khả dụng (lãi vẫn nhận)');
  return out;
}

/** Tổng ngân sách một tháng (cùng quy tắc "dòng có từ-tháng muộn hơn thắng" như trình duyệt) */
// Shared effective budget rule for AI summary and simulation (latest start month wins).
function effectiveBudget_(expenses, m) {
  const out = Object.create(null), order = [];
  (expenses || []).filter(function (x) { return x.status !== 'paused' && (!x.from || String(x.from) <= m) && (!x.to || m <= String(x.to)); })
    .sort(function (a, c) { return String(a.from || '').localeCompare(String(c.from || '')); })
    .forEach(function (x) {
      const k = String(x.name || '').trim().toLowerCase();
      if (!(k in out)) order.push(k);
      out[k] = { name: String(x.name || '').trim(), amount: Number(x.amount) || 0 };
    });
  return { out: out, order: order };
}
function simBudgetTotal_(expenses, m) {
  const b = effectiveBudget_(expenses, m);
  return b.order.reduce(function (a, k) { return a + b.out[k].amount; }, 0);
}

/**
 * Dòng tiền tiền khả dụng (số dư không kỳ hạn) theo tháng, từ tháng hiện tại đến N tháng sau.
 * Thu: các khoản trong upcomingIncome_ (lương net, lãi sau thuế, gốc đáo hạn). Chi: chi tiêu cơ sở mỗi tháng.
 * Trả về cả đường "giữ nguyên" và đường "theo kịch bản" để so sánh.
 */
function simulate_(b, sc) {
  const N = sc.months, today = b.today, curM = today.slice(0, 7), cfg = b.config;
  const monthOf = function (k) { return fmtDate_(addMonths_(parseDate_(curM + '-01'), k)).slice(0, 7); };
  const labels = [], idx = {};
  for (let k = 0; k <= N; k++) { labels.push(monthOf(k)); idx[labels[k]] = k; }

  const active = b.savings.filter(function (s) { return s.status !== 'closed'; });
  const periods = b.periods || readAll_('period');
  const inc = upcomingIncome_(active, b.salary, today, cfg, (N + 1) * 31 + 1, periods);
  const byMonth = {};
  b.salary.forEach(function (s) { byMonth[s.month] = s; });
  const latest = b.salary.filter(function (s) { return String(s.month) <= curM; })[0] || b.salary[0] || null;

  // Chi tiêu cơ sở/tháng: trung bình thực chi 3 tháng gần nhất có dữ liệu, không có thì dùng ngân sách tháng này (giống thẻ Chi tiêu)
  const spendIn = function (m) { return (b.spends || []).filter(function (r) { return r.month === m; }); };
  let sumA = 0, cnt = 0;
  for (let i = 1; i <= 3; i++) {
    const rows = spendIn(monthOf(-i));
    if (rows.length) { sumA += rows.reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0); cnt++; }
  }
  const avgA = cnt ? sumA / cnt : 0, budgetNow = simBudgetTotal_(b.expenses, curM);
  const S0 = cnt && avgA > 0 ? avgA : budgetNow;
  const basisText = cnt && avgA > 0 ? 'trung bình thực chi ' + cnt + ' tháng gần nhất' : (budgetNow > 0 ? 'theo ngân sách tháng này' : 'chưa có dữ liệu chi tiêu');
  // Tháng hiện tại chỉ còn phần chưa chi: có số thực chi đã nhập thì lấy cơ sở trừ đi, không thì theo số ngày còn lại
  const curActual = spendIn(curM).reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0);
  const dim = new Date(Date.UTC(Number(curM.slice(0, 4)), Number(curM.slice(5, 7)), 0)).getUTCDate();
  const dayNow = Number(today.slice(8, 10));
  const remaining0 = curActual > 0 ? Math.max(0, S0 - curActual) : S0 * (dim - dayNow) / dim;

  const zeros = function () { const a = []; for (let k = 0; k <= N; k++) a.push(0); return a; };
  const flowB = zeros(), flowS = zeros(), spendB = zeros(), spendS = zeros(), adj = zeros();
  let renewed = 0, locked = 0;

  const stopped = function (k) {
    const st = sc.incomeStop;
    return !!st && k >= st.fromOffset && (st.months === null || k < st.fromOffset + st.months);
  };
  const salaryNet = function (e, k) {
    if (stopped(k)) return 0;
    if (sc.salaryChangePct !== 0 && k >= sc.salaryFromOffset) {
      const rec = byMonth[e.month] || latest;
      if (!rec) return e.net;
      const c = JSON.parse(JSON.stringify(rec)); delete c.calc;
      const f = 1 + sc.salaryChangePct / 100;
      c.base = (Number(c.base) || 0) * f;
      if (Number(c.insBase) > 0) c.insBase = Number(c.insBase) * f;
      if (e.estimated) c.bonus = 0;
      c.month = e.month;
      return calcSalary_(c, cfgFor_(cfg, periods, e.month)).net;
    }
    return e.net;
  };
  inc.events.forEach(function (e) {
    const k = idx[String(e.date).slice(0, 7)];
    if (k === undefined) return;
    const amt = e.kind === 'salary' ? e.net : (e.interest + e.principal);
    flowB[k] += amt;
    if (e.kind === 'salary') flowS[k] += salaryNet(e, k);
    else if (e.kind === 'maturity' && sc.renewMaturities) { flowS[k] += e.interest; renewed += e.principal; }
    else flowS[k] += amt;
  });
  for (let k = 0; k <= N; k++) {
    spendB[k] = k === 0 ? remaining0 : S0;
    spendS[k] = spendB[k] * (k >= sc.spendFromOffset ? 1 + sc.spendChangePct / 100 : 1);
  }
  sc.recurring.forEach(function (x) {
    for (let k = x.fromOffset; k <= N; k++) {
      if (x.months !== null && k >= x.fromOffset + x.months) break;
      adj[k] += x.amountPerMonth;
    }
  });
  sc.oneOffs.forEach(function (x) { adj[x.offset] += x.amount; });
  sc.newTermDeposits.forEach(function (d) {
    adj[d.offset] -= d.amount;
    const back = d.offset + d.termMonths;
    if (back <= N) {
      const keep = 1 - savingsPayoutTaxRate_(cfg, periods, labels[back]) / 100;
      adj[back] += d.amount + d.amount * d.ratePct / 100 * d.termMonths / 12 * keep;
    } else locked += d.amount;
  });

  const startCash = Number(b.dashboard.demandBalance) || 0;
  let cb = startCash, cs = startCash;
  const base = [], scn = [];
  for (let k = 0; k <= N; k++) {
    cb += flowB[k] - spendB[k];
    cs += flowS[k] - spendS[k] + adj[k];
    base.push(Math.round(cb)); scn.push(Math.round(cs));
  }
  const minOf = function (a) {
    let mi = 0;
    a.forEach(function (v, i) { if (v < a[mi]) mi = i; });
    return { value: a[mi], month: labels[mi] };
  };
  const firstNeg = function (a) { const i = a.findIndex(function (v) { return v < 0; }); return i >= 0 ? labels[i] : null; };
  const assumptions = [
    'Tiền khả dụng = số dư các tài khoản không kỳ hạn hiện tại (' + fmtVnd_(startCash) + '), không tính lãi của loại này',
    'Thu vào: lương net (tháng chưa nhập được ước tính theo tháng gần nhất, không gồm thưởng), lãi tiết kiệm sau khấu trừ theo cấu hình tháng nhận, gốc hoàn lại khi sổ đáo hạn',
    'Chi tiêu cơ sở ' + fmtVnd_(S0) + '/tháng (' + basisText + '); tháng hiện tại chỉ tính phần còn lại',
    'Danh mục đầu tư giữ nguyên, không tính lãi/lỗ; không có nợ hay khoản chi khác ngoài những gì ứng dụng đang có'
  ];
  if (!(S0 > 0)) assumptions.push('Chưa có dữ liệu chi tiêu nên coi chi tiêu = 0, kết quả sẽ lạc quan. Hãy nhập ngân sách/thực chi ở tab Chi tiêu');
  return {
    months: labels, base: base, scn: scn, assumptions: assumptions,
    stats: { startCash: Math.round(startCash), endBase: base[N], endScn: scn[N], diffEnd: scn[N] - base[N],
             minScn: minOf(scn), minBase: minOf(base), firstNegScn: firstNeg(scn), firstNegBase: firstNeg(base),
             monthlySpend: Math.round(S0), tienKhoaThem: Math.round(locked + renewed) }
  };
}

function aiSimulate_(p) {
  const cfg = aiConfig_();
  if (!cfg.key) throw new Error('Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README (Cài đặt dự án → Thuộc tính tập lệnh).');
  const text = String(p && p.text || '').trim();
  if (!text) throw new Error('Hãy mô tả tình huống bạn muốn mô phỏng');
  if (text.length > 600) throw new Error('Mô tả quá dài (tối đa 600 ký tự)');
  const cache = CacheService.getUserCache();
  if (cache.get('AI_SIM_BUSY')) throw new Error('Vừa chạy mô phỏng xong, hãy đợi khoảng 15 giây rồi thử lại');
  cache.put('AI_SIM_BUSY', '1', 15);
  try {
    const raw = extractJson_(aiCall_(cfg, aiSimParseSystem_(today_()), text, { json: true }));
    const sc = simSanitize_(raw);
    const b = bootstrap_();
    const result = simulate_(b, sc);
    const assumptions = describeScenario_(sc, result.months);
    const payload = {
      cau_hoi_goc: text,
      gia_dinh_da_ap_dung: assumptions,
      gia_dinh_co_dinh: result.assumptions,
      ket_qua: {
        thang: result.months, tien_kha_dung_giu_nguyen: result.base, tien_kha_dung_theo_kich_ban: result.scn,
        hien_tai: result.stats.startCash, cuoi_ky_giu_nguyen: result.stats.endBase, cuoi_ky_theo_kich_ban: result.stats.endScn,
        thap_nhat_theo_kich_ban: result.stats.minScn, thap_nhat_giu_nguyen: result.stats.minBase,
        thang_dau_tien_am_theo_kich_ban: result.stats.firstNegScn, thang_dau_tien_am_giu_nguyen: result.stats.firstNegBase,
        chi_tieu_co_so_moi_thang: result.stats.monthlySpend, tien_khoa_them: result.stats.tienKhoaThem
      }
    };
    const explain = aiCall_(cfg, AI_SIM_EXPLAIN, JSON.stringify(payload));
    return { text: explain, scenario: sc, assumptions: assumptions, result: result, provider: cfg.provider, model: cfg.model };
  } catch (e) {
    cache.remove('AI_SIM_BUSY');
    throw e;
  }
}
