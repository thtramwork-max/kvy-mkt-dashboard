const allowedOrigins = new Set(['https://kvy-mkt-dashboard.pages.dev', 'http://localhost:5173'])
const routes = new Map([['/sync/sheets', ['sheets', 5]], ['/sync/trello', ['trello', 2]]])
const cooldowns = new Map()
const github = 'https://api.github.com/repos/thtramwork-max/kvy-mkt-dashboard/actions/workflows/sync.yml'

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin')
    const cors = allowedOrigins.has(origin) ? {
      'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-max-age': '600',
    } : {}
    const respond = (status, text = null, headers = {}) => new Response(text, { status, headers: { ...cors, ...headers, vary: 'Origin' } })
    if (!allowedOrigins.has(origin)) return respond(403, 'Nguồn truy cập không được phép.')
    const route = routes.get(new URL(request.url).pathname)
    if (!route) return respond(404, 'Không tìm thấy đường dẫn.')
    if (request.method === 'OPTIONS') return respond(204)
    if (request.method !== 'POST') return respond(405, 'Chỉ hỗ trợ POST.', { allow: 'POST, OPTIONS' })
    const token = request.headers.get('authorization') ?? ''
    if (!/^Bearer [^\s]+$/.test(token)) return respond(401, 'Cần đăng nhập.')
    if (!env.SUPABASE_ANON_KEY || !env.SUPABASE_URL || !env.GH_DISPATCH_TOKEN) {
      return respond(503, 'Chưa cấu hình đồng bộ.')
    }

    let claimedSource
    let accepted = false
    try {
      const user = await fetch(new URL('/auth/v1/user', env.SUPABASE_URL), {
        headers: { apikey: env.SUPABASE_ANON_KEY, authorization: token }, redirect: 'manual',
      })
      if (user.status === 401 || user.status === 403) return respond(401, 'Phiên đăng nhập đã hết hạn.')
      if (!user.ok) return respond(502, 'Không kết nối được dịch vụ xác thực.')
      const { email } = await user.json()
      if (!email) return respond(403, 'Tài khoản không được phép.')
      // kvy_allowlist là danh sách duy nhất (admin quản lý ở Cài đặt → Thành viên). Đọc bằng token của chính người gọi nên RLS vẫn áp dụng.
      const member = await fetch(new URL(`/rest/v1/kvy_allowlist?select=role&email=eq.${encodeURIComponent(email.toLowerCase())}`, env.SUPABASE_URL), {
        headers: { apikey: env.SUPABASE_ANON_KEY, authorization: token, accept: 'application/json' }, redirect: 'manual',
      })
      let allowed
      if (member.ok) allowed = (await member.json()).length > 0
      else if (env.ALLOWED_EMAILS) {
        // Dự phòng khi Supabase chưa chạy phần SQL "Thành viên".
        allowed = env.ALLOWED_EMAILS.split(',').map(item => item.trim().toLowerCase()).includes(email.toLowerCase())
      } else return respond(502, 'Không kiểm tra được quyền truy cập.')
      if (!allowed) return respond(403, 'Tài khoản không được phép.')

      const [source, minutes] = route
      const cooldown = () => respond(429, `Vui lòng chờ ${minutes} phút giữa các lần đồng bộ.`, { 'retry-after': String(minutes * 60) })
      if ((cooldowns.get(source) ?? 0) > Date.now()) return cooldown()
      // Protect concurrent clicks on this isolate before GitHub lists the new run.
      cooldowns.set(source, Date.now() + minutes * 60000)
      claimedSource = source
      const threshold = Date.now() - minutes * 60000
      const headers = { authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'KVY-Ops-Worker' }
      const parameters = new URLSearchParams({ branch: 'main', created: '>=' + new Date(threshold).toISOString(), per_page: '100' })
      const read = await fetch(github + '/runs?' + parameters, { headers, redirect: 'manual' })
      if (!read.ok) return respond(502, 'Không kiểm tra được lịch sử đồng bộ.')
      const recent = await read.json()
      if (!Array.isArray(recent.workflow_runs)) return respond(502, 'Lịch sử đồng bộ không hợp lệ.')
      const conflicting = recent.workflow_runs.some(run => {
        const prefix = 'KVY sync / '
        if (Date.parse(run.created_at) < threshold || !run.display_title?.startsWith(prefix)) return false
        const input = run.display_title.slice(prefix.length)
        return input === 'all' || input.split(',').includes(source)
      })
      if (conflicting || recent.total_count > recent.workflow_runs.length) {
        return cooldown()
      }
      const dispatched = await fetch(github + '/dispatches', {
        method: 'POST', headers, body: JSON.stringify({ ref: 'main', inputs: { only: source } }), redirect: 'manual',
      })
      await dispatched.body?.cancel()
      accepted = dispatched.ok
      return accepted ? respond(202, 'Đã gửi yêu cầu đồng bộ.') : respond(502, `Không khởi chạy được đồng bộ (GitHub ${dispatched.status}${dispatched.status === 403 || dispatched.status === 404 ? ': GH_DISPATCH_TOKEN thiếu quyền Actions: Read and write' : ''}).`)
    } catch {
      return respond(502, 'Không kết nối được dịch vụ đồng bộ.')
    } finally {
      if (claimedSource && !accepted) cooldowns.delete(claimedSource)
    }
  },
}
