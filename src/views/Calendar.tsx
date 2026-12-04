import { useMemo, useState } from 'react'
import type { Row } from '../types'
import { addDays, dmy, isoWeek, monday, today, ymd } from '../lib/date'
import { Card, CH, Panel, STATUS_PLAN, Tabs } from '../components/ui'
import { Legend } from '../components/charts'

const HEAD = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN']

export function Calendar({ plans, asOf }: { plans: Row[]; asOf?: Date }) {
  const T = asOf || today()
  const [mode, setMode] = useState<'month' | 'week'>('month')
  const [cursor, setCursor] = useState(new Date(T.getFullYear(), T.getMonth(), 1))
  const [weekStart, setWeekStart] = useState(monday(T))
  const [open, setOpen] = useState<Row>()
  const byDay = useMemo(() => { const m = new Map<string, Row[]>(); plans.forEach(p => { if (!m.has(p.publish_date)) m.set(p.publish_date, []); m.get(p.publish_date)!.push(p) }); return m }, [plans])
  const curWeek = ymd(monday(T))

  const weeks: Date[] = []
  if (mode === 'week') weeks.push(weekStart)
  else { const end = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0); for (let w = monday(cursor); w <= end; w = addDays(w, 7)) weeks.push(w) }

  const nav = (n: number) => mode === 'week' ? setWeekStart(addDays(weekStart, 7 * n)) : setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1))
  const title = mode === 'week' ? `Tuần ${isoWeek(weekStart)} · ${dmy(weekStart)} – ${dmy(addDays(weekStart, 6))}` : `Tháng ${cursor.getMonth() + 1}/${cursor.getFullYear()}`

  return <Card className="mb" title="Lịch nội dung" right={<>
    <button className="btn s" onClick={() => nav(-1)}>‹</button><b>{title}</b><button className="btn s" onClick={() => nav(1)}>›</button>
    <button className="btn s" onClick={() => { setCursor(new Date(T.getFullYear(), T.getMonth(), 1)); setWeekStart(monday(T)) }}>Hôm nay</button>
    <span className="sp" />
    <Legend items={[['--c-blog', 'Blog'], ['--c-li', 'LinkedIn'], ['--c-fb', 'FB/IG']]} /><span className="muted">✓ đã đăng</span>
    <Tabs items={[['week', 'Tuần'], ['month', 'Tháng']]} value={mode} onChange={v => setMode(v as any)} />
  </>}>
    <div className="mc">
      <div className="wr hd"><div className="h">Tuần</div>{HEAD.map(h => <div key={h} className="h">{h}</div>)}</div>
      {weeks.map(w => {
        const cw = ymd(w) === curWeek
        const days = Array.from({ length: 7 }, (_, k) => addDays(w, k))
        const items = days.flatMap(d => byDay.get(ymd(d)) || [])
        return <div key={ymd(w)} className={`wr${cw ? ' cw' : ''}${mode === 'week' ? ' big' : ''}`}>
          <div className="wn">W{isoWeek(w)}{cw && <><br />ĐANG CHẠY<br />{items.filter(p => p.status === 'published').length}/{items.length} bài</>}</div>
          {days.map(d => {
            const k = ymd(d), dw = d.getDay()
            return <div key={k} className={`c${mode === 'month' && d.getMonth() !== cursor.getMonth() ? ' o' : ''}${dw % 6 === 0 ? ' we' : ''}${k === ymd(T) ? ' t' : ''}`}>
              <span className="d">{d.getDate()}</span>
              {(byDay.get(k) || []).map(p => <span key={p.id} className={`ev ${CH[p.channel]?.[1]}`} title={p.title} onClick={() => setOpen(p)}>{p.status === 'published' ? '✓ ' : ''}{p.title}</span>)}
            </div>
          })}
        </div>
      })}
    </div>
    {open && <Panel title={open.title} sub={`${open.plan} · ${open.id}`} onClose={() => setOpen(undefined)}>
      <table className="kv"><tbody>
        <tr><th>Kênh</th><td>{CH[open.channel]?.[0]}</td></tr>
        <tr><th>Pillar</th><td>{open.pillar}</td></tr>
        <tr><th>Ngày dự kiến</th><td>{dmy(open.publish_date)}</td></tr>
        <tr><th>Trạng thái</th><td><span className={`tag ${STATUS_PLAN[open.status]?.[1]}`}>{STATUS_PLAN[open.status]?.[0]}</span>{open.published_at && <span className="muted"> · đăng {dmy(open.published_at)}</span>}</td></tr>
        <tr><th>Link</th><td>{open.link ? <a href={open.link} target="_blank">{open.link}</a> : '—'}</td></tr>
        <tr><th>Thẻ Trello</th><td>{open.trello_card || '—'}</td></tr>
      </tbody></table>
      <div className="muted" style={{ marginTop: 10 }}>Sửa bài trong Google Sheets. Web chỉ tự cập nhật cột Trạng thái và Link.</div>
    </Panel>}
  </Card>
}
