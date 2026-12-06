import { clients, database, SyncError, usage } from './core.ts'
import { sheets } from './sheets.ts'
import { gsc } from './gsc.ts'
import { ga4 } from './ga4.ts'
import { audit } from './audit.ts'
import { trello } from './trello.ts'

const jobs = {
  sheets: ['Google Sheets', sheets], gsc: ['GSC', gsc], ga4: ['GA4', ga4],
  audit: ['Website Audit', audit], trello: ['Trello', trello],
}

async function main() {
  const [arg, extra] = process.argv.slice(2)
  const names = arg?.startsWith('--only=') ? [...new Set(arg.slice(7).split(','))] : Object.keys(jobs)
  if (extra || (arg && !arg.startsWith('--only=')) || names.some(name => !Object.hasOwn(jobs, name))) {
    throw new SyncError('Tham số nguồn không hợp lệ')
  }
  const db = database()
  const settings = Object.fromEntries((await db.read('settings', { order: 'key' })).map(row => [row.key, row.value]))
  const api = clients(usage(db, settings.limits))
  let failures = 0
  for (const name of names) {
    const [source, run] = jobs[name]
    let ok = true
    let message
    try {
      message = await run({ db, settings, api })
    } catch (error) {
      ok = false
      failures++
      message = error instanceof SyncError ? error.message : 'Lỗi đồng bộ'
    }
    try {
      await db.insert('sync_log', { source, ok, message })
      if (name === 'sheets' && ok) {
        await db.insert('sync_log', { source: 'Nhập số liệu (Chrome)', ok, message: 'Đã đọc dữ liệu nhập tay từ Sheets' })
      }
    } catch {
      failures++
      console.error(source + ': không ghi được trạng thái')
    }
    console.log(source + (ok ? ': OK' : ': lỗi'))
    if (!ok && process.env.SLACK_WEBHOOK_URL) {
      try {
        const webhook = new URL(process.env.SLACK_WEBHOOK_URL)
        if (webhook.origin !== 'https://hooks.slack.com') throw new Error()
        const response = await fetch(webhook, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: `KVY Ops: đồng bộ ${source} gặp lỗi` }), signal: AbortSignal.timeout(10000) })
        if (!response.ok) console.error('Slack: lỗi gửi thông báo')
        await response.body?.cancel()
      } catch { console.error('Slack: lỗi gửi thông báo') }
    }
  }
  await db.insert('work_log', { source: 'Hệ thống', description: `Đồng bộ ${names.length} nguồn`, status: failures ? 'Lỗi' : 'OK' })
  if (failures) process.exitCode = 1
}

main().catch(error => {
  console.error(error instanceof SyncError ? error.message : 'Đồng bộ không khởi động hoặc không ghi được nhật ký')
  process.exitCode = 1
})
