import type { SettingsPort } from './settings-port'
import type { SqlPort } from './sql-port'
import { sqlText } from './sql-text'

export const settingsIn = (sql: SqlPort): SettingsPort => ({
  read: async (key) => {
    const [row] = await sql.select('SELECT value_json FROM key_value WHERE entry_key = ? LIMIT 1', [
      key,
    ])
    return row === undefined ? undefined : (JSON.parse(sqlText(row['value_json'])) as unknown)
  },
  write: async (key, value) => {
    await sql.change(
      `INSERT INTO key_value (entry_key, value_json) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = CURRENT_TIMESTAMP(3)`,
      [key, JSON.stringify(value)],
    )
  },
})
