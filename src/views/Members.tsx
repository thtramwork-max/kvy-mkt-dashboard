import { useEffect, useState } from 'react'
import { DEMO, supabase, useStore } from '../lib/store'
import { Card } from '../components/ui'

type Role = 'admin' | 'member'
type Member = { email: string; role: Role; added_by?: string | null; added_at?: string | null }

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/
const SAMPLE: Member[] = [
  { email: 'tram@kvytechnology.com', role: 'admin' },
  { email: 'long@kvytechnology.com', role: 'member', added_by: 'tram@kvytechnology.com' },
]
const day = (at?: string | null) => at ? new Date(at).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'

/** Cài đặt → Thành viên. Bảng kvy_allowlist là danh sách duy nhất quyết định ai được vào web và dùng Worker. */
export function Members() {
  const { role, email: me, toast } = useStore()
  const admin = role === 'admin'
  const [list, setList] = useState<Member[]>(DEMO ? SAMPLE : [])
  const [email, setEmail] = useState('')
  const [newRole, setNewRole] = useState<Role>('member')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (DEMO) return
    supabase!.from('kvy_allowlist').select('*').order('role').order('email')
      .then(({ data, error }) => error ? toast('Lỗi tải thành viên: ' + error.message) : setList(data as Member[]))
  }, [])

  // Ghi vào Supabase trước, thành công mới đổi danh sách trên màn hình.
  const run = async (write: () => PromiseLike<{ error: { message: string } | null }>, done: string, next: (l: Member[]) => Member[]) => {
    setBusy(true)
    const { error } = DEMO ? { error: null } : await write()
    setBusy(false)
    if (error) return toast('Lỗi: ' + error.message)
    setList(next); toast(done)
  }

  const add = () => {
    const e = email.trim().toLowerCase()
    if (!EMAIL.test(e)) return toast('Email không hợp lệ.')
    if (list.some(m => m.email === e)) return toast(`${e} đã có trong danh sách.`)
    const row: Member = { email: e, role: newRole, added_by: me, added_at: new Date().toISOString() }
    run(() => supabase!.from('kvy_allowlist').insert({ email: e, role: newRole }), `Đã thêm ${e}. Người này đăng nhập Google bằng đúng email này là vào được.`,
      l => [...l, row])
    setEmail('')
  }
  const changeRole = (m: Member, r: Role) => run(() => supabase!.from('kvy_allowlist').update({ role: r }).eq('email', m.email),
    `${m.email} giờ là ${r}.`, l => l.map(x => x.email === m.email ? { ...x, role: r } : x))
  const remove = (m: Member) => {
    if (!confirm(`Xoá quyền truy cập của ${m.email}?`)) return
    run(() => supabase!.from('kvy_allowlist').delete().eq('email', m.email), `Đã xoá ${m.email}.`, l => l.filter(x => x.email !== m.email))
  }

  return <Card className="mb" title="Thành viên" right={<span className="muted">{list.length} người · {admin ? 'bạn là admin' : 'chỉ admin được thêm/xoá'}</span>}>
    {admin && <div className="row mb">
      <input style={{ flex: 1 }} type="email" value={email} placeholder="email@kvytechnology.com" onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
      <select value={newRole} onChange={e => setNewRole(e.target.value as Role)}><option value="member">Member: dùng web</option><option value="admin">Admin: dùng web + quản lý người</option></select>
      <button className="btn p" disabled={busy} onClick={add}>Thêm</button>
    </div>}
    <table><thead><tr><th>Email</th><th>Vai trò</th><th>Người thêm</th><th>Ngày thêm</th>{admin && <th />}</tr></thead>
      <tbody>{list.map(m => <tr key={m.email}>
        <td>{m.email}{m.email === me && <span className="muted"> (bạn)</span>}</td>
        <td>{admin && m.email !== me
          ? <select value={m.role} disabled={busy} onChange={e => changeRole(m, e.target.value as Role)}><option value="member">member</option><option value="admin">admin</option></select>
          : <span className={`tag ${m.role === 'admin' ? '' : 'n'}`}>{m.role}</span>}</td>
        <td className="muted">{m.added_by || '—'}</td>
        <td className="muted">{day(m.added_at)}</td>
        {admin && <td>{m.email !== me && <button className="btn s no" disabled={busy} onClick={() => remove(m)}>Xoá</button>}</td>}
      </tr>)}</tbody></table>
    <div className="muted" style={{ marginTop: 8 }}>Thêm hoặc xoá có hiệu lực ngay, không cần build lại. Người bị xoá sẽ không đọc được dữ liệu từ lần tải trang kế tiếp.</div>
  </Card>
}
