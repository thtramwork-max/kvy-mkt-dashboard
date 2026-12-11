import { useMemo, useState } from 'react'
import { setting, useStore } from '../lib/store'
import { addDays, dm, dmy, parse, range, today, vnDay, ymd } from '../lib/date'
import { avg, back, daily, delta, first, fmt, indexMetrics, last, pct, sum, within, type MIndex } from '../lib/metrics'
import { tr, type Lang } from '../lib/i18n'
import { Area, Bars, HBar, Spark } from '../components/charts'
import { Card, Tabs } from '../components/ui'
import type { DB, Row } from '../types'

type Ctx = { db: DB; ix: MIndex; asOf: string; t: (k: string) => string }
type K = { l: string; v: string; d?: [string, string] | string; s?: (number | null)[] }

const Kpis = ({ items, cols = 6 }: { items: K[]; cols?: number }) => <div className={`grid g${cols} mb`}>{items.map(k => {
  const [dt, dc] = Array.isArray(k.d) ? k.d : [k.d || '', '']
  return <div key={k.l} className="card kpi"><div className="muted">{k.l}</div><div className="v">{k.v}</div><div className={`d ${dc}`}>{dt}&nbsp;</div>{k.s && <Spark data={k.s} />}</div>
})}</div>

/** KPI 28 ngày: tổng (daily) hoặc trung bình (state) so với 28 ngày trước */
function kpi({ ix, asOf }: Ctx, key: string, l: string, mode: 'sum' | 'avg' | 'last', d = 0, inverse = false, suffix = ''): K {
  const pts = ix.get(key), a = back(asOf, 28), pa = back(ymd(addDays(parse(a), -1)), 28), pb = ymd(addDays(parse(a), -1))
  const f = mode === 'sum' ? sum : mode === 'avg' ? avg : last
  const cur = within(pts, a, asOf), prev = within(pts, pa, pb)
  const v = cur.length ? f(cur) : null
  return { l, v: fmt(v, d) + (v != null ? suffix : ''), d: delta(pct(v, prev.length ? f(prev) : null), inverse), s: daily(pts, a, asOf) }
}

export function Report() {
  const { db, call, toast, insert, role } = useStore()
  // Trang Social và Leads đang làm lại: member thấy mờ, không mở được. Admin vẫn xem để kiểm tra.
  const locked = role === 'member' ? ['social', 'leads'] : []
  const [lang, setLang] = useState<Lang>('vi')
  const [tab, setTab] = useState('audit')
  const dates = Array.from({ length: 30 }, (_, i) => ymd(addDays(today(), -i)))
  const [asOf, setAsOf] = useState(dates[0])
  const ix = useMemo(() => indexMetrics(db.metrics_daily), [db.metrics_daily])
  const t = tr(lang), c: Ctx = { db, ix, asOf, t }
  const boss = async () => {
    await insert('tasks', { title: `Báo cáo cho sếp: ${tab} ${dmy(asOf)}`, type: 'boss_report', status: 'todo', est_tokens: 600, input: { tab, date: asOf, lang }, created_at: new Date().toISOString() })
    toast('Đã tạo task "Báo cáo cho sếp" ở cột Cần làm (Execute).')
  }
  return <section>
    <div className="top"><h1>{t('report')}</h1><span className="sp" />
      <Tabs items={[['en', 'EN'], ['vi', 'VI']]} value={lang} onChange={v => setLang(v as Lang)} />
      <label className="muted">{t('history')} <select value={asOf} onChange={e => setAsOf(e.target.value)}>{dates.map(d => <option key={d} value={d}>{dmy(d)}</option>)}</select></label>
      <button className="btn" onClick={async () => (await call('/backup/sheets')) ? toast('Đang sao lưu sang Google Sheets…') : toast('Chưa nối Worker (giai đoạn 4).')}>{t('syncExcel')}</button>
      <button className="btn p" onClick={boss}>{t('boss')}</button></div>
    <Tabs items={['audit', 'seo', 'social', 'leads', 'weekly'].map(k => [k, t(k)])} value={tab} onChange={setTab} locked={locked} />
    {tab === 'audit' && <Audit {...c} />}
    {tab === 'seo' && <Seo {...c} />}
    {tab === 'social' && !locked.includes('social') && <Social {...c} />}
    {tab === 'leads' && !locked.includes('leads') && <Leads {...c} />}
    {tab === 'weekly' && <Weekly {...c} />}
  </section>
}

