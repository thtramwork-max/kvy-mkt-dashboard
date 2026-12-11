# KVY Ops: bàn giao giai đoạn 2 (đồng bộ dữ liệu thật)

Tài liệu này đủ để một người khác (lập trình viên hoặc một phiên Claude Code mới) làm trọn giai đoạn 2 mà không cần hỏi lại lịch sử.
Người duyệt và cung cấp quyền truy cập: **Trâm** (chủ dự án).

---

## 1. Bối cảnh

KVY Ops là web nội bộ vận hành marketing cho KVY Technology (kvytechnology.com). Chỉ 1 người dùng, mọi việc chạy bằng nút bấm và đều qua bước duyệt. **Chỉ dùng gói miễn phí.**

Đọc trước: `README.md`, `supabase/schema.sql`, `docs/LIMITS.md`.

| Thành phần | Trạng thái |
|---|---|
| Frontend React + Vite | Xong (giai đoạn 1), deploy tại `https://kvy-mkt-dashboard.pages.dev` |
| Đăng nhập Google (Supabase Auth) | Chạy tốt. Allowlist: `tram@kvytechnology.com`, `thtram.work@gmail.com` |
| Supabase | Project `https://ydumclznvefmmwwtkkjl.supabase.co`. Đã chạy `schema.sql`, đã grant quyền cho role `authenticated` |
| Google Cloud | Project "KVY Ops" (id `kvy-ops`), thuộc tài khoản `thtram.work@gmail.com` |
| Cloudflare Pages | `kvy-mkt-dashboard`, build từ nhánh `main` |

**Đừng sửa** phần đã chạy ở trên, trừ khi được Trâm duyệt.

## 2. Mục tiêu giai đoạn 2

Web hiện **dữ liệu thật** từ Google Sheets, Google Search Console, GA4, crawler kỹ thuật và Trello, tự cập nhật lúc **06:00 giờ VN** mỗi ngày. Không dùng dữ liệu mẫu.

## 3. Quy tắc bắt buộc

1. Chỉ dùng gói miễn phí. **Không dùng API trả phí** (Ahrefs API, Semrush…). Số liệu Ahrefs, LinkedIn, FB/IG lấy từ tab "Nhập số liệu" trong Google Sheets (Trâm hoặc Claude in Chrome nhập tay).
2. **Không bao giờ** đưa service role key, khoá Google hay token nào vào frontend, vào code commit, hay in ra log.
3. **Không tự nhập secret.** Liệt kê secret cần có; Trâm tự dán vào GitHub Secrets / Cloudflare.
4. Trước khi code: gửi Trâm kế hoạch, danh sách thông tin cần cung cấp và việc nào tốn công/token nhiều. **Trâm duyệt rồi mới làm.**
5. Commit theo từng bước, message ghi rõ nội dung.
6. Tôn trọng giới hạn trong `docs/LIMITS.md`: chạy dưới 50% giới hạn, đếm lượt vào bảng `kvy_usage`, tự dừng nguồn ở 80%.
7. **Không bao giờ** gọi hay tạo nút "Validate fix" của Google Search Console.
8. Repo đang **public**: log GitHub Actions ai cũng xem được. Log chỉ in số dòng/trạng thái, **không in số liệu, query, URL nội bộ hay ID Sheet**. Đề xuất Trâm chuyển repo sang private (Trâm quyết).

## 4. Việc cần làm (mỗi bước = 1 commit)

