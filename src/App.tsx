import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ALLOWED, DEMO, setting, StoreProvider, supabase, useStore } from './lib/store'
import { dm, vnDay } from './lib/date'
import { Strategy } from './views/Strategy'
import { Execute, useTokens } from './views/Execute'
import { Report } from './views/Report'
import { Log } from './views/Log'
import { Settings } from './views/Settings'
import { REQUEST_LIMITS, USAGE_ZONES } from '../scripts/sync/limits'

const NAV: [string, string][] = [['strategy', 'Strategy'], ['execute', 'Execute'], ['report', 'Report'], ['log', 'Lịch sử'], ['settings', 'Cài đặt']]

function Shell({ email }: { email?: string }) {
  const { db, loading, error, role } = useStore()
  // Member chỉ dùng được Report; các trang khác hiện mờ, không bấm được.
  const locked = (k: string) => role === 'member' && k !== 'report'
  const pick = () => { const v = location.hash.slice(1) || (role === 'member' ? 'report' : 'strategy'); return locked(v) ? 'report' : v }
  const [view, setView] = useState(pick)
  useEffect(() => { const f = () => setView(pick()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [role])
  const tok = useTokens()
  const latest = db.sync_log.reduce((m: any, s) => (!m || +new Date(s.at) > +new Date(m.at) ? s : m), null)
  const lastDay = latest ? vnDay(latest.at) : ''
  const todays = db.sync_log.filter(s => vnDay(s.at) === lastDay)
  const bySource = new Map(todays.sort((a, b) => +new Date(a.at) - +new Date(b.at)).map(s => [s.source, s]))
  const configuredLimits = setting(db, 'limits', {})
  const usageToday = db.usage.filter(row => row.day === new Intl.DateTimeFormat('sv-SE', { timeZone: USAGE_ZONES[row.service] ?? 'Asia/Ho_Chi_Minh' }).format(new Date()))
    .filter(row => Object.hasOwn(REQUEST_LIMITS, row.service))
    .map(row => {
      const configured = Number(configuredLimits[row.service])
      const limit = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, REQUEST_LIMITS[row.service]) : REQUEST_LIMITS[row.service]
      return { service: row.service, units: row.units, pct: Math.round(100 * row.units / limit) }
    })
  const ok = [...bySource.values()].filter(s => s.ok).length
  const backup = bySource.get('Sao lưu Sheets')
  const pending = db.tasks.filter(t => t.status === 'todo' || t.status === 'review').length
  const hm = (at: string) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' })

  return <div className="app">
    <aside>
      <div className="logo">KVY Ops<small>Marketing command center</small></div>
      {NAV.map(([k, l]) => locked(k) ? <span key={k} className="nav off" aria-disabled="true" title="Chỉ admin mới mở được trang này">{l}</span> : <a key={k} href={'#' + k} className={`nav${view === k ? ' on' : ''}`}>{l}{k === 'execute' && pending > 0 && <span className="n">{pending}</span>}</a>)}
      <div className="side-foot">
        {/* Trạng thái đồng bộ: member không thấy; admin xem khi mở "Trạng thái đồng bộ" (mặc định thu gọn). */}
        {role === 'admin' && <details className="sync-status"><summary>Trạng thái đồng bộ</summary>
        {latest ? <><span className={`dot ${ok === bySource.size ? '' : 'bad'}`} />Đồng bộ {lastDay === vnDay(new Date().toISOString()) ? hm(latest.at) : dm(lastDay)}<br />
          Sao lưu Sheets {backup ? `${hm(backup.at)} ${backup.ok ? '✓' : '✗'}` : '—'}<br />
          <span title={[...bySource.values()].map(s => `${s.ok ? '✓' : '✗'} ${s.source}: ${s.message}`).join('\n')}>{ok}/{bySource.size} nguồn OK</span> · Claude: {(tok.used / 1000).toFixed(1)}k token tháng này</> : 'Chưa có lần đồng bộ nào'}
        {usageToday.length > 0 && <details><summary>Lượt gọi API{usageToday.some(row => row.pct >= 50) ? ' · ⚠ ≥50%' : ''}</summary>
          {usageToday.map(row => <div key={row.service}>{row.service} · {row.units} lượt · {row.pct}%</div>)}
        </details>}
        </details>}
        {DEMO && <div className="demo">Chế độ demo · dữ liệu mẫu</div>}
        {email && <div style={{ marginTop: 6 }}>{email} · <a onClick={() => supabase!.auth.signOut()}>Đăng xuất</a></div>}
      </div>
    </aside>
    <main>
      {error && <div className="card mb" style={{ borderColor: 'var(--bad)' }}>Lỗi tải dữ liệu: {error}</div>}
      {loading ? <div className="muted">Đang tải…</div> :
        view === 'execute' ? <Execute /> : view === 'report' ? <Report /> : view === 'log' ? <Log /> : view === 'settings' ? <Settings /> : <Strategy />}
    </main>
  </div>
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  // undefined = đang kiểm tra, null = không có trong kvy_allowlist
  const [role, setRole] = useState<'admin' | 'member' | null>()
  const [ready, setReady] = useState(DEMO)
  // Lỗi Supabase/Google trả về trên URL sau khi đăng nhập (VD "Database error saving new user")
  const [authErr, setAuthErr] = useState(() => {
    const p = new URLSearchParams(location.search + '&' + location.hash.replace(/^#/, ''))
    return p.get('error_description') || p.get('error') || ''
  })
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthErr(error.message)
      setSession(data.session); setReady(true)
      if (location.search.includes('code=') || location.search.includes('error')) history.replaceState(null, '', location.pathname)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const email = session?.user.email?.toLowerCase()
  useEffect(() => {
    setRole(undefined)
    if (!supabase || !email) return
    supabase.from('kvy_allowlist').select('role').eq('email', email).maybeSingle().then(({ data, error }) => {
      // Lỗi (VD chưa chạy phần SQL "Thành viên") thì tạm dùng danh sách cũ VITE_ALLOWED_EMAILS. Dữ liệu vẫn do RLS bảo vệ.
      if (error) setRole(ALLOWED.includes(email) ? 'member' : null)
      else setRole(data?.role ?? null)
    })
  }, [email])
  if (!ready || (session && role === undefined)) return null
  if (DEMO) return <StoreProvider session={null}><Shell /></StoreProvider>

  if (!session || !role) return <div className="login"><div className="card">
    <div className="logo dark">KVY Ops<small>Marketing command center</small></div>
    {authErr && <p className="down">Lỗi đăng nhập: {decodeURIComponent(authErr.replace(/\+/g, ' '))}</p>}
    {session && <p className="down">Email {email} chưa được thêm vào KVY Ops. Nhờ admin thêm ở Cài đặt → Thành viên. <a onClick={() => supabase!.auth.signOut()}>Đăng xuất</a></p>}
    {/* Supabase mặc định chỉ xin scope openid email profile */}
    {!session && <button className="btn p" onClick={() => supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })}>Đăng nhập bằng Google</button>}
  </div></div>
  return <StoreProvider session={session} role={role}><Shell email={email} /></StoreProvider>
}