const SEV: Record<string, string> = { high: 'r', medium: 'w', low: '' }
function Audit(c: Ctx) {
  const { db, ix, asOf, t } = c, { insert, toast, call } = useStore()
  const hp = within(ix.get('audit.health'), back(asOf, 84), asOf).filter((_, i, a) => (a.length - 1 - i) % 7 === 0)
  return <>
    <div className="sec">Website Audit <small>{t('scanned')} {dmy(asOf)} 06:00 · crawler</small></div>
    <Kpis items={[kpi(c, 'audit.health', 'Health', 'last'), kpi(c, 'audit.pages_crawled', 'Pages crawled', 'last'), kpi(c, 'audit.high_errors', t('high') + ' (errors)', 'last', 0, true),
      kpi(c, 'audit.warnings', 'Warnings', 'last', 0, true), kpi(c, 'audit.ttfb_ms', 'Mean TTFB', 'last', 0, true, ' ms'), kpi(c, 'audit.indexed', 'Indexed', 'last')]} />
    <div className="grid g11 mb">
      <Card title={t('healthTrend')}><Area labels={hp.map(p => dm(p.date))} data={hp.map(p => p.value)} color="--ok" /></Card>
      <Card title={t('errByType')}><HBar items={db.audit_issues.map(i => [i.type, i.pages])} color="--bad" /></Card>
    </div>
    <Card className="mb" title={t('issues')}>
      <table><thead><tr><th>{t('issue')}</th><th>{t('severity')}</th><th className="n">{t('pages')}</th><th>{t('status')}</th><th /></tr></thead><tbody>
        {db.audit_issues.filter(i => i.pages > 0).map(i => <tr key={i.id}><td>{i.issue}</td><td><span className={`tag ${SEV[i.severity]}`}>{t(i.severity)}</span></td><td className="n">{i.pages}</td><td>{i.status}</td><td>
          <button className="btn s p" onClick={async () => { await insert('tasks', { title: `Fix: ${i.issue} (${i.pages} trang)`, type: 'audit_fix', status: 'todo', est_tokens: 1500, trello_card: i.trello_card || null, input: { issue: i.issue, pages: i.pages }, created_at: new Date().toISOString() }); toast('Đã tạo task ở Execute.') }}>{t('assign')}</button>{' '}
          {i.trello_card && <button className="btn s" onClick={async () => (await call('/trello/log', { issue: i.id })) || toast('Chưa nối Worker (giai đoạn 2).')}>{t('logTrello')}</button>}</td></tr>)}
      </tbody></table>
      <div className="muted" style={{ marginTop: 8 }}>{t('noValidate')}</div>
    </Card>
  </>
}

