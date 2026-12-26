// ===================== CHAT VỚI AI =====================
const AI_CHAT_SYSTEM = [
  'Bạn là trợ lý tài chính cá nhân trong một ứng dụng quản lý tài chính (đơn vị VND), trả lời bằng tiếng Việt, ngắn gọn, thân thiện, thẳng thắn.',
  'Dưới đây là SỐ LIỆU TỔNG HỢP mới nhất của người dùng (JSON). Chỉ dùng số liệu này để trả lời về tình hình của họ; không bịa số. Nếu câu hỏi cần dữ liệu không có (nợ, bảo hiểm, tài sản khác, tên sổ, mã cổ phiếu cụ thể...) thì nói rõ là ứng dụng không có, và hỏi lại hoặc trả lời ở mức nguyên tắc chung.',
  'Có thể tính toán, so sánh, giải thích các khái niệm (lãi suất, thuế thu nhập cá nhân, quỹ dự phòng...). Khi trả lời có con số, nêu cách tính ngắn gọn.',
  'Không khuyên mua hoặc bán một mã cụ thể; với quyết định lớn, nhắc đây chỉ là tham khảo, không thay thế tư vấn chuyên nghiệp.',
  'Mặc định trả lời dưới 150 từ, dùng gạch đầu dòng khi liệt kê, có thể dùng **in đậm** cho ý chính. Không chào hỏi dài dòng.'
].join('\n');

/** p.messages: [{role:'user'|'assistant', text}] - lịch sử hội thoại do trình duyệt giữ, tối đa 12 lượt gần nhất */
function aiChat_(p) {
  const cfg = aiConfig_();
  if (!cfg.key) throw new Error('Chưa thiết lập khóa API. Xem mục "Phân tích bằng AI" trong README (Cài đặt dự án → Thuộc tính tập lệnh).');
  let msgs = (p && p.messages ? p.messages : []).slice(-12).map(function (m) {
    return { role: m && m.role === 'assistant' ? 'assistant' : 'user', text: String(m && m.text || '').trim().slice(0, 2000) };
  }).filter(function (m) { return m.text; });
  // Hội thoại phải bắt đầu bằng lượt của người dùng, xen kẽ và kết thúc bằng câu hỏi
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const merged = [];
  msgs.forEach(function (m) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.text += '\n' + m.text; else merged.push({ role: m.role, text: m.text });
  });
  if (!merged.length || merged[merged.length - 1].role !== 'user') throw new Error('Hãy nhập câu hỏi');
  // Chống bấm gửi liên tiếp
  const cache = CacheService.getUserCache();
  if (cache.get('AI_CHAT_BUSY')) throw new Error('AI đang xử lý câu trước, đợi vài giây rồi gửi lại');
  cache.put('AI_CHAT_BUSY', '1', 4);
  try {
    const summary = aiSummary_();
    const system = AI_CHAT_SYSTEM + '\n\nSố liệu tổng hợp (JSON):\n' + JSON.stringify(summary);
    const text = aiCall_(cfg, system, merged);
    return { text: text, provider: cfg.provider, model: cfg.model };
  } finally {
    cache.remove('AI_CHAT_BUSY');
  }
}


