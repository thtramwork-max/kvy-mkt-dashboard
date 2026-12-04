// Nạp dữ liệu mẫu vào Supabase: npm run seed
// Cần env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (đặt trong .env hoặc export trước khi chạy)
import { readFileSync, existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { makeSeed } from '../src/seed.ts'

if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split('\n')) { const m = l.match(/^(\w+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2] }
const url = process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('Thiếu VITE_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY'); process.exit(1) }
const sb = createClient(url, key, { auth: { persistSession: false } })

const db = makeSeed()
const PK: Record<string, string> = { metrics_daily: 'source,metric,date', gsc_queries: 'query', gsc_pages: 'page', ga4_channels: 'channel', ga4_sources: 'source', tracked_keywords: 'query', prompt_templates: 'type', settings: 'key' }
for (const [t, rows] of Object.entries(db)) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from('kvy_' + t).upsert(rows.slice(i, i + 500), { onConflict: PK[t] || 'id' })
    if (error) { console.error(t, error.message); process.exit(1) }
  }
  console.log(`✓ ${t}: ${rows.length}`)
}
