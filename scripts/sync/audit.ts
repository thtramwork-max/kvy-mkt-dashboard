import { setTimeout as sleep } from 'node:timers/promises'
import { dateIn, metric, request, shift, SyncError } from './core.ts'

const site = 'https://kvytechnology.com'
const origins = new Set([site, 'https://www.kvytechnology.com'])
const userAgent = 'KVYOpsAudit'
const sitemapStart = site + '/sitemap_index.xml'
const maxBody = 4 * 1024 * 1024

const xmlDecode = text => text.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, entity) => ({
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'",
})[entity])
function urlOnSite(value, base = site) {
  try {
    const url = new URL(xmlDecode(value.trim()), base)
    if (!origins.has(url.origin) || url.username || url.password) return null
    url.hash = ''
    return url.href
  } catch { return null }
}
function robotsRules(text) {
  const groups = []
  let group
  let sawRule = false
  for (const line of text.split(/\r?\n/)) {
    const [raw, ...rest] = line.split('#')[0].trim().split(':')
    const directive = raw.toLowerCase().trim()
    const value = rest.join(':').trim()
    if (directive === 'user-agent') {
      if (!group || sawRule) {
        group = { agents: [], rules: [], delay: 0 }
        groups.push(group)
        sawRule = false
      }
      group.agents.push(value.toLowerCase())
    } else if (group && ['allow', 'disallow', 'crawl-delay'].includes(directive)) {
      sawRule = true
      if (!value) continue
      if (directive === 'crawl-delay') group.delay = Number(value) || 0
      else {
        const end = value.endsWith('$')
        const pattern = (end ? value.slice(0, -1) : value).split('*').map(part => part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')).join('.*')
        group.rules.push({ pattern: new RegExp('^' + pattern + (end ? '$' : '')), length: value.replace(/[*$]/g, '').length, allow: directive === 'allow' })
      }
    }
  }
  const targeted = groups.filter(item => item.agents.some(agent => agent !== '*' && userAgent.toLowerCase().startsWith(agent)))
  const active = targeted.length ? targeted : groups.filter(item => item.agents.includes('*'))
  const rules = active.flatMap(item => item.rules).sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow))
  return {
    delay: Math.max(500, ...active.map(item => item.delay * 1000)),
    allowed: url => {
      const { pathname, search } = new URL(url)
      return rules.find(rule => rule.pattern.test(pathname + search))?.allow ?? true
    },
  }
}

async function bodyText(response) {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    bytes += value.byteLength
    if (bytes > maxBody) {
      await reader.cancel()
      throw new SyncError('Phản hồi crawl vượt giới hạn kích thước')
    }
    text += decoder.decode(value, { stream: true })
  }
}
const attribute = (tag, name) => {
  const match = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag)
  return xmlDecode(match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim()
}

const issues = {
  http: ['HTTP lỗi', 'HTTP error', 'high'],
  timeout: ['Không tải được trang', 'Fetch error', 'high'],
  noindex: ['Trang trong sitemap có chỉ thị noindex', 'Noindex', 'high'],
  canonical: ['Canonical khác URL trong sitemap', 'Canonical mismatch', 'medium'],
  redirect: ['URL trong sitemap chuyển hướng', 'Sitemap redirect', 'medium'],
  title: ['Thiếu title', 'Missing title', 'medium'],
  description: ['Thiếu meta description', 'Missing meta description', 'medium'],
  h1: ['Thiếu H1', 'Missing H1', 'medium'],
  thin: ['Nội dung ngắn, cần xem lại', 'Thin content', 'low'],
}

