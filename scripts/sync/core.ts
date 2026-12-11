import { sign } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { REQUEST_LIMITS, USAGE_ZONES } from './limits.ts'

export class SyncError extends Error {}
export const requireEnv = (key) => {
  const value = process.env[key]?.trim()
  if (!value) throw new SyncError(`Thiếu cấu hình ${key}`)
  return value
}
export const dateIn = (zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
export function shift(date, days) {
  const at = new Date(date + 'T00:00:00Z')
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}
export const daysBetween = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / 86400000)
export const dates = (start, end) => Array.from({ length: Math.max(0, daysBetween(start, end) + 1) }, (_, i) => shift(start, i))
/** Thứ Hai của tuần chứa ngày này (tuần thứ Hai → Chủ nhật). */
export const monday = (date) => shift(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7))
export const percent = (numerator, denominator) => denominator ? 100 * numerator / denominator : 0
export const metric = (source, metric, date, value, kind = 'daily') => ({ source, metric, date, value, kind })

export async function request(url, options = {}, reserve = async () => {}) {
  for (let attempt = 0; ; attempt++) {
    await reserve()
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) })
    if (![429, 503].includes(response.status) || attempt === 3) return response
    await response.body?.cancel()
    const retry = response.headers.get('retry-after')
    const wait = retry === null ? NaN : /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
    if (wait > 60000) throw new SyncError('Dịch vụ yêu cầu thử lại sau hơn 60 giây')
    await sleep(Number.isFinite(wait) ? Math.max(0, wait) : 2000 * 2 ** attempt)
  }
}

async function json(response) {
  if (!response.ok) {
    await response.body?.cancel()
    throw new SyncError(`HTTP ${response.status}`)
  }
  const body = await response.text()
  return body ? JSON.parse(body) : null
}

export function database() {
  const base = requireEnv('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/kvy_'
  const key = requireEnv('SUPABASE_SERVICE_ROLE_KEY')
  // New Supabase secret keys authenticate via apikey. Legacy keys are also JWTs.
  const headers = { apikey: key, 'content-type': 'application/json', ...(key.startsWith('sb_secret_') ? {} : { authorization: `Bearer ${key}` }) }
  const query = async (table, params = {}, method = 'GET', body, prefer) => {
    const response = await request(base + table + '?' + new URLSearchParams(params), {
      method, headers: { ...headers, ...(prefer ? { prefer } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
    })
    return json(response)
  }
  const read = async (table, params = {}) => {
    const rows = []
    for (let offset = 0; ; offset += 500) {
      const page = await query(table, { ...params, offset, limit: 500 })
      rows.push(...page)
      if (page.length < 500) return rows
    }
  }
  const upsert = async (table, rows, conflict, ignore = false) => {
    for (let offset = 0; offset < rows.length; offset += 300) {
      await query(table, conflict ? { on_conflict: conflict } : {}, 'POST', rows.slice(offset, offset + 300),
        `resolution=${ignore ? 'ignore' : 'merge'}-duplicates,return=minimal`)
    }
  }
  const replace = async (table, key, rows, filter = {}, owned = () => true) => {
    const previous = await read(table, { select: key, order: key, ...filter })
    await upsert(table, rows, key)
    const current = new Set(rows.map((row) => row[key]))
    const stale = previous.map(row => row[key]).filter(value => owned(value) && !current.has(value))
    for (let index = 0; index < stale.length; index += 25) {
      const values = stale.slice(index, index + 25).map(value => JSON.stringify(value)).join(',')
      await query(table, { [key]: `in.(${values})` }, 'DELETE')
    }
  }
  return { query, read, upsert, replace, insert: (table, body) => query(table, {}, 'POST', body) }
}

export function usage(db, limits) {
  async function reserve(service, units, optional) {
    const configured = Number(limits?.[service])
    const limit = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, REQUEST_LIMITS[service]) : REQUEST_LIMITS[service]
    const day = dateIn(USAGE_ZONES[service] ?? 'Asia/Ho_Chi_Minh')
    const filters = { service: `eq.${service}`, day: `eq.${day}` }
    await db.upsert('usage', [{ service, day, units: 0 }], 'service,day', true)
    for (let attempt = 0; attempt < 8; attempt++) {
      const [row] = await db.query('usage', { ...filters, select: 'units' })
      const next = row.units + units
      if (next > Math.floor(limit * .8) || (optional && next > Math.floor(limit * .5))) {
        throw new SyncError(`Đã đạt ngưỡng lượt gọi ${service}`)
      }
      const updated = await db.query('usage', { ...filters, units: `eq.${row.units}` }, 'PATCH', { units: next }, 'return=representation')
      if (updated.length) return
    }
    throw new SyncError('Không cập nhật được bộ đếm lượt gọi')
  }
  return (service, optional = false) => () => reserve(service, 1, optional)
}

export function clients(meter) {
  const tokens = new Map()
  async function googleToken(scope) {
    const cached = tokens.get(scope)
    if (cached && cached.expires > Date.now() + 60000) return cached.value
    let sa
    try { sa = JSON.parse(requireEnv('GOOGLE_SA_KEY')) } catch { throw new SyncError('Thiếu hoặc sai GOOGLE_SA_KEY') }
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
    const tokenUrl = 'https://oauth2.googleapis.com/token'
    const now = Math.floor(Date.now() / 1000)
    const claims = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: sa.client_email, scope, aud: tokenUrl, iat: now, exp: now + 3600 })
    const jwt = claims + '.' + sign('RSA-SHA256', Buffer.from(claims), sa.private_key).toString('base64url')
    const response = await request(tokenUrl, {
      method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
    }, meter('google_auth'))
    const data = await json(response)
    if (!data.access_token) throw new SyncError('Google OAuth thiếu access token')
    tokens.set(scope, { value: data.access_token, expires: Date.now() + data.expires_in * 1000 })
    return data.access_token
  }
  async function external(service, url, options, optional = false) {
    return json(await request(url, { redirect: 'error', ...options }, meter(service, optional)))
  }
  return {
    external, meter,
    async google(service, scope, url, body, optional = false, method = undefined) {
      const token = await googleToken('https://www.googleapis.com/auth/' + scope)
      const response = await request(url, {
        redirect: 'error',
        method: method ?? (body ? 'POST' : 'GET'),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }, meter(service, optional))
      if (response.status === 403) {
        const { error } = await response.json().catch(() => ({})) ?? {}
        const reasons = [
          ...(Array.isArray(error?.details) ? error.details : []),
          ...(Array.isArray(error?.errors) ? error.errors : []),
        ].map(item => item?.reason)
        if (reasons.includes('SERVICE_DISABLED') || reasons.includes('accessNotConfigured')) {
          throw new SyncError('HTTP 403: API chưa bật hoặc chưa được cấu hình trong Google Cloud')
        }
        if (reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || reasons.includes('insufficientPermissions')) {
          throw new SyncError('HTTP 403: quyền OAuth không đủ để gọi API Google')
        }
        if (/does not have sufficient permission|does not have access/i.test(error?.message ?? '')) {
          throw new SyncError('HTTP 403: tài khoản dịch vụ thiếu quyền trên tài sản Google')
        }
        throw new SyncError('HTTP 403: Google từ chối truy cập API')
      }
      return json(response)
    },
  }
}
