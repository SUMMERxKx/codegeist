import { describe, expect, test } from 'vitest'
import { stepStatesIn } from '../../../src/platform/db/step-states'
import { scriptedSql } from './scripted-sql'

const key = { handoverId: '0', phase: 'sample', step: 'sample' }
const now = Date.parse('2026-12-11T09:00:00Z')

describe('step states in step_state', () => {
  test('taking a lease writes the owner and times, then checks who holds it', async () => {
    const sql = scriptedSql()
    sql.answer([{ lease_owner: 'a' }], [{ lease_owner: 'a' }])
    const steps = stepStatesIn(sql)

    await expect(steps.takeLease(key, { owner: 'a', now, until: now + 60_000 })).resolves.toBe(true)
    await expect(steps.takeLease(key, { owner: 'b', now, until: now + 60_000 })).resolves.toBe(
      false,
    )

    expect(sql.changes[0]).toEqual([
      '0',
      'sample',
      'sample',
      'a',
      '2026-12-11 09:01:00.000',
      '2026-12-11 09:00:00.000',
    ])
    expect(sql.selects[0]).toEqual(['0', 'sample', 'sample'])
  })

  test('a saved place is read with done as a flag and the cursor parsed', async () => {
    const sql = scriptedSql()
    sql.answer([{ cursor_json: '{"job":"make"}', done: 1, processed: '4' }])

    await expect(stepStatesIn(sql).read(key)).resolves.toEqual({
      cursor: { job: 'make' },
      done: true,
      processed: 4,
    })
  })

  test('a row without a cursor, or no row, has no saved place', async () => {
    const sql = scriptedSql()
    sql.answer([{ cursor_json: null, done: 0, processed: 0 }], [])
    const steps = stepStatesIn(sql)

    await expect(steps.read(key)).resolves.toBeUndefined()
    await expect(steps.read(key)).resolves.toBeUndefined()
  })

  test('save and release are bound to the holder', async () => {
    const sql = scriptedSql()
    const steps = stepStatesIn(sql)

    await steps.save(key, 'a', { cursor: { n: 1 }, done: false, processed: 2 })
    await steps.release(key, 'a')

    expect(sql.changes).toEqual([
      ['{"n":1}', false, 2, '0', 'sample', 'sample', 'a'],
      ['0', 'sample', 'sample', 'a'],
    ])
  })
})