export async function audit({ db, api, settings }) {
  let nextSlot = 0
  const policyByOrigin = new Map()
  const reserve = api.meter('website')
  async function get(url, delay = 500) {
    let start = 0
    const response = await request(url, { redirect: 'manual', headers: { 'user-agent': userAgent + '/1.0' } }, async () => {
      await reserve()
      const slot = Math.max(nextSlot, Date.now())
      nextSlot = slot + delay
      if (slot > Date.now()) await sleep(slot - Date.now())
      start = performance.now()
    })
    return { response, ttfb: performance.now() - start }
  }
  async function policy(url) {
    const origin = new URL(url).origin
    if (!policyByOrigin.has(origin)) {
      policyByOrigin.set(origin, (async () => {
        const { response } = await get(origin + '/robots.txt')
        if (response.status === 404 || response.status === 410) {
          await response.body?.cancel()
          return robotsRules('')
        }
        if (!response.ok) {
          await response.body?.cancel()
          throw new SyncError('Không đọc được robots.txt')
        }
        const rules = robotsRules(await bodyText(response))
        if (rules.delay > 10000) throw new SyncError('Crawl-delay vượt thời gian chạy của job')
        return rules
      })())
    }
    return policyByOrigin.get(origin)
  }
  async function crawl(url, redirects = true) {
    let current = url
    let wasRedirected = false
    for (let hop = 0; hop <= 4; hop++) {
      const rules = await policy(current)
      if (!rules.allowed(current)) return { blocked: true }
      const { response, ttfb } = await get(current, rules.delay)
      if (response.status >= 300 && response.status < 400) {
        const raw = response.headers.get('location')
        const next = raw && urlOnSite(raw, current)
        await response.body?.cancel()
        if (!next || !redirects) return { redirected: true }
        current = next
        wasRedirected = true
        continue
      }
      return { response, ttfb, current, redirected: wasRedirected }
    }
    return { redirected: true }
  }
  const waiting = [sitemapStart]
  const seen = new Set(waiting)
  const inventory = new Set()
  while (waiting.length) {
    const result = await crawl(waiting.shift())
    if (!result.response?.ok) {
      await result.response?.body?.cancel()
      throw new SyncError('Không đọc được sitemap')
    }
    const xml = await bodyText(result.response)
    const index = /<sitemapindex[\s>]/i.test(xml)
    if (!index && !/<urlset[\s>]/i.test(xml)) throw new SyncError('Sitemap trả về nội dung không hợp lệ')
    for (const match of xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)) {
      const url = urlOnSite(match[1], result.current)
      if (!url) continue
      if (!index) { inventory.add(url); continue }
      if (!seen.has(url)) { seen.add(url); waiting.push(url) }
    }
    if (seen.size > 20 || inventory.size > 10000) throw new SyncError('Sitemap vượt ngưỡng thu thập')
  }
  const urls = [...inventory].sort()
  if (!urls.length) throw new SyncError('Sitemap không có URL')
  const limit = Math.max(1, Math.min(150, Number(settings.limits?.website_pages) || 150))
  const previousCursor = settings.audit_cursor
  const position = urls.findIndex(url => url > previousCursor)
  const offset = previousCursor && position >= 0 ? position : 0
  const selected = [...urls.slice(offset), ...urls.slice(0, offset)].slice(0, limit)
  let fetched = 0
  let timing = 0
  let timingCount = 0
  const affected = new Map(Object.keys(issues).map(key => [key, new Set()]))
  const flag = (key, url) => affected.get(key).add(url)
  async function inspect(url) {
    let result
    try { result = await crawl(url, false) } catch (error) {
      if (error instanceof SyncError) throw error
      fetched++
      flag('timeout', url)
      return
    }
    if (result.blocked) return
    fetched++
    if (result.redirected) flag('redirect', url)
    if (!result.response) return
    const { response, ttfb, current } = result
    timing += ttfb
    timingCount++
    if (!response.ok) {
      await response.body?.cancel()
      flag('http', url)
      return
    }
    if (!response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel()
      return
    }
    let html
    try { html = await bodyText(response) } catch { flag('timeout', url); return }
    const meta = [...html.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0])
    const metaContent = (name) => meta.filter(tag => attribute(tag, 'name').toLowerCase() === name).map(tag => attribute(tag, 'content')).join(',')
    const robots = metaContent('robots') + ',' + (response.headers.get('x-robots-tag') ?? '')
    if (/(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(robots)) flag('noindex', url)
    const canonical = [...html.matchAll(/<link\b[^>]*>/gi)].map(match => match[0]).find(tag => attribute(tag, 'rel').toLowerCase().split(/\s+/).includes('canonical'))
    if (canonical && urlOnSite(attribute(canonical, 'href'), current) !== current) flag('canonical', url)
    if (!/<title\b[^>]*>\s*[^<\s][^<]*<\/title>/i.test(html)) flag('title', url)
    if (!metaContent('description')) flag('description', url)
    if (!/<h1\b[^>]*>/i.test(html)) flag('h1', url)
    const content = /<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)>/i.exec(html)?.[1]
    if (content && content.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).length < 100) flag('thin', url)
  }
  for (let i = 0; i < selected.length; i += 2) {
    const results = await Promise.allSettled(selected.slice(i, i + 2).map(inspect))
    for (const result of results) if (result.status === 'rejected') throw result.reason
  }
  if (!fetched) throw new SyncError('Robots.txt chặn toàn bộ URL được chọn')
  const highPages = new Set()
  let highErrors = 0
  let warnings = 0
  const selectedSet = new Set(selected)
  const previous = new Map((await db.read('audit_issues', { order: 'id' })).map(row => [row.id, row]))
  for (const [key, [issue, type, severity]] of Object.entries(issues)) {
    const id = 'audit:' + key
    const fresh = [...affected.get(key)]
    if (severity === 'high') {
      fresh.forEach(url => highPages.add(url))
      highErrors += fresh.length
    } else warnings += fresh.length
    const old = previous.get(id)
    if (!fresh.length && !old) continue
    const urlsWithIssue = [...fresh, ...(old?.urls ?? []).filter(url => inventory.has(url) && !selectedSet.has(url))]
    const patch = { issue, type, severity, pages: urlsWithIssue.length, urls: urlsWithIssue, updated_at: new Date().toISOString() }
    if (old) await db.query('audit_issues', { id: 'eq.' + id }, 'PATCH', patch)
    else await db.upsert('audit_issues', [{ id, ...patch, status: 'open' }], 'id', true)
  }
  const vn = dateIn('Asia/Ho_Chi_Minh')
  const inspection = settings.gsc_inspection_state ?? {}
  const known = urls.map(url => inspection[url]).filter(entry => entry?.day >= shift(vn, -30))
  const snapshot = { health: Math.round(100 * (fetched - highPages.size) / fetched), pages_crawled: fetched, high_errors: highErrors, warnings }
  if (timingCount) snapshot.ttfb_ms = Math.round(timing / timingCount)
  if (known.length === urls.length) snapshot.indexed = known.filter(entry => entry.indexed).length
  await db.upsert('metrics_daily', Object.entries(snapshot).map(([name, value]) => metric('audit', name, vn, value, 'state')), 'source,metric,date')
  await db.upsert('settings', [{ key: 'audit_inventory', value: urls }, { key: 'audit_cursor', value: selected.at(-1) }], 'key')
  return `Đã crawl ${fetched} trang`
}
