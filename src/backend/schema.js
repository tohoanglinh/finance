/**
 * QUẢN LÝ TÀI CHÍNH CÁ NHÂN - Google Apps Script
 * - Tiết kiệm: không kỳ hạn / có kỳ hạn lãi cuối kỳ / có kỳ hạn lãi hàng tháng
 * - Đầu tư: cổ phiếu, chứng chỉ quỹ, ETF, khác (giá vốn bình quân gia quyền)
 * - Lương: gross -> net, bảo hiểm, thuế TNCN lũy tiến từng phần (5 bậc)
 * Dữ liệu lưu trong Google Sheets (tự tạo khi chạy lần đầu).
 */

// ===================== CẤU TRÚC DỮ LIỆU =====================
const SCHEMA = {
  savings: {
    sheet: 'TietKiem',
    cols: [['id', 'ID'], ['name', 'Ngân hàng / Tên sổ'], ['type', 'Loại'], ['principal', 'Số tiền gốc'],
           ['rate', 'Lãi suất %/năm'], ['startDate', 'Ngày gửi'], ['termMonths', 'Kỳ hạn (tháng)'],
           ['status', 'Trạng thái'], ['note', 'Ghi chú'], ['schedule', 'Lịch trả lãi thực tế']],
    text: ['id', 'startDate', 'schedule']
  },
  tx: {
    sheet: 'GiaoDichDauTu',
    cols: [['id', 'ID'], ['date', 'Ngày'], ['symbol', 'Mã'], ['assetType', 'Loại tài sản'], ['side', 'Mua/Bán'],
           ['qty', 'Số lượng'], ['price', 'Giá'], ['fee', 'Phí'], ['note', 'Ghi chú'],
           ['currency', 'Tiền tệ (trống = VND)'], ['fxRate', 'Tỷ giá sang VND']],
    text: ['id', 'date', 'currency']
  },
  price: {
    sheet: 'GiaHienTai',
    cols: [['symbol', 'Mã'], ['price', 'Giá hiện tại'], ['updated', 'Cập nhật'],
           ['auto', 'Mã Google Finance (trống = nhập tay)'], ['fx', 'Tiền tệ gốc (trống = VND)'],
           ['fxNow', 'Tỷ giá hiện tại sang VND (tự động)']],
    key: 'symbol',
    text: ['updated', 'auto', 'fx']
  },
  salary: {
    sheet: 'Luong',
    cols: [['id', 'ID'], ['month', 'Tháng'], ['base', 'Lương HĐ (+PC tính BH)'], ['allowance', 'Phụ cấp chịu thuế'],
           ['bonus', 'Thưởng'], ['exempt', 'Thu nhập miễn thuế'], ['dependents', 'Số người phụ thuộc'],
           ['otherDeduction', 'Giảm trừ khác'], ['insBase', 'Lương đóng BH (trống = lương HĐ)'], ['note', 'Ghi chú']],
    text: ['id', 'month']
  },
  // Chi tiêu ước tính hàng tháng (đối chiếu với số dư tiết kiệm không kỳ hạn)
  expense: {
    sheet: 'ChiTieu',
    cols: [['id', 'ID'], ['name', 'Khoản chi'], ['amount', 'Ngân sách / tháng'], ['status', 'Trạng thái (active/paused)'], ['note', 'Ghi chú'],
           ['from', 'Áp dụng từ tháng (trống = từ đầu)'], ['to', 'Đến hết tháng (trống = không giới hạn)']],
    text: ['id', 'from', 'to']
  },
  // Chi tiêu thực tế: mỗi khoản mỗi tháng một dòng
  spend: {
    sheet: 'ThucChi',
    cols: [['id', 'ID'], ['month', 'Tháng'], ['name', 'Khoản chi'], ['amount', 'Thực chi'], ['note', 'Ghi chú']],
    text: ['id', 'month', 'name']
  },
  // Giai đoạn áp dụng: từ tháng "from" đến hết tháng "to" (trống = không giới hạn), tham số "key" (trong CauHinh) đổi sang "value"
  // Cột "to" đặt cuối cùng để sheet GiaiDoan tạo từ phiên bản cũ tự được bổ sung cột mới
  period: {
    sheet: 'GiaiDoan',
    cols: [['id', 'ID'], ['from', 'Áp dụng từ tháng'], ['key', 'Tham số'], ['value', 'Giá trị mới'], ['note', 'Ghi chú'],
           ['to', 'Đến hết tháng (trống = không giới hạn)']],
    text: ['id', 'from', 'key', 'value', 'to']
  }
};

