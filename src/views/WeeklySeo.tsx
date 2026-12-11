// Weekly SEO + AEO (đợt B): query cơ hội, AEO, trang bài viết, đề xuất. Dữ liệu từ bản tuần đã lưu (kvy_gsc_weekly, kvy_ga4_weekly),
// mỗi tuần thứ Hai → Chủ nhật lưu một lần nên số tuần cũ không đổi. Đề xuất sinh theo quy tắc, không tốn token.
import { useMemo, useState } from 'react'
import { setting, useStore } from '../lib/store'
import { addDays, dm, dmy, parse, ymd } from '../lib/date'
import { fmt, sum, within, type MIndex } from '../lib/metrics'
import type { Lang } from '../lib/i18n'
import { Card, Tabs } from '../components/ui'
import type { DB, Row } from '../types'

type W = { key: string; clicks: number; impressions: number; ctr: number; position: number | null }
type Line = W & { prev?: W; dImpr: number; dPos: number | null; tags: string[] }
type Rec = { p: 1 | 2 | 3; title: string; body: string }

const AI = /(^|[^a-z0-9])(chatgpt|openai|perplexity|gemini|claude|copilot|you\.com|poe)([^a-z0-9]|$)/i
const shift = (d: string, n: number) => ymd(addDays(parse(d), n))
const pathOf = (u: string) => { try { return new URL(u).pathname } catch { return u } }
const total = (list: number[]) => list.reduce((a, b) => a + (b || 0), 0)
const ZERO: W = { key: '', clicks: 0, impressions: 0, ctr: 0, position: null }

/** Gộp tuần này với tuần trước: Δ impressions, Δ vị trí (dương = lên hạng), nhãn. */
function compare(cur: Row[], prev: Row[], tag: (l: Line) => string[]): Line[] {
  const before = new Map(prev.map(r => [r.key, r as W]))
  const now = new Map(cur.map(r => [r.key, r as W]))
  const keys = new Set([...now.keys(), ...[...before].filter(([, r]) => r.impressions >= 3).map(([k]) => k)])
  return [...keys].map(key => {
    const c = now.get(key) ?? { ...ZERO, key }, p = before.get(key)
    const l: Line = { ...c, prev: p, dImpr: c.impressions - (p?.impressions ?? 0), dPos: c.position != null && p?.position != null ? p.position - c.position : null, tags: [] }
    l.tags = tag(l)
    return l
  }).sort((a, b) => b.impressions - a.impressions || b.dImpr - a.dImpr)
}

const D = ({ v, d = 0, pos = false }: { v: number | null; d?: number; pos?: boolean }) => v == null ? <span className="muted">—</span>
  : Math.abs(v) < (d ? 0.05 : 0.5) ? <span className="muted">{pos ? '→ 0.0' : '0'}</span>
  : <span className={v > 0 ? 'up' : 'down'}>{pos ? (v > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(v), d) : (v > 0 ? '+' : '') + fmt(v, d)}</span>

const TAG: Record<string, [string, string, string]> = {
  branded: ['', 'branded', 'branded'], opportunity: ['w', 'cơ hội', 'opportunity'], gaining: ['g', 'đang tăng', 'gaining'],
  losing: ['n', 'đang giảm', 'losing'], lost: ['r', 'mất hiển thị', 'lost visibility'],
}

