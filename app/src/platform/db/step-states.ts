import type { StepKey, StepStatesPort } from './step-states-port'
import type { SqlPort } from './sql-port'
import { sqlText } from './sql-text'
import { sqlTime } from './sql-time'

const keyOf = ({ handoverId, phase, step }: StepKey) => [handoverId, phase, step]

const byKey = 'handover_id = ? AND phase = ? AND step = ?'

export const stepStatesIn = (sql: SqlPort): StepStatesPort => ({
  takeLease: async (key, { owner, now, until }) => {
    await sql.change(
      `INSERT INTO step_state (handover_id, phase, step, lease_owner, lease_until)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         lease_owner = IF(lease_until IS NULL OR lease_until < ?, VALUES(lease_owner), lease_owner),
         lease_until = IF(lease_owner = VALUES(lease_owner), VALUES(lease_until), lease_until)`,
      [...keyOf(key), owner, sqlTime(until), sqlTime(now)],
    )
    const [row] = await sql.select(
      `SELECT lease_owner FROM step_state WHERE ${byKey} LIMIT 1`,
      keyOf(key),
    )
    return row?.['lease_owner'] === owner
  },
  read: async (key) => {
    const [row] = await sql.select(
      `SELECT cursor_json, done, processed FROM step_state WHERE ${byKey} LIMIT 1`,
      keyOf(key),
    )
    if (row === undefined || row['cursor_json'] === null) return undefined
    return {
      cursor: JSON.parse(sqlText(row['cursor_json'])) as unknown,
      done: Number(row['done']) === 1,
      processed: Number(row['processed']),
    }
  },
  save: async (key, owner, saved) =>
    (await sql.change(
      `UPDATE step_state SET cursor_json = ?, done = ?, processed = ?, updated_at = CURRENT_TIMESTAMP(3)
       WHERE ${byKey} AND lease_owner = ? LIMIT 1`,
      [JSON.stringify(saved.cursor), saved.done, saved.processed, ...keyOf(key), owner],
    )) > 0,
  release: async (key, owner) => {
    await sql.change(
      `UPDATE step_state SET lease_owner = NULL, lease_until = NULL
       WHERE ${byKey} AND lease_owner = ? LIMIT 1`,
      [...keyOf(key), owner],
    )
  },
})