// Các cột số: luôn ghi vào Sheet dưới dạng số (không để Sheets tự đoán theo locale)
const NUMERIC = {
  savings: ['principal', 'rate', 'termMonths'],
  tx: ['qty', 'price', 'fee', 'fxRate'],
  price: ['price', 'fxNow'],
  expense: ['amount'],
  spend: ['amount'],
  salary: ['base', 'allowance', 'bonus', 'exempt', 'dependents', 'otherDeduction', 'insBase']
};

// Giai đoạn mẫu tạo sẵn lần đầu: [từ tháng, tham số, giá trị, ghi chú]
const DEFAULT_PERIODS = [
  ['2026-07', 'capSocial', '50600000', 'Trần BHXH/BHYT từ 07/2026 (20 x mức tham chiếu 2,53 triệu)']
];
// Các tham số dạng chữ (không phải số)
const TEXT_KEYS = ['taxBrackets', 'regionMin', 'sellTaxTypes', 'excludeSymbols'];

// Tiền tố ID dễ đọc theo từng loại bản ghi: TK-001, DT-001, LG-001, AD-001
const ID_PREFIX = { savings: 'TK', tx: 'DT', salary: 'LG', period: 'AD', expense: 'CT', spend: 'TC' };

const CONFIG_SHEET = 'CauHinh';
// [key, value, mô tả]
const DEFAULT_CONFIG = [
  ['personalDeduction', '15500000', 'Giảm trừ gia cảnh bản thân (đ/tháng) - từ kỳ tính thuế 2026'],
  ['dependentDeduction', '6200000', 'Giảm trừ mỗi người phụ thuộc (đ/tháng) - từ kỳ tính thuế 2026'],
  ['defaultDependents', '0', 'Số người phụ thuộc mặc định khi nhập lương'],
  ['bhxhRate', '8', 'BHXH người lao động (%)'],
  ['bhytRate', '1.5', 'BHYT người lao động (%)'],
  ['bhtnRate', '1', 'BHTN người lao động (%)'],
  ['capSocial', '46800000', 'Trần lương đóng BHXH/BHYT gốc (20 x mức tham chiếu 2,34 triệu). Từ 07/2026 đã đổi bằng mục Giai đoạn áp dụng'],
  ['region', '1', 'Vùng lương tối thiểu (1-4) để tính trần BHTN'],
  ['regionMin', '1:5310000,2:4730000,3:4140000,4:3700000', 'Lương tối thiểu vùng 2026 (vùng:số tiền)'],
  ['unempCapMultiplier', '20', 'Trần BHTN = số lần lương tối thiểu vùng'],
  ['taxBrackets', '10000000:5,30000000:10,60000000:20,100000000:30,inf:35',
    'Biểu thuế lũy tiến THÁNG: giới hạn trên:thuế suất %. Phân tách bằng dấu phẩy'],
  ['sellTaxRate', '0.1', 'Thuế bán chứng khoán (% trên giá trị bán)'],
  ['sellTaxTypes', 'STOCK,ETF,FUND', 'Các loại tài sản chịu thuế bán (STOCK, ETF, FUND, OTHER)'],
  ['excludeSymbols', 'NXPI', 'Các mã KHÔNG tính vào giá trị danh mục / tổng tài sản (VD cổ phiếu RSU), cách nhau bằng dấu phẩy. Vẫn hiện trong bảng danh mục, chỉ không cộng vào các tổng'],
  ['savingsTaxRate', '5', 'Thuế khấu trừ (%) trên lãi tiết kiệm có kỳ hạn, dùng cho thẻ "Lãi tiết kiệm sắp nhận" ở Tổng quan']
];

