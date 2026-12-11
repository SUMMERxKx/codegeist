import { describe, expect, test } from 'vitest'
import type { Suggestion } from '../../../src/platform/db/suggestions-port'
import { leaderLimit, suggestionsIn } from '../../../src/platform/db/suggestions'
import { scriptedSql } from './scripted-sql'

const sameTeam = {
  kind: 'same_team',
  source: 'teamwork_graph',
  points: 4,
  count: 0,
  place: null,
} as const

const person = (accountId: string, score: number): Suggestion => ({
  accountId,
  score,
  reasons: [sameTeam],
})

describe('suggestions in handover', () => {
  test('an item’s suggestions are replaced in rank order, three at most', async () => {
    const sql = scriptedSql()

    await suggestionsIn(sql).replace('5', '11', [
      person('a', 9),
      person('b', 7),
      person('c', 4),
      person('d', 2),
    ])

    expect(sql.changes).toEqual([
      ['11', '5'],
      [
        ...['a', 'b', 'c'].flatMap((accountId, index) => [
          '11',
          '5',
          accountId,
          index + 1,
          [9, 7, 4][index],
          JSON.stringify([sameTeam]),
        ]),
      ],
    ])
  })

  test('an item left with no candidate only loses its old suggestions', async () => {
    const sql = scriptedSql()

    await suggestionsIn(sql).replace('5', '11', [])

    expect(sql.changes).toEqual([['11', '5']])
  })

  test('suggestions come back grouped by item, best first, with their reasons', async () => {
    const sql = scriptedSql()
    const reasons = JSON.stringify([sameTeam])
    sql.answer([
      { item_id: 11n, candidate_account_id: 'a', score: 9, reasons_json: reasons },
      { item_id: 11n, candidate_account_id: 'b', score: '7', reasons_json: reasons },
      { item_id: 12n, candidate_account_id: 'c', score: 0, reasons_json: '[]' },
    ])

    await expect(suggestionsIn(sql).listFor('5', ['11', '12', '13'])).resolves.toEqual({
      '11': [person('a', 9), person('b', 7)],
      '12': [{ accountId: 'c', score: 0, reasons: [] }],
    })
    expect(sql.selects).toEqual([['5', '11', '12', '13']])
  })

  test('asking for no items asks the database nothing', async () => {
    const sql = scriptedSql()

    await expect(suggestionsIn(sql).listFor('5', [])).resolves.toEqual({})
    expect(sql.selects).toEqual([])
  })

  test(`the leaders are the ${String(leaderLimit)} people with the most evidence, by id`, async () => {
    const sql = scriptedSql()
    sql.answer([
      { candidate_account_id: 'b', points: '20' },
      { candidate_account_id: 'a', points: '9' },
    ])

    await expect(suggestionsIn(sql).leaders('5')).resolves.toEqual(['b', 'a'])
    expect(sql.selects).toEqual([['5']])
  })
})
