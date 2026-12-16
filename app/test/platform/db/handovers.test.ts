import { describe, expect, test } from 'vitest'
import { handoversIn } from '../../../src/platform/db/handovers'
import { scriptedSql } from './scripted-sql'

const leaver = {
  leaverAccountId: '712020:leaver',
  leaverName: null,
  startedBy: '712020:admin',
  source: 'admin_page' as const,
  requestKey: null,
}

const row = {
  id: 7_205_759_403_792_794_000n,
  number: '3',
  leaver_account_id: '712020:leaver',
  leaver_name: null,
  prepared_by: '712020:admin',
  status: 'scanning',
  default_successor: null,
  request_key: null,
}

describe('handovers in handover', () => {
  test('open handovers are listed up to fifty, for one preparer or all, saying whether there are more', async () => {
    const sql = scriptedSql()
    sql.answer(Array.from({ length: 51 }, () => ({ ...row, items: '2' })))
    const answer = await handoversIn(sql).listOpen('712020:preparer')
    expect(answer.handovers).toHaveLength(50)
    expect(answer.handovers[0]?.items).toBe(2)
    expect(answer.more).toBe(true)
    expect(sql.selects).toEqual([['712020:preparer', '712020:preparer']])
  })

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
      defaultSuccessor: null,
      requestKey: null,
    })
  })

  test('a saved page reads back with an unknown link as none, and a handover without one has none', async () => {
    const sql = scriptedSql()
    sql.answer([{ page_id: 300001n, page_url: null, page_space_id: 98305n }], [])
    const handovers = handoversIn(sql)

    await expect(handovers.pageOf('9')).resolves.toEqual({
      pageId: '300001',
      url: null,
      spaceId: '98305',
    })
    await expect(handovers.pageOf('9')).resolves.toBeUndefined()
  })

  test('saving a page names the handover after the page it points to', async () => {
    const sql = scriptedSql()

    await handoversIn(sql).savePage('9', {
      pageId: '300001',
      url: 'https://x/wiki/p',
      spaceId: '1',
    })

    expect(sql.changes).toEqual([['300001', 'https://x/wiki/p', '1', '9']])
  })

  test('a new handover takes the number after the highest, starting at one', async () => {
    const sql = scriptedSql()
    sql.answer([], [], [row])

    await handoversIn(sql).start(leaver)

    expect(sql.changes[1]?.[0]).toBe(1)
  })

  test('before a leaver’s next handover, a closed one still holding them lets go', async () => {
    const sql = scriptedSql()
    sql.answer([], [], [row])

    await handoversIn(sql).start(leaver)

    expect(sql.changes[0]).toEqual(['712020:leaver'])
  })

  test('a start that keeps losing the race for a number gives up rather than looping', async () => {
    const sql = scriptedSql()
    sql.changed(0, 0, 0, 0, 0, 0, 0, 0, 0, 0)

    await expect(handoversIn(sql).start(leaver)).rejects.toMatchObject({ code: 'UNKNOWN' })
    expect(sql.changes).toHaveLength(10)
  })

  test('a row taken but then not found as open is tried again', async () => {
    const sql = scriptedSql()
    sql.answer([], [{ highest: 4 }], [], [], [{ highest: 5 }], [row])

    await expect(handoversIn(sql).start(leaver)).resolves.toMatchObject({ created: true })
    expect(sql.changes.map(([number]) => number)).toEqual(['712020:leaver', 5, '712020:leaver', 6])
  })

  test('recent handovers carry their item count as a number', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, items: '12' }])

    await expect(handoversIn(sql).listRecent(null)).resolves.toMatchObject([{ items: 12 }])
  })

  test('a new preparer is set only from the status named', async () => {
    const sql = scriptedSql()
    sql.changed(1, 0)
    const handovers = handoversIn(sql)

    await expect(handovers.setPreparer('9', 'waiting', '712020:sam')).resolves.toBe(true)
    await expect(handovers.setPreparer('9', 'waiting', '712020:sam')).resolves.toBe(false)
    expect(sql.changes[0]).toEqual(['712020:sam', '9', 'waiting'])
  })

  test('a preparer’s list asks only for the handovers they prepare', async () => {
    const sql = scriptedSql()
    sql.answer([], [])
    const handovers = handoversIn(sql)

    await handovers.listRecent('712020:ines')
    await handovers.listRecent(null)

    expect(sql.selects).toEqual([
      ['712020:ines', '712020:ines'],
      [null, null],
    ])
  })

  test('a move names where the handover goes, and happens only from the status named', async () => {
    const sql = scriptedSql()
    sql.changed(1, 0)
    const handovers = handoversIn(sql)

    await expect(handovers.move('9', 'preparing', 'waiting')).resolves.toBe(true)
    await expect(handovers.move('9', 'preparing', 'waiting')).resolves.toBe(false)
    expect(sql.changes).toEqual([
      ['waiting', '9', 'preparing'],
      ['waiting', '9', 'preparing'],
    ])
  })

  test('closing names the closed status, empties the open column, and happens only from the status named', async () => {
    const sql = scriptedSql()
    sql.changed(1, 0)
    const handovers = handoversIn(sql)

    await expect(handovers.close('9', 'applying', 'done')).resolves.toBe(true)
    await expect(handovers.close('9', 'preparing', 'cancelled')).resolves.toBe(false)
    expect(sql.changes).toEqual([
      ['done', '9', 'applying'],
      ['cancelled', '9', 'preparing'],
    ])
  })

  test('the default successor is kept on the handover', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, default_successor: '712020:sam' }])
    const handovers = handoversIn(sql)

    await handovers.setDefaultSuccessor('9', '712020:sam')

    expect(sql.changes).toEqual([['712020:sam', '9']])
    await expect(handovers.get('9')).resolves.toMatchObject({ defaultSuccessor: '712020:sam' })
  })

  test('someone is leaving while a handover for them is open', async () => {
    const sql = scriptedSql()
    sql.answer([row], [])
    const handovers = handoversIn(sql)

    await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
    await expect(handovers.isLeaving('712020:staying')).resolves.toBe(false)
    expect(sql.selects).toEqual([['712020:leaver'], ['712020:staying']])
  })

  test('the newest handover for a request is asked for by its key, and its key read as text', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, request_key: 'ITH-5' }], [])
    const handovers = handoversIn(sql)

    await expect(handovers.latestForRequest('ITH-5')).resolves.toMatchObject({
      requestKey: 'ITH-5',
    })
    await expect(handovers.latestForRequest('ITH-6')).resolves.toBeUndefined()
    expect(sql.selects).toEqual([['ITH-5'], ['ITH-6']])
  })

  test('a leaver’s latest handover is asked for by their account id', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, leaver_account_id: '712020:priya' }], [])
    const handovers = handoversIn(sql)

    await expect(handovers.latestForLeaver('712020:priya')).resolves.toMatchObject({
      leaverAccountId: '712020:priya',
    })
    await expect(handovers.latestForLeaver('712020:nobody')).resolves.toBeUndefined()
    expect(sql.selects).toEqual([['712020:priya'], ['712020:nobody']])
  })

  test('a handover is asked for by its number', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, number: 7 }], [])
    const handovers = handoversIn(sql)

    await expect(handovers.byNumber(7)).resolves.toMatchObject({ number: 7 })
    await expect(handovers.byNumber(8)).resolves.toBeUndefined()
    expect(sql.selects).toEqual([[7], [8]])
  })

  test('linking a request names the request and the handover, and says whether it took', async () => {
    const sql = scriptedSql()
    sql.changed(1, 0)
    const handovers = handoversIn(sql)

    await expect(handovers.linkRequest('9', 'ITH-5')).resolves.toBe(true)
    await expect(handovers.linkRequest('9', 'ITH-6')).resolves.toBe(false)
    expect(sql.changes).toEqual([
      ['ITH-5', '9'],
      ['ITH-6', '9'],
    ])
  })

  test('a handover started from a request is stored with its key and where it started', async () => {
    const sql = scriptedSql()
    sql.answer([], [], [row])

    await handoversIn(sql).start({ ...leaver, source: 'request_panel', requestKey: 'ITH-5' })

    expect(sql.changes[1]).toEqual([
      1,
      '712020:leaver',
      null,
      '712020:admin',
      '712020:admin',
      'request_panel',
      'ITH-5',
      '712020:leaver',
    ])
  })
})
