# Giới hạn dịch vụ bên thứ 3 và cách tránh

Mục tiêu: web luôn chạy dưới **50% giới hạn** của mọi dịch vụ, để còn dư khi bấm tay hoặc khi dịch vụ hạ giới hạn.
Con số dưới đây là mức tham khảo. Mỗi giai đoạn khi nối nguồn phải đọc lại tài liệu chính thức và cập nhật bảng này. Mọi ngưỡng chặn đặt trong `kvy_settings.limits` để chỉnh không cần sửa code.

## Nguyên tắc chung (áp dụng cho mọi nguồn)

1. **Gom về 1 lần/ngày lúc 06:00.** Màn hình chỉ đọc Supabase, không bao giờ gọi API bên ngoài khi mở trang.
2. **Đồng bộ tăng dần.** Chỉ lấy dữ liệu từ lần thành công gần nhất (`kvy_sync_log`). Lần đầu backfill chia nhỏ qua nhiều ngày.
3. **Đếm lượt dùng.** Bảng `kvy_usage (service, day, units)`. Trước mỗi lần gọi, job kiểm tra: tới 50% ngưỡng thì chỉ làm phần bắt buộc, tới 80% thì dừng nguồn đó và báo Slack. Thanh bên trái hiện mức dùng.
4. **Nút bấm tay có thời gian chờ** (Worker kiểm tra): Trello 2 phút, Sheets 5 phút, sao lưu 10 phút, Giao Claude theo hàng đợi.
5. **Gặp lỗi 429/503:** chờ theo `Retry-After` hoặc lùi dần (2s, 4s, 8s), tối đa 3 lần, rồi bỏ qua nguồn đó. Các nguồn khác vẫn chạy.
6. **Gọi theo lô:** batchGet/batchUpdate, `per_page=100`, một request lấy cả board, không gọi từng dòng.

## Từng dịch vụ

| Dịch vụ | Giới hạn cần để ý (tham khảo) | Mức dùng dự kiến | Cách tránh chạm |
|---|---|---|---|
| **Supabase Free** | DB 500 MB, egress 5 GB/tháng; **project tạm dừng sau ~7 ngày không hoạt động** | DB < 20 MB/năm; mỗi lần mở web < 1 MB | Job 06:00 ghi mỗi ngày nên project không bị dừng. Frontend chỉ tải `metrics_daily` 400 ngày gần nhất. Bảng `work_log` lưu trữ >1 năm sang Sheets. |
| **Cloudflare Pages / Workers Free** | Pages 500 build/tháng; Workers 100k request/ngày, CPU 10 ms/request | < 200 request/ngày | Worker chỉ chuyển tiếp lệnh, không xử lý nặng. Build chỉ khi push `main`. |
| **GitHub Actions** | Repo private: ~2.000 phút/tháng (repo public không giới hạn). Cron có thể trễ 5-30 phút | Sync 06:00 ~5 phút/ngày = ~150 phút/tháng | **Claude là phần tốn nhất**: cache cài đặt, gộp nhiều task vào 1 lần chạy (hàng đợi chạy mỗi lần tối đa 5 task), trần 1.000 phút/tháng cho Claude. Đọc số phút đã dùng qua API và hiện ở thanh bên. |
| **Claude (gói đang dùng)** | Giới hạn theo cửa sổ 5 giờ và theo tuần | Vài task/ngày | Cache theo hash input (không chạy lại cùng yêu cầu). Chỉ gửi field cần thiết. Model nhỏ cho QC/việc ngắn, model lớn chỉ cho blog. Trần token tháng trong Cài đặt (cảnh báo 80%, chặn 100%). Không tự chạy, chỉ khi bấm (trừ QC hằng ngày gộp 1 lần). |
| **Claude in Chrome** | Trừ vào hạn mức gói Claude; site có thể chặn truy cập tự động | 1 lần/tuần | Chạy tuần 1 lần, đọc ít trang, không bấm/nhập gì trên LinkedIn/Meta ngoài trang thống kê. |
| **Google Search Console API** | Search Analytics: ~1.200 query/phút; **URL Inspection: ~2.000/ngày/property** | ~10 query/ngày; inspection ≤ 150/ngày | Lấy theo ngày mới, `rowLimit` vừa đủ. Inspection chỉ cho trang mới/đổi, xoay vòng, trần 500/ngày. |
| **GA4 Data API** | 200.000 Core tokens/ngày và 40.000/giờ mỗi Standard property; 14.000/giờ mỗi project-property | ~10 request/ngày | Gộp nhiều metric trong 1 `batchRunReports`, chỉ lấy ngày mới. |
| **Google Sheets API** | ~300 read/phút/project, ~60 request/phút/user; 10 triệu ô/file | Vài request/ngày | `spreadsheets.get` 1 lần cho mỗi file plan, đọc theo ranges với field mask để lấy cả giá trị và gid. Sao lưu: chỉ ghi dòng mới/đổi (upsert theo ngày + id), mỗi bảng 1 request. Dữ liệu >2 năm chuyển sang file lưu trữ. |
| **Trello API** | ~100 request/10 giây/token | ~5 request/ngày | 1 request lấy cả board (lists + cards). Nút tay chờ 2 phút. |
| **Slack API** | Giới hạn theo tier; app ngoài Marketplace bị giới hạn chặt cho `conversations.history` | 1 lần đọc/ngày + vài tin báo lỗi | Báo lỗi qua Incoming Webhook (không tính lượt đọc). Lead: đọc 1 lần/ngày với `oldest` = lần trước. Nếu bị giới hạn, chuyển sang đọc lead trực tiếp từ form WordPress. |
| **WordPress REST** | Giới hạn do hosting/plugin bảo mật (VD Wordfence) | 1-2 request/ngày | `modified_after` + `per_page=100`. Dùng Application Password và báo hosting whitelist IP nếu cần. |
| **Website crawler (tự viết)** | Tự gây tải cho website của mình | ~150 trang/ngày | Đọc sitemap, tối đa 2 request đồng thời, nghỉ 500 ms giữa các request, User-Agent riêng, tôn trọng `robots.txt`. |
| **LinkedIn / Meta** | Chưa dùng API (chờ duyệt) | 0 | Dùng Claude in Chrome tuần 1 lần như trên. |

## Theo dõi
- `kvy_sync_log`: mỗi nguồn mỗi lần chạy (ok, số request, thời gian).
- `kvy_usage`: lượt dùng theo ngày; thanh bên trái cảnh báo khi một dịch vụ vượt 50%.
- Báo Slack khi một nguồn bị bỏ qua vì gần chạm giới hạn.

Nguồn đối chiếu: [GSC](https://developers.google.com/webmaster-tools/limits), [GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas), [Sheets](https://developers.google.com/workspace/sheets/api/limits). Ngưỡng đếm lượt nội bộ nằm trong `scripts/sync/limits.ts`; các giá trị tương ứng trong `kvy_settings.limits` có thể đặt thấp hơn.
