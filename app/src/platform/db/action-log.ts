import type { ActionLogPort, LogEntry, LogTally } from './action-log-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'

export const logLimit = 500
const tallyLimit = 200

const columns = `handover_id, item_id, actor_account_id, action, result, from_account_id,
  to_account_id, detail`

const textOrNull = (value: unknown) => (value === null ? null : sqlText(value))

const toEntry = (row: SqlRow): LogEntry => ({
  handoverId: sqlText(row['handover_id']),
  itemId: textOrNull(row['item_id']),
  actor: sqlText(row['actor_account_id']),
  action: row['action'] as LogEntry['action'],
  result: row['result'] as LogEntry['result'],
  from: textOrNull(row['from_account_id']),
  to: textOrNull(row['to_account_id']),
  detail: textOrNull(row['detail']) as LogEntry['detail'],
})

export const actionLogIn = (sql: SqlPort): ActionLogPort => ({
  add: async (entry) => {
    await sql.change(
      `INSERT INTO action_log
         (handover_id, item_id, actor_account_id, action, result, via, from_account_id,
          to_account_id, detail)
       VALUES (CAST(? AS SIGNED), CAST(? AS SIGNED), ?, ?, ?, 'screen', ?, ?, ?)`,
      [
        entry.handoverId,
        entry.itemId,
        entry.actor,
        entry.action,
        entry.result,
        entry.from,
        entry.to,
        entry.detail,
      ],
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
})