function Seo(c: Ctx) {
  const { db, ix, asOf, t } = c
  const s = setting(db, 'seo_summary'), a = back(asOf, 28), days = range(a, asOf)
  const g = (k: string) => daily(ix.get(k), a, asOf)
  const clicks = sum(within(ix.get('gsc.clicks'), a, asOf)), brand = sum(within(ix.get('gsc.brand_clicks'), a, asOf)), impr = sum(within(ix.get('gsc.impressions'), a, asOf))
  const top10 = last(within(ix.get('gsc.top10'), a, asOf))
  return <>
    {s && <Card className="sum mb" title={t('summary')}>
      <div><span className="badge">{s.badge}</span><b>{s.headline}</b> {s.body}</div>
      <div style={{ marginTop: 8 }}><b>{t('next')}</b><ol>{s.next.map((x: string) => <li key={x}>{x}</li>)}</ol></div>
      <div className="muted">{t('reviewedBy')} {s.by} · {s.approved ? t('approved') : t('pending')}</div>
    </Card>}
    <div className="sec">Google Search Console <small>{dmy(a)} → {dmy(asOf)}</small></div>
    <Kpis items={[kpi(c, 'gsc.clicks', 'Clicks', 'sum'), kpi(c, 'gsc.impressions', 'Impressions', 'sum'),
      { l: 'CTR', v: impr ? fmt((clicks / impr) * 100, 1) + '%' : '—', s: g('gsc.clicks').map((v, i) => { const im = g('gsc.impressions')[i]; return v == null || !im ? null : (v / im) * 100 }) },
      kpi(c, 'gsc.position', 'Avg position', 'avg', 1, true), { ...kpi(c, 'gsc.queries', 'Queries', 'last'), d: `${fmt(top10)} top 10` },
      { ...kpi(c, 'gsc.brand_clicks', 'Brand clicks', 'sum'), d: clicks ? `${fmt((brand / clicks) * 100)}% clicks` : '' }]} />
    <div className="grid g11 mb">
      <Card><div className="muted">{t('dailyImpr')}</div><Bars labels={days.map(dm)} data={g('gsc.impressions')} color="--c-impr" /></Card>
      <Card><div className="muted">{t('dailyClicks')}</div><Bars labels={days.map(dm)} data={g('gsc.clicks')} color="--c-clicks" /></Card>
    </div>
    <div className="grid g11 mb">
      <Card title={t('topQ')}><QTable rows={[...db.gsc_queries].sort((x, y) => y.impressions - x.impressions)} k="query" /></Card>
      <Card title={t('topP')}><QTable rows={[...db.gsc_pages].sort((x, y) => y.clicks - x.clicks)} k="page" /></Card>
    </div>
    <div className="sec">Google Analytics 4 <small>{dmy(a)} → {dmy(asOf)}</small></div>
    <Kpis items={[kpi(c, 'ga4.sessions', 'Sessions', 'sum'), kpi(c, 'ga4.users', 'Users', 'sum'), kpi(c, 'ga4.engagement_rate', 'Engagement rate', 'avg', 1, false, '%'),
      kpi(c, 'ga4.key_events', 'Key events', 'sum'), kpi(c, 'ga4.avg_engagement_sec', 'Avg engagement', 'avg', 0, false, 's'), kpi(c, 'ga4.ai_sessions', 'AI assistant', 'sum')]} />
    <Card className="mb"><div className="muted">{t('dailySessions')}</div><Bars labels={days.map(dm)} data={g('ga4.sessions')} color="--c-sess" /></Card>
    <div className="grid g11 mb">
      <Card title={t('channels')}><HBar items={db.ga4_channels.map(r => [r.channel, r.sessions])} color="--c-sess" /></Card>
      <Card title={t('srcAi')}><div className="scroll"><table><thead><tr><th>Source</th><th className="n">Sessions</th><th className="n">Eng. %</th></tr></thead><tbody>
        {db.ga4_sources.map(r => <tr key={r.source}><td>{r.source} {r.ai && <span className="tag">AI</span>}</td><td className="n">{fmt(r.sessions)}</td><td className="n">{fmt(r.engagement, 1)}</td></tr>)}</tbody></table></div></Card>
    </div>
    <div className="sec">{t('tracked')}</div>
    <Card className="mb"><table><thead><tr><th>Query</th><th className="n">Clicks</th><th className="n">Impr.</th><th className="n">CTR</th><th className="n">Pos.</th><th>{t('trend')}</th></tr></thead><tbody>
      {db.tracked_keywords.map(r => <tr key={r.query}><td>{r.query}</td><td className="n">{fmt(r.clicks)}</td><td className="n">{fmt(r.impressions)}</td><td className="n">{fmt(r.ctr, 1)}</td><td className="n">{fmt(r.position, 1)}</td><td><Spark data={r.trend} w={90} h={20} /></td></tr>)}
    </tbody></table></Card>
    <RangeExplorer {...c} />
    <Tech {...c} />
  </>
}

const QTable = ({ rows, k }: { rows: Row[]; k: string }) => <div className="scroll"><table><thead><tr><th>{k === 'query' ? 'Query' : 'Page'}</th><th className="n">Clicks</th><th className="n">Impr.</th><th className="n">CTR</th><th className="n">Pos.</th></tr></thead><tbody>
  {rows.map(r => <tr key={r[k]}><td>{r[k]}</td><td className="n">{fmt(r.clicks)}</td><td className="n">{fmt(r.impressions)}</td><td className="n">{fmt(r.ctr, 1)}</td><td className="n">{fmt(r.position, 1)}</td></tr>)}</tbody></table></div>

