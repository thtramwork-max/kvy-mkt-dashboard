# KVY Ops: tài liệu bàn giao cho AI/người tiếp tục

Cập nhật: 11/12/2026. Đọc hết file này, rồi `README.md`, `supabase/schema.sql`, `docs/LIMITS.md` trước khi sửa code.
`docs/PHASE2_HANDOFF.md` là bản bàn giao giai đoạn 2 cũ, phần **hợp đồng dữ liệu** (mục 5) trong đó vẫn đúng.

---

## 1. Web này là gì

**KVY Ops** là web nội bộ (marketing command center) cho team marketing của KVY Technology (kvytechnology.com).
Gom plan nội dung, việc cần làm, số liệu SEO/GA4/Audit/Social/Leads vào một chỗ, cập nhật tự động mỗi sáng.

| Thành phần | Ở đâu |
|---|---|
| Code | GitHub `thtramwork-max/kvy-mkt-dashboard`, nhánh `main` (push lên `main` là deploy) |
| Web | Cloudflare Pages: https://kvy-mkt-dashboard.pages.dev (tự build khi push `main`) |
| Worker (API nhỏ) | Cloudflare Worker `kvy-ops-api`: https://kvy-ops-api.thtram-work.workers.dev (deploy bằng `.github/workflows/worker.yml`) |
| Database + đăng nhập | Supabase (Postgres + Google OAuth). URL nằm ở biến `SUPABASE_URL` / `VITE_SUPABASE_URL`, không ghi vào repo |
| Đồng bộ dữ liệu | GitHub Actions `.github/workflows/sync.yml`, 06:00 giờ VN mỗi ngày (cron `0 23 * * *` UTC) + chạy tay |
| Google | Project Google Cloud `kvy-ops`, tài khoản dịch vụ `kvy-sync@kvy-ops.iam.gserviceaccount.com` (đọc GSC, GA4, Sheets) |

**Chi phí: 0đ.** Chỉ dùng gói miễn phí. Không dùng API trả phí (Ahrefs API, Supermetrics…).

---

## 2. Quy tắc làm việc với chủ dự án (bắt buộc)

1. **Trước khi code:** trình bày kế hoạch + danh sách thông tin cần chủ dự án cung cấp + **ước lượng việc nào tốn nhiều token**. Chờ duyệt rồi mới làm.
2. **Tiết kiệm token tối đa.** Việc tốn nhiều token phải báo trước.
3. **Commit theo từng bước**, message ghi rõ nội dung (tiếng Việt).
4. **Không bao giờ** đưa service role key, khoá Google hay token vào frontend hoặc commit lên repo. Repo hiện đang **public**.
5. **Không tự nhập secret.** Liệt kê tên secret cần có, chủ dự án tự dán vào GitHub Secrets / Cloudflare. Không xin họ dán secret vào chat.
6. **GSC "Validate fix": không bao giờ bấm hay tự động hoá** nếu chưa được duyệt. Web không có nút này.
7. Tôn trọng giới hạn bên thứ ba (`docs/LIMITS.md`): dùng dưới 50%, dừng ở 80%, đếm lượt gọi trong bảng `kvy_usage`.
8. Giao tiếp bằng tiếng Việt, ngắn gọn. Chủ dự án không phải lập trình viên: hướng dẫn từng bước bấm ở đâu.

---

## 3. Stack và cách chạy

- React 19 + Vite 8 + TypeScript (strict false). Node 22 (`.node-version`).
- Biểu đồ: Chart.js 4 qua react-chartjs-2, màu đọc từ CSS variables (`src/styles.css`).
- Router: hash (`#strategy`, `#execute`, `#report`, `#log`, `#settings`).
- **Chế độ demo:** khi không có `VITE_SUPABASE_URL`, web dùng dữ liệu mẫu `src/seed.ts`, không cần đăng nhập, vai trò mặc định admin.

