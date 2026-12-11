import { dates, dateIn, daysBetween, metric, monday, percent, requireEnv, shift, SyncError } from './core.ts'
const scope = 'webmasters.readonly'
const asCounts = row => ({ clicks: row.clicks, impressions: row.impressions, ctr: row.ctr * 100, position: row.position })

function monthsBefore(date, months) {
  const [year, month, day] = date.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 - months, 1))
  target.setUTCDate(Math.min(day, new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()))
  return target.toISOString().slice(0, 10)
}

export async function gsc({ db, settings, api }) {
  const site = requireEnv('GSC_SITE')
  const endpoint = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query'
  // Service accounts must add the property to their own Search Console list once, or queries return 403/empty.
  await api.google('gsc_search', 'webmasters', 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site), null, false, 'PUT')
  async function search(startDate, endDate, dimensions, limit = 25000) {
    const result = []
    for (let startRow = 0; ; startRow += limit) {
      const reply = await api.google('gsc_search', scope, endpoint, { startDate, endDate, dimensions, rowLimit: limit, startRow, dataState: 'final' })
      const rows = reply.rows ?? []
      result.push(...rows)
      if (rows.length < limit) return result
    }
  }
  const today = dateIn('America/Los_Angeles')
  const horizon = shift(today, -1)
  const last = await db.query('metrics_daily', { source: 'eq.gsc', metric: 'eq.clicks', select: 'date', order: 'date.desc', limit: 1 })
  const earliest = monthsBefore(horizon, 16)
  const start = last.length ? [earliest, shift(last[0].date, -4)].sort().at(-1) : earliest
  const startInput = [earliest, shift(start, -27), shift(horizon, -101)].sort()[1]
  const initialTotals = await search(startInput, horizon, ['date'])
  if (!initialTotals.length) throw new SyncError('GSC chưa có dữ liệu đã chốt trong kỳ')
  const byDate = new Map(initialTotals.map(row => [row.keys[0], row]))
  const end = [...byDate.keys()].sort().at(-1)
  const from = shift(end, -27)
  const weekStart = shift(end, -83)
  const queryByDate = new Map()
  const tracked = await db.read('tracked_keywords', { order: 'query' })
  const trackedByName = new Map(tracked.map(row => [row.query.toLowerCase(), row.query]))
  const trends = new Map(tracked.map(row => [row.query, Array(12).fill(0)]))
  const brandTerms = (process.env.BRAND_TERMS || 'kvy').split(',').map(term => term.trim().toLowerCase()).filter(Boolean)
  const oldestQueryDate = [earliest, shift(start, -27), weekStart].sort()[1]
  for (let cursor = oldestQueryDate; cursor <= end; cursor = shift(cursor, 14)) {
    const through = [shift(cursor, 13), end].sort()[0]
    for (const row of await search(cursor, through, ['date', 'query'])) {
      const [date, query] = row.keys
      if (!queryByDate.has(date)) queryByDate.set(date, [])
      queryByDate.get(date).push(row)
      const key = trackedByName.get(query.toLowerCase())
      if (key && date >= weekStart) trends.get(key)[Math.floor(daysBetween(weekStart, date) / 7)] += row.clicks
    }
  }
  const totals = []
  for (const date of dates(start, end)) {
    const row = byDate.get(date)
    if (!row) continue
    totals.push(metric('gsc', 'clicks', date, row.clicks), metric('gsc', 'impressions', date, row.impressions),
      metric('gsc', 'position', date, row.position, 'state'))
    const daily = queryByDate.get(date) ?? []
    totals.push(metric('gsc', 'brand_clicks', date, daily.reduce((sum, current) => sum + (brandTerms.some(term => current.keys[1].toLowerCase().includes(term)) ? current.clicks : 0), 0)))
    const first = shift(date, -27)
    if (first < earliest) continue
    let clicks = 0, impressions = 0
    const queries = new Map()
    for (const day of dates(first, date)) {
      clicks += byDate.get(day)?.clicks ?? 0
      impressions += byDate.get(day)?.impressions ?? 0
      for (const current of queryByDate.get(day) ?? []) {
        const q = current.keys[1]
        const counts = queries.get(q) ?? [0, 0]
        counts[0] += current.impressions
        counts[1] += current.position * current.impressions
        queries.set(q, counts)
      }
    }
    const top10 = [...queries.values()].filter(([n, positions]) => n > 0 && positions / n <= 10).length
    totals.push(metric('gsc', 'queries', date, queries.size, 'state'), metric('gsc', 'top10', date, top10, 'state'),
      metric('gsc', 'impressions_28', date, impressions, 'rolling28'), metric('gsc', 'ctr_28', date, percent(clicks, impressions), 'rolling28'))
  }
  const queries = (await search(from, end, ['query'])).map(row => ({ query: row.keys[0], ...asCounts(row) }))
  const pages = (await search(from, end, ['page'])).map(row => ({ page: row.keys[0], ...asCounts(row) }))
  const trackedCounts = new Map(queries.map(row => [row.query.toLowerCase(), row]))
  await db.replace('gsc_queries', 'query', queries)
  await db.replace('gsc_pages', 'page', pages)
  for (const { query } of tracked) {
    const row = trackedCounts.get(query.toLowerCase())
    await db.query('tracked_keywords', { query: 'eq.' + query }, 'PATCH', {
      clicks: row?.clicks ?? null, impressions: row?.impressions ?? null, ctr: row?.ctr ?? null,
      position: row?.position ?? null, trend: trends.get(query),
    })
  }
  await db.upsert('metrics_daily', totals, 'source,metric,date')
  // Bản tuần lỗi (VD chưa tạo bảng) không làm hỏng số liệu ngày đã lưu ở trên.
  let note = ''
  try { note = await weekly({ db, search, queryByDate, end, from: oldestQueryDate, tracked }) }
  catch (failure) { note = ' · chưa lưu được bản tuần: ' + (failure?.message ?? failure) }
  await inspect({ db, settings, api, site, pages })
  return `Đã đồng bộ ${totals.length} chỉ số theo ngày` + note
}