const RX: [string, string, number][] = [['gsc.clicks', 'GSC — clicks', 0], ['gsc.impressions', 'GSC — impressions (ngày)', 0], ['ga4.sessions', 'GA4 — sessions', 0], ['ga4.key_events', 'GA4 — key events', 0], ['linkedin.impressions', 'LinkedIn — impressions', 0],
  ['gsc.impressions_28', 'GSC — impressions', 0], ['gsc.ctr_28', 'GSC — CTR %', 2],
  ['gsc.position', 'GSC — avg position', 1], ['audit.health', 'Audit — health', 0], ['ahrefs.ref_domains', 'Ahrefs — referring domains', 0], ['ahrefs.ai_citations', 'Ahrefs — AI citations', 0], ['linkedin.followers', 'LinkedIn — followers', 0]]

function RangeExplorer({ ix, asOf, t }: Ctx) {
  const [mode, setMode] = useState<'trend' | 'compare'>('trend')
  const [preset, setPreset] = useState(0)
  const allFrom = RX.map(([k]) => ix.get(k)[0]?.date).filter(Boolean).sort()[0] || asOf
  const from = preset ? back(asOf, preset) : allFrom, n = range(from, asOf).length
  const pFrom = ymd(addDays(parse(from), -n)), pTo = ymd(addDays(parse(from), -1))
  const groups = (['daily', 'rolling28', 'state'] as const).map(kind => RX.filter(([k]) => ix.kind(k) === kind))
  const chg = (a: number | null, b: number | null, d = 0) => { const p = pct(a, b); return p == null ? <td className="n">—</td> : <td className={`n ${p >= 0 ? 'up' : 'down'}`}>{p >= 0 ? '▲' : '▼'} {fmt(Math.abs(p), d)}%</td> }
  const path = (k: string) => <td><Spark data={daily(ix.get(k), from, asOf)} labels={range(from, asOf).map(dm)} w={140} h={22} /></td>
  return <><div className="sec">{t('range')} <small>{t('rangeSub')}</small></div>
    <Card className="mb">
      <div className="chips">
        <span className={`chip ${mode === 'trend' ? 'on' : ''}`} onClick={() => setMode('trend')}>{t('tTrend')}</span>
        <span className={`chip ${mode === 'compare' ? 'on' : ''}`} onClick={() => setMode('compare')}>{t('tCompare')}</span>
        <span className="muted">{mode === 'compare' ? `A: ${dmy(from)} → ${dmy(asOf)} · B: ${dmy(pFrom)} → ${dmy(pTo)}` : `${dmy(from)} → ${dmy(asOf)}`}</span>
        <span className="sp" />
        {[7, 30, 90, 0].map(p => <span key={p} className={`chip ${preset === p ? 'on' : ''}`} onClick={() => setPreset(p)}>{p ? `${p} ${t('days')}` : t('all')}</span>)}
      </div>
      {groups.map((g, gi) => <div key={gi}>
        <div className={`lab ${'abc'[gi]}`}>{t(['gA', 'gB', 'gC'][gi])}</div>
        <table className="kt"><thead><tr><th>{t('metric')}</th>
          {mode === 'compare' ? <><th className="n">{t('rangeA')}</th><th className="n">{t('rangeB')}</th><th className="n">{t('change')}</th></>
            : gi === 0 ? <><th className="n">{t('total')}</th><th className="n">{t('perDay')}</th><th className="n">{t('peak')}</th></> : <><th className="n">{t('start')}</th><th className="n">{t('end')}</th><th className="n">{t('change')}</th></>}
          <th>{t('path')}</th></tr></thead><tbody>
          {g.map(([k, l, d]) => {
            const cur = within(ix.get(k), from, asOf), prev = within(ix.get(k), pFrom, pTo)
            if (mode === 'compare') { const f = gi === 0 ? (p: any) => (p.length ? sum(p) : null) : last; const A = f(cur), B = f(prev); return <tr key={k}><td>{l}</td><td className="n">{fmt(A, d)}</td><td className="n">{fmt(B, d)}</td>{chg(A, B)}{path(k)}</tr> }
            if (gi === 0) return <tr key={k}><td>{l}</td><td className="n">{cur.length ? fmt(sum(cur), d) : '—'}</td><td className="n">{fmt(avg(cur), 1)}</td><td className="n">{cur.length ? fmt(Math.max(...cur.map(p => p.value)), d) : '—'}</td>{path(k)}</tr>
            return <tr key={k}><td>{l}</td><td className="n">{fmt(first(cur), d)}</td><td className="n">{fmt(last(cur), d)}</td>{chg(last(cur), first(cur))}{path(k)}</tr>
          })}</tbody></table></div>)}
      <div className="muted" style={{ marginTop: 8 }}>{t('missing')}</div>
    </Card></>
}

