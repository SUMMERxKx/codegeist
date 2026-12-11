import { describe, expect, test, vi } from 'vitest'

const forge = vi.hoisted(() => {
  const executed: { query: string; params: unknown[] }[] = []
  const sql = {
    prepare: (query: string) => ({
      bindParams: (...params: unknown[]) => ({
        execute: () => {
          executed.push({ query, params })
          return Promise.resolve({
            rows: query.startsWith('SELECT') ? [{ value: 1 }] : { affectedRows: 2 },
          })
        },
      }),
    }),
  }
  return { sql, executed }
})

vi.mock('@forge/sql', () => ({ sql: forge.sql }))

const { forgeSql } = await import('../../../src/platform/db/forge-sql')

describe('Forge SQL', () => {
  test('a select binds its values and answers the rows', async () => {
    await expect(forgeSql.select('SELECT ?', [1])).resolves.toEqual([{ value: 1 }])
    expect(forge.executed.at(-1)).toEqual({ query: 'SELECT ?', params: [1] })
  })

  test('a change binds its values in order', async () => {
    await expect(forgeSql.change('UPDATE t SET a = ? WHERE b = ?', ['x', null])).resolves.toBe(2)

    expect(forge.executed.at(-1)).toEqual({
      query: 'UPDATE t SET a = ? WHERE b = ?',
      params: ['x', null],
    })
  })
})
