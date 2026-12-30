# Brief layout: Trang "Tổng quan" cho chủ doanh nghiệp (KVY Ops)

> Dán toàn bộ file này cho Cowork. Cowork làm **mockup layout**. Duyệt xong mới chuyển sang Claude Code để code vào web.

## 1. Bối cảnh

- KVY Ops là web quản lý marketing nội bộ của KVY Technology (kvytechnology.com, công ty phần mềm B2B).
- Người xem trang này: **chủ doanh nghiệp**. Họ không có nhiều thời gian cho marketing, chỉ thỉnh thoảng mở ra xem, phần lớn trên điện thoại.
- Trong **30 giây**, trang phải trả lời được 3 câu:
  1. Marketing có đang mang về khách không? (kết quả)
  2. Team đang làm gì, có đúng kế hoạch không? (tiến độ)
  3. Có gì tôi cần can thiệp không? (cảnh báo)
- Trang này **không dành cho người làm SEO**: không bảng URL dài, không thuật ngữ kỹ thuật.

## 2. Yêu cầu chung

- Ngôn ngữ: tiếng Việt, câu ngắn, lời thường.
  - Thay thuật ngữ: impression → "lượt thấy trên Google", click → "lượt vào web từ Google", session → "lượt truy cập", key event → "liên hệ", CTR / TTFB / schema → không dùng.
- **Trực quan**: ưu tiên biểu đồ, thanh tiến độ, màu trạng thái. Chữ chỉ để giải thích ngắn.
- Mỗi con số đều có:
  - so sánh với kỳ trước (▲ / ▼ kèm %)
  - màu trạng thái: xanh = tốt, vàng = theo dõi, đỏ = cần xử lý
- Chỉ dùng các loại biểu đồ mà **Chart.js** vẽ được: line, bar, stacked bar, doughnut, thanh tiến độ, sparkline. Không dùng bản đồ, sankey hay 3D.
- Có 2 bản: **desktop 1280px** và **mobile 390px**.

## 3. Màu & font (theo web hiện tại)

| Vai trò | Mã màu |
|---|---|
| Nền | `#f6f7f9` |
| Thẻ | `#ffffff` |
| Chữ | `#14171f` |
| Chữ phụ | `#6b7280` |
| Viền | `#e5e7eb` |
| Màu chính | `#2f5bea` (nền nhạt `#eaf0ff`) |
| Tốt | `#16a34a` (nền `#dcfce7`) |
| Theo dõi | `#d97706` (nền `#fef3c7`) |
| Xấu | `#dc2626` (nền `#fee2e2`) |
| Kênh | Google `#5b7bb5`, Blog `#2f5bea`, LinkedIn `#0a66c2`, Facebook `#7c3aed`, Truy cập `#4f8a5b` |

- Font: system-ui (như web hiện tại).
- Thẻ bo góc 12px, viền mảnh, không đổ bóng đậm.

## 4. Các khối (thứ tự trên desktop)

**A. Đầu trang**
- Tiêu đề "Tổng quan marketing".
- Chọn kỳ: Tuần này / Tháng này / Quý này.
- Dòng nhỏ "Cập nhật 06:00 hôm nay".

**B. Câu tóm tắt (1 dòng, có màu nền theo trạng thái)**
- Ví dụ: "Tuần này ổn: có 3 liên hệ mới (+1), lượt vào web từ Google tăng 8%, 1 việc trễ hạn."

**C. 5 thẻ số chính (1 hàng)**

Mỗi thẻ gồm: số lớn, ▲▼ % so với kỳ trước, sparkline 8 tuần, 1 dòng giải thích.
1. Liên hệ / lead
2. Lượt vào web từ Google
3. Lượt thấy trên Google
4. Được AI nhắc đến (ChatGPT, Gemini, AI Overviews…)
5. Sức khoẻ website: điểm 0–100, vẽ dạng đồng hồ (gauge, bằng doughnut nửa vòng)

