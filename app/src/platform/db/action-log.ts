import type { ActionLogPort, LogEntry, LogSource, LogTally, NewLogEntry } from './action-log-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'

export const logLimit = 500
export const throughAiLimit = 20
const tallyLimit = 200

const columns = `handover_id, item_id, actor_account_id, action, result, via, from_account_id,
  to_account_id, detail`

const textOrNull = (value: unknown) => (value === null ? null : sqlText(value))

const toEntry = (row: SqlRow): LogEntry => ({
  handoverId: sqlText(row['handover_id']),
  itemId: textOrNull(row['item_id']),
  actor: sqlText(row['actor_account_id']),
  action: row['action'] as LogEntry['action'],
  result: row['result'] as LogEntry['result'],
  via: row['via'] as LogEntry['via'],
  from: textOrNull(row['from_account_id']),
  to: textOrNull(row['to_account_id']),
  detail: textOrNull(row['detail']),
})

const detailOf = (entry: NewLogEntry, source: LogSource) =>
  entry.detail ?? (source.via === 'ai' ? source.reason : null)

const written = `handover_id, item_id, actor_account_id, action, result, via,
  from_account_id, to_account_id, detail`

const values = 'CAST(? AS SIGNED), CAST(? AS SIGNED), ?, ?, ?, ?, ?, ?, ?'

const valuesOf = (entry: NewLogEntry, source: LogSource) => [
  entry.handoverId,
  entry.itemId,
  entry.actor,
  entry.action,
  entry.result,
  source.via,
  entry.from,
  entry.to,
  detailOf(entry, source),
]

const addIn =
  (sql: SqlPort, source: LogSource) =>
  async (entries: NewLogEntry[]): Promise<void> => {
    if (entries.length === 0) return
    await sql.change(
      `INSERT INTO action_log (${written}) VALUES ${entries.map(() => `(${values})`).join(', ')}`,
      entries.flatMap((entry) => valuesOf(entry, source)),
    )
  }

export const actionLogIn = (sql: SqlPort, source: LogSource): ActionLogPort => ({
  add: (entry) => addIn(sql, source)([entry]),
  addMany: addIn(sql, source),
  addOnce: async (key, entry) => {
    await sql.change(
      `INSERT INTO action_log (${written}, event_key)
       SELECT ${values}, ? FROM DUAL
       WHERE NOT EXISTS (
         SELECT 1 FROM action_log WHERE handover_id = CAST(? AS SIGNED) AND event_key = ?
       )`,
      [...valuesOf(entry, source), key, entry.handoverId, key],
    )
  },
  list: async (handoverId) =>
    (
      await sql.select(
        `SELECT ${columns}
         FROM action_log WHERE handover_id = CAST(? AS SIGNED)
         ORDER BY created_at, id LIMIT ${logLimit}`,
        [handoverId],
      )
    ).map(toEntry),
  count: async (handoverId) => {
    const [row] = await sql.select(
      'SELECT COUNT(*) AS logged FROM action_log WHERE handover_id = CAST(? AS SIGNED)',
      [handoverId],
    )
    return Number(row?.['logged'] ?? 0)
  },
  tally: async (handoverId) =>
    (
      await sql.select(
        `SELECT action, result, COUNT(*) AS logged FROM action_log
         WHERE handover_id = CAST(? AS SIGNED)
         GROUP BY action, result ORDER BY action, result LIMIT ${tallyLimit}`,
        [handoverId],
      )
    ).map((row): LogTally => ({
      action: row['action'] as LogTally['action'],
      result: row['result'] as LogTally['result'],
      count: Number(row['logged']),
    })),
  latest: async (handoverId, action) => {
    const [row] = await sql.select(
      `SELECT ${columns} FROM action_log
       WHERE handover_id = CAST(? AS SIGNED) AND action = ?
       ORDER BY created_at DESC, id DESC LIMIT 1`,
      [handoverId, action],
    )
    return row && toEntry(row)
  },
  throughAi: async (handoverId) =>
    (
      await sql.select(
        `SELECT ${columns} FROM action_log
         WHERE handover_id = CAST(? AS SIGNED) AND via = 'ai'
         ORDER BY created_at DESC, id DESC LIMIT ${throughAiLimit}`,
        [handoverId],
      )
    ).map(toEntry),
  countThroughAi: async (handoverId) => {
    const [row] = await sql.select(
      `SELECT COUNT(*) AS logged FROM action_log
       WHERE handover_id = CAST(? AS SIGNED) AND via = 'ai'`,
      [handoverId],
    )
    return Number(row?.['logged'] ?? 0)
  },
})
