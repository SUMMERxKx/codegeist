import { describe, expect, test } from 'vitest'
import { settingsIn } from '../../../src/platform/db/settings'
import { scriptedSql } from './scripted-sql'

describe('settings in key_value', () => {
  test('a setting is stored as JSON under its key', async () => {
    const sql = scriptedSql()

    await settingsIn(sql).write('setting:page-space', { id: '1' })

    expect(sql.changes).toEqual([['setting:page-space', '{"id":"1"}']])
  })

  test('a stored setting is read back from its JSON', async () => {
    const sql = scriptedSql()
    sql.answer([{ value_json: '{"id":"1"}' }])

    await expect(settingsIn(sql).read('setting:page-space')).resolves.toEqual({ id: '1' })
    expect(sql.selects).toEqual([['setting:page-space']])
  })

  test('whether AI may change handovers is stored under its own key', async () => {
    const sql = scriptedSql()

    await settingsIn(sql).write('setting:ai-writes', true)

    expect(sql.changes).toEqual([['setting:ai-writes', 'true']])
  })

  test('a key with no row reads as missing', async () => {
    await expect(settingsIn(scriptedSql()).read('setting:page-space')).resolves.toBeUndefined()
  })
})
