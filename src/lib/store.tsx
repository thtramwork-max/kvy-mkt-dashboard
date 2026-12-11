import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { TABLES, type DB, type Row, type Table } from '../types'
import { makeSeed } from '../seed'

const env = import.meta.env
export const supabase = env.VITE_SUPABASE_URL ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY) : null
export const DEMO = !supabase
/** Chỉ dùng dự phòng khi Supabase chưa chạy phần SQL "Thành viên" trong schema.sql. */
export const ALLOWED = String(env.VITE_ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
// Địa chỉ Worker công khai (không phải bí mật). VITE_API_URL nếu đặt sẽ được ưu tiên. Demo không gọi Worker.
const API = DEMO ? undefined : ((env.VITE_API_URL as string | undefined) || 'https://kvy-ops-api.thtram-work.workers.dev')

// Chỉ tải dữ liệu 400 ngày gần nhất cho các bảng lớn dần theo thời gian (giữ egress Supabase thấp, xem docs/LIMITS.md)
const RECENT: Partial<Record<Table, string>> = { gsc_weekly: 'week', ga4_weekly: 'week', metrics_daily: 'date', work_log: 'at', task_runs: 'ran_at', approvals: 'at', sync_log: 'at', usage: 'day' }
// Bảng mới: nếu Supabase chưa chạy phần SQL tương ứng thì coi như rỗng, không làm hỏng cả trang.
const OPTIONAL = new Set<Table>(['gsc_weekly', 'ga4_weekly'])
const cutoff = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)

async function fetchAll(t: Table) {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    let q = supabase!.from('kvy_' + t).select('*')
    if (t === 'usage') q = q.gte('day', new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10)).order('day').order('service')
    else if (RECENT[t]) q = q.gte(RECENT[t]!, cutoff)
    const { data, error } = await q.range(from, from + 999)
    if (error) { if (OPTIONAL.has(t)) return out; throw new Error(`${t}: ${error.message}`) }
    out.push(...data); if (data.length < 1000) return out
  }
}

type Ctx = {
  db: DB; loading: boolean; error?: string
  /** Vai trò trong kvy_allowlist; demo mặc định là admin để thử trang Thành viên. */
  role: 'admin' | 'member'; email?: string
  insert: (t: Table, row: Row) => Promise<void>
  update: (t: Table, key: Row, patch: Row) => Promise<void>
  /** Gọi Worker. Chưa có VITE_API_URL thì trả về false để UI báo "chưa nối". */
  call: (path: string, body?: Row) => Promise<boolean>
  toast: (msg: string) => void
}
const C = createContext<Ctx>(null as any)
export const useStore = () => useContext(C)

const match = (r: Row, key: Row) => Object.entries(key).every(([k, v]) => r[k] === v)

export function StoreProvider({ session, role = 'admin', children }: { session: Session | null; role?: 'admin' | 'member'; children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => (DEMO ? makeSeed() : (Object.fromEntries(TABLES.map(t => [t, []])) as DB)))
  const [loading, setLoading] = useState(!DEMO)
  const [error, setError] = useState<string>()
  const [msg, setMsg] = useState<string>()

  useEffect(() => {
    if (DEMO || !session) return
    Promise.all(TABLES.map(fetchAll))
      .then(rs => setDb(Object.fromEntries(TABLES.map((t, i) => [t, rs[i]])) as DB))
      .catch(e => setError(String(e.message || e)))
      .finally(() => setLoading(false))
  }, [session])

  const ctx = useMemo<Ctx>(() => {
    const toast = (m: string) => { setMsg(m); setTimeout(() => setMsg(undefined), 3500) }
    return {
      db, loading, error, toast, role, email: session?.user.email?.toLowerCase(),
      async insert(t, row) {
        if (t !== 'settings') row = { id: row.id ?? crypto.randomUUID(), ...row }
        if (supabase) { const { error } = await supabase.from('kvy_' + t).insert(row); if (error) return toast('Lỗi: ' + error.message) }
        setDb(d => ({ ...d, [t]: [...d[t], row] }))
      },
      async update(t, key, patch) {
        if (supabase) { const { error } = await supabase.from('kvy_' + t).update(patch).match(key); if (error) return toast('Lỗi: ' + error.message) }
        setDb(d => ({ ...d, [t]: d[t].map(r => (match(r, key) ? { ...r, ...patch } : r)) }))
      },
      async call(path, body) {
        // Tự báo lỗi ở đây; nơi gọi chỉ cần báo khi thành công.
        if (!API) { toast(DEMO ? 'Chế độ demo: chưa nối Worker.' : 'Chưa nối Worker: Cloudflare Pages thiếu biến VITE_API_URL.'); return false }
        const token = (await supabase?.auth.getSession())?.data.session?.access_token
        const res = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body || {}) })
          .catch(() => null)
        if (!res) { toast('Không gọi được Worker. Kiểm tra lại VITE_API_URL.'); return false }
        if (!res.ok) toast(res.status === 404 ? 'Worker chưa hỗ trợ chức năng này.' : `Lỗi ${res.status}: ${await res.text()}`)
        return res.ok
      },
    }
  }, [db, loading, error, role, session])

  return <C.Provider value={ctx}>{children}{msg && <div className="toast">{msg}</div>}</C.Provider>
}

export const setting = (db: DB, key: string, def: any = null) => db.settings.find(s => s.key === key)?.value ?? def