export function WeeklySeo({ db, ix, lang }: { db: DB; ix: MIndex; lang: Lang }) {
  const { insert, toast, role } = useStore()
  const L = (vi: string, en: string) => lang === 'vi' ? vi : en
  const weeks = useMemo(() => [...new Set(db.gsc_weekly.map(r => r.week))].sort().reverse(), [db.gsc_weekly])
  const [pick, setPick] = useState<string>()
  const [filter, setFilter] = useState('all')
  const week = pick && weeks.includes(pick) ? pick : weeks[0]
  if (!week) return <Card className="mb" title={L('Weekly SEO + AEO', 'Weekly SEO + AEO')}>
    <div className="muted">{L('Chưa có bản tuần nào. Bản tuần đầu tiên được lưu ở lần đồng bộ GSC kế tiếp, sau khi đã chạy phần SQL "Báo cáo tuần" trong supabase/schema.sql.',
      'No weekly snapshot yet. The first one is stored on the next GSC sync, once the "Báo cáo tuần" SQL in supabase/schema.sql has been run.')}</div>
  </Card>

  const prevWeek = shift(week, -7), end = shift(week, 6)
  const brand = (setting(db, 'brand_terms', ['kvy']) as string[]).map(s => s.toLowerCase())
  const prefix = setting(db, 'article_prefix', '/blog/') as string
  const rows = (w: string, kind: string) => db.gsc_weekly.filter(r => r.week === w && r.kind === kind)

  const queries = compare(rows(week, 'query'), rows(prevWeek, 'query'), l => {
    const t: string[] = []
    if (brand.some(b => l.key.toLowerCase().includes(b))) t.push('branded')
    if (l.impressions === 0 && (l.prev?.impressions ?? 0) > 0) return [...t, 'lost']
    if (l.position != null && l.position >= 5 && l.position <= 20 && !t.length) t.push('opportunity')
    if (l.prev && l.dImpr > 0) t.push('gaining')
    if (l.prev && l.dImpr < 0) t.push('losing')
    return t
  })
  const pages = compare(rows(week, 'page'), rows(prevWeek, 'page'), () => [])
  const articles = pages.filter(p => pathOf(p.key).startsWith(prefix))
  const shown = filter === 'all' ? queries : queries.filter(q => q.tags.includes(filter))

  const sources = db.ga4_weekly.filter(r => r.week === week).sort((a, b) => b.sessions - a.sessions)
  const prevSources = db.ga4_weekly.filter(r => r.week === prevWeek)
  const totalSessions = total(sources.map(s => s.sessions))
  const aiNow = sources.filter(s => AI.test(s.source)), aiPrev = prevSources.filter(s => AI.test(s.source))

  // Ahrefs nhập tay: lấy snapshot mới nhất trong tuần và snapshot trước đó.
  const snap = (k: string) => { const pts = within(ix.get(k), '0000-01-01', end); return [pts.at(-1), pts.at(-2)] as const }
  const [cite, citePrev] = snap('ahrefs.ai_citations'), [citedPages, citedPagesPrev] = snap('ahrefs.ai_cited_pages')
  const ahrefs = ['dr', 'ref_domains', 'backlinks'].map(k => snap('ahrefs.' + k))

  const sumOf = (list: Line[], f: (w: W) => number, prev = false) => total(list.map(l => prev ? (l.prev ? f(l.prev) : 0) : f(l)))
  const avgPos = (list: Line[], prev = false) => {
    const items = list.map(l => prev ? l.prev : l).filter((w): w is W => !!w && w.position != null && w.impressions > 0)
    const n = total(items.map(w => w.impressions)); return n ? total(items.map(w => w.position! * w.impressions)) / n : null
  }
  const sessions = sum(within(ix.get('ga4.sessions'), week, end)), keyEvents = sum(within(ix.get('ga4.key_events'), week, end))

  const recs = rules({ queries, pages, sources, totalSessions, sessions, keyEvents, aiNow, aiPrev, cite, L })

  const commentary = db.tasks.filter(t => t.type === 'weekly_seo' && t.input?.week === week && t.result).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
  const askClaude = async () => {
    const top = (list: Line[], n: number) => list.slice(0, n).map(l => ({ key: l.key, impressions: l.impressions, d_impressions: l.dImpr, clicks: l.clicks, position: l.position && +l.position.toFixed(1), d_position: l.dPos && +l.dPos.toFixed(1), tags: l.tags }))
    await insert('tasks', {
      title: `Nhận xét Weekly SEO + AEO tuần ${dmy(week)}`, type: 'weekly_seo', status: 'todo', est_tokens: 4000, created_at: new Date().toISOString(),
      input: {
        week, yeu_cau: 'Viết nhận xét tuần cho báo cáo Weekly SEO + AEO của kvytechnology.com bằng ' + (lang === 'vi' ? 'tiếng Việt' : 'English') +
          ': 1) Data caveats (điều cần lưu ý trước khi kết luận), 2) nhận xét ngắn cho từng mục, 3) tối đa 8 đề xuất P1/P2/P3 có số liệu cụ thể. Chỉ dùng số liệu bên dưới, không bịa số.',
        tuan: `${week} → ${end}`, so_voi: `${prevWeek} → ${shift(prevWeek, 6)}`,
        ga4: { sessions, key_events: keyEvents, ai_sessions: total(aiNow.map(s => s.sessions)), ai_sessions_truoc: total(aiPrev.map(s => s.sessions)) },
        queries: top(queries, 40), lost_visibility: top(queries.filter(q => q.tags.includes('lost')), 10), articles: top(articles, 25),
        sources: sources.slice(0, 12).map(s => ({ source: s.source, channel: s.channel, sessions: s.sessions })),
        ahrefs: { ai_citations: cite?.value ?? null, ai_citations_truoc: citePrev?.value ?? null, cited_pages: citedPages?.value ?? null },
        de_xuat_tu_dong: recs.map(r => `P${r.p} ${r.title}`),
      },
    })
    toast(L('Đã tạo task ở Execute. Duyệt kết quả xong, nhận xét sẽ hiện ở đây.', 'Task created in Execute. Once approved, the commentary shows here.'))
  }

  return <>
    <div className="sec" style={{ marginTop: 24 }}>Weekly SEO + AEO <small>{dmy(week)} → {dmy(end)} · {L('so với', 'vs')} {dm(prevWeek)} → {dm(shift(prevWeek, 6))} · {L('tuần thứ Hai → Chủ nhật, mỗi tuần lưu một lần', 'Monday → Sunday weeks, each stored once')}</small></div>
    <div className="row mb">
      <span className="muted">{L('Chọn tuần', 'Pick a week')}</span>
      <select value={week} onChange={e => setPick(e.target.value)}>{weeks.map(w => <option key={w} value={w}>{dm(w)} → {dmy(shift(w, 6))}</option>)}</select>
      <span className="muted">{weeks.length} {L('tuần đã lưu', 'stored weeks')}</span>
    </div>

    <div className="sec">3. {L('Query mới nổi & cơ hội', 'Emerging queries & opportunities')}</div>
    <Card className="mb">
      <div className="mb"><Tabs value={filter} onChange={setFilter} items={[['all', L('Tất cả', 'All')], ['opportunity', L('Cơ hội (vị trí 5–20)', 'Opportunities (pos. 5–20)')],
        ['gaining', L('Đang tăng impressions', 'Gaining impressions')], ['losing', L('Đang giảm impressions', 'Losing impressions')], ['lost', L('Mất hiển thị', 'Lost visibility')]]} /></div>
      <div className="scroll" style={{ maxHeight: 520 }}><table><thead><tr><th>Query</th><th className="n">Impressions</th><th className="n">Δ impr.</th><th className="n">{L('Vị trí', 'Position')}</th><th className="n">Δ {L('vị trí', 'position')}</th><th className="n">Clicks</th></tr></thead>
        <tbody>{shown.slice(0, 150).map(q => <tr key={q.key}>
          <td>{q.key} {q.tags.map(t => <span key={t} className={`tag ${TAG[t][0]}`} style={{ marginLeft: 4 }}>{lang === 'vi' ? TAG[t][1] : TAG[t][2]}</span>)}</td>
          <td className="n">{fmt(q.impressions)}</td><td className="n"><D v={q.dImpr} /></td><td className="n">{q.impressions ? fmt(q.position, 1) : '—'}</td>
          <td className="n"><D v={q.dPos} d={1} pos /></td><td className="n">{fmt(q.clicks)}</td></tr>)}
          {!shown.length && <tr><td colSpan={6} className="muted">{L('Không có query nào.', 'No queries.')}</td></tr>}</tbody></table></div>
    </Card>

    <div className="sec">4. {L('Hiện diện AEO: AI citations (Ahrefs) + AI traffic (GA4)', 'AEO presence: AI citations (Ahrefs) + AI traffic (GA4)')}</div>
    <div className="grid g11 mb">
      <Card title="Source / medium">
        <div className="muted mb">{L(`${sources.length} nguồn có session tuần này, tổng ${fmt(totalSessions)}. AI: ${fmt(total(aiNow.map(s => s.sessions)))} session (tuần trước ${fmt(total(aiPrev.map(s => s.sessions)))}).`,
          `${sources.length} sources had sessions this week, ${fmt(totalSessions)} total. AI: ${fmt(total(aiNow.map(s => s.sessions)))} sessions (last week ${fmt(total(aiPrev.map(s => s.sessions)))}).`)}</div>
        <div className="scroll" style={{ maxHeight: 340 }}><table><thead><tr><th>Source / medium</th><th className="n">Sessions</th><th className="n">% {L('tổng', 'of total')}</th><th>{L('Kênh', 'Channel')}</th></tr></thead>
          <tbody>{sources.map(s => <tr key={s.source}><td>{AI.test(s.source) && <span className="tag w" style={{ marginRight: 4 }}>AI</span>}{s.source}</td>
            <td className="n">{fmt(s.sessions)}</td><td className="n">{fmt(totalSessions ? 100 * s.sessions / totalSessions : null, 2)}%</td><td className="muted">{s.channel}</td></tr>)}
            {!sources.length && <tr><td colSpan={4} className="muted">{L('Chưa có bản tuần GA4 cho tuần này.', 'No GA4 weekly snapshot for this week.')}</td></tr>}</tbody></table></div>
      </Card>
      <Card title={L('AI citations: Ahrefs (đo thật, không ước tính)', 'AI citations: Ahrefs (measured, not a proxy)')}>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
          <li>{cite ? <><b>{fmt(cite.value)}</b> {L('câu trả lời AI trích dẫn kvytechnology.com', 'AI responses cite kvytechnology.com')}{citedPages ? <> {L('trên', 'across')} <b>{fmt(citedPages.value)}</b> {L('trang', 'pages')}</> : null}
            {citePrev ? <> · {L('trước đó', 'previously')} {fmt(citePrev.value)}{citedPagesPrev ? ` / ${fmt(citedPagesPrev.value)} ${L('trang', 'pages')}` : ''} ({dm(citePrev.date)})</> : null} <span className="muted">· {L('số ngày', 'as of')} {dm(cite.date)}</span></>
            : <span className="muted">{L('Chưa có số AI citations. Nhập ahrefs.ai_citations (và ahrefs.ai_cited_pages) vào tab "Nhập số liệu" qua Claude in Chrome.', 'No AI citations yet. Enter ahrefs.ai_citations (and ahrefs.ai_cited_pages) in the "Nhập số liệu" tab via Claude in Chrome.')}</span>}</li>
          <li>{L('GA4 ghi nhận', 'GA4 recorded')} <b>{fmt(total(aiNow.map(s => s.sessions)))}</b> {L('session từ AI', 'AI sessions')}{aiNow.length ? ` (${aiNow.map(s => `${s.source.split(' / ')[0]} ${s.sessions}`).join(', ')})` : ''} · {L('tuần trước', 'last week')} {fmt(total(aiPrev.map(s => s.sessions)))}.</li>
          <li>{['DR', 'Referring domains', 'Backlinks'].map((n, i) => { const [a, b] = ahrefs[i]; return `${n} ${b ? fmt(b.value) + ' → ' : ''}${fmt(a?.value)}` }).join(' · ')}</li>
          <li className="muted">{L('Đây không phải thứ hạng trong câu trả lời AI: chưa có nguồn miễn phí đo được thứ hạng đó.', 'This is not an AI-answer rank: no free source measures that.')}</li>
        </ul>
      </Card>
    </div>

    <div className="sec">5. {L('Trang bài viết có traffic (GSC, 7 ngày)', 'Article pages with traffic (GSC, 7 days)')} <small>{prefix}</small></div>
    <Card className="mb">
      <div className="muted mb">{L('Tất cả', 'All')} {prefix}: <b>{fmt(sumOf(articles, w => w.impressions))} impressions, {fmt(sumOf(articles, w => w.clicks))} clicks, {L('vị trí TB', 'avg position')} {fmt(avgPos(articles), 1)}</b>
        {' '}({L('tuần trước', 'last week')} {fmt(sumOf(articles, w => w.impressions, true))} impressions, {fmt(sumOf(articles, w => w.clicks, true))} clicks, {L('vị trí', 'position')} {fmt(avgPos(articles, true), 1)}).</div>
      <div className="scroll" style={{ maxHeight: 520 }}><table><thead><tr><th>{L('Trang bài viết', 'Article page')}</th><th className="n">Impressions</th><th className="n">Δ impr.</th><th className="n">Clicks</th><th className="n">CTR</th><th className="n">{L('Vị trí', 'Position')}</th><th className="n">Δ {L('vị trí', 'position')}</th></tr></thead>
        <tbody>{articles.map(p => <tr key={p.key}><td><a href={p.key} target="_blank" rel="noreferrer">{pathOf(p.key)}</a></td><td className="n">{fmt(p.impressions)}</td><td className="n"><D v={p.dImpr} /></td>
          <td className="n">{fmt(p.clicks)}</td><td className="n">{fmt(p.ctr, 1)}%</td><td className="n">{p.impressions ? fmt(p.position, 1) : '—'}</td><td className="n"><D v={p.dPos} d={1} pos /></td></tr>)}
          {!articles.length && <tr><td colSpan={7} className="muted">{L(`Không có trang nào bắt đầu bằng ${prefix} trong tuần này.`, `No pages under ${prefix} this week.`)}</td></tr>}</tbody></table></div>
    </Card>

    <div className="sec">6. {L('Đề xuất (ưu tiên theo số liệu tuần này)', 'Recommendations (prioritised from this week\'s data)')}</div>
    <Card className="mb" right={role === 'admin' && <button className="btn s p" onClick={askClaude}>{L('Giao Claude viết nhận xét tuần', 'Ask Claude for weekly commentary')}</button>}>
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>{recs.map((r, i) => <li key={i} style={{ marginBottom: 8 }}>
        <span className={`tag ${r.p === 1 ? 'r' : r.p === 2 ? 'w' : ''}`}>P{r.p}</span> <b>{r.title}</b><div className="muted">{r.body}</div></li>)}</ol>
      {!recs.length && <div className="muted">{L('Tuần này không có điểm nào vượt ngưỡng cần xử lý.', 'Nothing crossed an action threshold this week.')}</div>}
      <div className="muted" style={{ marginTop: 8 }}>{L('Đề xuất sinh theo quy tắc cố định từ số liệu, không dùng AI. Muốn nhận xét sâu hơn thì bấm "Giao Claude".', 'Generated by fixed rules from the data, no AI. For deeper commentary, ask Claude.')}</div>
      {commentary && <div className="card" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}><b>{L('Nhận xét của Claude', 'Claude\'s commentary')}</b> <span className="muted">· {commentary.status === 'done' ? L('đã duyệt', 'approved') : L('chờ duyệt', 'pending review')}</span><div style={{ marginTop: 6 }}>{commentary.result}</div></div>}
    </Card>
  </>
}

