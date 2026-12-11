import { createHash } from 'node:crypto'
import { metric, SyncError } from './core.ts'

const base = 'https://sheets.googleapis.com/v4/spreadsheets/'
const scope = 'spreadsheets.readonly'
const manualMetrics = {
  ahrefs: { dr: 'state', ref_domains: 'state', backlinks: 'state', ai_citations: 'state', ai_cited_pages: 'state' },
  linkedin: { followers: 'state', impressions: 'daily', engagements: 'daily' },
  facebook: { followers: 'state', reach: 'daily' }, instagram: { reach: 'daily' },
}
const normalize = value => String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd')
const statuses = new Map([
  ['published', 'published'], ['da dang', 'published'], ['da xuat ban', 'published'],
  ['doing', 'doing'], ['in progress', 'doing'], ['dang lam', 'doing'],
  ['review', 'review'], ['cho duyet', 'review'], ['dang duyet', 'review'],
  ['todo', 'todo'], ['to do', 'todo'], ['can lam', 'todo'], ['chua lam', 'todo'],
])
const channels = new Map([['blog', 'blog'], ['seo', 'blog'], ['linkedin', 'linkedin'], ['social', 'social'], ['facebook', 'social'], ['instagram', 'social']])
const defaults = { goals: ['kpi', 'target', 'quarter', 'metric', 'agg'], pillars: ['name', 'pct'], manual: ['date', 'source', 'metric', 'value'], keywords: ['query'] }
const columnIndex = letters => [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1
const clean = value => String(value ?? '').trim()
function number(value) {
  if (typeof value === 'number') return value
  const parsed = clean(value).replace(/\s/g, '').replace(/%$/, '')
  if (!/^-?\d+(?:[.,]\d+)?$/.test(parsed)) return NaN
  return Number(parsed.replace(',', '.'))
}
function sheetDate(value) {
  if (typeof value === 'number' && value >= 2 && value < 2958466) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10)
  }
  const text = clean(value)
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  const iso = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : text
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(Date.parse(iso))) return null
  return new Date(iso).toISOString().slice(0, 10) === iso ? iso : null
}
function sourceId(value) {
  try {
    const url = new URL(value)
    if (url.origin === 'https://docs.google.com') return /^\/spreadsheets\/d\/([\w-]+)/.exec(url.pathname)?.[1]
  } catch { return undefined }
}
function cellValue(cell) {
  const value = cell?.effectiveValue
  return value?.stringValue ?? value?.numberValue ?? value?.boolValue ?? (value?.errorValue ? '#ERROR!' : '')
}

