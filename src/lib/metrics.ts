import type { DB, Row } from '../types'
import { addDays, parse, quarterRange, range, ymd } from './date'

export type Pt = { date: string; value: number }
/** Chỉ mục metrics_daily theo 'source.metric' -> điểm đã sắp xếp theo ngày */
export function indexMetrics(rows: Row[]) {
  const m = new Map<string, Pt[]>(), kinds = new Map<string, string>()
  for (const r of rows) { const k = `${r.source}.${r.metric}`; if (!m.has(k)) m.set(k, []); m.get(k)!.push({ date: r.date, value: +r.value }); kinds.set(k, r.kind) }
  m.forEach(v => v.sort((a, b) => (a.date < b.date ? -1 : 1)))
  return { get: (k: string) => m.get(k) || [], kind: (k: string) => kinds.get(k) }
}
export type MIndex = ReturnType<typeof indexMetrics>

export const within = (pts: Pt[], from: string, to: string) => pts.filter(p => p.date >= from && p.date <= to)
export const sum = (pts: Pt[]) => pts.reduce((a, p) => a + p.value, 0)
export const avg = (pts: Pt[]) => (pts.length ? sum(pts) / pts.length : null)
export const last = (pts: Pt[]) => (pts.length ? pts[pts.length - 1].value : null)
export const first = (pts: Pt[]) => (pts.length ? pts[0].value : null)
/** Chuỗi theo từng ngày, ngày thiếu dữ liệu = null (không nội suy) */
export const daily = (pts: Pt[], from: string, to: string) => { const m = new Map(pts.map(p => [p.date, p.value])); return range(from, to).map(d => m.get(d) ?? null) }
export const back = (to: string, n: number) => ymd(addDays(parse(to), -(n - 1)))
export const pct = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : ((a - b) / Math.abs(b)) * 100)

export const fmt = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }))
export const delta = (p: number | null, inverse = false): [string, string] => {
  if (p == null) return ['', '']
  if (Math.abs(p) < 0.5) return ['=', '']
  const good = inverse ? p < 0 : p > 0
  return [`${p > 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%`, good ? 'up' : 'down']
}

/** Giá trị thực tế cho mục tiêu quý */
export function goalActual(db: DB, ix: MIndex, g: Row, asOf: string) {
  const [from, to0] = quarterRange(g.quarter), to = to0 < asOf ? to0 : asOf
  if (g.metric === 'leads') return db.leads.filter(l => l.date >= from && l.date <= to).length
  const pts = within(ix.get(g.metric), from, to)
  return g.agg === 'sum' ? sum(pts) : last(pts) ?? 0
}
export const quarterElapsed = (q: string, asOf: string) => {
  const [a, b] = quarterRange(q)
  if (asOf < a) return 0
  if (asOf > b) return 1
  return (+parse(asOf) - +parse(a) + 864e5) / (+parse(b) - +parse(a) + 864e5)
}
