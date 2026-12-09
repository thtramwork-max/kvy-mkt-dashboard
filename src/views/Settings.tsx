import { useState } from 'react'
import { setting, useStore, ALLOWED, DEMO } from '../lib/store'
import { Card } from '../components/ui'
import type { Row } from '../types'

const FIELDS: Record<string, [string, string][]> = {
  content: [['id', 'ID'], ['channel', 'Kênh'], ['title', 'Tiêu đề'], ['pillar', 'Pillar'], ['publish_date', 'Ngày đăng dự kiến'], ['status', 'Trạng thái'], ['published_at', 'Ngày đã đăng'], ['link', 'Link'], ['trello_card', 'Thẻ Trello']],
  goals: [['kpi', 'KPI'], ['target', 'Target'], ['quarter', 'Quý'], ['metric', 'Nguồn số liệu'], ['agg', 'Phép tổng hợp']],
  pillars: [['name', 'Tên pillar'], ['pct', '% mục tiêu']],
  keywords: [['query', 'Từ khoá']],
  manual: [['date', 'Ngày'], ['source', 'Nguồn'], ['metric', 'Chỉ số'], ['value', 'Giá trị']],
}
const TYPES: [string, string][] = [['content', 'Plan nội dung'], ['goals', 'Mục tiêu quý'], ['pillars', 'Pillar'], ['manual', 'Nhập số liệu (Chrome / tay)'], ['keywords', 'Tracked keywords']]

export function Settings() {
  const { db, update, insert, toast } = useStore()
  const [src, setSrc] = useState<Row[]>(() => structuredClone(setting(db, 'plan_sources', [])))
  const [limit, setLimit] = useState(setting(db, 'token_limit', 40000))
  const invalid = setting(db, 'plan_validation', [])
  const save = async (key: string, value: any) => {
    db.settings.some(s => s.key === key) ? await update('settings', { key }, { value }) : await insert('settings', { key, value })
    toast('Đã lưu.')
  }
  const set = (fn: (s: Row[]) => void) => { const c = structuredClone(src); fn(c); setSrc(c) }

  return <section>
    <div className="top"><h1>Cài đặt</h1></div>

    {invalid.length > 0 && <Card className="mb" title={`⚠ ${invalid.length} dòng lỗi trong Sheets`}>
      <table><tbody>{invalid.map((v: Row, i: number) => <tr key={i}><td>{v.sheet} › {v.tab}</td><td><a href={v.url || '#'} target="_blank">{v.cell}</a></td><td>{v.problem}</td></tr>)}</tbody></table>
    </Card>}

    <Card className="mb" title="Nguồn plan (Google Sheets)" right={<button className="btn p" onClick={() => save('plan_sources', src)}>Lưu</button>}>
      <div className="muted mb">Plan gốc nằm trong Google Sheets, web chỉ đọc lại. File .xlsx phải lưu sang Google Sheets trước. Nhập cột theo chữ cái (A, B, C…).</div>
      {src.map((s, si) => <div key={si} className="srcbox">
        <div className="row"><input style={{ flex: 1 }} value={s.name} placeholder="Tên" onChange={e => set(c => { c[si].name = e.target.value })} />
          <input style={{ flex: 3 }} value={s.url} placeholder="Link Google Sheet" onChange={e => set(c => { c[si].url = e.target.value })} />
          <button className="btn s no" onClick={() => set(c => { c.splice(si, 1) })}>Xóa</button></div>
        {s.tabs.map((tb: Row, ti: number) => <div key={ti} className="tabbox">
          <div className="row"><input value={tb.tab} placeholder="Tên tab" onChange={e => set(c => { c[si].tabs[ti].tab = e.target.value })} />
            <select value={tb.type} onChange={e => set(c => { c[si].tabs[ti].type = e.target.value; c[si].tabs[ti].columns = {} })}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {tb.type === 'content' && <input value={tb.plan || ''} placeholder="Tên plan (VD SEO Master Plan)" onChange={e => set(c => { c[si].tabs[ti].plan = e.target.value })} />}
            <button className="btn s no" onClick={() => set(c => { c[si].tabs.splice(ti, 1) })}>✕</button></div>
          <div className="map">{FIELDS[tb.type].map(([f, l]) => <label key={f}>{l}<input value={tb.columns?.[f] || ''} maxLength={3} onChange={e => set(c => { c[si].tabs[ti].columns = { ...c[si].tabs[ti].columns, [f]: e.target.value.toUpperCase() } })} /></label>)}</div>
        </div>)}
        <button className="btn s" onClick={() => set(c => { c[si].tabs.push({ tab: '', type: 'content', columns: {} }) })}>+ Thêm tab</button>
      </div>)}
      <button className="btn" onClick={() => set(c => { c.push({ name: '', url: '', tabs: [{ tab: '', type: 'content', columns: {} }] }) })}>+ Thêm Sheet</button>
    </Card>

    <div className="grid g11">
      <Card title="Giới hạn token Claude mỗi tháng" right={<button className="btn p" onClick={() => save('token_limit', +limit)}>Lưu</button>}>
        <input type="number" value={limit} onChange={e => setLimit(e.target.value)} /> <span className="muted">Cảnh báo ở 80%, chặn nút "Giao Claude" ở 100%.</span>
      </Card>
      <Card title="Truy cập">
        <div className="muted">{DEMO ? 'Chế độ demo: chưa cấu hình Supabase nên không cần đăng nhập.' : `Email được phép: ${ALLOWED.join(', ') || '(chưa đặt VITE_ALLOWED_EMAILS)'}`}</div>
      </Card>
    </div>
  </section>
}
