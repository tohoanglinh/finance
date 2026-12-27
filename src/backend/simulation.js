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
