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

/**
 * Kỳ nhận lãi tiết kiệm có kỳ hạn gần nhất (cả lãi hàng tháng lẫn lãi cuối kỳ).
 * Số tiền lãi đã nhân (1 - thuế%) với thuế mặc định 5%. Gốc (nếu hoàn trả đúng ngày đó) tách riêng, không bị trừ thuế.
 */
function nextSavingsPayout_(active, today, cfg) {
  const tr = Number(cfg && cfg.savingsTaxRate);
  const taxRate = isNaN(tr) ? 5 : tr;
  const keep = 1 - taxRate / 100;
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
    events.push({ name: s.name, type: s.type, date: date, gross: interest, net: Math.round(interest * keep),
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
  first.taxRate = taxRate;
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
  const tr = Number(cfg && cfg.savingsTaxRate), taxRate = isNaN(tr) ? 5 : tr, keep = 1 - taxRate / 100;
  const t = parseDate_(today);
  const events = [];
  const add = function (e) {
    const days = daysBetween_(t, parseDate_(e.date));
    if (days < 0 || days > H) return;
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
          add({ kind: last ? 'maturity' : 'interest', name: s.name, date: x.date, interest: Math.round(x.interest * keep), principal: last ? P : 0 });
        });
      } else {
        if (!Number.isInteger(term) || term < 1 || term > 1200) return;
        const start = parseDate_(s.startDate), mi = Math.round(P * r / 12);
        for (let k = 1; k <= term; k++) {
          const last = k === term;
          add({ kind: last ? 'maturity' : 'interest', name: s.name, date: fmtDate_(addMonths_(start, k)), interest: Math.round(mi * keep), principal: last ? P : 0 });
        }
      }
    } else if (s.type === 'TERM_END' && c.maturityDate) {
      add({ kind: 'maturity', name: s.name, date: c.maturityDate, interest: Math.round((Number(c.totalInterest) || 0) * keep), principal: P });
    }
  });
  const periods = salary.length ? (periodRows || readAll_('period')) : [];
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
function ladderEvents_(active, today, cfg) {
  const r = upcomingIncome_(active, [], today, cfg, 1830);   // không truyền lương nên chỉ còn các khoản từ sổ tiết kiệm
  return { taxRate: r.taxRate, events: r.events.map(function (e) { return { kind: e.kind, name: e.name, date: e.date, interest: e.interest, principal: e.principal }; }) };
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
           investRealized: portfolio.totals.realized, totalAssets: sValue + portfolio.totals.value, upcoming: upcoming, nextSavingsPayout: nextSavingsPayout_(active, today, cfg), incoming: upcomingIncome_(active, salary, today, cfg, 365, periods), ladder: ladderEvents_(active, today, cfg),
           latestSalary: past.length ? { month: past[0].month, net: past[0].calc.net, gross: past[0].calc.gross, tax: past[0].calc.tax } : null,
           ytd: ytd, yearPlan: plan, salarySeries: series };
}


