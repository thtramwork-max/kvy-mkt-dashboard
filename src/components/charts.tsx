import { Chart as CJ, ArcElement, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler } from 'chart.js'
import { Bar, Doughnut, Line } from 'react-chartjs-2'
import type { ReactNode } from 'react'

CJ.register(ArcElement, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler)
CJ.defaults.font.family = 'Inter, system-ui, sans-serif'
CJ.defaults.font.size = 11
CJ.defaults.color = '#6b7280'
CJ.defaults.plugins.tooltip.backgroundColor = '#14171f'
CJ.defaults.plugins.tooltip.padding = 8
CJ.defaults.plugins.tooltip.displayColors = false

/** Đọc màu từ biến CSS ở :root, để đổi brand chỉ cần sửa CSS */
export const cv = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || name
const alpha = (hex: string, a: string) => (hex.startsWith('#') && hex.length === 7 ? hex + a : hex)
const num = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 1 }))
const noAxes = { x: { display: false }, y: { display: false } }
const grid = { x: { grid: { display: false } }, y: { grid: { color: '#eef0f4' }, border: { display: false }, beginAtZero: true } }
const base = { responsive: true, maintainAspectRatio: false, animation: false as const, interaction: { mode: 'index' as const, intersect: false } }

export function Donut({ pct, color = '--brand', sub }: { pct: number; color?: string; sub?: string }) {
  const p = Math.max(0, Math.min(100, pct))
  return <div className="donut">
    <Doughnut data={{ datasets: [{ data: [p, 100 - p], backgroundColor: [cv(color), '#eef0f4'], borderWidth: 0 }] }}
      options={{ ...base, cutout: '74%', plugins: { tooltip: { callbacks: { label: c => (c.dataIndex ? `Còn lại ${(100 - p).toFixed(0)}%` : `Đã dùng ${p.toFixed(0)}%`) } } } }} />
    <div className="dc"><b>{p.toFixed(0)}%</b>{sub && <small>{sub}</small>}</div>
  </div>
}

export function Bars({ labels, data, color = '--brand', h = 90, axes = false }: { labels: string[]; data: (number | null)[]; color?: string; h?: number; axes?: boolean }) {
  return <div style={{ height: h }}><Bar data={{ labels, datasets: [{ data, backgroundColor: cv(color), borderRadius: 2 }] }}
    options={{ ...base, scales: axes ? grid : noAxes, plugins: { tooltip: { callbacks: { label: c => num(c.raw as number) } } } }} /></div>
}

export function Area({ labels, data, color = '--brand', h = 110 }: { labels: string[]; data: (number | null)[]; color?: string; h?: number }) {
  const c = cv(color)
  return <div style={{ height: h }}><Line data={{ labels, datasets: [{ data, borderColor: c, backgroundColor: alpha(c, '22'), fill: true, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.3 }] }}
    options={{ ...base, scales: { ...grid, y: { ...grid.y, beginAtZero: false } }, plugins: { tooltip: { callbacks: { label: c => num(c.raw as number) } } } }} /></div>
}

export function HBar({ items, color = '--brand' }: { items: [string, number][]; color?: string }) {
  return <div style={{ height: items.length * 28 + 10 }}><Bar data={{ labels: items.map(i => i[0]), datasets: [{ data: items.map(i => i[1]), backgroundColor: cv(color), borderRadius: 6, barThickness: 12 }] }}
    options={{ ...base, indexAxis: 'y', interaction: { mode: 'nearest', intersect: true }, scales: { x: { display: false, beginAtZero: true }, y: { grid: { display: false }, border: { display: false } } }, plugins: { tooltip: { callbacks: { label: c => num(c.raw as number) } } } }} /></div>
}

export function Stack({ labels, series, h = 140 }: { labels: string[]; series: { label: string; data: number[]; color: string }[]; h?: number }) {
  return <div style={{ height: h }}><Bar data={{ labels, datasets: series.map(s => ({ label: s.label, data: s.data, backgroundColor: cv(s.color), barThickness: 28 })) }}
    options={{ ...base, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, display: false } }, plugins: { tooltip: { displayColors: true, filter: i => (i.raw as number) > 0 } } }} /></div>
}

export function Burn({ labels, plan, actual, h = 150 }: { labels: string[]; plan: number[]; actual: (number | null)[]; h?: number }) {
  const b = cv('--brand'), m = cv('--muted2')
  return <div style={{ height: h }}><Line data={{ labels, datasets: [
    { label: 'Kế hoạch', data: plan, borderColor: m, borderDash: [5, 4], borderWidth: 2, pointRadius: 0 },
    { label: 'Thực tế', data: actual, borderColor: b, backgroundColor: alpha(b, '18'), fill: true, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4 }] }}
    options={{ ...base, scales: grid, plugins: { tooltip: { displayColors: true } } }} /></div>
}

/** Sparkline: ngày thiếu (null) để trống, không nối */
export function Spark({ data, labels, w = '100%', h = 24 }: { data: (number | null)[]; labels?: string[]; w?: number | string; h?: number }) {
  const sparse = data.filter(v => v != null).length < data.length / 2 // số liệu theo tuần: hiện điểm, không nối
  return <div style={{ height: h, width: w }}><Line data={{ labels: labels || data.map((_, i) => String(i)), datasets: [{ data, borderColor: cv('--ink'), borderWidth: 1.2, pointRadius: sparse ? 1.2 : 0, pointBackgroundColor: cv('--ink'), pointHoverRadius: 3, spanGaps: false }] }}
    options={{ ...base, scales: noAxes, layout: { padding: 2 }, plugins: { tooltip: { callbacks: { label: c => num(c.raw as number) } } } }} /></div>
}

/** Tooltip CSS cho các biểu đồ dạng thanh tự vẽ */
export const Tip = ({ t, children, style }: { t: string; children: ReactNode; style?: any }) => <div className="tip" data-tip={t} style={style}>{children}</div>

/** Bullet: thanh thực tế + vạch đen = target */
export function Bullet({ label, v, t, right, color, max }: { label: ReactNode; v: number; t: number; right: ReactNode; color: string; max?: number }) {
  const m = max ?? (Math.max(v, t) * 1.1 || 1)
  return <div className="bullet">
    <div className="bh"><span>{label}</span><span>{right}</span></div>
    <Tip t={`Thực tế ${num(v)} · Target ${num(t)}`}><div className="bt"><i style={{ width: `${Math.min(v / m, 1) * 100}%`, background: cv(color) }} /><b style={{ left: `${Math.min(t / m, 1) * 100}%` }} /></div></Tip>
  </div>
}

export const Legend = ({ items }: { items: [string, string][] }) => <div className="lg">{items.map(([c, l]) => <span key={l}><i style={{ background: c.startsWith('--') ? `var(${c})` : c }} />{l}</span>)}</div>
