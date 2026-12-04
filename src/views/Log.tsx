import { useState } from 'react'
import { useStore } from '../lib/store'
import { DOW, addDays, dm, dmy, parse, range, today, vnDay, ymd } from '../lib/date'
import { Legend, Stack } from '../components/charts'
import { Card } from '../components/ui'

const GROUP: Record<string, number> = { Blog: 0, LinkedIn: 0, Social: 0, Audit: 1, QC: 2 }
const G = [['Blog/Social', '--brand'], ['Audit/SEO', '--warn'], ['QC', '--c-fb'], ['Hệ thống', '--muted2']]
const TAG: Record<string, string> = { QC: 'w', Audit: 'w', 'Hệ thống': 'n', Trello: 'n' }
const ST: Record<string, string> = { OK: 'g', Xong: 'g', 'Đã đăng': 'g', 'Đã duyệt': 'g', 'Chờ review': 'w', 'Yêu cầu sửa': 'w', 'Từ chối': 'r' }
const SOURCES = ['Hệ thống', 'QC', 'Audit', 'Blog', 'LinkedIn', 'Trello', 'Claude']

export function Log() {
  const { db, insert, toast } = useStore()
  const [days, setDays] = useState(7)
  const [src, setSrc] = useState('')
  const [openDays, setOpenDays] = useState<Set<string>>(new Set([ymd(today())]))
  const to = ymd(today()), from = ymd(addDays(today(), -(days - 1)))
  const rows = db.work_log.filter(w => { const d = vnDay(w.at); return d >= from && d <= to && (!src || w.source === src) }).sort((a, b) => +new Date(b.at) - +new Date(a.at))
  const dates = range(from, to)
  const byDay = dates.map(d => rows.filter(r => vnDay(r.at) === d))
  const time = (at: string) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' })
  const text = () => dates.slice().reverse().map((d, i) => { const r = byDay[dates.length - 1 - i]; return r.length ? `${DOW[parse(d).getDay()]}, ${dmy(d)}\n` + r.map(x => `- ${time(x.at)} [${x.source}] ${x.description} (${x.status})`).join('\n') : '' }).filter(Boolean).join('\n\n')
  const toggle = (d: string) => { const s = new Set(openDays); s.has(d) ? s.delete(d) : s.add(d); setOpenDays(s) }

  return <section>
    <div className="top"><h1>Lịch sử công việc</h1><span className="sp" />
      <select value={days} onChange={e => setDays(+e.target.value)}><option value={7}>Tuần này</option><option value={30}>Tháng này</option></select>
      <select value={src} onChange={e => setSrc(e.target.value)}><option value="">Tất cả nguồn</option>{SOURCES.map(s => <option key={s}>{s}</option>)}</select>
      <button className="btn" onClick={() => navigator.clipboard.writeText(text()).then(() => toast('Đã copy.'))}>Copy</button>
      <button className="btn p" onClick={async () => {
        await insert('tasks', { title: `Báo cáo cho sếp: ${days === 7 ? 'tuần' : 'tháng'} đến ${dmy(to)}`, type: 'boss_report', status: 'todo', est_tokens: 600, input: { log: text() }, created_at: new Date().toISOString() })
        toast('Đã tạo task ở Execute. Claude tóm tắt, bạn duyệt rồi copy.')
      }}>Tạo báo cáo cho sếp</button></div>

    <Card className="mb" title="Việc mỗi ngày theo nguồn" right={<Legend items={G.map(([l, c]) => [c, l] as [string, string])} />}>
      <Stack labels={dates.map(dm)} series={G.map(([label, color], gi) => ({ label, color, data: byDay.map(r => r.filter(x => (GROUP[x.source] ?? 3) === gi).length) }))} />
    </Card>

    {dates.slice().reverse().map((d, i) => {
      const r = byDay[dates.length - 1 - i]; if (!r.length) return null
      const tok = r.reduce((a, x) => a + (+x.tokens || 0), 0), open = openDays.has(d)
      return <Card key={d} className="mb day-card">
        <h3 onClick={() => toggle(d)} style={{ cursor: 'pointer' }}>{open ? '▾' : '▸'} {DOW[parse(d).getDay()]}, {dmy(d)} <span className="muted">· {r.length} việc{tok ? ` · ${(tok / 1000).toFixed(1)}k token` : ''}</span></h3>
        {open && <table><tbody>{r.slice().reverse().map(x => <tr key={x.id}>
          <td className="muted" style={{ width: 60 }}>{time(x.at)}</td><td style={{ width: 90 }}><span className={`tag ${TAG[x.source] || ''}`}>{x.source}</span></td>
          <td>{x.description}</td><td className="n"><span className={`tag ${ST[x.status] || ''}`}>{x.status}</span></td></tr>)}</tbody></table>}
      </Card>
    })}
  </section>
}