export async function sheets({ db, settings, api }) {
  const sources = settings.plan_sources
  if (!Array.isArray(sources) || !sources.length) throw new SyncError('Chưa cấu hình Nguồn plan trong Cài đặt')
  const errors = []
  const plans = new Map(), goals = new Map(), pillars = new Map(), manual = new Map(), keywords = new Map()
  let manualTabs = 0
  let keywordTabs = 0
  const files = new Map()
  for (const source of sources) {
    const id = sourceId(source.url)
    if (!id || !Array.isArray(source.tabs) || !source.tabs.length) throw new SyncError('Nguồn plan thiếu link Google Sheets hoặc tab')
    const tabs = files.get(id) ?? []
    tabs.push(...source.tabs.map(tab => ({ ...tab, sheetName: source.name })))
    files.set(id, tabs)
  }
  for (const [id, tabs] of files) {
    const params = new URLSearchParams({ fields: 'sheets(properties(sheetId,title),data(startRow,startColumn,rowData(values(effectiveValue,formattedValue))))' })
    for (const tab of tabs) {
      if (!clean(tab.tab)) throw new SyncError('Nguồn plan có tab chưa đặt tên')
      params.append('ranges', "'" + tab.tab.replaceAll("'", "''") + "'")
    }
    // One read returns values and stable numeric sheet IDs for validation links.
    const file = await api.google('sheets', scope, base + id + '?' + params)
    for (const tab of tabs) {
      const data = file.sheets?.find(sheet => sheet.properties.title === tab.tab)
      if (!data) throw new SyncError('Không tìm thấy tab đã khai báo')
      const grid = data.data?.[0] ?? {}
      const rows = grid.rowData ?? []
      const mapping = Object.fromEntries(Object.entries(tab.columns ?? {}).filter(([, value]) => /^[A-Z]{1,3}$/.test(value)))
      for (const [index, field] of (defaults[tab.type] ?? []).entries()) mapping[field] ??= 'ABCDE'[index]
      if (tab.type === 'content' && (!mapping.title || !mapping.status)) throw new SyncError('Tab nội dung cần ghép cột Tiêu đề và Trạng thái')
      if (tab.type === 'keywords') keywordTabs++
      if (tab.type === 'manual') manualTabs++
      const url = `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${data.properties.sheetId}`
      rows.slice(1).forEach((row, index) => {
        const line = (grid.startRow ?? 0) + index + 2
        const get = field => mapping[field] ? cellValue(row.values?.[columnIndex(mapping[field]) - (grid.startColumn ?? 0)]) : ''
        const invalid = (field, problem) => {
          const cell = (mapping[field] ?? 'A') + line
          errors.push({ sheet: tab.sheetName, tab: tab.tab, cell, problem, url: url + '&range=' + cell })
        }
        if (!Object.keys(mapping).some(field => clean(get(field)))) return
        if (tab.type === 'content') {
          const title = clean(get('title'))
          const plan = clean(tab.plan) || tab.tab
          const channel = channels.get(normalize(get('channel'))) ?? (!clean(get('channel')) ? (normalize(plan).includes('linkedin') ? 'linkedin' : normalize(plan).includes('social') ? 'social' : 'blog') : '')
          const status = statuses.get(normalize(get('status'))) ?? (!clean(get('status')) ? 'todo' : null)
          const date = sheetDate(get('publish_date'))
          const publishedAt = sheetDate(get('published_at'))
          if (!title) return invalid('title', 'Thiếu tiêu đề')
          if (!channel) return invalid('channel', 'Kênh không hợp lệ')
          if (!status) return invalid('status', 'Trạng thái không hợp lệ')
          if (clean(get('publish_date')) && !date) return invalid('publish_date', 'Ngày không hợp lệ')
          if (clean(get('published_at')) && !publishedAt) return invalid('published_at', 'Ngày không hợp lệ')
          const rowKey = clean(get('id')) || title + '\0' + date
          const key = 'sheet:' + createHash('sha256').update(JSON.stringify([id, data.properties.sheetId, rowKey])).digest('hex')
          if (plans.has(key)) return invalid(mapping.id ? 'id' : 'title', 'Dòng bị trùng')
          plans.set(key, { id: key, plan, channel, title, pillar: clean(get('pillar')) || null, publish_date: date, status, published_at: publishedAt,
            link: /^https?:\/\//i.test(clean(get('link'))) ? clean(get('link')) : null, trello_card: clean(get('trello_card')) || null,
            sheet_ref: { spreadsheet_id: id, gid: data.properties.sheetId, row: line } })
        }
        if (tab.type === 'goals') {
          const kpi = clean(get('kpi')), quarter = clean(get('quarter')).toUpperCase(), metricKey = clean(get('metric')).toLowerCase()
          const target = number(get('target')), aggregation = normalize(get('agg'))
          const agg = aggregation || (metricKey === 'leads' ? 'count' : /\.(position|health|followers|users|ctr_28|impressions_28|dr|engagement_rate)$/.test(metricKey) ? 'last' : 'sum')
          if (!kpi) return invalid('kpi', 'Thiếu tên KPI')
          if (!Number.isFinite(target)) return invalid('target', 'Mục tiêu không phải số')
          if (!/^Q[1-4]\/\d{4}$/.test(quarter)) return invalid('quarter', 'Quý cần có định dạng Q4/2026')
          if (!/^(leads|[a-z_]+\.[a-z0-9_]+)$/.test(metricKey)) return invalid('metric', 'Mã chỉ số không hợp lệ')
          if (!['sum', 'last', 'count'].includes(agg)) return invalid('agg', 'Phép tổng hợp không hợp lệ')
          goals.set(JSON.stringify([quarter, kpi]), { kpi, target, quarter, metric: metricKey, agg })
        }
        if (tab.type === 'pillars') {
          const name = clean(get('name'))
          const pctCell = row.values?.[columnIndex(mapping.pct) - (grid.startColumn ?? 0)]
          const pct = number(pctCell?.formattedValue?.includes('%') ? pctCell.formattedValue : get('pct'))
          if (!name) return invalid('name', 'Thiếu tên pillar')
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) return invalid('pct', 'Tỷ lệ phải từ 0 đến 100')
          pillars.set(normalize(name), { name, pct })
        }
        if (tab.type === 'manual') {
          const date = sheetDate(get('date')), source = normalize(get('source')), name = normalize(get('metric')), value = number(get('value'))
          if (!date) return invalid('date', 'Ngày không hợp lệ')
          if (!Object.hasOwn(manualMetrics, source)) return invalid('source', 'Nguồn không hợp lệ')
          if (!Object.hasOwn(manualMetrics[source], name)) return invalid('metric', 'Chỉ số không hợp lệ cho nguồn')
          if (!Number.isFinite(value)) return invalid('value', 'Giá trị không phải số')
          const key = JSON.stringify([source, name, date])
          if (manual.has(key)) return invalid('date', 'Nguồn, chỉ số và ngày đã tồn tại')
          manual.set(key, metric(source, name, date, value, manualMetrics[source][name]))
        }
        if (tab.type === 'keywords') {
          const query = clean(get('query')).toLowerCase()
          if (query) keywords.set(query, { query, trend: [] })
        }
      })
    }
  }
  const settingRows = [{ key: 'plan_validation', value: errors }]
  if (sources.some(source => source.tabs.some(tab => tab.type === 'goals'))) settingRows.push({ key: 'quarter_goals', value: [...goals.values()] })
  if (sources.some(source => source.tabs.some(tab => tab.type === 'pillars'))) settingRows.push({ key: 'pillar_targets', value: [...pillars.values()] })
  await db.replace('plans', 'id', [...plans.values()], { id: 'like.sheet:*' })
  await db.upsert('metrics_daily', [...manual.values()], 'source,metric,date')
  if (keywordTabs) {
    await db.upsert('tracked_keywords', [...keywords.values()], 'query', true)
    const previous = await db.read('tracked_keywords', { select: 'query', order: 'query' })
    for (const { query } of previous) {
      if (!keywords.has(query)) await db.query('tracked_keywords', { query: 'eq.' + query }, 'DELETE')
    }
  }
  await db.upsert('settings', settingRows, 'key')
  if (manualTabs) await db.insert('sync_log', { source: 'Nhập số liệu (Chrome)', ok: true, message: `Đã đọc ${manual.size} dòng nhập tay` })
  return `Đã đồng bộ ${plans.size} bài, phát hiện ${errors.length} dòng lỗi`
}
