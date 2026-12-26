function remove_(ent, keyVal) {
  if (!Object.prototype.hasOwnProperty.call(SCHEMA, ent)) throw new Error('Thực thể không hợp lệ');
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

