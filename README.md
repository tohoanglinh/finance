# Quản lý tài chính cá nhân (Google Apps Script)

## Phát triển và bảo trì

### Tự cập nhật mã nguồn (không cần AI)

1. Cài Git và Node.js 22 trở lên. Lần đầu, mở Terminal và tải repository:

   ```sh
   git clone https://github.com/tohoanglinh/finance.git
   cd finance
   ```

2. Trước mỗi lần sửa, lấy mã mới nhất và tạo nhánh riêng (đổi tên nhánh cho mỗi lần cập nhật):

   ```sh
   git switch master
   git pull --ff-only origin master
   git switch -c fix/my-update
   ```

3. Mở thư mục bằng trình soạn thảo (ví dụ VS Code). Sửa giao diện trong `src/frontend/` hoặc xử lý dữ liệu trong `src/backend/`. **Không sửa trực tiếp `Code.gs` hoặc `Index.html`** vì đây là các tệp được tạo tự động. Xem [kiến trúc](ARCHITECTURE.md) và [quy ước thuật ngữ](TERMINOLOGY.md).

4. Tạo lại tệp triển khai và kiểm thử (không cần cài thêm gói npm):

   ```sh
   node scripts/build-apps-script.js
   node --test tests/*.test.js
   node scripts/build-apps-script.js --check
   ```

5. Nếu kiểm thử đều đạt, lưu và đẩy thay đổi lên GitHub:

   ```sh
   git status
   git add src Code.gs Index.html tests
   git diff --cached
   git commit -m "Describe your changes"
   git push -u origin fix/my-update
   ```

   Thêm riêng các tệp khác nếu cần. Không commit khóa API, OAuth credentials hoặc dữ liệu tài chính.

