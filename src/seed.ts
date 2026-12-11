// Dữ liệu mẫu để xem UI trước khi nối nguồn thật. Sinh theo ngày hôm nay, số ngẫu nhiên có seed nên ổn định.
import { addDays, ymd } from './lib/date.ts'
import type { DB, Row } from './types.ts'

export function makeSeed(now = new Date()): DB {
  let s = 7
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const T = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const D = (n: number) => ymd(addDays(T, n))
  const at = (n: number, hm: string) => `${D(n)}T${hm}:00+07:00`

  // ---------- plans ----------
  const PIL = ['Ecommerce / Medusa', 'AI systems', 'Product dev', 'Employer brand']
  const pilOf = (i: number) => PIL[[0, 0, 0, 1, 1, 2, 3][i % 7]]
  const TOP: Record<string, string[]> = {
    blog: ['Medusa vs Shopify', 'Headless commerce checklist', 'AI agents for ecommerce', 'Replatforming guide', 'B2B marketplace features', 'Composable commerce costs', 'Medusa plugins we use', 'Product discovery with AI', 'Scaling a Medusa store', 'Hiring remote engineers'],
    linkedin: ['Post + comment', 'Standalone', 'Case study teaser', 'Team spotlight', 'Tech tip'],
    social: ['Case study', 'Employer brand', 'Tips', 'Behind the scenes'],
  }
  const plans: Row[] = []
  const mk = (plan: string, pre: string, channel: string, n: number, startAgo: number, every: number, lag: number) => {
    const dates = Array.from({ length: n }, (_, i) => addDays(T, -startAgo + Math.round(i * every)))
    const due = dates.filter(d => d <= T).length
    dates.forEach((d, i) => {
      const top = TOP[channel][i % TOP[channel].length]
      const status = i < due - lag ? 'published' : i < due ? (i % 2 ? 'doing' : 'review') : i === due ? 'review' : i === due + 1 ? 'doing' : 'todo'
      const pub = status === 'published' ? ymd(addDays(d, Math.min(Math.floor(r() * 3), Math.round((+T - +d) / 864e5)))) : null
      plans.push({ id: `${pre}-${String(i + 1).padStart(2, '0')}`, plan, channel, title: `${channel === 'blog' ? 'Blog' : channel === 'linkedin' ? 'LinkedIn' : 'FB/IG'}: ${top}${i >= TOP[channel].length ? ` #${Math.floor(i / TOP[channel].length) + 1}` : ''}`,
        pillar: pilOf(i), publish_date: ymd(d), status, published_at: pub, link: pub ? `https://kvytechnology.com/blog/${pre.toLowerCase()}-${i + 1}` : null,
        trello_card: i % 4 === 0 ? `[CONTENT] ${top}` : null })
    })
  }
  mk('SEO Master Plan', 'SEO', 'blog', 30, 154, 7, 6)
  mk('LinkedIn Content Plan', 'LI', 'linkedin', 46, 150, 3.5, 0)
  mk('Social IG + FB', 'SOC', 'social', 14, 30, 7 / 3, 0)

  // ---------- metrics_daily ----------
  const metrics_daily: Row[] = []
  const N = 400
  const gen = (source: string, metric: string, kind: string, fn: (t: number, d: Date) => number, every = 1, miss = 0.03) => {
    const out: Record<string, number> = {}
    for (let i = N; i >= 0; i -= every) {
      if (i > 1 && r() < miss) continue
      const d = addDays(T, -i), t = 1 - i / N, v = Math.max(0, +fn(t, d).toFixed(2))
      out[ymd(d)] = v; metrics_daily.push({ source, metric, kind, date: ymd(d), value: v })
    }
    return out
  }
  const we = (d: Date) => (d.getDay() % 6 === 0 ? 0.5 : 1)
  const clicks = gen('gsc', 'clicks', 'daily', (t, d) => Math.round((0.4 + 2.6 * t + r() * 3) * we(d)))
  const impr = gen('gsc', 'impressions', 'daily', (t, d) => Math.round((15 + 240 * t ** 1.5 + r() * 40) * we(d)))
  gen('gsc', 'brand_clicks', 'daily', (t) => Math.round(r() * 1.4 * (0.4 + t)))
  gen('gsc', 'position', 'state', (t) => 26 - 13.5 * t + r() * 1.2)
  gen('gsc', 'queries', 'state', (t) => Math.round(40 + 390 * t + r() * 8))
  gen('gsc', 'top10', 'state', (t) => Math.round(4 + 27 * t + r() * 2))
  // snapshot 28 ngày (không cộng dồn)
  for (let i = N - 28; i >= 0; i--) {
    let c = 0, im = 0
    for (let k = 0; k < 28; k++) { const key = D(-i - k); c += clicks[key] || 0; im += impr[key] || 0 }
    metrics_daily.push({ source: 'gsc', metric: 'impressions_28', kind: 'rolling28', date: D(-i), value: im })
    metrics_daily.push({ source: 'gsc', metric: 'ctr_28', kind: 'rolling28', date: D(-i), value: +(im ? (c / im) * 100 : 0).toFixed(2) })
  }
  gen('ga4', 'sessions', 'daily', (t, d) => Math.round((4 + 20 * t + r() * 8) * we(d)))
  gen('ga4', 'users', 'daily', (t, d) => Math.round((3 + 17 * t + r() * 6) * we(d)))
  gen('ga4', 'key_events', 'daily', () => (r() < 0.22 ? 1 : 0))
  gen('ga4', 'ai_sessions', 'daily', (t) => (r() < 0.08 + 0.15 * t ? 1 : 0))
  gen('ga4', 'engagement_rate', 'state', () => 17 + r() * 7)
  gen('ga4', 'avg_engagement_sec', 'state', () => 10 + r() * 7)
  gen('audit', 'health', 'state', (t) => Math.round(80 + 17 * t + r()), 1, 0.01)
  gen('audit', 'pages_crawled', 'state', (t) => Math.round(118 + 23 * t), 1, 0.01)
  gen('audit', 'high_errors', 'state', (t) => Math.round(32 - 19 * t + r() * 2), 1, 0.01)
  gen('audit', 'warnings', 'state', (t) => Math.round(30 - 8 * t + r() * 2), 1, 0.01)
  gen('audit', 'ttfb_ms', 'state', (t) => Math.round(420 - 130 * t + r() * 20), 1, 0.01)
  gen('audit', 'indexed', 'state', (t) => Math.round(96 + 22 * t), 1, 0.01)
  gen('ahrefs', 'dr', 'state', (t) => Math.round(5 + 7 * t), 7, 0)
  gen('ahrefs', 'ref_domains', 'state', (t) => Math.round(244 + 610 * t ** 2), 7, 0)
  gen('ahrefs', 'backlinks', 'state', (t) => Math.round(262 + 624 * t ** 2), 7, 0)
  gen('ahrefs', 'ai_citations', 'state', (t) => Math.round(14 + 22 * t), 7, 0)
  gen('linkedin', 'followers', 'state', (t) => Math.round(780 + 640 * t), 7, 0)
  gen('linkedin', 'impressions', 'daily', (t, d) => Math.round((120 + 700 * t + r() * 300) * we(d)))
  gen('linkedin', 'engagements', 'daily', (t, d) => Math.round((3 + 25 * t + r() * 10) * we(d)))
  gen('facebook', 'reach', 'daily', (t) => Math.round(40 + 160 * t + r() * 80))
  gen('instagram', 'reach', 'daily', (t) => Math.round(20 + 90 * t + r() * 50))
  gen('facebook', 'followers', 'state', (t) => Math.round(410 + 220 * t), 7, 0)

  // ---------- tables ----------
  const tasks: Row[] = [
    { id: 't1', title: 'Viết LinkedIn post cho bài "AI agents"', type: 'linkedin_post_cmt', status: 'todo', est_tokens: 1200, input: { blog_title: 'AI agents for ecommerce', blog_url: 'https://kvytechnology.com/blog/ai-agents' }, created_at: at(0, '06:00') },
    { id: 't2', title: 'Fix 3 lỗi GSC mới (404)', type: 'audit_fix', status: 'todo', est_tokens: 800, trello_card: '[TECHNICAL] Fix GSC', input: { issue: '404 từ internal link', urls: ['/blog/old-medusa-guide', '/services/b2b', '/case-studies/acme'] }, created_at: at(0, '06:00') },
    { id: 't3', title: 'Draft blog "Medusa vs Shopify"', type: 'blog', status: 'running', est_tokens: 4500, input: { keyword: 'medusa vs shopify' }, created_at: at(0, '09:40') },
    { id: 't4', title: 'QC ảnh FB 03/12', type: 'qc_image', status: 'review', est_tokens: 940, tag: 'QC lỗi', result: '2 lỗi:\n• Ảnh post #2 có logo góc phải\n• Post #3 cùng kiểu thiết kế với post 2 ngày trước\n\nĐề xuất: thay ảnh #2, đổi layout #3.', result_tokens: 940, created_at: at(0, '07:12') },
    { id: 't5', title: 'Audit: 10 thin pages', type: 'audit_fix', status: 'review', est_tokens: 2100, result: '10 trang dưới 300 từ. Đề xuất gộp 4 trang tag vào trang chủ đề, viết thêm 300-500 từ cho 6 trang dịch vụ (danh sách kèm outline).', result_tokens: 1980, created_at: at(-1, '08:30') },
  ]
  for (let i = 1; i <= 26; i++) tasks.push({ id: `d${i}`, title: ['Đăng nháp WP: "Replatforming"', 'Log GSC lên Trello', 'QC blog hằng ngày', 'LinkedIn post + comment', 'Fix meta description'][i % 5], type: ['blog', 'audit_fix', 'qc_blog', 'linkedin_post_cmt', 'audit_fix'][i % 5], status: 'done', est_tokens: 900, done_at: at(-Math.floor(r() * 14), '15:00'), created_at: at(-15, '06:00') })

  const SRC = ['Blog', 'LinkedIn', 'QC', 'Audit', 'Trello', 'Claude']
  const DESC: Record<string, string[]> = {
    Blog: ['Đăng nháp WP "Medusa vs Shopify" (Rank Math 88)', 'Cập nhật internal link bài "Replatforming"'],
    LinkedIn: ['Post + comment bài "AI agents"', 'Đăng post standalone "Tech tip"'],
    QC: ['QC ảnh FB: 2 lỗi, đã yêu cầu sửa', 'QC blog hằng ngày: không lỗi'],
    Audit: ['Fix 3 lỗi 404 internal link', 'Thêm meta description cho 2 trang'],
    Trello: ['Log lên thẻ "[TECHNICAL] Fix GSC"', 'Chuyển thẻ "Blog: AI agents" sang Done'],
    Claude: ['Claude viết nháp LinkedIn post', 'Claude nhận xét SEO tuần'],
  }
  const work_log: Row[] = []
  for (let i = 13; i >= 0; i--) {
    const d = addDays(T, -i)
    work_log.push({ id: `w${i}s`, at: at(-i, '06:00'), source: 'Hệ thống', description: 'Đồng bộ dữ liệu 06:00, sao lưu Google Sheets', status: 'OK', tokens: 0 })
    if (d.getDay() % 6 === 0) continue
    const n = 2 + Math.floor(r() * 4)
    for (let k = 0; k < n; k++) {
      const src = SRC[Math.floor(r() * SRC.length)], h = 7 + k * 2 + Math.floor(r() * 2)
      work_log.push({ id: `w${i}-${k}`, at: at(-i, `${String(h).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}`), source: src,
        description: DESC[src][Math.floor(r() * 2)], status: i === 0 && k === n - 1 ? 'Chờ review' : src === 'LinkedIn' ? 'Đã đăng' : 'Xong',
        tokens: src === 'Claude' || src === 'QC' ? 600 + Math.round(r() * 1400) : 0 })
    }
  }

  const audit_issues: Row[] = [
    { id: 'a1', issue: 'Thin content (<300 từ)', type: 'Thin content', severity: 'high', pages: 10, status: 'Mới' },
    { id: 'a2', issue: '404 từ internal link', type: '404 internal', severity: 'high', pages: 3, status: 'Đang fix', trello_card: '[TECHNICAL] Fix GSC' },
    { id: 'a3', issue: 'Thiếu meta description', type: 'Thiếu meta', severity: 'medium', pages: 6, status: 'Chờ duyệt' },
    { id: 'a4', issue: 'TTFB > 600ms', type: 'TTFB chậm', severity: 'low', pages: 2, status: 'Theo dõi' },
    { id: 'a5', issue: 'Trang mồ côi (orphan)', type: 'Orphan', severity: 'medium', pages: 0, status: 'Xong' },
  ]
  const q = (query: string, clicks: number, impressions: number, position: number) => ({ query, clicks, impressions, ctr: +((clicks / impressions) * 100).toFixed(1), position })
  const gsc_queries = [q('medusa js development', 4, 992, 6.2), q('ecommerce agency singapore', 2, 739, 9.2), q('b2b marketplace platform', 0, 319, 11), q('medusa vs shopify', 3, 288, 5.1), q('headless commerce agency', 1, 240, 12.4), q('kvy technology', 9, 41, 1.2), q('medusa plugins', 1, 160, 8.8), q('ai agent ecommerce', 0, 122, 18.3)]
  const gsc_pages = [q('/', 22, 154, 3.6), q('/blog/medusa-vs-shopify', 6, 1580, 5.3), q('/services/ecommerce', 4, 651, 8.8), q('/blog/ai-agents', 3, 420, 9.9), q('/case-studies', 2, 210, 7.4)].map(({ query, ...x }) => ({ page: query, ...x }))
  const ga4_channels = [['Organic Search', 376], ['Direct', 164], ['Organic Social', 132], ['Referral', 8], ['AI Assistant', 6]].map(([channel, sessions]) => ({ channel, sessions }))
  const ga4_sources = [['google / organic', 365, 55.4], ['(direct) / (none)', 164, 31.2], ['linkedin / social', 86, 22], ['facebook / social', 46, 18.5], ['chatgpt.com / ai-assistant', 5, 40], ['perplexity.ai / ai-assistant', 1, 100]].map(([source, sessions, engagement]) => ({ source, sessions, engagement, ai: String(source).includes('ai-assistant') }))

  // ---------- bản tuần (Weekly SEO + AEO) ----------
  const gsc_weekly: Row[] = [], ga4_weekly: Row[] = []
  const mon = new Date(T); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7) - 7)
  const WQ: [string, number, number][] = [['medusa js development', 900, 6], ['medusa vs shopify', 520, 2.4], ['ecommerce agency singapore', 610, 9], ['b2b marketplace platform', 300, 12],
    ['headless commerce agency', 220, 13], ['kvy technology', 40, 1.2], ['medusa plugins', 150, 8.5], ['ai agent ecommerce', 110, 18], ['mercurjs marketplace', 90, 7.4],
    ['composable commerce cost', 70, 15], ['medusa b2b', 60, 4.5], ['shopify plus alternative', 45, 22], ['multi vendor marketplace development', 35, 11], ['kvy', 20, 1.1], ['medusajs hosting', 18, 26]]
  const WP: [string, number, number][] = [['/blog/medusa-vs-shopify', 1500, 5.2], ['/blog/ai-agents', 420, 9.8], ['/blog/headless-commerce-checklist', 300, 11], ['/blog/b2b-marketplace-features', 260, 12.5],
    ['/blog/replatforming-guide', 140, 16], ['/blog/medusa-plugins-we-use', 120, 8], ['/', 160, 3.5], ['/services/ecommerce', 640, 8.6], ['/case-studies', 200, 7.2]]
  for (let w = 7; w >= 0; w--) {
    const week = ymd(addDays(mon, -7 * w)), f = 0.7 + (7 - w) * 0.05
    WQ.forEach(([key, base, pos], i) => {
      if (i === 14 && w < 2) return // query mất hiển thị
      const impressions = Math.round(base * f * (0.85 + r() * 0.3)), position = +(pos + (r() - 0.5) * 2).toFixed(1)
      const clicks = position <= 3 && i === 1 ? 0 : Math.round(impressions * Math.max(0, 0.06 - position / 400) * r())
      gsc_weekly.push({ week, kind: 'query', key, clicks, impressions, ctr: impressions ? 100 * clicks / impressions : 0, position })
    })
    WP.forEach(([path, base, pos]) => {
      const impressions = Math.round(base * f * (0.85 + r() * 0.3)), position = +(pos + (r() - 0.5) * 2).toFixed(1), clicks = Math.round(impressions * 0.012 * r())
      gsc_weekly.push({ week, kind: 'page', key: 'https://kvytechnology.com' + path, clicks, impressions, ctr: impressions ? 100 * clicks / impressions : 0, position })
    })
    ;([['(direct) / (none)', 'Direct', 260], ['google / organic', 'Organic Search', 120], ['linkedin / social', 'Organic Social', 25], ['facebook.com / referral', 'Organic Social', 8],
      ['chatgpt.com / referral', 'AI Assistant', 3], ['perplexity.ai / referral', 'AI Assistant', 1], ['bing / organic', 'Organic Search', 4]] as [string, string, number][])
      .forEach(([source, channel, base]) => ga4_weekly.push({ week, source, channel, sessions: Math.round(base * f * (0.8 + r() * 0.4)), key_events: source === 'google / organic' ? Math.round(r() * 2) : 0 }))
  }
  const kw = (query: string, base: number) => ({ ...q(query, Math.round(base * 0.07), base, +(20 - base / 120).toFixed(1)), trend: Array.from({ length: 12 }, (_, i) => Math.round(base / 12 * (0.5 + i / 12 + r() * 0.3))) })
  const tracked_keywords = [kw('medusa js agency', 1210), kw('ecommerce development singapore', 930), kw('ai agent development company', 210), kw('headless commerce vietnam', 340)]
  const social_posts: Row[] = plans.filter(p => p.channel !== 'blog' && p.status === 'published').slice(-12).map((p, i) => ({
    id: `sp${i}`, platform: p.channel === 'linkedin' ? 'LinkedIn' : i % 2 ? 'Instagram' : 'Facebook', title: p.title.split(': ')[1], date: p.published_at,
    impressions: Math.round(300 + r() * 1500), engagements: Math.round(8 + r() * 80), clicks: Math.round(r() * 25) }))
  const leads: Row[] = Array.from({ length: 22 }, (_, i) => ({ id: `l${i}`, date: D(-Math.floor(r() * 60)), name: `Lead #${i + 1}`, company: ['Retail SG', 'B2B Corp', 'Fashion VN', 'Marketplace AU'][i % 4],
    source: ['Organic Search', 'LinkedIn', 'Direct', 'AI Assistant'][Math.floor(r() * 4)], page: ['/contact', '/services/ecommerce', '/blog/medusa-vs-shopify'][i % 3], status: ['Mới', 'Đã liên hệ', 'Qualified'][i % 3] }))
  const SOURCES = ['GSC', 'GA4', 'Website Audit', 'Trello', 'WordPress', 'Google Sheets', 'Slack', 'Nhập số liệu (Chrome)', 'Sao lưu Sheets']
  const sync_log = SOURCES.map((source, i) => ({ id: `s${i}`, source, at: at(0, i === 8 ? '06:07' : '06:0' + Math.min(i, 6)), ok: true, message: 'OK' }))
  const TPL = [['blog', 'Blog', 6000], ['linkedin_post_cmt', 'LinkedIn post + comment', 1500], ['linkedin_standalone', 'LinkedIn standalone', 1000], ['qc_image', 'QC ảnh', 1000], ['qc_blog', 'QC blog', 1000], ['audit_fix', 'Fix audit', 1500], ['seo_comment', 'Nhận xét SEO', 800], ['boss_report', 'Báo cáo cho sếp', 600]]
  const RULES = 'Quy tắc KVY: không dùng em dash; title viết sentence case; bài WordPress chỉ lưu nháp; ảnh social không tiêu đề, không logo, không lặp kiểu thiết kế.'
  const prompt_templates = TPL.map(([type, name, max_tokens]) => ({ type, name, max_tokens, skill: { blog: 'kvy-publish-article', linkedin_post_cmt: 'kvy-social-post-cmt', linkedin_standalone: 'kvy-social-post-standalone' }[type as string] || null,
    template: `${name}. ${RULES}\nDữ liệu:\n{{input}}\nTrả lời ngắn gọn, đúng định dạng yêu cầu.` }))
  const settings: Row[] = [
    { key: 'quarter_goals', value: [
      { kpi: 'Organic clicks', target: 360, quarter: 'Q4/2026', metric: 'gsc.clicks', agg: 'sum' },
      { kpi: 'Keyword top 10', target: 40, quarter: 'Q4/2026', metric: 'gsc.top10', agg: 'last' },
      { kpi: 'Lead (form)', target: 30, quarter: 'Q4/2026', metric: 'leads', agg: 'count' },
      { kpi: 'Health score', target: 95, quarter: 'Q4/2026', metric: 'audit.health', agg: 'last' },
      { kpi: 'AI citations', target: 50, quarter: 'Q4/2026', metric: 'ahrefs.ai_citations', agg: 'last' },
      { kpi: 'Organic clicks', target: 500, quarter: 'Q1/2027', metric: 'gsc.clicks', agg: 'sum' }] },
    { key: 'pillar_targets', value: [{ name: 'Ecommerce / Medusa', pct: 35 }, { name: 'AI systems', pct: 30 }, { name: 'Product dev', pct: 20 }, { name: 'Employer brand', pct: 15 }] },
    { key: 'token_limit', value: 40000 },
    { key: 'seo_summary', value: { badge: 'Mixed', headline: 'Ranking tăng nhưng CTR còn thấp.', body: 'Impressions tăng, vị trí trung bình cải thiện; clicks gần như đi ngang.', next: ['Viết lại title/meta cho các query trang 1 có CTR thấp', 'Thêm internal link cho query gần top 10', 'Tiếp tục nội dung dễ được AI trích dẫn'], by: 'Claude', approved: true } },
    { key: 'plan_sources', value: [
      { name: 'KVY_SEO_Master_Plan_Final', url: '', tabs: [{ tab: 'Plan', type: 'content', plan: 'SEO Master Plan', columns: { id: 'A', channel: 'B', title: 'C', pillar: 'D', publish_date: 'E', status: 'F', link: 'G', trello_card: 'H' } }] },
      { name: 'KVY_LinkedIn_Content_Plan_Final', url: '', tabs: [{ tab: 'Calendar', type: 'content', plan: 'LinkedIn Content Plan', columns: { id: 'A', channel: 'B', title: 'C', pillar: 'D', publish_date: 'E', status: 'F', link: 'G', trello_card: 'H' } }] }] },
    { key: 'plan_validation', value: [{ sheet: 'KVY_SEO_Master_Plan_Final', tab: 'Plan', cell: 'E27', problem: 'Thiếu ngày đăng', url: '' }, { sheet: 'KVY_LinkedIn_Content_Plan_Final', tab: 'Calendar', cell: 'B14', problem: 'Kênh "Linkedln" không hợp lệ', url: '' }] },
  ]
  return { plans, tasks, task_runs: [], approvals: [], work_log, metrics_daily, gsc_queries, gsc_pages, ga4_channels, ga4_sources, tracked_keywords, audit_issues, social_posts, leads, sync_log, prompt_templates, settings, usage: [], gsc_weekly, ga4_weekly }
}
