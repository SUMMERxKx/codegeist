import { describe, expect, test } from 'vitest'
import { actionLogIn } from '../../../src/platform/db/action-log'
import { scriptedSql } from './scripted-sql'

const entry = {
  handoverId: '9',
  itemId: '12',
  actor: '712020:admin',
  action: 'move' as const,
  result: 'applied' as const,
  from: '712020:leaver',
  to: '712020:sam',
  detail: null,
}

describe('action log in action_log', () => {
  test('an entry is written with every field, through the screen', async () => {
    const sql = scriptedSql()

    await actionLogIn(sql).add(entry)

    expect(sql.changes).toEqual([
      ['9', '12', '712020:admin', 'move', 'applied', '712020:leaver', '712020:sam', null],
    ])
  })

  test('entries read back with ids as text and empty fields as none', async () => {
    const sql = scriptedSql()
    sql.answer([
      {
        handover_id: 9n,
        item_id: null,
        actor_account_id: '712020:admin',
        action: 'submit',
        result: 'ok',
        from_account_id: null,
        to_account_id: null,
        detail: null,
      },
    ])

    await expect(actionLogIn(sql).list('9')).resolves.toEqual([
      { ...entry, itemId: null, action: 'submit', result: 'ok', from: null, to: null },
    ])
  })

  test('the count is a number, and zero when nothing is logged', async () => {
    const sql = scriptedSql()
    sql.answer([{ logged: '3' }], [])
    const log = actionLogIn(sql)

    await expect(log.count('9')).resolves.toBe(3)
    await expect(log.count('9')).resolves.toBe(0)
  })

  test('the tally reads counts as numbers, and the latest entry as an entry', async () => {
    const sql = scriptedSql()
    sql.answer(
      [{ action: 'move', result: 'applied', logged: '4' }],
      [
        {
          handover_id: 9n,
          item_id: null,
          actor_account_id: '712020:approver',
          action: 'approve',
          result: 'ok',
          from_account_id: null,
          to_account_id: null,
          detail: null,
        },
      ],
      [],
    )
    const log = actionLogIn(sql)

    await expect(log.tally('9')).resolves.toEqual([{ action: 'move', result: 'applied', count: 4 }])
    await expect(log.latest('9', 'approve')).resolves.toMatchObject({
      actor: '712020:approver',
      action: 'approve',
    })
    await expect(log.latest('9', 'approve')).resolves.toBeUndefined()
    expect(sql.selects).toEqual([['9'], ['9', 'approve'], ['9', 'approve']])
  })
})
