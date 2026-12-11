import { describe, expect, test } from 'vitest'
import { migrations } from '../../../src/platform/db/migrations'

const names = migrations.map((migration) => migration.name)

describe('migrations', () => {
  test('are numbered in order with unique names', () => {
    const numbers = names.map((name) => Number(/^v(\d{3})_/.exec(name)?.[1]))

    expect(numbers).toEqual(numbers.map((_, index) => index + 1))
    expect(new Set(names).size).toBe(names.length)
  })

  test('only add, and every step is safe to run twice', () => {
    for (const { statement } of migrations) {
      expect(statement).toMatch(
        /^(CREATE TABLE IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN IF NOT EXISTS|CREATE (UNIQUE )?INDEX IF NOT EXISTS)/,
      )
      expect(statement).not.toMatch(/\b(DROP|RENAME|MODIFY|CHANGE)\b/i)
    }
  })

  test('create the seven tables', () => {
    const tables = migrations.flatMap(
      ({ statement }) => /^CREATE TABLE IF NOT EXISTS (\w+)/.exec(statement)?.[1] ?? [],
    )

    expect(tables).toEqual([
      'handover',
      'item',
      'suggestion',
      'action_log',
      'step_state',
      'sample_record',
      'key_value',
    ])
  })

  test('keep one open handover per leaver with a unique index on its own column', () => {
    expect(names.slice(-2)).toEqual([
      'v008_add_handover_open_leaver',
      'v009_index_handover_open_leaver',
    ])
    expect(migrations.at(-1)?.statement).toBe(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_handover_open_leaver ON handover (open_leaver_account_id)',
    )
  })

  test('ids are random within what JavaScript holds exactly, never auto increment', () => {
    for (const { statement } of migrations) {
      expect(statement).not.toMatch(/AUTO_INCREMENT/)
      if (/\bid BIGINT PRIMARY KEY/.test(statement))
        expect(statement).toMatch(/AUTO_RANDOM\(5, 54\)/)
    }
  })
})
