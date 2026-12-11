# KVY Ops

Web nội bộ vận hành marketing cho KVY Technology: Strategy, Execute (kanban + Claude), Report, Lịch sử công việc. Một người dùng, mọi việc chạy bằng nút bấm và đều qua bước duyệt. Hạ tầng dùng gói miễn phí.

## Trạng thái

| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| 1 | UI theo layout đã duyệt, đăng nhập Google + allowlist, schema Supabase + RLS, dữ liệu mẫu | ✅ |
| 2 | Job 06:00 (GitHub Actions): GSC, GA4, crawler Website Audit, Trello, Sheets | Mã đã sẵn sàng, chờ xác thực tích hợp |
| 3 | Execute + Claude (Worker → GitHub Actions → Claude Code dùng gói Claude) | ⏳ |
| 4 | Lịch sử tự ghi + sao lưu Google Sheets + ghi ngược 2 cột Trạng thái/Link | ⏳ |
| 5 | WordPress, Slack lead, nhập số liệu qua Claude in Chrome (Ahrefs, LinkedIn, FB/IG) | ⏳ |

Các nút cần Worker (Cập nhật từ Trello/Sheets, Giao Claude, Đồng bộ Excel, Log Trello) hiện báo "chưa nối" cho tới khi đặt `VITE_API_URL`.

## Quyết định đã chốt (khác brief gốc)

- **AI dùng Claude thay Grok, 0đ phí thêm**: nút "Giao Claude" sẽ chạy Claude Code trong GitHub Actions bằng gói Claude đang có (token từ `claude setup-token`), dùng lại các skill KVY. Nút phụ "claude.ai ↗" chép prompt và mở claude.ai; dán kết quả lại vào task để duyệt.
- **Không dùng Ahrefs API (trả phí)**: lỗi website do crawler tự viết chạy lúc 06:00. DR, ref. domains, backlinks, AI citations do Claude in Chrome đọc từ Ahrefs Webmaster Tools rồi ghi vào tab "Nhập số liệu" trong Google Sheets. LinkedIn và FB/IG lấy số cùng cách này trong lúc chờ duyệt API.
- **Không làm Google Ads.** Web không có nút "Validate fix" của GSC.

## Giới hạn dịch vụ

Xem [docs/LIMITS.md](docs/LIMITS.md): mọi nguồn chạy dưới 50% giới hạn, đồng bộ tăng dần, đếm lượt dùng và tự dừng ở 80%.

## Chạy thử (chế độ demo)

```bash
npm install
```

```bash
npm run dev
```

Để trống `VITE_SUPABASE_URL` thì web chạy với dữ liệu mẫu, không cần đăng nhập.

## Cài đặt thật

### 1. Supabase
1. Tạo project miễn phí ở supabase.com.
2. SQL Editor → chạy `supabase/schema.sql`.
3. Thêm admin đầu tiên: `insert into kvy_allowlist (email, role) values ('email@kvytechnology.com', 'admin');`. Sau đó admin thêm/xoá người ở **Cài đặt → Thành viên**, không cần sửa biến hay build lại. Mọi bảng có tiền tố `kvy_`.
4. Authentication → Providers → Google: bật, dán Client ID/Secret (bước 2). Supabase chỉ xin scope `openid email profile`.
5. Authentication → URL Configuration: Site URL = link Cloudflare Pages, thêm `http://localhost:5173` vào Redirect URLs.
6. (Tuỳ chọn) nạp dữ liệu mẫu: điền `.env` rồi chạy `npm run seed`.