```bash
npm install
npm run dev                         # demo nếu .env không có VITE_SUPABASE_URL
npx tsc --noEmit -p . && npm run build   # kiểm tra trước khi commit
node --experimental-strip-types scripts/sync/index.ts   # chạy đồng bộ (cần biến môi trường như sync.yml)
```

---

## 4. Cấu trúc thư mục

```
src/
  App.tsx            Sidebar, cổng đăng nhập, kiểm tra vai trò, khoá menu cho member
  lib/store.tsx      Supabase client, tải dữ liệu (fetchAll), insert/update, call() gọi Worker, role/email trong context
  lib/metrics.ts     Hàm tính số: within, sum, avg, last, daily, pct, fmt, delta…
  lib/date.ts        Ngày giờ (vnDay = ngày theo giờ VN)
  lib/i18n.ts        Nhãn EN/VI của Report (nút EN/VI đã ẩn, Report cố định tiếng Việt)
  components/        charts.tsx (Donut, Bars, Area, HBar, Spark, Bullet…), ui.tsx (Card, Tabs có tham số locked)
  views/
    Strategy.tsx     Plan theo quý, tiến độ, pillar, nút "⟳ Cập nhật từ Sheets"
    Execute.tsx      Kanban task, "Giao Claude", "Gửi qua claude.ai", duyệt kết quả
    Report.tsx       Tab Website Audit / SEO / Social / Leads / Weekly + Range explorer
    WeeklySeo.tsx    Weekly SEO + AEO (đợt B), nằm dưới phần "Chỉ số tuần" của tab Weekly
    Log.tsx          Lịch sử công việc
    Settings.tsx     Nguồn plan (Google Sheets), giới hạn token, Thành viên
    Members.tsx      Cài đặt → Thành viên: admin thêm/xoá/đổi vai trò
  seed.ts            Dữ liệu demo (có 8 tuần dữ liệu cho Weekly)
  types.ts           TABLES: danh sách bảng web tải (tên không có tiền tố kvy_)
scripts/sync/        Đồng bộ chạy trong GitHub Actions: index.ts (điều phối, ghi kvy_sync_log), core.ts (Supabase REST,
                     Google JWT, đếm lượt gọi), gsc.ts, ga4.ts, audit.ts (crawler tự viết), sheets.ts, trello.ts, limits.ts
worker/index.js      Cloudflare Worker: nhận nút bấm từ web, kiểm tra đăng nhập + allowlist, gọi GitHub workflow_dispatch
supabase/schema.sql  Toàn bộ schema. Chạy lại được nhiều lần (idempotent). Các phần mới nằm ở cuối file
.github/workflows/   sync.yml (đồng bộ), worker.yml (deploy Worker, in URL workers.dev), validate.yml (kiểm tra cấu hình)
```

---

## 5. Màn hình và phân quyền

**Vai trò** (bảng `kvy_allowlist`, cột `role`): `admin` hoặc `member`. Đây là danh sách **duy nhất** quyết định ai vào được web và dùng Worker.
Admin quản lý ở **Cài đặt → Thành viên**. Biến `VITE_ALLOWED_EMAILS` / `ALLOWED_EMAILS` chỉ còn là dự phòng khi Supabase chưa chạy phần SQL "Thành viên".

| Màn hình | Admin | Member |
|---|---|---|
| Strategy, Execute, Lịch sử, Cài đặt | Dùng đủ | Hiện mờ, không bấm được |
| Report → Website Audit, SEO, Weekly | Dùng đủ | Dùng được |
| Report → Social, Leads | Xem được | Mờ, không bấm được (đang làm lại) |
| Khung "Trạng thái đồng bộ" ở sidebar | Thu gọn, bấm để mở | Ẩn |
| Nút "Giao Claude viết nhận xét tuần" | Có | Không |

Đã ẩn với mọi người theo yêu cầu: nút EN/VI và nút "Tạo báo cáo cho sếp" ở Report.