| # | Việc | Ghi chú |
|---|---|---|
| 1 | Thêm vào cuối `supabase/schema.sql`: `grant usage on schema public to authenticated;` và `grant select, insert, update, delete on all tables in schema public to authenticated;` | Trâm đã chạy tay trên Supabase, chỉ cần cập nhật file |
| 2 | Khung `scripts/sync/`: client Supabase (service role), helper `kvy_usage` (kiểm tra/ghi lượt, dừng ở 80%), retry 429/503 (Retry-After hoặc 2-4-8s, tối đa 3 lần), ghi `kvy_sync_log` mỗi nguồn, báo Slack qua webhook nếu có. Một nguồn lỗi, nguồn khác vẫn chạy. Entry: `node scripts/sync/index.ts [--only=gsc,ga4,...]` | Node 22 chạy thẳng `.ts` (type stripping), không cần build |
| 3 | **Google Sheets** → `kvy_plans`, `kvy_settings` (`quarter_goals`, `pillar_targets`, `plan_validation`), `kvy_metrics_daily` (tab "Nhập số liệu"), `kvy_tracked_keywords` (danh sách từ khoá) | Cách ghép cột đọc từ `kvy_settings.plan_sources` (trang Cài đặt trên web). Dùng `values.batchGet` mỗi file 1 request |
| 4 | **GSC** → `kvy_metrics_daily` (gsc.*), `kvy_gsc_queries`, `kvy_gsc_pages`, số liệu tracked keywords | Lần đầu backfill 16 tháng; sau đó mỗi ngày lấy lại 5 ngày gần nhất (GSC trễ 2-3 ngày). URL Inspection (Indexed) xoay vòng, trần 500/ngày |
| 5 | **GA4 Data API** → `kvy_metrics_daily` (ga4.*), `kvy_ga4_channels`, `kvy_ga4_sources` | Lần đầu 400 ngày. Gộp metric trong `batchRunReports` |
| 6 | **Crawler** kvytechnology.com → `kvy_audit_issues`, `kvy_metrics_daily` (audit.*) | Đọc `https://kvytechnology.com/sitemap_index.xml` (Rank Math). Tối đa 2 request đồng thời, nghỉ 500 ms, User-Agent riêng, tôn trọng robots.txt |
| 7 | **Trello** → `kvy_tasks` | 1 request lấy cả board (lists + cards). Chỉ đọc |
| 8 | **GitHub Actions** `.github/workflows/sync.yml`: cron `0 23 * * *` (06:00 VN) + `workflow_dispatch` với input `only` | Cron GitHub có thể trễ 5-30 phút |
| 9 | **Cloudflare Worker** `worker/`: `POST /sync/sheets`, `POST /sync/trello` gọi `workflow_dispatch`. Workflow tự deploy Worker (`wrangler deploy`). Hướng dẫn Trâm đặt `VITE_API_URL` trên Cloudflare Pages | Xem mục 7 |
| 10 | Chạy thử, đối chiếu số trên web với GSC/GA4/Sheets | Xem mục 9 |

Ngoài phạm vi (giai đoạn 3-5, **không làm**): Claude/AI, `/tasks/dispatch`, `/trello/log`, `/backup/sheets`, ghi ngược Sheets, WordPress, Slack lead, Google Ads.

## 5. Hợp đồng dữ liệu (UI đang đọc đúng các tên này, đừng đổi)

Mọi bảng có tiền tố `kvy_`. Frontend đọc trong `src/views/*`, xem `src/seed.ts` để biết hình dạng dữ liệu mẫu tương ứng.

### 5.1 `kvy_metrics_daily` (source, metric, date, value, kind)
`kind`: `daily` = cộng dồn được; `rolling28` = snapshot 28 ngày; `state` = giá trị trạng thái (lấy đầu/cuối kỳ). Ngày không có dữ liệu thì **không ghi dòng** (UI hiện "—", không nội suy).

