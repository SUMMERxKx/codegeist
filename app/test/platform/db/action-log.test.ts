import { describe, expect, test } from 'vitest'
import { actionLogIn } from '../../../src/platform/db/action-log'
import { scriptedSql } from './scripted-sql'

const fromScreen = { via: 'screen' } as const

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

    await actionLogIn(sql, fromScreen).add(entry)

    expect(sql.changes).toEqual([
      ['9', '12', '712020:admin', 'move', 'applied', 'screen', '712020:leaver', '712020:sam', null],
    ])
  })

  test('an entry made through AI is written as AI, with the reason as its detail', async () => {
    const sql = scriptedSql()

    await actionLogIn(sql, { via: 'ai', reason: 'Sam runs PAY now' }).add(entry)

    expect(sql.changes).toEqual([
      [
        '9',
        '12',
        '712020:admin',
        'move',
        'applied',
        'ai',
        '712020:leaver',
        '712020:sam',
        'Sam runs PAY now',
      ],
    ])
  })

  test('changes through AI are read newest first up to a literal limit, and counted', async () => {
    const sql = scriptedSql()
    sql.answer(
      [
        {
          handover_id: 9n,
          item_id: 12n,
          actor_account_id: '712020:sam',
          action: 'choose',
          result: 'ok',
          via: 'ai',
          from_account_id: null,
          to_account_id: '712020:ana',
          detail: 'Ana leads PAY',
        },
      ],
      [{ logged: 4n }],
      [],
    )
    const log = actionLogIn(sql, fromScreen)

    await expect(log.throughAi('9')).resolves.toEqual([
      {
        ...entry,
        itemId: '12',
        actor: '712020:sam',
        action: 'choose',
        result: 'ok',
        via: 'ai',
        from: null,
        to: '712020:ana',
        detail: 'Ana leads PAY',
      },
    ])
    await expect(log.countThroughAi('9')).resolves.toBe(4)
    await expect(log.countThroughAi('9')).resolves.toBe(0)
    expect(sql.selects).toEqual([['9'], ['9'], ['9']])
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
        via: 'screen',
        from_account_id: null,
        to_account_id: null,
        detail: null,
      },
    ])

    await expect(actionLogIn(sql, fromScreen).list('9')).resolves.toEqual([
      {
        ...entry,
        itemId: null,
        action: 'submit',
        result: 'ok',
        via: 'screen',
        from: null,
        to: null,
      },
    ])
  })

  test('the count is a number, and zero when nothing is logged', async () => {
    const sql = scriptedSql()
    sql.answer([{ logged: '3' }], [])
    const log = actionLogIn(sql, fromScreen)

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
    const log = actionLogIn(sql, fromScreen)

    await expect(log.tally('9')).resolves.toEqual([{ action: 'move', result: 'applied', count: 4 }])
    await expect(log.latest('9', 'approve')).resolves.toMatchObject({
      actor: '712020:approver',
      action: 'approve',
    })
    await expect(log.latest('9', 'approve')).resolves.toBeUndefined()
    expect(sql.selects).toEqual([['9'], ['9', 'approve'], ['9', 'approve']])
  })
})
