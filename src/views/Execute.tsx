import { useState } from 'react'
import { setting, useStore, DEMO } from '../lib/store'
import { addDays, dm, today, vnDay, ymd } from '../lib/date'
import { Bars, Donut } from '../components/charts'
import { Card, Panel } from '../components/ui'
import type { Row } from '../types'

const COLS: [string, string][] = [['todo', 'Cần làm'], ['running', 'Claude đang chạy'], ['review', 'Chờ duyệt'], ['done', 'Hoàn thành']]
const now = () => new Date().toISOString()

export function useTokens() {
  const { db } = useStore()
  const m = ymd(today()).slice(0, 7), used = db.work_log.filter(w => vnDay(w.at).slice(0, 7) === m).reduce((a, w) => a + (+w.tokens || 0), 0)
  const limit = +setting(db, 'token_limit', 40000)
  return { used, limit, pct: (used / limit) * 100 }
}

export function buildPrompt(db: Row, t: Row) {
  const tpl = db.prompt_templates.find((p: Row) => p.type === t.type)
  const input = JSON.stringify(t.input || { title: t.title }, null, 2)
  return (tpl?.skill ? `Dùng skill ${tpl.skill}.\n` : '') + (tpl?.template || '{{input}}').replace('{{input}}', input)
}

export function Execute() {
  const { db, update, insert, call, toast } = useStore()
  const [open, setOpen] = useState<Row>()
  const [newTask, setNewTask] = useState(false)
  const [note, setNote] = useState('')
  const [paste, setPaste] = useState('')
  const tok = useTokens()
  const blocked = tok.pct >= 100
  const days = Array.from({ length: 14 }, (_, i) => ymd(addDays(today(), i - 13)))
  const done = days.map(d => db.tasks.filter(t => t.status === 'done' && vnDay(t.done_at) === d).length)

  const log = (source: string, description: string, status: string, tokens = 0) => insert('work_log', { at: now(), source, description, status, tokens })

  async function dispatch(t: Row) {
    if (blocked) return toast('Đã dùng hết giới hạn token tháng này.')
    if (DEMO || (await call('/tasks/dispatch', { id: t.id }))) {
      await update('tasks', { id: t.id }, { status: 'running', started_at: now() })
      toast(DEMO ? 'Demo: task chuyển sang "Claude đang chạy". Bản thật chạy qua GitHub Actions (giai đoạn 3).' : 'Đã giao Claude, kết quả về cột Chờ duyệt sau 1-3 phút.')
    } else toast('Chưa nối Worker (giai đoạn 3). Dùng tạm nút "Gửi qua claude.ai".')
  }
  async function viaClaudeAi(t: Row) {
    const p = buildPrompt(db, t)
    await navigator.clipboard?.writeText(p).catch(() => {})
    window.open('https://claude.ai/new?q=' + encodeURIComponent(p.slice(0, 6000)), '_blank')
    toast('Đã chép prompt và mở claude.ai. Có kết quả thì dán lại vào task.')
    setOpen(t)
  }
  async function decide(t: Row, d: 'approved' | 'changes' | 'rejected') {
    if (d === 'changes' && !note.trim()) return toast('Nhập ghi chú yêu cầu sửa trước.')
    await insert('approvals', { task_id: t.id, decision: d, note, before: t.result, at: now() })
    const status = d === 'approved' ? 'done' : d === 'changes' ? 'todo' : 'done'
    await update('tasks', { id: t.id }, { status, decision: d, note, done_at: status === 'done' ? now() : null, result: d === 'changes' ? t.result : t.result })
    await log('Claude', `${t.title}${note ? `: ${note}` : ''}`, d === 'approved' ? 'Đã duyệt' : d === 'changes' ? 'Yêu cầu sửa' : 'Từ chối', t.result_tokens || 0)
    if (d === 'approved' && t.trello_card) (await call('/trello/log', { id: t.id })) || toast(`Sẽ tự log lên thẻ Trello "${t.trello_card}" khi nối Worker.`)
    setOpen(undefined); setNote('')
  }
  async function savePaste(t: Row) {
    if (!paste.trim()) return
    await update('tasks', { id: t.id }, { status: 'review', result: paste, result_tokens: 0, via: 'claude.ai' })
    setPaste(''); setOpen(undefined); toast('Đã chuyển sang Chờ duyệt.')
  }

  return <section>
    <div className="top"><h1>Execute</h1><span className="sp" />
      <span className="muted">Trello tự đồng bộ 06:00</span>
      <button className="btn" onClick={async () => (await call('/sync/trello')) ? toast('Đang cập nhật từ Trello…') : toast('Chưa nối Worker (giai đoạn 2).')}>⟳ Cập nhật từ Trello</button>
      <button className="btn p" onClick={() => setNewTask(true)}>+ Giao task mới</button></div>

    <div className="grid g4 mb">
      <Card><div className="muted">Token Claude tháng này{tok.pct >= 80 && <span className={`tag ${blocked ? 'r' : 'w'}`} style={{ marginLeft: 6 }}>{blocked ? 'Đã chặn' : 'Gần hết'}</span>}</div>
        <Donut pct={tok.pct} color={blocked ? '--bad' : tok.pct >= 80 ? '--warn' : '--brand'} sub={`${(tok.used / 1000).toFixed(1)}k / ${tok.limit / 1000}k`} /></Card>
      <Card style={{ gridColumn: 'span 3' }}><div className="muted">Task hoàn thành 14 ngày qua</div><Bars labels={days.map(dm)} data={done} color="--ok" h={100} axes /></Card>
    </div>

    <div className="kan">{COLS.map(([s, l]) => {
      const list = db.tasks.filter(t => t.status === s).sort((a, b) => String(b.done_at || b.created_at).localeCompare(String(a.done_at || a.created_at)))
      return <div key={s} className="col"><h4>{l} <span>{list.length}</span></h4>
        {list.slice(0, s === 'done' ? 6 : 99).map(t => <div key={t.id} className="task">
          <b>{t.title}</b>
          <span className={`tag ${t.status === 'done' ? (t.decision === 'rejected' ? 'r' : 'g') : t.tag ? 'w' : ''}`}>{t.status === 'done' ? (t.decision === 'rejected' ? 'Từ chối' : 'Đã duyệt') : t.tag || db.prompt_templates.find(p => p.type === t.type)?.name || t.type}</span>
          {t.trello_card && <span className="tag n">Trello</span>}
          <div className="row">
            {s === 'todo' && <><span className="muted">~{(t.est_tokens / 1000).toFixed(1)}k token</span><span className="sp" />
              <button className="btn s" title="Chép prompt và mở claude.ai" onClick={() => viaClaudeAi(t)}>claude.ai ↗</button>
              <button className="btn s p" disabled={blocked} onClick={() => dispatch(t)}>Giao Claude</button></>}
            {s === 'running' && <><span className="muted">đang chạy…</span><span className="sp" /><button className="btn s" onClick={() => setOpen(t)}>Dán kết quả</button></>}
            {s === 'review' && <button className="btn s" onClick={() => setOpen(t)}>Xem kết quả</button>}
            {t.note && s === 'todo' && <div className="muted">Yêu cầu sửa: {t.note}</div>}
          </div>
        </div>)}
      </div>
    })}</div>

    {open && <Panel title={`Kết quả: ${open.title}`} sub={`Claude · ${open.result_tokens ? `${open.result_tokens} token` : open.via || ''}`} onClose={() => { setOpen(undefined); setNote('') }}>
      {open.status === 'review' ? <>
        <div className="out">{open.result}</div>
        <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Ghi chú / yêu cầu sửa…" />
        <div className="row"><button className="btn ok" onClick={() => decide(open, 'approved')}>Duyệt</button><button className="btn" onClick={() => decide(open, 'changes')}>Yêu cầu sửa</button><button className="btn no" onClick={() => decide(open, 'rejected')}>Từ chối</button></div>
      </> : <>
        <div className="muted" style={{ margin: '10px 0' }}>Dán kết quả từ claude.ai để chuyển task sang Chờ duyệt.</div>
        <textarea style={{ height: 180 }} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Dán kết quả…" />
        <div className="row"><button className="btn p" onClick={() => savePaste(open)}>Lưu → Chờ duyệt</button><button className="btn" onClick={() => viaClaudeAi(open)}>Mở lại claude.ai ↗</button></div>
      </>}
    </Panel>}

    {newTask && <NewTask onClose={() => setNewTask(false)} />}
  </section>
}

