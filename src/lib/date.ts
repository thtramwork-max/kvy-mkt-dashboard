// Ngày luôn ở dạng 'YYYY-MM-DD' theo giờ địa phương (VN).
export const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()) }
export const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))
export const isoWeek = (d: Date) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  return Math.ceil(((+t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)
}
export const dm = (s: string | Date) => { const d = typeof s === 'string' ? parse(s) : s; return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` }
export const dmy = (s: string | Date) => { const d = typeof s === 'string' ? parse(s) : s; return `${dm(d)}/${d.getFullYear()}` }
export const DOW = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']
export const daysBetween = (a: string, b: string) => Math.round((+parse(b) - +parse(a)) / 864e5)
export const range = (from: string, to: string) => { const out: string[] = []; for (let d = parse(from); ymd(d) <= to; d = addDays(d, 1)) out.push(ymd(d)); return out }
/** 'Q4/2026' -> [from, to] */
export const quarterRange = (q: string): [string, string] => {
  const [n, y] = q.replace('Q', '').split('/').map(Number)
  return [ymd(new Date(y, (n - 1) * 3, 1)), ymd(new Date(y, n * 3, 0))]
}
export const quarterOf = (d: Date) => `Q${Math.floor(d.getMonth() / 3) + 1}/${d.getFullYear()}`
/** Ngày theo giờ VN của một timestamp (Supabase trả về UTC) */
export const vnDay = (at: string | null | undefined) => (at ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }) : '')
