import { dateIn, metric, requireEnv, shift, SyncError } from './core.ts'
const scope = 'analytics.readonly'
const aiSource = value => /(^|[^a-z0-9])(chatgpt|openai|perplexity|gemini|claude|copilot|you\.com|poe)([^a-z0-9]|$)/i.test(value)
const iso = value => value.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')

export async function ga4({ db, api }) {
  const property = requireEnv('GA4_PROPERTY_ID')
  if (!/^\d+$/.test(property)) throw new SyncError('GA4_PROPERTY_ID không hợp lệ')
  const base = 'https://analyticsdata.googleapis.com/v1beta/properties/' + property
  const dim = (...names) => names.map(name => ({ name }))
  const met = dim
  const run = (startDate, endDate, dimensions, metrics, more = {}) => ({
    dateRanges: [{ startDate, endDate }], dimensions: dim(...dimensions), metrics: met(...metrics), returnPropertyQuota: true, ...more,
  })
  // Relative dates in the GA4 Data API are evaluated in the property's time zone.
  const last = await db.query('metrics_daily', { source: 'eq.ga4', metric: 'eq.sessions', select: 'date', order: 'date.desc', limit: 1 })
  const oldest = last.length ? [shift(last[0].date, -4), shift(dateIn('Asia/Ho_Chi_Minh'), -400)].sort().at(-1) : '400daysAgo'
  const daily = run(oldest, 'yesterday', ['date'], ['sessions', 'totalUsers', 'keyEvents', 'engagementRate', 'userEngagementDuration'])
  const dailySources = run(oldest, 'yesterday', ['date', 'sessionSource'], ['sessions'], { limit: '100000',
    orderBys: [{ dimension: { dimensionName: 'date' } }, { dimension: { dimensionName: 'sessionSource' } }] })
  const channelsRequest = run('28daysAgo', 'yesterday', ['sessionDefaultChannelGroup'], ['sessions'])
  const sourceRequest = run('28daysAgo', 'yesterday', ['sessionSourceMedium'], ['sessions', 'engagementRate'], { limit: '100000' })
  const reply = await api.google('ga4', scope, base + ':batchRunReports', { requests: [daily, dailySources, channelsRequest, sourceRequest] })
  const [totals, sourcesDaily, channels, sources] = reply.reports ?? []
  if (!sources) throw new SyncError('GA4 thiếu báo cáo')
  const ai = new Map()
  const addSources = rows => {
    for (const row of rows) {
      const [date, source] = row.dimensionValues.map(value => value.value)
      if (aiSource(source)) ai.set(date, (ai.get(date) ?? 0) + Number(row.metricValues[0].value))
    }
  }
  const checkQuota = report => {
    const quota = report.propertyQuota
    for (const [bucket, max] of [['tokensPerDay', 200000], ['tokensPerHour', 40000], ['tokensPerProjectPerHour', 14000]]) {
      if (quota?.[bucket]?.remaining < max * .2) throw new SyncError('GA4 đã dùng trên 80% quota token')
    }
  }
  checkQuota(sources)
  addSources(sourcesDaily.rows ?? [])
  for (let offset = (sourcesDaily.rows ?? []).length; offset < sourcesDaily.rowCount;) {
    const page = await api.google('ga4', scope, base + ':runReport', { ...dailySources, offset: String(offset) }, true)
    checkQuota(page)
    if (!page.rows?.length) throw new SyncError('Thiếu trang dữ liệu GA4')
    addSources(page.rows)
    offset += page.rows.length
  }
  const metrics = (totals.rows ?? []).flatMap(row => {
    const raw = row.dimensionValues[0].value
    const day = iso(raw)
    const [sessions, users, keyEvents, rate, duration] = row.metricValues.map(value => Number(value.value))
    return [metric('ga4', 'sessions', day, sessions), metric('ga4', 'users', day, users),
      metric('ga4', 'key_events', day, keyEvents), metric('ga4', 'ai_sessions', day, ai.get(raw) ?? 0),
      metric('ga4', 'engagement_rate', day, rate * 100, 'state'),
      ...(sessions > 0 ? [metric('ga4', 'avg_engagement_sec', day, duration / sessions, 'state')] : [])]
  })
  const channelRows = (channels.rows ?? []).map(row => ({ channel: row.dimensionValues[0].value, sessions: Number(row.metricValues[0].value) }))
  const sourceRows = (sources.rows ?? []).map(row => {
    const source = row.dimensionValues[0].value
    return { source, sessions: Number(row.metricValues[0].value), engagement: 100 * Number(row.metricValues[1].value), ai: aiSource(source.split(' / ')[0]) }
  })
  if (sourceRows.length < (sources.rowCount ?? 0)) throw new SyncError('Bảng nguồn GA4 vượt số dòng hỗ trợ')
  await db.replace('ga4_channels', 'channel', channelRows)
  await db.replace('ga4_sources', 'source', sourceRows)
  await db.upsert('metrics_daily', metrics, 'source,metric,date')
  return `Đã đồng bộ ${metrics.length} chỉ số theo ngày`
}