Bảo mật dữ liệu: RLS Supabase cho mọi bảng `kvy_*` dùng `kvy_is_allowed()` (email trong allowlist). Ghi allowlist chỉ admin (`kvy_is_admin()`), trigger chặn xoá admin cuối cùng. **Lưu ý:** member vẫn đọc/ghi được các bảng khác nếu gọi API trực tiếp; việc khoá trang chỉ ở giao diện.

---

## 6. Dữ liệu

Mọi bảng có tiền tố `kvy_`. Hợp đồng dữ liệu chi tiết: `docs/PHASE2_HANDOFF.md` mục 5.

- `kvy_metrics_daily (source, metric, date, value, kind)`:
  - `kind = daily`: số trong ngày, cộng dồn được.
  - `kind = rolling28`: snapshot 28 ngày, không cộng.
  - `kind = state`: giá trị tại thời điểm (followers, DR…), chỉ so đầu/cuối.
  - Ngày thiếu hiện "—", **không nội suy**.
- Ví dụ khoá: `gsc.clicks`, `gsc.impressions`, `gsc.position`, `ga4.sessions`, `ga4.key_events`, `ga4.ai_sessions`, `audit.health`, `audit.indexed`, `ahrefs.dr|ref_domains|backlinks|ai_citations|ai_cited_pages`, `linkedin.*`, `facebook.*`, `instagram.reach`.
- `kvy_gsc_queries`, `kvy_gsc_pages`, `kvy_ga4_channels`, `kvy_ga4_sources`: snapshot 28 ngày (ghi đè mỗi lần).
- **Bản tuần (mới):** `kvy_gsc_weekly (week, kind query|page, key, clicks, impressions, ctr, position)` và `kvy_ga4_weekly (week, source, channel, sessions, key_events)`. Tuần thứ Hai → Chủ nhật; mỗi tuần **lưu một lần, không tính lại** (upsert ignore-duplicates). Lần đầu lưu khoảng 11–12 tuần.
  Web coi 2 bảng này là **tuỳ chọn** (`OPTIONAL` trong `store.tsx`): chưa tạo bảng thì coi như rỗng, không làm hỏng trang.
- `kvy_tracked_keywords`: danh sách từ khoá theo dõi (hiện **rỗng**). Nguồn: tab Sheet loại "Tracked keywords" hoặc nhập thẳng vào bảng.
- `kvy_tasks` / `kvy_task_runs` / `kvy_approvals`: task giao Claude. Task `weekly_seo` có `input.week`; khi có `result` thì Weekly hiện nhận xét.
- `kvy_settings (key, value)`: `plan_sources` (cấu hình Sheet), `token_limit`, `limits`, `brand_terms` (mặc định `["kvy"]`), `article_prefix` (mặc định `/blog/`), `gsc_inspection_state`, `plan_validation`.
- `kvy_sync_log`: kết quả mỗi lần đồng bộ (`source, at, ok, message`). **Log GitHub Actions chỉ in "OK/lỗi"** để không lộ dữ liệu; lý do lỗi xem bằng SQL:
  `select source, at, ok, message from kvy_sync_log order by at desc limit 10;`

---

## 7. Đồng bộ dữ liệu

| Nguồn | Cách lấy | Trạng thái 11/12 |
|---|---|---|
| GSC | Search Analytics + URL Inspection (25 URL/ngày), scope `webmasters.readonly` | ✅ OK |
| GA4 | Data API `batchRunReports` + `runReport` (bản tuần) | ✅ OK |
| Website Audit | Crawler tự viết, 150 trang | ✅ OK |
| Google Sheets | Plan, mục tiêu quý, pillar, tracked keywords, tab "Nhập số liệu" | Chưa chạy được: Sheet plan thuộc tài khoản khác, chưa share cho tài khoản dịch vụ |
| Trello | API key + token | Chưa có `TRELLO_KEY`, `TRELLO_TOKEN` |
| Ahrefs, LinkedIn, FB/IG | **Nhập tay** vào Sheet "KVY Ops - Nhập số liệu" (tab "Nhập số liệu": Ngày, Nguồn, Chỉ số, Giá trị), có thể dùng Claude in Chrome đọc số | Sheet đã tạo và share cho tài khoản dịch vụ, **chưa điền số, chưa khai ở Cài đặt** |