**D. Mục tiêu quý**
- 3–4 thanh tiến độ, mỗi thanh có: đã đạt / chỉ tiêu, vạch "đúng tiến độ" theo số ngày đã qua, và nhãn dự báo "Kịp" hoặc "Có nguy cơ trễ".
- Ví dụ các chỉ tiêu: lead, lượt vào web, số bài viết, số bài social.

**E. Hàng 2 cột**
- Trái (rộng 2/3): xu hướng 12 tuần.
  - Cột = liên hệ / lead.
  - Đường = lượt vào web từ Google (trục phải).
- Phải (1/3): "Khách đến từ đâu".
  - Doughnut: Google, AI, Mạng xã hội, Truy cập trực tiếp, Khác.
  - Kèm chú thích % bên cạnh.

**F. Cần anh/chị chú ý**
- Tối đa 3 thẻ cảnh báo (đỏ hoặc vàng). Mỗi thẻ có: vấn đề (1 câu), ảnh hưởng (1 câu), team đang làm gì / cần sếp quyết gì.
- Khi không có gì: 1 thẻ xanh "Mọi thứ ổn, không cần can thiệp".
- Làm **cả 2 trạng thái** để duyệt.

**G. Team tuần này**
- 3 số đếm: Đã xong / Đang làm / Trễ hạn (trễ hạn màu đỏ).
- Stacked bar ngang theo kênh: SEO, Social, Website, Khác.
- Danh sách 5 việc mới xong: tên việc, người làm, ngày.
- Danh sách bài mới đăng: tiêu đề, kênh, ngày, nút mở link.

**H. Phễu khách**
- Phễu ngang 4 bậc: Lượt truy cập → Liên hệ → Lead đạt chuẩn → Khách ký hợp đồng.
- Mỗi bậc có số lượng và % chuyển sang bậc sau.
- Làm thêm trạng thái **"Chưa đo được"**: hiện tại web chưa cài đo chuyển đổi. Hiện bậc mờ kèm dòng "Cần cài đo liên hệ trên GA4 — team đang xử lý".

**I. Chân trang**
- Dòng nhỏ ghi nguồn số liệu (Google Search Console, Google Analytics 4, Ahrefs, kế hoạch team) và giờ cập nhật.

## 5. Bản mobile (390px)

- Thứ tự khối: B → C → F → D → E → G → H.
- Khối C: 2 thẻ / hàng, thẻ "Sức khoẻ" chiếm cả hàng.
- Biểu đồ E: rút còn 8 tuần.
- Không có bảng nào phải cuộn ngang.

## 6. Dữ liệu mẫu

Dùng số **giả, ghi rõ "Số liệu mẫu"**, cỡ hợp lý với một công ty B2B nhỏ:
- 2–6 liên hệ / tuần
- 150–250 lượt vào web từ Google / tuần
- 40.000–60.000 lượt thấy / tuần
- 20–30 lượt AI nhắc đến
- Sức khoẻ website 64–72
- 12–20 việc / tuần

## 7. Cowork cần giao lại

1. **Một file HTML tự chạy**: CSS viết trong file, Chart.js lấy qua CDN, gồm cả bản desktop và mobile (2 khung cạnh nhau, hoặc nút chuyển). Có đủ các trạng thái ở khối F và H.
2. **Một đoạn ghi chú ngắn**: các lựa chọn thiết kế và chỗ còn băn khoăn cần duyệt.

## 8. Ghi chú cho Claude Code (không cần Cowork làm)

- Đặt thành trang mặc định cho member, trước các trang Report hiện có. Admin vẫn vào được mọi trang.
- Lấy số từ các bảng đang có:
  - `kvy_metrics_daily`: gsc.*, ga4.*, ahrefs.*, audit
  - `kvy_gsc_weekly`, `kvy_ga4_weekly`
  - `kvy_leads`
  - task / Trello
- Chỉ tiêu quý: bảng hoặc setting mới, admin nhập trong Cài đặt.
- Cảnh báo khối F: dùng quy tắc cố định (không gọi AI), ví dụ: lượt vào web giảm > 20%, sức khoẻ website < 60, có việc trễ hạn, liên hệ = 0 trong 2 tuần.