| source | metric | kind | Ý nghĩa |
|---|---|---|---|
| gsc | clicks, impressions, brand_clicks | daily | brand_clicks = clicks của query chứa từ khoá brand (mặc định `kvy`) |
| gsc | position | state | vị trí TB trong ngày |
| gsc | queries, top10 | state | số query có impression trong 28 ngày tính tới ngày đó / số query vị trí ≤ 10 |
| gsc | impressions_28, ctr_28 | rolling28 | tổng impressions 28 ngày; CTR % 28 ngày |
| ga4 | sessions, users, key_events, ai_sessions | daily | ai_sessions = sessions từ nguồn AI (chatgpt, perplexity, gemini, claude, copilot…) |
| ga4 | engagement_rate (%), avg_engagement_sec | state | |
| audit | health (0-100), pages_crawled, high_errors, warnings, ttfb_ms, indexed | state | ghi 1 dòng/ngày khi crawler chạy |
| ahrefs | dr, ref_domains, backlinks, ai_citations | state | từ tab "Nhập số liệu" |
| linkedin | followers (state), impressions, engagements (daily) | | từ tab "Nhập số liệu" |
| facebook | followers (state), reach (daily) | | từ tab "Nhập số liệu" |
| instagram | reach (daily) | | từ tab "Nhập số liệu" |

### 5.2 Bảng khác
- `kvy_plans`: `id, plan, channel ∈ {blog, linkedin, social}, title, pillar, publish_date, status ∈ {published, doing, review, todo}, published_at, link, trello_card`. Trạng thái tiếng Việt/Anh trong Sheet phải map về 4 giá trị này; giá trị lạ → ghi vào `plan_validation`.
- `kvy_settings`:
  - `quarter_goals`: `[{kpi, target, quarter: "Q4/2026", metric: "gsc.clicks" | "leads" | "<source>.<metric>", agg: "sum" | "last" | "count"}]`
  - `pillar_targets`: `[{name, pct}]`
  - `plan_validation`: `[{sheet, tab, cell: "E27", problem, url}]` với `url` mở đúng ô (`...#gid=<gid>&range=E27`)
  - `plan_sources`: do trang Cài đặt ghi, script chỉ đọc. Dạng `[{name, url, tabs: [{tab, type: content|goals|pillars|manual, plan, columns: {field: "A"}}]}]`
- `kvy_gsc_queries` / `kvy_gsc_pages`: `query|page, clicks, impressions, ctr (%), position` (28 ngày gần nhất, thay toàn bộ mỗi lần).
- `kvy_ga4_channels`: `channel, sessions`. `kvy_ga4_sources`: `source ("google / organic"), sessions, engagement (%), ai (bool)`.
- `kvy_tracked_keywords`: `query, clicks, impressions, ctr, position, trend` (`trend` = mảng 12 số clicks theo tuần).
- `kvy_audit_issues`: `id, issue (mô tả), type (nhãn ngắn cho biểu đồ, VD "Thin content"), severity ∈ {high, medium, low}, pages, status, trello_card, urls (jsonb)`. Upsert theo `id` cố định cho từng loại lỗi để giữ `status` Trâm đã sửa.
- `kvy_tasks` (từ Trello): `id = "trello:<cardId>", title, type, status ∈ {todo, running, review, done}, trello_card (tên thẻ), created_at, done_at`. Không ghi đè task do web tạo (id không bắt đầu bằng `trello:`).
- `kvy_sync_log`: mỗi nguồn mỗi lần chạy 1 dòng `source, at, ok, message`. Tên nguồn hiện trên thanh bên: `GSC`, `GA4`, `Website Audit`, `Trello`, `Google Sheets`, `Nhập số liệu (Chrome)`.
- `kvy_work_log`: thêm 1 dòng `source: "Hệ thống"` sau mỗi lần sync (mô tả ngắn, `status: OK` hoặc lỗi).
- `kvy_usage`: `service, day, units`.

### 5.3 Health score
Đề xuất: `health = round(100 × số trang không có lỗi mức high / tổng trang crawl)`. Ghi công thức vào README.

## 6. Thông tin cần Trâm cung cấp