function rules({ queries, pages, sources, totalSessions, sessions, keyEvents, aiNow, aiPrev, cite, L }: {
  queries: Line[]; pages: Line[]; sources: Row[]; totalSessions: number; sessions: number; keyEvents: number; aiNow: Row[]; aiPrev: Row[]; cite?: { value: number }; L: (vi: string, en: string) => string
}): Rec[] {
  const out: Rec[] = []
  const q = (l: Line) => `"${l.key}" ${fmt(l.impressions)} impr. @ ${fmt(l.position, 1)}`
  const noClick = queries.filter(l => l.impressions >= 50 && l.position != null && l.position <= 3 && l.clicks === 0).slice(0, 3)
  if (noClick.length) out.push({ p: 1, title: L(`${noClick.length} query top 3 nhưng 0 click`, `${noClick.length} top-3 queries with 0 clicks`),
    body: noClick.map(q).join('; ') + '. ' + L('Vị trí 1–3 mà không có click thường do AI Overview hoặc snippet chưa trả lời câu hỏi. Kiểm tra SERP thật, đưa câu trả lời/giá vào title, meta và đoạn mở đầu.',
      'Positions 1–3 with no clicks usually mean an AI Overview or a snippet that does not answer the question. Check the live SERP; put the answer in the title, meta and opening paragraph.') })
  if (sessions >= 50 && keyEvents === 0) out.push({ p: 1, title: L(`0 key event trên ${fmt(sessions)} session`, `0 key events on ${fmt(sessions)} sessions`),
    body: L('Không ghi nhận chuyển đổi nào. Kiểm tra sự kiện gửi form liên hệ đã được đánh dấu là key event trong GA4 chưa.', 'No conversions recorded. Check that the contact-form submit event is marked as a key event in GA4.') })
  const opp = queries.filter(l => l.tags.includes('opportunity') && l.impressions >= 20).slice(0, 4)
  if (opp.length) out.push({ p: 2, title: L('Query ở trang 1–2 có thể đẩy lên top 5', 'Page 1–2 queries that can move into the top 5'),
    body: opp.map(q).join('; ') + '. ' + L('Tối ưu title/H1 theo đúng query, thêm internal link từ trang mạnh.', 'Align title/H1 with the query and add internal links from strong pages.') })
  const lost = queries.filter(l => l.tags.includes('lost') && (l.prev?.impressions ?? 0) >= 10).slice(0, 4)
  if (lost.length) out.push({ p: 2, title: L(`${lost.length} query mất hiển thị`, `${lost.length} queries lost visibility`),
    body: lost.map(l => `"${l.key}" ${fmt(l.prev!.impressions)} → 0`).join('; ') + '. ' + L('Kiểm tra URL Inspection (canonical, noindex, trang đã gộp?) trước khi viết thêm.', 'Check URL Inspection (canonical, noindex, merged?) before writing more.') })
  const drift = pages.filter(l => l.dImpr >= 20 && l.dPos != null && l.dPos <= -3).slice(0, 3)
  if (drift.length) out.push({ p: 2, title: L('Nhiều impressions hơn nhưng tụt hạng', 'More impressions, lower rank'),
    body: drift.map(l => `${pathOf(l.key)}: ${fmt(l.prev?.impressions)} → ${fmt(l.impressions)} impr., ${L('vị trí', 'position')} ${fmt(l.prev?.position, 1)} → ${fmt(l.position, 1)}`).join('; ') + '. ' +
      L('Trang đang hút query kém liên quan. Xem query của trang trong GSC và quyết định thu hẹp chủ đề hay tách bài.', 'The page is attracting less relevant queries. Review its GSC queries and decide whether to narrow the topic or split it.') })
  const direct = sources.find(s => s.source === '(direct) / (none)')
  if (direct && totalSessions >= 30 && direct.sessions / totalSessions >= 0.6) out.push({ p: 2, title: L(`Direct chiếm ${fmt(100 * direct.sessions / totalSessions)}% session`, `Direct is ${fmt(100 * direct.sessions / totalSessions)}% of sessions`),
    body: L('Tỷ lệ Direct cao thường do bot hoặc traffic nội bộ. Bật bộ lọc Internal Traffic trong GA4 và kiểm tra bot trước khi đọc tổng session.', 'A high Direct share often means bots or internal traffic. Enable the GA4 Internal Traffic filter and check for bots before reading totals.') })
  const dropped = pages.filter(l => (l.prev?.clicks ?? 0) >= 5 && l.clicks <= l.prev!.clicks / 2).slice(0, 3)
  if (dropped.length) out.push({ p: 2, title: L('Trang giảm hơn một nửa click', 'Pages lost over half their clicks'),
    body: dropped.map(l => `${pathOf(l.key)}: ${fmt(l.prev!.clicks)} → ${fmt(l.clicks)}`).join('; ') + '.' })
  const ai = total(aiNow.map(s => s.sessions)), aiBefore = total(aiPrev.map(s => s.sessions))
  out.push({ p: 3, title: L(`AI traffic: ${fmt(ai)} session (tuần trước ${fmt(aiBefore)})`, `AI traffic: ${fmt(ai)} sessions (last week ${fmt(aiBefore)})`),
    body: cite ? L(`AI citations hiện là ${fmt(cite.value)}. Theo dõi trang nào được trích dẫn để làm thêm nội dung cùng dạng.`, `AI citations are at ${fmt(cite.value)}. Track which pages are cited and create more in that format.`)
      : L('Chưa có số AI citations từ Ahrefs. Nhập hằng tuần để đo AEO.', 'No Ahrefs AI citations yet. Enter them weekly to measure AEO.') })
  return out.sort((a, b) => a.p - b.p).slice(0, 8)
}