Chạy tay: GitHub → Actions → **KVY sync** → Run workflow, ô `only` = `sheets,gsc,ga4,audit,trello` (mặc định `gsc,ga4,audit`).

**Worker** (`worker/index.js`): chỉ có 2 route `POST /sync/sheets` (chờ 5 phút giữa 2 lần) và `POST /sync/trello` (2 phút).
- Worker kiểm tra token Supabase, rồi kiểm tra email trong `kvy_allowlist` (đọc bằng token người gọi), rồi gọi GitHub `workflow_dispatch`.
- Web gọi Worker qua `call()` trong `store.tsx`. Địa chỉ Worker được ghi sẵn trong code; `VITE_API_URL` nếu đặt thì được ưu tiên.
- `call()` tự báo lỗi; nơi gọi chỉ báo khi thành công.
- Web còn gọi `/backup/sheets`, `/trello/log`, `/tasks/dispatch` nhưng **Worker chưa có các route này** (trả 404, web báo "Worker chưa hỗ trợ chức năng này").
- **Lưu ý Cloudflare:** không dùng `fetch(..., { redirect: 'error' })` trong Worker vì Workers không hỗ trợ, sẽ văng lỗi. Dùng `'manual'`.

---

## 8. Biến và secret (chỉ tên, giá trị do chủ dự án giữ)