### 6.1 GitHub → Settings → Secrets and variables → Actions → **Secrets** (Trâm tự dán)
| Secret | Lấy ở đâu |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → `service_role` / secret key |
| `GOOGLE_SA_KEY` | Toàn bộ nội dung file JSON key của service account (mục 6.3) |
| `TRELLO_KEY`, `TRELLO_TOKEN` | https://trello.com/power-ups/admin → tạo Power-Up → API key → tạo Token (quyền đọc) |
| `GH_DISPATCH_TOKEN` | GitHub → Settings → Developer settings → Fine-grained token: chỉ repo này, quyền **Actions: Read and write**. Workflow deploy đưa nó vào Worker secret |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → mẫu "Edit Cloudflare Workers" |
| `SLACK_WEBHOOK_URL` | Không bắt buộc. Slack Incoming Webhook để nhận báo lỗi |

### 6.2 Cùng trang, tab **Variables** (không bí mật)
| Biến | Giá trị |
|---|---|
| `SUPABASE_URL` | `https://ydumclznvefmmwwtkkjl.supabase.co` |
| `GSC_SITE` | `sc-domain:kvytechnology.com` (property Domain) hoặc `https://kvytechnology.com/` (URL prefix) |
| `GA4_PROPERTY_ID` | GA4 → Admin → Property details (dãy số) |
| `TRELLO_BOARD_ID` | phần sau `/b/` trên link board |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → Workers & Pages → cột phải |
| `BRAND_TERMS` | mặc định `kvy` (cách nhau dấu phẩy) |
| `ALLOWED_EMAILS` | Tuỳ chọn, chỉ dự phòng. Quyền truy cập do bảng `kvy_allowlist` quyết định |
| `SUPABASE_ANON_KEY` | khoá anon/publishable (Worker dùng để xác thực người bấm) |

### 6.3 Google Cloud (project `kvy-ops`), Trâm tự làm (~10 phút)
1. APIs & Services → Library → bật **Google Search Console API**, **Google Analytics Data API**, **Google Sheets API**.
2. IAM & Admin → Service Accounts → Create `kvy-sync` → tab Keys → Add key → JSON. Nội dung file = `GOOGLE_SA_KEY`.
3. Thêm email service account (`kvy-sync@kvy-ops.iam.gserviceaccount.com`) vào:
   - **GSC**: Settings → Users and permissions → **Restricted** (script chỉ dùng scope `webmasters.readonly`). Chỉ nâng lên **Full** nếu bước URL Inspection báo HTTP 403. Không bao giờ cấp Owner.
   - **GA4**: Admin → Property access management → **Viewer**.
   - **Các file Google Sheets plan**: Share → **Viewer** (giai đoạn 4 mới cần Editor).

### 6.4 Gửi qua chat (không bí mật)
1. **File Sheets plan**: SEO, LinkedIn, Social nằm ở file nào; tab nào là plan, mục tiêu quý, pillar. Brief gốc ghi `KVY_SEO_Master_Plan_Final` và `KVY_LinkedIn_Content_Plan_Final` (mỗi file 6 tab) nhưng chưa thấy trong Drive `thtram.work@gmail.com` dưới dạng Google Sheets. Nếu đang là `.xlsx` thì phải **File → Lưu dưới dạng Google Trang tính** trước. Sau đó khai tab và ghép cột ở trang **Cài đặt** trên web (hoặc người làm đề xuất ghép cột, Trâm duyệt).
2. **Tab "Nhập số liệu"**: đặt ở file nào. Định dạng cột: `Ngày (YYYY-MM-DD) | Nguồn (ahrefs/linkedin/facebook/instagram) | Chỉ số (tên metric ở mục 5.1) | Giá trị`.
3. **Trello**: link board; list nào ứng với *Cần làm / Claude đang chạy / Chờ duyệt / Hoàn thành*; label nào ứng với loại task (Blog, LinkedIn, SEO, QC…).
4. **Tracked keywords**: danh sách từ khoá (đề xuất một tab "Tracked keywords" trong Sheet để Trâm tự sửa).
5. **Repo**: chuyển private hay giữ public.

