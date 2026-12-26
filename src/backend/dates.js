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

