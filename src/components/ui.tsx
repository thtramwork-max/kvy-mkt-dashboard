import type { ReactNode } from 'react'

export const Panel = ({ title, sub, onClose, children }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode }) =>
  <><div className="scrim" onClick={onClose} /><div className="panel on">
    <div className="top"><h3 style={{ margin: 0 }}>{title}</h3><span className="sp" /><button className="btn s" onClick={onClose}>✕</button></div>
    {sub && <div className="muted">{sub}</div>}
    {children}
  </div></>

export const Tabs = ({ items, value, onChange }: { items: [string, string][]; value: string; onChange: (v: string) => void }) =>
  <span className="subt">{items.map(([k, l]) => <span key={k} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</span>)}</span>

export const Card = ({ title, children, className = '', right, style }: { title?: ReactNode; children: ReactNode; className?: string; right?: ReactNode; style?: any }) =>
  <div className={'card ' + className} style={style}>{(title || right) && <div className="ch">{title && <h3>{title}</h3>}<span className="sp" />{right}</div>}{children}</div>

export const STATUS_PLAN: Record<string, [string, string]> = { published: ['Đã đăng', 'g'], doing: ['Đang làm', ''], review: ['Chờ duyệt', 'w'], todo: ['Chưa làm', 'n'] }
export const CH: Record<string, [string, string]> = { blog: ['Blog', 'bl'], linkedin: ['LinkedIn', 'li'], social: ['FB/IG', 'fb'] }
