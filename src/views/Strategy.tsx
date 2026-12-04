import { useMemo, useState } from 'react'
import { setting, useStore } from '../lib/store'
import { addDays, dm, monday, parse, quarterOf, quarterRange, today, ymd } from '../lib/date'
import { goalActual, indexMetrics, quarterElapsed } from '../lib/metrics'
import { Bullet, Burn, Legend, Tip, cv } from '../components/charts'
import { Card } from '../components/ui'
import { Calendar } from './Calendar'

const ST = ['published', 'doing', 'review', 'todo'] as const
const STC = ['--ok', '--brand', '--warn', '--line']
const STL = ['Đã đăng', 'Đang làm', 'Chờ duyệt', 'Chưa làm']

export function Strategy() {
  const { db, call, toast } = useStore()
  const T = today(), asOf = ymd(T)
  const ix = useMemo(() => indexMetrics(db.metrics_daily), [db.metrics_daily])
  const goals = setting(db, 'quarter_goals', [])
  const quarters = [...new Set<string>([quarterOf(T), ...goals.map((g: any) => g.quarter)])].sort()
  const [q, setQ] = useState(quarterOf(T))
  const invalid = setting(db, 'plan_validation', [])

  const plans = useMemo(() => {
    const by = new Map<string, any[]>(); db.plans.forEach(p => { if (!by.has(p.plan)) by.set(p.plan, []); by.get(p.plan)!.push(p) })
    return [...by].map(([name, rows]) => {
      const counts = ST.map(s => rows.filter(r => r.status === s).length), total = rows.length
      const due = rows.filter(r => r.publish_date <= asOf).length, late = due - counts[0]
      const dates = rows.map(r => r.publish_date).sort()
      return { name, counts, total, due, late, from: dates[0], to: dates[dates.length - 1] }
    })
  }, [db.plans])

  // burn-up: bài SEO cộng dồn theo tuần
  const burn = useMemo(() => {
    const seo = db.plans.filter(p => p.channel === 'blog'); if (!seo.length) return null
    const start = monday(parse(seo.map(p => p.publish_date).sort()[0])), weeks: Date[] = []
    for (let w = start; w <= T; w = addDays(w, 7)) weeks.push(w)
    const end = (w: Date) => ymd(addDays(w, 6))
    return { labels: weeks.map(w => dm(w)), plan: weeks.map(w => seo.filter(p => p.publish_date <= end(w)).length), actual: weeks.map(w => seo.filter(p => p.published_at && p.published_at <= end(w)).length) }
  }, [db.plans])
  const gap = burn ? burn.plan[burn.plan.length - 1] - burn.actual[burn.actual.length - 1] : 0

  // pillar mix
  const pub = db.plans.filter(p => p.status === 'published'), pt = setting(db, 'pillar_targets', [])
  const elapsed = quarterElapsed(q, asOf)
  const [qa, qb] = quarterRange(q)

  const refresh = async () => (await call('/sync/sheets')) ? toast('Đang đọc lại plan từ Google Sheets…') : toast('Chưa nối Worker (giai đoạn 2). Đang hiện dữ liệu mẫu.')

  return <section>
    <div className="top"><h1>Strategy</h1><span className="sp" />
      {invalid.length > 0 && <a className="tag r" href="#settings" title={invalid.map((v: any) => `${v.sheet} › ${v.tab}!${v.cell}: ${v.problem}`).join('\n')}>⚠ {invalid.length} dòng lỗi trong Sheets</a>}
      <select value={q} onChange={e => setQ(e.target.value)}>{quarters.map(x => <option key={x}>{x}</option>)}</select>
      <button className="btn" onClick={refresh}>⟳ Cập nhật từ Sheets</button>
    </div>

    <Card className="mb" title="Tiến độ kế hoạch" right={<Legend items={[['--ok', 'Đã đăng'], ['--brand', 'Đang làm'], ['--warn', 'Chờ duyệt'], ['--line', 'Chưa làm'], ['--ink', '┃ mức cần đạt hôm nay']]} />}>
      {plans.map(p => <div key={p.name} className="pipe">
        <div><b>{p.name}</b><div className="muted">{dm(p.from)} – {dm(p.to)} · {p.counts[0]}/{p.total} đã đăng</div></div>
        <div className="pbar">
          {p.counts.map((x, i) => x ? <Tip key={i} t={`${STL[i]}: ${x} bài`} style={{ width: `${(x / p.total) * 100}%`, background: cv(STC[i]), color: i < 3 ? '#fff' : 'var(--muted)' }}>{x}</Tip> : null)}
          <Tip t={`Cần đạt hôm nay: ${p.due} bài`} style={{ position: 'absolute', left: `calc(${(p.due / p.total) * 100}% - 1px)`, top: -2, width: 3, height: 26, background: 'var(--ink)' }}><span /></Tip>
        </div>
        <span className={`tag ${p.late > 0 ? 'r' : 'g'}`}>{p.late > 0 ? `Trễ ${p.late} bài` : 'Đúng nhịp'}</span>
      </div>)}
    </Card>

    <div className="grid g3 mb">
      <Card title="Mục tiêu quý · nhịp độ">
        <div className="muted">{q} · quý đã qua {(elapsed * 100).toFixed(0)}% · vạch đen = target</div>
        {goals.filter((g: any) => g.quarter === q).map((g: any) => {
          const v = goalActual(db, ix, g, asOf), ok = v / g.target >= elapsed
          return <Bullet key={g.kpi} label={g.kpi} v={v} t={g.target} color={ok ? '--ok' : '--warn'}
            right={<><b>{v.toLocaleString()}</b> / {g.target.toLocaleString()} <span className={ok ? 'up' : 'down'}>{ok ? 'kịp' : 'chậm'}</span></>} />
        })}
        {!goals.some((g: any) => g.quarter === q) && <div className="muted">Chưa có mục tiêu cho {q} ({dm(qa)} – {dm(qb)}). Thêm ở tab "Mục tiêu quý" trong Sheets.</div>}
      </Card>
      <Card title="Kế hoạch vs thực tế (SEO, cộng dồn)" right={gap > 0 ? <span className="tag r">-{gap} bài</span> : <span className="tag g">Đúng nhịp</span>}>
        {burn && <Burn {...burn} />}
        <Legend items={[['--muted2', 'Kế hoạch'], ['--brand', 'Thực tế']]} />
      </Card>
      <Card title="Phân bổ chủ đề (pillar)">
        <div className="muted">% bài đã đăng · vạch đen = tỷ lệ mục tiêu</div>
        {pt.map((p: any) => {
          const a = pub.length ? Math.round((pub.filter(x => x.pillar === p.name).length / pub.length) * 100) : 0
          return <Bullet key={p.name} label={p.name} v={a} t={p.pct} max={60} color={a > p.pct + 5 ? '--warn' : '--brand'} right={<><b>{a}%</b> <span className="muted">/ {p.pct}%</span></>} />
        })}
      </Card>
    </div>

    <Calendar plans={db.plans} />
  </section>
}
