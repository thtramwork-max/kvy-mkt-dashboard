import { requireEnv, SyncError } from './core.ts'

const normalize = value => String(value).toLowerCase().trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd')
const statuses = new Map([
  ['can lam', 'todo'], ['to do', 'todo'], ['todo', 'todo'], ['backlog', 'todo'],
  ['claude dang chay', 'running'], ['dang lam', 'running'], ['doing', 'running'], ['in progress', 'running'],
  ['cho duyet', 'review'], ['review', 'review'], ['in review', 'review'],
  ['hoan thanh', 'done'], ['done', 'done'], ['completed', 'done'],
])

export async function trello({ db, api, settings }) {
  const board = requireEnv('TRELLO_BOARD_ID')
  const params = new URLSearchParams({ lists: 'open', cards: 'open', fields: 'id', list_fields: 'name',
    card_fields: 'name,idList,labels,dateLastActivity,id,shortUrl,dateCompleted' })
  const auth = `OAuth oauth_consumer_key="${requireEnv('TRELLO_KEY')}", oauth_token="${requireEnv('TRELLO_TOKEN')}"`
  const result = await api.external('trello', 'https://api.trello.com/1/boards/' + encodeURIComponent(board) + '?' + params, { headers: { authorization: auth } })
  if (!Array.isArray(result.lists) || !Array.isArray(result.cards)) throw new SyncError('Trello chưa trả về danh sách và thẻ')
  const mappings = settings.trello_mappings ?? {}
  const lists = new Map(result.lists.map(list => [list.id, {
    status: mappings.lists?.[list.id] ?? mappings.lists?.[list.name] ?? statuses.get(normalize(list.name)), name: list.name,
  }]))
  const rows = []
  for (const card of result.cards) {
    const list = lists.get(card.idList)
    if (list?.status === 'ignore') continue
    if (!['todo', 'running', 'review', 'done'].includes(list?.status)) throw new SyncError('Trello có cột chưa được ánh xạ')
    if (!/^[a-f\d]{24}$/i.test(card.id)) throw new SyncError('Trello trả về ID thẻ không hợp lệ')
    const labels = (card.labels ?? []).filter(label => label.name)
    const type = labels.map(label => mappings.labels?.[label.id] ?? mappings.labels?.[label.name]).find(Boolean)
      ?? labels[0]?.name ?? 'Trello'
    rows.push({ id: 'trello:' + card.id, title: card.name, type, status: list.status, trello_card: card.name,
      created_at: new Date(Number.parseInt(card.id.slice(0, 8), 16) * 1000).toISOString(),
      done_at: list.status === 'done' ? (card.dateCompleted ?? card.dateLastActivity ?? null) : null })
  }
  await db.replace('tasks', 'id', rows, { id: 'like.trello:*' })
  return `Đã đồng bộ ${rows.length} thẻ Trello`
}
