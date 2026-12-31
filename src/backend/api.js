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

