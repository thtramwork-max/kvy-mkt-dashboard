import { clients, database, request, SyncError, usage } from './core.ts'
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
  const trelloConfigured = ['TRELLO_KEY', 'TRELLO_TOKEN', 'TRELLO_BOARD_ID'].every(key => process.env[key]?.trim())
  const defaultNames = Object.keys(jobs).filter(name => name !== 'trello' || trelloConfigured)
  if (!arg && !trelloConfigured) console.log('Trello: bỏ qua vì chưa cấu hình')
  const names = arg?.startsWith('--only=') ? [...new Set(arg.slice(7).split(','))] : defaultNames
  if (extra || (arg && !arg.startsWith('--only=')) || names.some(name => !Object.hasOwn(jobs, name))) {
    throw new SyncError('Tham số nguồn không hợp lệ')
  }
  const db = database()
  const readSettings = async () => Object.fromEntries((await db.read('settings', { order: 'key' })).map(row => [row.key, row.value]))
  const settings = await readSettings()
  const api = clients(usage(db, settings.limits))
  let failures = 0
  for (const name of names) {
    const [source, run] = jobs[name]
    let ok = true
    let message
    try {
      message = await run({ db, settings: await readSettings(), api })
    } catch (error) {
      ok = false
      failures++
      message = error instanceof SyncError ? error.message : 'Lỗi đồng bộ'
    }
    try {
      await db.insert('sync_log', { source, ok, message })
    } catch {
      failures++
      console.error(source + ': không ghi được trạng thái')
    }
    console.log(source + (ok ? ': OK' : ': lỗi'))
    if (!ok && process.env.SLACK_WEBHOOK_URL) {
      try {
        const webhook = new URL(process.env.SLACK_WEBHOOK_URL)
        if (webhook.origin !== 'https://hooks.slack.com') throw new Error()
        const response = await request(webhook, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: `KVY Ops: đồng bộ ${source} gặp lỗi` }) }, api.meter('slack', true))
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
