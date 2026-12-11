import { describe, expect, test } from 'vitest'
import { scriptedSql } from './scripted-sql'

describe('scripted SQL refuses what Forge SQL refuses', () => {
  test.each([
    'SELECT seq FROM sample_record ORDER BY seq LIMIT ?',
    'SELECT seq FROM sample_record ORDER BY seq LIMIT 10 OFFSET ?',
    'select seq from sample_record limit ?',
  ])('a bound LIMIT or OFFSET is refused: %s', async (query) => {
    const sql = scriptedSql()

    await expect(sql.select(query, [10])).rejects.toThrow('Incorrect arguments to LIMIT')
    await expect(sql.change(query, [10])).rejects.toThrow('Incorrect arguments to LIMIT')
  })

  test('a literal LIMIT and bound values elsewhere are accepted', async () => {
    const sql = scriptedSql()

    await expect(
      sql.select('SELECT seq FROM sample_record WHERE seq = ? LIMIT 1', [3]),
    ).resolves.toEqual([])
  })
})