### 2. Google OAuth (đăng nhập)
Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web). Authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`. Thử email công ty trước; nếu Workspace chặn ứng dụng bên ngoài thì dùng email cá nhân và đổi allowlist.

Quyền đọc GSC, GA4, Sheets **không** đi qua đăng nhập: giai đoạn 2 dùng service account riêng (thêm email service account vào GSC, GA4 và chia sẻ các file Sheets cho nó).

### 3. Biến môi trường
Xem `.env.example`.

| Biến | Đặt ở đâu |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Cloudflare Pages + `.env` |
| `VITE_ALLOWED_EMAILS` | Tuỳ chọn, chỉ dự phòng khi chưa chạy phần SQL Thành viên |
| `VITE_API_URL` | Cloudflare Pages (giai đoạn 2-3) |
| `SUPABASE_SERVICE_ROLE_KEY` | chỉ `.env` máy bạn và GitHub Secrets. Không bao giờ đặt ở frontend |

### 4. Deploy Cloudflare Pages
Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git → chọn repo này.
- Build command: `npm run build`
- Output directory: `dist`
- Environment variables: các biến `VITE_*` ở trên.

`public/_redirects` đã cấu hình cho SPA.

## Plan từ Google Sheets

- Sheets là nơi lưu plan gốc. Sửa plan trong Sheets, web chỉ đọc lại (06:00 hoặc nút "⟳ Cập nhật từ Sheets").
- **Cài đặt → Nguồn plan**: dán link Sheet, khai tab và ghép cột theo chữ cái. Có 5 loại tab: Plan nội dung, Mục tiêu quý, Pillar, Nhập số liệu, Tracked keywords.
- **File .xlsx không hỗ trợ.** Mở file trong Google Drive → File → Lưu dưới dạng Google Trang tính trước.

## Cấu trúc

```
src/
  views/        Strategy, Calendar, Execute, Report, Log, Settings
  components/   charts.tsx (Chart.js + bullet chart), ui.tsx
  lib/          store.tsx (Supabase/demo), metrics.ts, date.ts, i18n.ts (EN/VI cho Report)
  seed.ts       dữ liệu mẫu
supabase/schema.sql
scripts/seed.ts
```

`metrics_daily.kind`: `daily` (cộng dồn được), `rolling28` (snapshot 28 ngày, không cộng), `state` (lấy đầu/cuối kỳ). Ngày thiếu dữ liệu hiện "—", không nội suy.

Đổi màu brand: sửa các biến trong `:root` ở `src/styles.css`.

## Vận hành đồng bộ giai đoạn 2

GitHub Actions → **KVY Ops sync** → **Run workflow**. Để trống `only` để chạy tất cả, hoặc nhập danh sách như `sheets,trello`. Lịch tự động là 06:00 giờ Việt Nam. Lịch thực tế có thể trễ do GitHub Actions.

1. Trong **GitHub → Settings → Secrets and variables → Actions**, đặt Secrets `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_SA_KEY`, `TRELLO_KEY`, `TRELLO_TOKEN`, `CLOUDFLARE_API_TOKEN`, `GH_DISPATCH_TOKEN` và `SLACK_WEBHOOK_URL` nếu muốn nhận báo lỗi. GitHub token chỉ cấp quyền Actions đọc/ghi cho repo này.
2. Đặt Variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GSC_SITE`, `GA4_PROPERTY_ID`, `TRELLO_BOARD_ID`, `CLOUDFLARE_ACCOUNT_ID` và `BRAND_TERMS` nếu cần (`ALLOWED_EMAILS` không còn bắt buộc). Không đặt secret làm biến Vite.
3. Google Cloud phải bật Sheets API, Search Console API và Analytics Data API. Chia sẻ Sheet (Viewer), GSC (Restricted: chỉ đọc là đủ; chỉ nâng lên Full nếu bước URL Inspection báo 403) và GA4 (Viewer) cho service account. Trong Cài đặt của KVY Ops, khai tab và cột theo tài liệu bàn giao. Dòng 1 của mỗi tab là tiêu đề. Khai tab **Tracked keywords** nếu muốn quản lý danh sách theo Sheet.
4. Nếu tên cột hoặc nhãn Trello khác tên chuẩn, thêm `kvy_settings.trello_mappings` với `lists` (tên/ID → `todo`, `running`, `review`, `done` hoặc `ignore`) và `labels` (tên/ID → loại task).
5. Chạy **Deploy sync Worker** và đặt URL Workers vào `VITE_API_URL` trên Cloudflare Pages, rồi deploy lại Pages. Sau khi bấm đồng bộ, tải lại dashboard khi job đã chạy xong.

Chỉ số Health = làm tròn 100 × số trang crawl không có lỗi mức high / số trang đã crawl. Crawler xoay vòng tối đa 150 URL mỗi ngày. Indexed hiện khi đã có kết quả kiểm tra trong 30 ngày cho mọi URL sitemap. GA4 lưu engagement trung bình theo session và dùng múi giờ property. Bảng GSC dùng 28 ngày đã chốt. Dùng cùng khoảng ngày và bộ lọc khi đối chiếu.

Kiểm tra lần đầu theo mục nghiệm thu của tài liệu bàn giao. Khi chạy lại, kiểm tra số dòng theo khoá, kết quả hai nút đồng bộ, giới hạn lần bấm liên tiếp và nhật ký theo nguồn. Log công khai chỉ ghi nguồn và trạng thái.