/** Lưu query và trang của mỗi tuần đã đủ 7 ngày (thứ Hai → Chủ nhật). Tuần đã lưu thì giữ nguyên, không tính lại. */
async function weekly({ db, search, queryByDate, end, from, tracked }) {
  const [latest] = await db.query('gsc_weekly', { select: 'week', order: 'week.desc', limit: 1 })
  let first = monday(from)
  if (first < from) first = shift(first, 7)
  if (latest && shift(latest.week, 7) > first) first = shift(latest.week, 7)
  const weeks = []
  for (let week = first; shift(week, 6) <= end; week = shift(week, 7)) weeks.push(week)
  if (!weeks.length) return ''
  const pagesByDate = new Map()
  for (const row of await search(weeks[0], shift(weeks.at(-1), 6), ['date', 'page'])) {
    if (!pagesByDate.has(row.keys[0])) pagesByDate.set(row.keys[0], [])
    pagesByDate.get(row.keys[0]).push(row)
  }
  const keep = new Set(tracked.map(row => row.query.toLowerCase()))
  const rows = []
  for (const week of weeks) {
    const days = dates(week, shift(week, 6))
    for (const [kind, byDay, cap] of [['query', queryByDate, 1000], ['page', pagesByDate, 2000]]) {
      const sums = new Map()
      for (const row of days.flatMap(day => byDay.get(day) ?? [])) {
        const total = sums.get(row.keys[1]) ?? { clicks: 0, impressions: 0, weighted: 0 }
        total.clicks += row.clicks
        total.impressions += row.impressions
        total.weighted += row.position * row.impressions
        sums.set(row.keys[1], total)
      }
      const list = [...sums].map(([key, total]) => ({ week, kind, key, clicks: total.clicks, impressions: total.impressions,
        ctr: percent(total.clicks, total.impressions), position: total.impressions ? total.weighted / total.impressions : null }))
        .sort((a, b) => b.impressions - a.impressions)
      rows.push(...list.filter((row, index) => index < cap || (kind === 'query' && keep.has(row.key.toLowerCase()))))
    }
  }
  await db.upsert('gsc_weekly', rows, 'week,kind,key', true)
  return ` · đã lưu ${weeks.length} tuần`
}

async function inspect({ db, settings, api, site, pages }) {
  const state = settings.gsc_inspection_state ?? {}
  const urls = Array.isArray(settings.audit_inventory) && settings.audit_inventory.length ? settings.audit_inventory : pages.map(row => row.page)
  const scopeUrls = [...new Set(urls)].filter(value => {
    try {
      const url = new URL(value)
      if (site.startsWith('sc-domain:')) {
        const domain = site.slice(10)
        return url.hostname === domain || url.hostname.endsWith('.' + domain)
      }
      return value.startsWith(site)
    } catch { return false }
  })
  const now = dateIn('America/Los_Angeles')
  const rated = Object.fromEntries(scopeUrls.filter(url => state[url]).map(url => [url, state[url]]))
  const due = scopeUrls.filter(url => !rated[url] || rated[url].day <= shift(now, -7))
  const limit = Math.max(0, Math.min(500, Number(settings.limits?.gsc_inspection_batch ?? 25) || 0, due.length))
  let error
  for (const url of due.slice(0, limit)) {
    try {
      const report = await api.google('gsc_inspection', scope, 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
        { inspectionUrl: url, siteUrl: site }, true)
      const verdict = report.inspectionResult?.indexStatusResult?.verdict
      if (verdict) rated[url] = { day: now, indexed: verdict === 'PASS' }
    } catch (failure) {
      error = failure
      break
    }
  }
  await db.upsert('settings', [{ key: 'gsc_inspection_state', value: rated }], 'key')
  if (error) throw error
}
