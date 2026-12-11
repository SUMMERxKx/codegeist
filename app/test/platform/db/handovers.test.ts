import { describe, expect, test } from 'vitest'
import { handoversIn } from '../../../src/platform/db/handovers'
import { scriptedSql } from './scripted-sql'

const leaver = {
  leaverAccountId: '712020:leaver',
  leaverName: null,
  startedBy: '712020:admin',
  source: 'admin_page' as const,
}

const row = {
  id: 7_205_759_403_792_794_000n,
  number: '3',
  leaver_account_id: '712020:leaver',
  leaver_name: null,
  prepared_by: '712020:admin',
  status: 'scanning',
}

describe('handovers in handover', () => {
  test('rows are read with ids as text, numbers as numbers and a missing name as none', async () => {
    const sql = scriptedSql()
    sql.answer([row])

    await expect(handoversIn(sql).get('1')).resolves.toEqual({
      id: '7205759403792794000',
      number: 3,
      leaverAccountId: '712020:leaver',
      leaverName: null,
      preparedBy: '712020:admin',
      status: 'scanning',
    })
  })

  test('a new handover takes the number after the highest, starting at one', async () => {
    const sql = scriptedSql()
    sql.answer([], [], [row])

    await handoversIn(sql).start(leaver)

    expect(sql.changes[0]?.[0]).toBe(1)
  })

  test('a start that keeps losing the race for a number gives up rather than looping', async () => {
    const sql = scriptedSql()
    sql.changed(0, 0, 0, 0, 0)

    await expect(handoversIn(sql).start(leaver)).rejects.toMatchObject({ code: 'UNKNOWN' })
    expect(sql.changes).toHaveLength(5)
  })

  test('a row taken but then not found as open is tried again', async () => {
    const sql = scriptedSql()
    sql.answer([], [{ highest: 4 }], [], [], [{ highest: 5 }], [row])

    await expect(handoversIn(sql).start(leaver)).resolves.toMatchObject({ created: true })
    expect(sql.changes.map(([number]) => number)).toEqual([5, 6])
  })

  test('recent handovers carry their item count as a number', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, items: '12' }])

    await expect(handoversIn(sql).listRecent()).resolves.toMatchObject([{ items: 12 }])
  })

  test('marking scanned moves only a scanning handover on', async () => {
    const sql = scriptedSql()

    await handoversIn(sql).markScanned('9')

    expect(sql.changes).toEqual([['9']])
  })

  test('marking scanning again moves only a prepared handover back', async () => {
    const sql = scriptedSql()

    await handoversIn(sql).markScanning('9')

    expect(sql.changes).toEqual([['9']])
  })

  test('someone is leaving while a handover for them is open', async () => {
    const sql = scriptedSql()
    sql.answer([row], [])
    const handovers = handoversIn(sql)

    await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
    await expect(handovers.isLeaving('712020:staying')).resolves.toBe(false)
    expect(sql.selects).toEqual([['712020:leaver'], ['712020:staying']])
  })
})