function Tech({ ix, asOf, t }: Ctx) {
  const L = (k: string, d = 0, suf = '') => { const v = last(within(ix.get(k), '0000', asOf)); return v == null ? '—' : fmt(v, d) + suf }
  const ahrefsAt = within(ix.get('ahrefs.dr'), '0000', asOf).slice(-1)[0]?.date
  const Box = ({ items }: { items: [string, string][] }) => <div className="grid g3">{items.map(([l, v]) => <div key={l} className="mini"><div className="muted">{l}</div><div className="kv">{v}</div></div>)}</div>
  return <div className="grid g11">
    <Card title={t('technical')}><Box items={[['Health', L('audit.health')], ['Pages crawled', L('audit.pages_crawled')], ['Mean TTFB', L('audit.ttfb_ms', 0, ' ms')], ['Indexed', L('audit.indexed')], ['Warnings', L('audit.warnings')], ['High errors', L('audit.high_errors')]]} />
      <div className="muted" style={{ marginTop: 8 }}>{t('source')}: Website Audit, {dmy(asOf)}</div></Card>
    <Card title={t('ahrefs')}><Box items={[['DR', L('ahrefs.dr')], ['Ref. domains', L('ahrefs.ref_domains')], ['Backlinks', L('ahrefs.backlinks')], ['AI citations', L('ahrefs.ai_citations')]]} />
      <div className="muted" style={{ marginTop: 8 }}>{t('updated')} {ahrefsAt ? dmy(ahrefsAt) : '—'} · {t('viaChrome')}</div></Card>
  </div>
}

function Social(c: Ctx) {
  const { db, ix, asOf, t } = c, a = back(asOf, 28), days = range(a, asOf)
  return <>
    <div className="sec">Social <small>{dmy(a)} → {dmy(asOf)} · {t('viaChrome')}</small></div>
    <Kpis items={[kpi(c, 'linkedin.followers', 'LinkedIn ' + t('followers'), 'last'), kpi(c, 'linkedin.impressions', 'LinkedIn impressions', 'sum'), kpi(c, 'linkedin.engagements', 'LinkedIn engagements', 'sum'),
      kpi(c, 'facebook.followers', 'Facebook ' + t('followers'), 'last'), kpi(c, 'facebook.reach', 'Facebook reach', 'sum'), kpi(c, 'instagram.reach', 'Instagram reach', 'sum')]} />
    <div className="grid g11 mb">
      <Card><div className="muted">LinkedIn impressions</div><Bars labels={days.map(dm)} data={daily(ix.get('linkedin.impressions'), a, asOf)} color="--c-li" /></Card>
      <Card><div className="muted">FB + IG reach</div><Bars labels={days.map(dm)} data={daily(ix.get('facebook.reach'), a, asOf).map((v, i) => v == null ? null : v + (daily(ix.get('instagram.reach'), a, asOf)[i] || 0))} color="--c-fb" /></Card>
    </div>
    <Card title={t('posts')}><div className="scroll"><table><thead><tr><th>{t('date')}</th><th>{t('platform')}</th><th>{t('post')}</th><th className="n">Impr.</th><th className="n">Eng.</th><th className="n">Clicks</th></tr></thead><tbody>
      {[...db.social_posts].sort((x, y) => String(y.date).localeCompare(x.date)).map(p => <tr key={p.id}><td>{dm(p.date)}</td><td>{p.platform}</td><td>{p.title}</td><td className="n">{fmt(p.impressions)}</td><td className="n">{fmt(p.engagements)}</td><td className="n">{fmt(p.clicks)}</td></tr>)}
    </tbody></table></div></Card>
  </>
}

