# Finance — quy ước thuật ngữ / terminology

Giao diện ưu tiên tiếng Việt; giữ thuật ngữ tiếng Anh trong ngoặc khi cần giải thích, hoặc khi đó là tên riêng, mã kỹ thuật hay mã định danh. Không dịch hoặc đổi tên dữ liệu đã lưu do người dùng nhập.

| English | Thuật ngữ giao diện | Ý nghĩa trong ứng dụng |
| --- | --- | --- |
| Gross income | Thu nhập trước thuế, bảo hiểm (gross) | Tổng thu nhập, gồm các khoản miễn thuế nếu có |
| Net income | Thu nhập thực nhận (net) | Tổng thu nhập trừ bảo hiểm và thuế TNCN theo công thức hiện có |
| Taxable income | Thu nhập chịu thuế | Tổng thu nhập trừ khoản miễn thuế |
| Tax base | Thu nhập tính thuế | Thu nhập sau các khoản giảm trừ và bảo hiểm theo công thức |
| Demand deposit | Tiền gửi không kỳ hạn | Số dư người dùng nhập; lãi ước tính không cộng vào số dư |
| Term deposit | Tiền gửi có kỳ hạn | Gốc và lãi tích lũy ước tính |
| Maturity date | Ngày đáo hạn | Ngày kết thúc kỳ hạn |
| Accrued interest | Lãi tích lũy ước tính | Lãi tạm tính tại ngày hiện tại |
| Estimated interest received | Lãi ước tính đã nhận | Ước tính từ các ngày thanh toán đã qua, không xác nhận giao dịch ngân hàng |
| Expected receipts | Tiền dự kiến nhận | Lương, gốc đáo hạn và lãi theo tỷ lệ khấu trừ cấu hình |
| Realized gain/loss | Lãi/lỗ đã thực hiện | Lãi/lỗ từ giao dịch đã bán |
| Unrealized gain/loss | Lãi/lỗ chưa thực hiện | Lãi/lỗ ước tính theo giá hiện tại |
| Weighted average cost | Giá vốn bình quân gia quyền | Giá vốn bình quân theo số lượng |
| Budget | Ngân sách | Hạn mức chi tiêu do người dùng nhập |
| Actual spending | Chi thực tế | Số tiền chi đã nhập, không phải giao dịch ngân hàng |
| Available cash balance | Số dư tiền khả dụng | Số dư tiền không kỳ hạn trong mô phỏng dòng tiền |
| Scenario | Kịch bản | Giả định dùng để mô phỏng |

Dùng “hằng tháng”, “ví dụ”, “nhập thủ công”, “đã tất toán” và “dự kiến” nhất quán. “Chi thực tế” chỉ là nhãn giao diện; tên trang tính `ThucChi`, tiêu đề cột, mã enum, khóa API và khóa JSON hiện có không đổi. Các mã tiền tệ, ETF, RSU, Google Finance, provider/model và tham số cấu hình giữ nguyên khi là tên hoặc mã kỹ thuật.

Thông báo AI cần phân biệt dữ liệu tổng hợp với nội dung người dùng nhập: tên khoản chi có thể được gửi; tên sổ, mã tài sản và ghi chú trong bảng tính không nằm trong bản tổng hợp. Nội dung câu hỏi hoặc mô tả kịch bản được gửi theo chức năng đã chọn.

Các thông tin thuế, bảo hiểm và lãi trong giao diện mô tả công thức và cấu hình hiện có, không khẳng định nghĩa vụ pháp lý hay xác nhận tiền đã nhận.