## 7. Cloudflare Worker (bước 9)

- Thư mục `worker/`, file `wrangler.toml` (tên `kvy-ops-api`), deploy bằng workflow `.github/workflows/worker.yml` khi `worker/**` đổi trên `main`.
- Frontend gọi: `POST {VITE_API_URL}/sync/sheets` và `/sync/trello`, header `Authorization: Bearer <Supabase access token>`, mong nhận 2xx (xem `call()` trong `src/lib/store.tsx`).
- Worker phải:
  1. CORS chỉ cho `https://kvy-mkt-dashboard.pages.dev` (và `http://localhost:5173`).
  2. Xác thực: gọi `GET {SUPABASE_URL}/auth/v1/user` với token, kiểm tra email có trong `kvy_allowlist` (đọc bằng token người gọi).
  3. Thời gian chờ: không cho chạy lại nếu workflow cùng nguồn đã chạy trong 5 phút (Sheets) / 2 phút (Trello). Kiểm tra qua GitHub API danh sách run gần nhất, không cần thêm bộ nhớ.
  4. Gọi `POST /repos/thtramwork-max/kvy-mkt-dashboard/actions/workflows/sync.yml/dispatches` với `{ref: "main", inputs: {only: "sheets"}}`.
- Sau khi deploy: hướng dẫn Trâm vào Cloudflare Pages → kvy-mkt-dashboard → Settings → Variables and Secrets → thêm `VITE_API_URL = https://kvy-ops-api.<subdomain>.workers.dev` → Deployments → Retry deployment.

## 8. Ước lượng công sức

| Việc | Mức |
|---|---|
| 1, 7, 8 | Nhỏ |
| 2, 4, 5 | Vừa |
| 3 (Sheets + ghép cột + kiểm tra dòng lỗi) | Lớn |
| 6 (crawler + chạy thử thật) | **Lớn nhất** |
| 9 (Worker + deploy) | Vừa |
| 10 (chạy thử, sửa lỗi) | **Khó đoán nhất** |

Một phiên Claude Code ước tính khoảng 180-220k token cho toàn bộ.

## 9. Tiêu chí nghiệm thu (bước 10)

- [ ] Workflow chạy tay thành công; mỗi nguồn có 1 dòng `kvy_sync_log` `ok = true`; thanh bên web hiện "x/x nguồn OK".
- [ ] **GSC**: tổng clicks và impressions 28 ngày trên tab Report → SEO khớp GSC (Performance, cùng khoảng ngày, chênh ≤ 1% do làm tròn/độ trễ). Top queries/pages trùng thứ tự.
- [ ] **GA4**: sessions 28 ngày và bảng Channels khớp GA4 (Reports → Acquisition, cùng khoảng ngày).
- [ ] **Sheets**: số bài theo trạng thái trên Strategy → "Tiến độ kế hoạch" khớp số dòng trong Sheet; dòng lỗi hiện đúng "X dòng lỗi" và link mở đúng ô.
- [ ] **Audit**: danh sách lỗi hợp lý khi mở thử vài URL bị báo lỗi.
- [ ] **Trello**: số thẻ mỗi cột kanban khớp board.
- [ ] Chạy lại workflow lần 2 không tạo dòng trùng (upsert).
- [ ] Nút "⟳ Cập nhật từ Sheets" trên web kích hoạt được workflow; bấm lần 2 trong 5 phút bị từ chối.
- [ ] Log GitHub Actions không chứa secret, số liệu hay ID Sheet.
- [ ] `kvy_usage` có số đếm cho mỗi dịch vụ; README cập nhật bảng trạng thái giai đoạn 2 và cách vận hành.

Gửi Trâm bảng đối chiếu: mỗi chỉ số, số trên web, số trên GSC/GA4/Sheets, khoảng ngày, chênh lệch.