- **GitHub Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_SA_KEY`, `CLOUDFLARE_API_TOKEN`, `GH_DISPATCH_TOKEN`, `TRELLO_KEY`, `TRELLO_TOKEN` (chưa có), `SLACK_WEBHOOK_URL` (tuỳ chọn).
- **GitHub Variables:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GSC_SITE`, `GA4_PROPERTY_ID`, `CLOUDFLARE_ACCOUNT_ID`, `TRELLO_BOARD_ID`, `BRAND_TERMS` (tuỳ chọn), `ALLOWED_EMAILS` (dự phòng).
- **Cloudflare Pages:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ALLOWED_EMAILS` (dự phòng), `VITE_API_URL` (tuỳ chọn).
- Quyền tài khoản dịch vụ: GSC **Hạn chế** (chỉ nâng lên Đầy đủ nếu URL Inspection báo 403, không bao giờ Owner), GA4 **Viewer**, Sheets **Người xem**.

---

## 9. Việc đang chờ chủ dự án làm (kiểm tra trước khi giả định đã xong)

1. **Chạy SQL "Thành viên"**: khối "Thành viên & quyền admin" ở cuối `supabase/schema.sql` + gán admin. Chưa chạy thì web chưa phân biệt admin/member.
2. **Chạy SQL "Báo cáo tuần"**: khối tạo `kvy_gsc_weekly`, `kvy_ga4_weekly` ở cuối `schema.sql`. Chạy xong rồi chạy đồng bộ GSC/GA4.
3. **`GH_DISPATCH_TOKEN` cần quyền Actions: Read and write**. Hiện nút "⟳ Cập nhật từ Sheets" báo "Không khởi chạy được đồng bộ" vì GitHub từ chối dispatch. Worker giờ ghi kèm mã lỗi GitHub.
4. **Sheet plan:** 2 file plan (SEO Master Plan, LinkedIn Content Plan) thuộc tài khoản khác. Cần chủ file share cho tài khoản dịch vụ (Người xem), hoặc tạo bản sao rồi khai link mới ở Cài đặt → Nguồn plan.
5. **Ahrefs:** điền số vào Sheet "KVY Ops - Nhập số liệu", khai ở Cài đặt → Nguồn plan (loại "Nhập số liệu (Chrome / tay)", cột A/B/C/D), bấm cập nhật.
6. **Trello:** dán `TRELLO_KEY`, `TRELLO_TOKEN`.
7. Khuyến nghị: chuyển repo sang **private**.

---

## 10. Backlog (chưa làm, cần duyệt kế hoạch trước)

| # | Việc | Ghi chú | Token |
|---|---|---|---|
| 1 | **Weekly SEO + AEO đợt A** | Khung "Data caveats" tự sinh; 3 hàng ô số (GSC 7 ngày, GSC 28 ngày, GA4 tuần); 4 biểu đồ (clicks + impressions 28 ngày, impressions /blog/ 7 ngày, sessions theo kênh, top query tuần này so với tuần trước); tracked keywords theo tuần (nhãn branded / no impressions, Δ vị trí); admin thêm từ khoá ngay trên trang + nút "Gợi ý từ GSC". Mẫu tham khảo: trang "DX Living – Weekly SEO + AEO Report" chủ dự án đã gửi. Giữ nguyên phần "Chỉ số tuần (7 ngày)" hiện có, thêm bên dưới. | Nhiều |
| 2 | **Social** theo mẫu "DX Living – Social Dashboard" | Facebook + Instagram qua Meta Graph API (miễn phí, token System User; secrets `META_TOKEN`, biến `FB_PAGE_ID`, `IG_USER_ID`); YouTube Data API nếu KVY có kênh; LinkedIn vẫn nhập tay, có nhãn "cũ" khi quá 7 ngày. Cần hỏi: KVY có Instagram/YouTube không. Cần thêm cột cho `kvy_social_posts` (reactions, comments, shares, views). | Nhiều |
| 3 | **Leads** | Phần 1: lead = GA4 key events (báo cáo Looker Studio cũ cũng lấy từ GA4): Views, Active users, Sessions, Engagement rate, Key events; biểu đồ sessions/users; bảng kênh, quốc gia, trang; chọn sự kiện nào tính là lead. Phần 2: phễu marketing → kinh doanh theo mẫu "Impact Funnel" (cần CRM; hỏi KVY dùng HubSpot/Pipedrive/Sheet). | Trung bình / Nhiều |
| 4 | Ô "Indexed" | Hiện "—" tới khi kiểm tra đủ 150 trang (25/ngày). Nên hiện số tạm "x/y · đã kiểm tra n/150". | Ít |
| 5 | AI sẵn sàng trong Audit | robots.txt có chặn GPTBot/ClaudeBot/PerplexityBot/Google-Extended không, có `llms.txt` không, tỷ lệ trang có schema. | Ít–TB |
| 6 | Worker thêm route | `/backup/sheets` (sao lưu sang Sheets), `/trello/log`, `/tasks/dispatch` (Giao Claude chạy Claude Code trong GitHub Actions bằng `claude setup-token`). | TB |
| 7 | Nút trong Report với member | "Giao fix" (Audit), "Đồng bộ Excel", "Log Trello" member vẫn bấm được. Chủ dự án chưa quyết định ẩn hay không. | Ít |
| 8 | Bing Webmaster Tools | Để sau theo quyết định của chủ dự án. | TB |

---

## 11. Lỗi đã gặp và cách xử lý (để khỏi lặp lại)

- Supabase project cũ có trigger của app khác gây "Database error saving new user", nên đã chuyển sang project mới. Mọi bảng có tiền tố `kvy_` để không đụng bảng sẵn có.
- GSC/GA4 403 "tài khoản dịch vụ thiếu quyền": đã cấp quyền xong. `GSC_SITE` phải khớp loại property (`sc-domain:kvytechnology.com` nếu là Domain property).
- Cắt ngày theo UTC làm lệch ngày, nên luôn dùng `vnDay()` cho ngày giờ VN.
- GSC trễ 2–3 ngày; dữ liệu dùng `dataState: 'final'`, nên tuần mới nhất trong Weekly thường là tuần trước nữa.
- Cloudflare Worker: `redirect: 'error'` không được hỗ trợ (đã đổi sang `'manual'`).
- Bảng mới thêm sau: đưa vào `OPTIONAL` trong `store.tsx` để web không vỡ khi chủ dự án chưa chạy SQL.