6. Trên GitHub, tạo Pull Request từ nhánh của bạn vào `master`. Chờ **Finance checks** đạt rồi bấm **Merge pull request**.
7. Mở [Actions → Deploy Apps Script](https://github.com/tohoanglinh/finance/actions) và kiểm tra lần chạy tự động thành công. Sau đó tải lại đường dẫn `/dev` hiện có. Không cần chạy clasp hoặc dán mã vào Apps Script. Nếu triển khai lỗi, xem nhật ký và [DEPLOYMENT.md](DEPLOYMENT.md) trước khi thử lại.

## Cài đặt mới (không áp dụng cho dự án hiện có)

1. Tạo Google Sheet mới (sheets.new), đặt tên tùy ý.
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Trong trình soạn thảo:
   - Đổi tên file `Code.gs` có sẵn thì dán toàn bộ nội dung file **Code.gs** vào.
   - Bấm **+ → HTML**, đặt tên đúng là `Index`, dán nội dung file **Index.html**.
   - (Tùy chọn) Bật **Cài đặt dự án → Hiển thị tệp kê khai appsscript.json**, rồi dán nội dung file **appsscript.json**.
4. Bấm **Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web**
   - Thực thi dưới tên: **Tôi**
   - Ai có quyền truy cập: **Chỉ mình tôi**
5. Cấp quyền khi được hỏi, mở đường link ứng dụng web. Các sheet dữ liệu tự được tạo ở lần mở đầu tiên.

Với dự án hiện có, dùng quy trình GitHub Actions trong [DEPLOYMENT.md](DEPLOYMENT.md); không tạo lại dự án, bảng tính hoặc đường dẫn triển khai. Chỉ cập nhật bản `/exec` khi cần phát hành phiên bản chính thức.

## Dữ liệu

Dữ liệu nằm trong các trang tính `TietKiem`, `GiaoDichDauTu`, `GiaHienTai`, `Luong`, `CauHinh`, `ChiTieu`, `ThucChi` và `GiaiDoan`. Tên trang tính, tiêu đề cột và mã dữ liệu được giữ nguyên để tương thích với dữ liệu hiện có.

Khi nhập hoặc xóa chi thực tế, ứng dụng kiểm tra bản ghi hiện tại để tránh ghi đè dữ liệu mới từ một tab cũ. Nếu nhập số tiền không hợp lệ, ứng dụng khôi phục số tiền đã lưu; chỉ xóa khi bạn thực sự để trống ô. Nếu có xung đột, ứng dụng giữ lại thông tin thao tác chưa lưu để bạn tải lại trang và kiểm tra trước khi nhập lại. Sau khi nâng cấp, hãy tải lại các tab Finance đang mở. Kiểm tra này không khóa thao tác chỉnh sửa trực tiếp trong Google Sheets.

## Giao diện và tốc độ

- Sau khi tải dữ liệu, ứng dụng chỉ vẽ tab đang mở; các tab khác được vẽ khi bạn chọn. Khi chưa có dữ liệu mới, chuyển lại tab đã mở không cần vẽ lại hoặc gọi máy chủ.
- Lịch sử giao dịch trong tab Đầu tư hiển thị tối đa 25 dòng mỗi trang, có tìm kiếm theo mã hoặc ngày. Bộ lọc chỉ thay đổi phần hiển thị; toàn bộ giao dịch vẫn được dùng để tính danh mục.
- Dữ liệu vẫn được lấy từ bảng tính khi mở hoặc cập nhật ứng dụng. Ứng dụng hiển thị trạng thái tải/cập nhật ở giao diện; không lưu dữ liệu tài chính vào bộ nhớ cục bộ.

## Công thức

- Tiền gửi không kỳ hạn: chỉ lưu số dư hiện tại, bạn cập nhật thủ công bằng nút "Cập nhật số dư". Lãi suất là tùy chọn, chỉ dùng để ước tính (gốc × lãi suất × số ngày / 365 từ lần cập nhật gần nhất) và không cộng vào số dư. Cập nhật nhanh dùng ngày hiện tại theo múi giờ bảng tính và chỉ ghi số dư/ngày cập nhật; nếu dữ liệu tài khoản đã đổi, hãy tải lại trang và kiểm tra trước khi lưu lại.
- Có kỳ hạn, lãi cuối kỳ: lãi = gốc × lãi suất × số tháng / 12.
- Có kỳ hạn, lãi hằng tháng: mỗi tháng = gốc × lãi suất / 12.
- Lịch tiền dự kiến nhận: ứng dụng sử dụng tỷ lệ khấu trừ lãi tiết kiệm theo tham số `savingsTaxRate` có hiệu lực trong tháng đến hạn nhận lãi (kể cả giai đoạn cấu hình riêng). Đây là giá trị cấu hình dùng để ước tính, không phải kết luận về nghĩa vụ thuế. Lãi ước tính đã nhận được xác định theo ngày thanh toán, không phải dữ liệu đối soát ngân hàng.
- Đầu tư: giá vốn bình quân gia quyền (gồm phí mua); thuế bán 0,1% tự tính theo loại tài sản (sửa ở CauHinh).
- NAV tự động cho DCDE và VCBF-BCF (mã lưu cũ VCBF được hiển thị là VCBF-BCF; không đổi mã trong giao dịch cũ): nếu đang nắm giữ chứng chỉ quỹ (loại FUND), bấm **⚡ Lấy giá tự động** hoặc **NAV** cạnh mã trong tab Đầu tư. DCDE dùng [Dragon Capital](https://dautu.dragoncapital.com.vn/bang-gia-chung-chi-quy), VCBF-BCF dùng [CafeF](https://cafef.vn/du-lieu/chung-chi-quy/vcbf-bcf.chn) (nguồn dữ liệu thứ cấp). Sau lần thành công, ứng dụng tự kiểm tra khi mở nếu chưa cập nhật kỳ định giá ngày hiện tại, có giới hạn 30 phút. Lưu chính xác NAV/CCQ và ngày định giá vào các cột giá hiện có; không tính ngày tải trang là ngày định giá. Khi nguồn lỗi, quá 14 ngày, có dữ liệu mới hơn hoặc đang chỉnh sửa, giữ giá đã lưu. Sửa giá thủ công để tạm chuyển sang nhập tay; bấm NAV để lấy lại nguồn. Không cần AI, khóa API hay thay đổi bảng tính. NAV không phải giá khớp lệnh mua/bán tại thời điểm hiện tại.
- Mã loại trừ: tham số `excludeSymbols` (mặc định `NXPI`, cổ phiếu RSU) liệt kê các mã không cộng vào giá trị danh mục, lãi/lỗ và tổng tài sản; mã vẫn hiện trong bảng danh mục và vẫn tính giá vốn, lãi/lỗ riêng. Sửa trong sheet `CauHinh` hoặc thêm giai đoạn.
- Lương: tính thu nhập trước thuế, bảo hiểm (gross) và thu nhập thực nhận (net) theo các tham số thuế và bảo hiểm có hiệu lực trong tháng; các giá trị mặc định có thể điều chỉnh.

## Giai đoạn áp dụng

Dùng khi quy định thay đổi theo thời gian (biểu thuế, giảm trừ gia cảnh, trần BHXH...). Ở tab **Cài đặt**, bấm **+ Thêm giai đoạn**: biểu mẫu hiển thị mọi tham số, điền sẵn giá trị của tháng liền trước tháng bắt đầu để tham khảo; bạn chọn "Từ tháng" và (tùy chọn) "Đến hết tháng", rồi sửa các ô cần đổi. Mỗi tham số thay đổi được lưu thành một dòng trong sheet `GiaiDoan`; bấm **Sửa** ở dòng đó để chỉnh riêng. Sau tháng kết thúc, tham số quay về giá trị trước đó (giai đoạn trước hoặc giá trị gốc trong sheet `CauHinh`).

Bảng giai đoạn hiển thị 10 dòng mỗi trang, mới nhất trước. Ô **Tra cứu nhanh theo giai đoạn** cho chọn một khoảng thời gian (VD 2024-07 → 2025-12): bảng lọc theo khoảng đó và hiện toàn bộ cài đặt áp dụng trong giai đoạn, ghi rõ tham số nào do giai đoạn thay đổi. Hoặc chọn một tháng bất kỳ ở ô **xem cài đặt tại tháng**.

## Lưu ý

- Mức trần BHXH từ 07/2026 (50,6 triệu) và lương tối thiểu vùng là các tham số, chỉnh bằng cách thêm giai đoạn ở tab Cài đặt, hãy đối chiếu với thông báo của BHXH nơi bạn đóng.
- Thuế bán chứng chỉ quỹ: mặc định tính 0,1%; chỉnh `sellTaxTypes` nếu quỹ của bạn xử lý khác.
- Ứng dụng chỉ mang tính tham khảo, không thay thế quyết toán thuế chính thức.

## Phân tích bằng AI (tùy chọn)

Nút **✨ Phân tích ngay** ở mục AI gửi số liệu tổng hợp cho một mô hình AI và hiện nhận xét về sức khỏe tài chính. Khóa API chỉ nằm ở máy chủ Apps Script, không nằm trong code hay trình duyệt.

1. Lấy khóa API: **Gemini** tại Google AI Studio, hoặc **Anthropic** tại console của Anthropic.
2. Trong Apps Script: **Cài đặt dự án** (biểu tượng bánh răng) → **Thuộc tính tập lệnh** → **Thêm thuộc tính tập lệnh**:
   - `AI_PROVIDER` = `gemini` (mặc định) hoặc `anthropic`
   - `GEMINI_API_KEY` hoặc `ANTHROPIC_API_KEY` = khóa của bạn
   - `AI_MODEL` (tùy chọn) = tên mô hình. Để trống thì dùng mặc định `gemini-3.5-flash-lite` hoặc `claude-haiku-5-5`. Nếu báo lỗi mô hình, vào trang danh sách mô hình của nhà cung cấp, lấy đúng tên mô hình hiện hành rồi điền vào đây.
3. Dán `appsscript.json` mới (đã có thêm quyền `script.external_request`), triển khai phiên bản mới và cấp quyền lại khi được hỏi.

### Hỏi đáp với AI

Khung **Hỏi đáp với AI** ở mục AI, ngay dưới phần phân tích, cho bạn hỏi tự do (VD "tiền không kỳ hạn đủ chi tiêu mấy tháng?", "tháng này tôi chi vượt khoản nào?"). Dùng chung khóa API và mô hình ở trên, không cần cấu hình thêm. Enter để gửi, Shift+Enter để xuống dòng. Mỗi câu hỏi gửi kèm số liệu tổng hợp mới nhất và tối đa 12 tin nhắn gần nhất của cuộc trò chuyện; cuộc trò chuyện chỉ nằm trên trang, tải lại là mất. Mỗi lần gửi tính một lượt gọi API (có thể tốn hạn mức/tiền).

Quyền riêng tư: chỉ gửi số liệu tổng hợp (không có tên sổ, mã cổ phiếu, ghi chú); tên các khoản chi tiêu bạn tự đặt (ví dụ: Điện, nước, Con cái) có được gửi kèm số liệu ngân sách và thực chi; bấm "Dữ liệu đã gửi cho AI" dưới kết quả để xem chính xác những gì đã gửi. Hỏi đáp sử dụng cùng số liệu này và gửi lịch sử hội thoại gần nhất; nội dung mô tả kịch bản và kết quả tổng hợp cũng được gửi khi mô phỏng. Tránh đưa thông tin nhận dạng cá nhân vào tên khoản chi hoặc câu hỏi. Với Gemini, gói miễn phí (chưa bật thanh toán) cho phép Google dùng dữ liệu gửi lên để cải thiện sản phẩm và người đánh giá có thể đọc; hãy đọc điều khoản hiện hành của nhà cung cấp trước khi gửi số liệu tài chính thật.


### Kiểm tra dữ liệu và quyền riêng tư

Xem [SECURITY.md](SECURITY.md) để chạy công cụ kiểm tra tính toàn vẹn dữ liệu trong Cài đặt và xem phạm vi bảo mật, quyền riêng tư. Công cụ chỉ đọc, không tự sửa dữ liệu.
