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