function NewTask({ onClose }: { onClose: () => void }) {
  const { db, insert } = useStore()
  const [f, setF] = useState({ title: '', type: 'blog', trello_card: '', brief: '' })
  const tpl = db.prompt_templates.find(p => p.type === f.type)
  return <Panel title="Giao task mới" onClose={onClose}>
    <label className="fl">Tiêu đề<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></label>
    <label className="fl">Loại<select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{db.prompt_templates.map(p => <option key={p.type} value={p.type}>{p.name}</option>)}</select></label>
    <label className="fl">Nội dung cần thiết (chỉ gửi phần này cho Claude)<textarea value={f.brief} onChange={e => setF({ ...f, brief: e.target.value })} placeholder="VD: keyword, link bài, ghi chú…" /></label>
    <label className="fl">Thẻ Trello (không bắt buộc)<input value={f.trello_card} onChange={e => setF({ ...f, trello_card: e.target.value })} /></label>
    <div className="muted">Ước tính ~{(((tpl?.max_tokens || 1000) + f.brief.length / 3) / 1000).toFixed(1)}k token</div>
    <div className="row"><button className="btn p" disabled={!f.title} onClick={async () => {
      await insert('tasks', { title: f.title, type: f.type, status: 'todo', trello_card: f.trello_card || null, input: { title: f.title, brief: f.brief }, est_tokens: Math.round((tpl?.max_tokens || 1000) + f.brief.length / 3), created_at: now() }); onClose()
    }}>Tạo task</button></div>
  </Panel>
}
