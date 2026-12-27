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
