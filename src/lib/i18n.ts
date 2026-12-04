// EN/VI cho màn Report. Thêm khóa mới vào đây.
const D: Record<string, [string, string]> = {
  report: ['Report', 'Report'], history: ['Lịch sử', 'History'], syncExcel: ['⟳ Đồng bộ Excel', '⟳ Sync to Sheets'], boss: ['Tạo báo cáo cho sếp', 'Create manager report'],
  audit: ['Website Audit', 'Website Audit'], seo: ['SEO', 'SEO'], social: ['Social', 'Social'], leads: ['Leads', 'Leads'], weekly: ['Weekly', 'Weekly'],
  scanned: ['quét', 'scanned'], healthTrend: ['Health score 12 tuần', 'Health score, 12 weeks'], errByType: ['Lỗi theo loại', 'Issues by type'],
  issues: ['Lỗi cần xử lý', 'Issues to fix'], issue: ['Lỗi', 'Issue'], severity: ['Mức độ', 'Severity'], pages: ['Số trang', 'Pages'], status: ['Trạng thái', 'Status'],
  high: ['Cao', 'High'], medium: ['TB', 'Medium'], low: ['Thấp', 'Low'], assign: ['Giao Claude', 'Assign Claude'], logTrello: ['Log Trello', 'Log to Trello'],
  noValidate: ['GSC "Validate fix" không tự chạy, chỉ bấm tay sau khi bạn duyệt.', 'GSC "Validate fix" never runs automatically. Click it manually after you approve.'],
  summary: ['Performance summary', 'Performance summary'], next: ['Việc cần làm tiếp', 'Next steps'], reviewedBy: ['Nhận xét bởi', 'Written by'], approved: ['đã duyệt', 'approved'], pending: ['chờ duyệt', 'pending review'],
  dailyImpr: ['Impressions theo ngày', 'Daily impressions'], dailyClicks: ['Clicks theo ngày', 'Daily clicks'], dailySessions: ['Sessions theo ngày', 'Daily sessions'],
  topQ: ['Top queries theo impressions', 'Top queries by impressions'], topP: ['Top pages', 'Top pages'], channels: ['Sessions theo kênh', 'Sessions by channel'], srcAi: ['Source / medium & AI sources', 'Source / medium & AI sources'],
  tracked: ['Tracked keywords', 'Tracked keywords'], trend: ['Xu hướng', 'Trend'], range: ['Range explorer', 'Range explorer'], rangeSub: ['số liệu theo ngày từ API', 'daily data from APIs'],
  tTrend: ['Trend theo khoảng', 'Trend over range'], tCompare: ['So sánh 2 khoảng', 'Compare 2 ranges'], all: ['Tất cả', 'All'], days: ['ngày', 'days'],
  gA: ['Số liệu ngày · cộng dồn được', 'Daily · summable'], gB: ['Snapshot 28 ngày · không cộng dồn', '28-day snapshot · not summable'], gC: ['Chỉ số trạng thái · đầu / cuối khoảng', 'State metrics · start / end'],
  metric: ['Chỉ số', 'Metric'], total: ['Tổng', 'Total'], perDay: ['TB/ngày', 'Avg/day'], peak: ['Cao nhất', 'Peak'], start: ['Đầu', 'Start'], end: ['Cuối', 'End'], change: ['Thay đổi', 'Change'], path: ['Path', 'Path'],
  rangeA: ['Khoảng A', 'Range A'], rangeB: ['Khoảng B (kỳ trước)', 'Range B (previous)'], missing: ['"—" = ngày không có dữ liệu, không nội suy', '"—" = no data that day, not interpolated'],
  technical: ['Technical', 'Technical'], ahrefs: ['Ahrefs', 'Ahrefs'], source: ['Nguồn', 'Source'], updated: ['Cập nhật', 'Updated'], viaChrome: ['nhập qua Claude in Chrome', 'entered via Claude in Chrome'],
  followers: ['Followers', 'Followers'], posts: ['Bài đã đăng', 'Published posts'], post: ['Bài', 'Post'], platform: ['Kênh', 'Platform'], date: ['Ngày', 'Date'],
  leadsBySrc: ['Lead theo nguồn', 'Leads by source'], leadsList: ['Lead gần đây', 'Recent leads'], company: ['Công ty', 'Company'], page: ['Trang', 'Page'],
  weekDone: ['Việc đã làm tuần này', 'Work done this week'], weekKpi: ['Chỉ số tuần (7 ngày)', 'This week (7 days)'], vsPrev: ['so với tuần trước', 'vs previous week'],
}
export type Lang = 'vi' | 'en'
export const tr = (lang: Lang) => (k: string) => D[k]?.[lang === 'vi' ? 0 : 1] ?? k