function Leads({ db, asOf, t }: Ctx) {
  const a = back(asOf, 28), cur = db.leads.filter(l => l.date >= a && l.date <= asOf), prev = db.leads.filter(l => l.date >= back(ymd(addDays(parse(a), -1)), 28) && l.date < a)
  const days = range(back(asOf, 60), asOf), by = new Map<string, number>(); cur.forEach(l => by.set(l.source, (by.get(l.source) || 0) + 1))
  return <>
    <div className="sec">Leads <small>{dmy(a)} → {dmy(asOf)} · Slack (form website)</small></div>
    <Kpis cols={3} items={[{ l: 'Leads (28d)', v: fmt(cur.length), d: delta(pct(cur.length, prev.length)) }, { l: 'Qualified', v: fmt(cur.filter(l => l.status === 'Qualified').length) }, { l: 'AI Assistant', v: fmt(cur.filter(l => l.source === 'AI Assistant').length) }]} />
    <div className="grid g11 mb">
      <Card title={t('leadsBySrc')}><HBar items={[...by].sort((x, y) => y[1] - x[1])} color="--brand" /></Card>
      <Card><div className="muted">Leads / ngày (60 ngày)</div><Bars labels={days.map(dm)} data={days.map(d => db.leads.filter(l => l.date === d).length)} color="--brand" h={120} /></Card>
    </div>
    <Card title={t('leadsList')}><div className="scroll"><table><thead><tr><th>{t('date')}</th><th>Lead</th><th>{t('company')}</th><th>{t('source')}</th><th>{t('page')}</th><th>{t('status')}</th></tr></thead><tbody>
      {[...db.leads].filter(l => l.date <= asOf).sort((x, y) => y.date.localeCompare(x.date)).map(l => <tr key={l.id}><td>{dm(l.date)}</td><td>{l.name}</td><td>{l.company}</td><td>{l.source}</td><td>{l.page}</td><td><span className={`tag ${l.status === 'Qualified' ? 'g' : l.status === 'Mới' ? 'w' : ''}`}>{l.status}</span></td></tr>)}
    </tbody></table></div></Card>
  </>
}

function Weekly(c: Ctx) {
  const { db, ix, asOf, t } = c, a = back(asOf, 7), pa = back(ymd(addDays(parse(a), -1)), 7), pb = ymd(addDays(parse(a), -1))
  const w = (k: string, l: string, inv = false): K => { const A = sum(within(ix.get(k), a, asOf)), B = sum(within(ix.get(k), pa, pb)); return { l, v: fmt(A), d: delta(pct(A, B), inv), s: daily(ix.get(k), a, asOf) } }
  const log = db.work_log.filter(x => vnDay(x.at) >= a && vnDay(x.at) <= asOf && x.source !== 'Hệ thống')
  const by = new Map<string, number>(); log.forEach(x => by.set(x.source, (by.get(x.source) || 0) + 1))
  return <>
    <div className="sec">{t('weekKpi')} <small>{dmy(a)} → {dmy(asOf)} · {t('vsPrev')}</small></div>
    <Kpis items={[w('gsc.clicks', 'GSC clicks'), w('gsc.impressions', 'GSC impressions'), w('ga4.sessions', 'GA4 sessions'), w('ga4.key_events', 'Key events'), w('linkedin.impressions', 'LinkedIn impr.'),
      { l: 'Leads', v: fmt(db.leads.filter(l => l.date >= a && l.date <= asOf).length) }]} />
    <div className="grid g11">
      <Card title={`${t('weekDone')} (${log.length})`}><HBar items={[...by].sort((x, y) => y[1] - x[1])} color="--brand" /></Card>
      <Card title={t('posts')}><table><tbody>{db.plans.filter(p => p.published_at && p.published_at >= a && p.published_at <= asOf).map(p => <tr key={p.id}><td>{dm(p.published_at)}</td><td>{p.title}</td></tr>)}</tbody></table></Card>
    </div>
  </>
}
