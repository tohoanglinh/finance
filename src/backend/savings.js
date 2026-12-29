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

