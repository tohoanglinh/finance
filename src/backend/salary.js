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

