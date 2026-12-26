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
  if (provider !== 'gemini' && provider !== 'anthropic') throw new Error('AI_PROVIDER phải là "gemini" hoặc "anthropic" (đang là "' + provider + '")');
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
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(payload), muteHttpExceptions: true });
  const code = res.getResponseCode(), body = res.getContentText();
  let j = null;
  try { j = JSON.parse(body); } catch (e) { /* không phải JSON */ }
  if (code < 200 || code >= 300) {
    const em = j && j.error ? (j.error.message || JSON.stringify(j.error)) : body;
    const hint = (code === 400 || code === 404) ? ' Kiểm tra lại khóa API và tên model (thuộc tính AI_MODEL).' : (code === 401 || code === 403) ? ' Khóa API không đúng hoặc chưa được cấp quyền.' : (code === 429 ? ' Đã vượt giới hạn gọi, thử lại sau.' : '');
    throw new Error('AI (' + cfg.provider + ') báo lỗi ' + code + ': ' + String(em).slice(0, 300) + '.' + hint);
  }
  let text = '', cut = false;
  if (cfg.provider === 'gemini') {
    const c = j && j.candidates && j.candidates[0];
    if (!c || !c.content || !c.content.parts) throw new Error('AI không trả về nội dung' + (j && j.promptFeedback && j.promptFeedback.blockReason ? ' (bị chặn: ' + j.promptFeedback.blockReason + ')' : ''));
    text = c.content.parts.filter(function (x) { return x.text && !x.thought; }).map(function (x) { return x.text; }).join('');
    cut = c.finishReason === 'MAX_TOKENS';
  } else {
    text = ((j && j.content) || []).filter(function (x) { return x.type === 'text'; }).map(function (x) { return x.text; }).join('');
    cut = j && j.stop_reason === 'max_tokens';
  }
  text = text.trim();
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


